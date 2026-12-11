import { PrismaClient } from '@prisma/client';
import * as bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

async function main(): Promise<void> {
  const storeName =
    process.env.SEED_STORE_NAME ||
    'Sri Murugan Departmental Store / ஸ்ரீ முருகன் டிபார்ட்மென்டல் ஸ்டோர்';
  const ownerName = process.env.SEED_OWNER_NAME || 'Store Owner';
  const ownerEmail = process.env.SEED_OWNER_EMAIL?.trim().toLowerCase();
  const ownerPassword = process.env.SEED_OWNER_PASSWORD;

  const superAdminName = process.env.SEED_SUPER_ADMIN_NAME || 'Durozen Super Admin';
  const superAdminEmail = process.env.SEED_SUPER_ADMIN_EMAIL?.trim().toLowerCase();
  const superAdminPassword = process.env.SEED_SUPER_ADMIN_PASSWORD;

  if (!ownerEmail || !ownerPassword) {
    throw new Error(
      'Missing SEED_OWNER_EMAIL or SEED_OWNER_PASSWORD environment variables.',
    );
  }

  // Ensure default platform settings exist
  await prisma.platformSetting.upsert({
    where: { key: 'default' },
    create: {
      key: 'default',
      platform_name: 'DUROZEN SMARTPRICE',
      support_email: 'support@durozen.in',
      default_language: 'EN_TA',
      default_timezone: 'Asia/Kolkata',
      default_page_duration_seconds: 10,
      default_rows_per_page: 10,
    },
    update: {},
  });

  // Seed initial Super Admin if configured and not already created
  if (superAdminEmail && superAdminPassword) {
    const existingAdmin = await prisma.user.findUnique({
      where: { email: superAdminEmail },
    });

    if (!existingAdmin) {
      const adminHash = await bcrypt.hash(superAdminPassword, 12);
      const admin = await prisma.user.create({
        data: {
          store_id: null,
          full_name: superAdminName,
          email: superAdminEmail,
          password_hash: adminHash,
          role: 'SUPER_ADMIN',
          status: 'ACTIVE',
        },
      });
      await prisma.auditLog.create({
        data: {
          store_id: null,
          actor_user_id: admin.id,
          action: 'SUPER_ADMIN_SEEDED',
          entity_type: 'user',
          entity_id: admin.id,
        },
      });
      console.log(`Seeded Super Admin "${admin.email}".`);
    }
  }

  const existingOwner = await prisma.user.findUnique({
    where: { email: ownerEmail },
    include: { store: true },
  });

  if (existingOwner) {
    console.log(
      `Store Owner seed skipped: ${ownerEmail} already exists.`,
    );
    return;
  }

  const passwordHash = await bcrypt.hash(ownerPassword, 12);

  await prisma.$transaction(async (tx) => {
    const store = await tx.store.create({
      data: {
        store_name: storeName,
        timezone: 'Asia/Kolkata',
        preferred_language: 'EN_TA',
        status: 'ACTIVE',
      },
    });

    await tx.displaySetting.create({
      data: {
        store_id: store.id,
        layout_type: 'FULL_PRICE_LIST',
        language_mode: 'EN_TA',
        page_duration_seconds: 10,
        scroll_speed: 1,
        rows_per_page: 10,
        footer_text:
          'Prices inclusive of applicable taxes | அனைத்து விலைகளும் வரி உட்பட்டவை',
      },
    });

    const owner = await tx.user.create({
      data: {
        store_id: store.id,
        full_name: ownerName,
        email: ownerEmail,
        password_hash: passwordHash,
        role: 'STORE_OWNER',
        status: 'ACTIVE',
      },
    });

    const categoriesData = [
      { category_name: 'Rice & Grains / அரிசி & தானியங்கள்', sort_order: 1 },
      { category_name: 'Groceries / மளிகை பொருட்கள்', sort_order: 2 },
      { category_name: 'Oils & Spices / எண்ணெய் & மசாலா', sort_order: 3 },
    ];

    const createdCategories: Array<{ id: string; category_name: string }> = [];
    for (const cat of categoriesData) {
      const created = await tx.category.create({
        data: {
          store_id: store.id,
          category_name: cat.category_name,
          sort_order: cat.sort_order,
          is_active: true,
        },
        select: { id: true, category_name: true },
      });
      createdCategories.push(created);
    }

    const sampleProducts = [
      {
        categoryIdx: 0,
        sku: 'RICE-001',
        product_name: 'Ponni Boiled Rice / பொன்னி புழுங்கல் அரிசி',
        unit: '1 KG',
        selling_price: '64.00',
        offer_price: '59.00',
        display_order: 1,
      },
      {
        categoryIdx: 0,
        sku: 'DAL-001',
        product_name: 'Toor Dal / துவரம் பருப்பு',
        unit: '1 KG',
        selling_price: '168.00',
        offer_price: null,
        display_order: 2,
      },
      {
        categoryIdx: 1,
        sku: 'SUG-001',
        product_name: 'White Sugar / சர்க்கரை',
        unit: '1 KG',
        selling_price: '48.00',
        offer_price: '45.00',
        display_order: 3,
      },
      {
        categoryIdx: 1,
        sku: 'SALT-001',
        product_name: 'Iodized Crystal Salt / கல் உப்பு',
        unit: '1 KG',
        selling_price: '24.00',
        offer_price: null,
        display_order: 4,
      },
      {
        categoryIdx: 2,
        sku: 'OIL-001',
        product_name: 'Gingelly Oil / நல்லெண்ணெய்',
        unit: '1 L',
        selling_price: '360.00',
        offer_price: '345.00',
        display_order: 5,
      },
      {
        categoryIdx: 2,
        sku: 'TUR-001',
        product_name: 'Turmeric Powder / மஞ்சள் தூள்',
        unit: '200 G',
        selling_price: '58.00',
        offer_price: null,
        display_order: 6,
      },
    ];

    for (const item of sampleProducts) {
      const category = createdCategories[item.categoryIdx];
      const product = await tx.product.create({
        data: {
          store_id: store.id,
          category_id: category.id,
          sku: item.sku,
          product_name: item.product_name,
          unit: item.unit,
          is_active: true,
          display_enabled: true,
          display_order: item.display_order,
        },
      });

      await tx.productPrice.create({
        data: {
          product_id: product.id,
          selling_price: item.selling_price,
          offer_price: item.offer_price,
          currency_code: 'INR',
          updated_by: owner.id,
        },
      });

      await tx.priceHistory.create({
        data: {
          store_id: store.id,
          product_id: product.id,
          old_selling_price: null,
          new_selling_price: item.selling_price,
          old_offer_price: null,
          new_offer_price: item.offer_price,
          changed_by: owner.id,
          change_source: 'OWNER_WEB',
        },
      });
    }

    console.log(
      `Seeded store "${store.store_name}" with owner "${owner.email}" and ${sampleProducts.length} bilingual products.`,
    );
  });
}

main()
  .catch((error: unknown) => {
    console.error('Seed failed:', error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });

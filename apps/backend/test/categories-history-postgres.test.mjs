import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { PrismaClient } = require('@prisma/client');
const { CategoriesService } = require('../dist/modules/categories/categories.service.js');
const { ProductsService } = require('../dist/modules/products/products.service.js');

test('CategoriesService & Store Price History live PostgreSQL integration and tenant isolation', async (t) => {
  if (!process.env.DATABASE_URL) {
    t.skip('DATABASE_URL not configured');
    return;
  }

  const prisma = new PrismaClient();
  await prisma.$connect();

  const realtimeStub = { emitStoreEvent: () => {} };
  const categoriesService = new CategoriesService(prisma, realtimeStub);
  const productsService = new ProductsService(prisma, realtimeStub);

  const uniqueSuffix = Date.now();
  let storeAId = null;
  let storeBId = null;

  try {
    const storeA = await prisma.store.create({
      data: {
        store_name: `CatHist Store A ${uniqueSuffix}`,
        preferred_language: 'EN_TA',
        status: 'ACTIVE',
      },
    });
    storeAId = storeA.id;

    const storeB = await prisma.store.create({
      data: {
        store_name: `CatHist Store B ${uniqueSuffix}`,
        preferred_language: 'EN_TA',
        status: 'ACTIVE',
      },
    });
    storeBId = storeB.id;

    const ownerA = await prisma.user.create({
      data: {
        store_id: storeAId,
        full_name: 'Owner CatHist A',
        email: `cathist-a-${uniqueSuffix}@smartprice.local`,
        password_hash: 'test-hash',
        role: 'STORE_OWNER',
        status: 'ACTIVE',
      },
    });

    // 1. Create Category & duplicate check
    const cat = await categoriesService.createCategory(storeAId, ownerA.id, {
      category_name: 'Snacks / தின்பண்டங்கள்',
      sort_order: 1,
    });
    assert.equal(cat.category_name, 'Snacks / தின்பண்டங்கள்');
    assert.equal(cat.is_active, true);

    await assert.rejects(
      () =>
        categoriesService.createCategory(storeAId, ownerA.id, {
          category_name: 'snacks / தின்பண்டங்கள்',
          sort_order: 2,
        }),
      (err) => err.status === 409,
    );

    // 2. Edit Category
    const editedCat = await categoriesService.updateCategory(
      storeAId,
      ownerA.id,
      cat.id,
      {
        category_name: 'Snacks & Beverages / தின்பண்டங்கள் & பானங்கள்',
        sort_order: 3,
      },
    );
    assert.equal(
      editedCat.category_name,
      'Snacks & Beverages / தின்பண்டங்கள் & பானங்கள்',
    );
    assert.equal(editedCat.sort_order, 3);

    // 3. Link product to category & verify deactivation preserves product relationship
    const product = await productsService.createProduct(storeAId, ownerA.id, {
      product_name: 'Murukku / முறுக்கு',
      category_id: cat.id,
      unit: '250 G',
      selling_price: 80,
      offer_price: 75,
    });

    const inactiveCat = await categoriesService.updateCategoryStatus(
      storeAId,
      ownerA.id,
      cat.id,
      { is_active: false },
    );
    assert.equal(inactiveCat.is_active, false);
    assert.equal(inactiveCat.product_count, 1);

    const linkedProduct = await productsService.getProductById(storeAId, product.id);
    assert.equal(linkedProduct.category_id, cat.id);
    assert.equal(
      linkedProduct.category_name,
      'Snacks & Beverages / தின்பண்டங்கள் & பானங்கள்',
    );

    // Category filters
    const filteredCats = await categoriesService.listCategories(storeAId, {
      search: 'தின்பண்டங்கள்',
      status: 'INACTIVE',
    });
    assert.equal(filteredCats.length, 1);

    // 4. Update product price & verify paginated store Price History
    await productsService.updateProductPrice(storeAId, ownerA.id, product.id, {
      selling_price: 90,
      offer_price: 82,
      confirm_change: true,
    });
    await productsService.updateProductPrice(storeAId, ownerA.id, product.id, {
      selling_price: 95,
      offer_price: null,
      confirm_change: true,
    });

    const todayIst = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Kolkata',
    }).format(new Date());

    const page1 = await productsService.listStorePriceHistory(storeAId, {
      search: 'முறுக்கு',
      from_date: todayIst,
      to_date: todayIst,
      page: 1,
      limit: 2,
    });
    assert.equal(page1.total, 3);
    assert.equal(page1.items.length, 2);
    assert.equal(page1.items[0].old_selling_price, 90);
    assert.equal(page1.items[0].new_selling_price, 95);
    assert.equal(page1.items[0].old_offer_price, 82);
    assert.equal(page1.items[0].new_offer_price, null);
    assert.equal(page1.items[0].changed_by_name, 'Owner CatHist A');

    const page2 = await productsService.listStorePriceHistory(storeAId, {
      search: 'முறுக்கு',
      page: 2,
      limit: 2,
    });
    assert.equal(page2.items.length, 1);
    assert.equal(page2.items[0].old_selling_price, null);
    assert.equal(page2.items[0].new_selling_price, 80);

    // 5. Cross-store isolation: Store B cannot access/edit Store A category or see Store A history
    await assert.rejects(
      () =>
        categoriesService.updateCategory(storeBId, ownerA.id, cat.id, {
          category_name: 'Hijack',
        }),
      (err) => err.status === 404,
    );
    const storeBCats = await categoriesService.listCategories(storeBId, {});
    assert.equal(storeBCats.length, 0);

    const storeBHistory = await productsService.listStorePriceHistory(storeBId, {});
    assert.equal(storeBHistory.total, 0);

    // 7. Delete price history by time period (IST date range + validation + isolation)
    await assert.rejects(
      () =>
        productsService.deleteStorePriceHistoryByPeriod(storeAId, ownerA.id, {
          from_date: '2026-12-10',
          to_date: '2026-12-01',
        }),
      (err) => err.status === 400,
    );

    await assert.rejects(
      () =>
        productsService.deleteStorePriceHistoryByPeriod(storeAId, ownerA.id, {
          from_date: '2026-02-31',
          to_date: '2026-03-01',
        }),
      (err) => err.status === 400,
    );

    // Store B attempting to delete today's range deletes 0 of Store A's records
    const storeBDelete = await productsService.deleteStorePriceHistoryByPeriod(
      storeBId,
      ownerA.id,
      {
        from_date: todayIst,
        to_date: todayIst,
      },
    );
    assert.equal(storeBDelete.deleted_count, 0);

    const storeABeforeDelete = await productsService.listStorePriceHistory(
      storeAId,
      {},
    );
    assert.ok(storeABeforeDelete.total >= 1);

    // Store A deletes today's price history
    const storeADelete = await productsService.deleteStorePriceHistoryByPeriod(
      storeAId,
      ownerA.id,
      {
        from_date: todayIst,
        to_date: todayIst,
      },
    );
    assert.equal(storeADelete.deleted_count, storeABeforeDelete.total);

    const storeAAfterDelete = await productsService.listStorePriceHistory(
      storeAId,
      {},
    );
    assert.equal(storeAAfterDelete.total, 0);

    // Verify Product & current ProductPrice remain intact
    const productStillExists = await productsService.getProductById(
      storeAId,
      product.id,
    );
    assert.equal(productStillExists.id, product.id);
    assert.equal(Number(productStillExists.selling_price), 95);

    const auditRecord = await prisma.auditLog.findFirst({
      where: {
        store_id: storeAId,
        action: 'PRICE_HISTORY_DELETED',
      },
    });
    assert.ok(auditRecord, 'Expected PRICE_HISTORY_DELETED audit log entry');
  } finally {
    if (storeAId) {
      await prisma.auditLog.deleteMany({ where: { store_id: storeAId } });
      await prisma.priceHistory.deleteMany({ where: { store_id: storeAId } });
      await prisma.productPrice.deleteMany({
        where: { product: { store_id: storeAId } },
      });
      await prisma.product.deleteMany({ where: { store_id: storeAId } });
      await prisma.category.deleteMany({ where: { store_id: storeAId } });
      await prisma.user.deleteMany({ where: { store_id: storeAId } });
      await prisma.store.deleteMany({ where: { id: storeAId } });
    }
    if (storeBId) {
      await prisma.auditLog.deleteMany({ where: { store_id: storeBId } });
      await prisma.store.deleteMany({ where: { id: storeBId } });
    }
    await prisma.$disconnect();
  }
});

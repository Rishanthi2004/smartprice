import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { PrismaClient } = require('@prisma/client');
const { JwtService } = require('@nestjs/jwt');
const { NotFoundException, BadRequestException } = require('@nestjs/common');
const { DashboardService } = require('../dist/modules/dashboard/dashboard.service.js');
const { NotificationsService } = require('../dist/modules/notifications/notifications.service.js');
const { StoresService } = require('../dist/modules/stores/stores.service.js');
const { ProductsService } = require('../dist/modules/products/products.service.js');
const { DisplaysService } = require('../dist/modules/displays/displays.service.js');
const { SuperAdminService } = require('../dist/modules/super-admin/super-admin.service.js');

function createConfigService() {
  return {
    get: (key) => process.env[key],
    getOrThrow: (key) => {
      const val = process.env[key];
      if (!val) throw new Error(`Missing env ${key}`);
      return val;
    },
  };
}

test('Phase 5: Dashboard sync status, Store settings/logo/scroll, Notifications & Store isolation (PostgreSQL)', async (t) => {
  if (!process.env.DATABASE_URL || !process.env.DEVICE_TOKEN_SECRET) {
    t.skip('DATABASE_URL or DEVICE_TOKEN_SECRET not configured');
    return;
  }

  const prisma = new PrismaClient();
  await prisma.$connect();

  const emittedEvents = [];
  const realtimeStub = {
    emitStoreEvent: (storeId, payload) => emittedEvents.push({ storeId, payload }),
  };

  const jwtService = new JwtService({});
  const configService = createConfigService();

  const notificationsService = new NotificationsService(prisma);
  const dashboardService = new DashboardService(prisma);
  const storesService = new StoresService(prisma, realtimeStub, notificationsService);
  const productsService = new ProductsService(prisma, realtimeStub, notificationsService);
  const displaysService = new DisplaysService(
    prisma,
    jwtService,
    configService,
    realtimeStub,
    notificationsService,
  );

  const unique = `${Date.now()}_${Math.floor(Math.random() * 10000)}`;
  let storeAId = null;
  let storeBId = null;
  let ownerAId = null;
  let ownerBId = null;
  const createdPairingIds = [];

  try {
    const storeA = await prisma.store.create({
      data: {
        store_name: `Phase5 Store A ${unique}`,
        preferred_language: 'EN_TA',
        status: 'ACTIVE',
      },
    });
    storeAId = storeA.id;

    const storeB = await prisma.store.create({
      data: {
        store_name: `Phase5 Store B ${unique}`,
        preferred_language: 'EN_TA',
        status: 'ACTIVE',
      },
    });
    storeBId = storeB.id;

    const ownerA = await prisma.user.create({
      data: {
        store_id: storeAId,
        full_name: `Owner A ${unique}`,
        email: `phase5.owner.a.${unique}@durozen.test`,
        password_hash: 'hash_placeholder',
        role: 'STORE_OWNER',
        status: 'ACTIVE',
        password_reset_required: false,
      },
    });
    ownerAId = ownerA.id;

    const ownerB = await prisma.user.create({
      data: {
        store_id: storeBId,
        full_name: `Owner B ${unique}`,
        email: `phase5.owner.b.${unique}@durozen.test`,
        password_hash: 'hash_placeholder',
        role: 'STORE_OWNER',
        status: 'ACTIVE',
        password_reset_required: false,
      },
    });
    ownerBId = ownerB.id;

    const category = await prisma.category.create({
      data: {
        store_id: storeAId,
        category_name: 'Groceries / மளிகை',
        is_active: true,
      },
    });

    // 1. Create product & update price -> triggers notifications + price history
    const product = await productsService.createProduct(storeAId, ownerAId, {
      product_name: 'Idli Rice / இட்லி அரிசி',
      category_id: category.id,
      unit: '5 kg',
      selling_price: 320,
      offer_price: 299,
      display_enabled: true,
    });

    await productsService.updateProductPrice(storeAId, ownerAId, product.id, {
      selling_price: 340,
      offer_price: 310,
      confirm_change: true,
    });

    // 2. Pair a display device and report a failed sync -> triggers notifications + sync logs
    const pairing = await displaysService.generateOwnerPairingCode(
      storeAId,
      ownerAId,
      'TV Entrance 43"',
    );
    createdPairingIds.push(pairing.id);

    const paired = await displaysService.exchangePairingCode(pairing.code, '1.0.0');
    await displaysService.reportSyncStatus(paired.device_id, storeAId, {
      sync_version: 2,
      sync_status: 'FAILED',
      error_code: 'NETWORK_TIMEOUT',
    });

    // 3. Reject unsafe logo_url
    await assert.rejects(
      () =>
        storesService.updateStoreProfile(storeAId, ownerAId, {
          store_name: `Phase5 Store A Updated ${unique}`,
          logo_url: 'javascript:alert(1)',
        }),
      (err) => err instanceof BadRequestException,
    );

    // 3b. Verify invalid promo display image URL is rejected safely
    await assert.rejects(
      () =>
        storesService.updateStoreProfile(storeAId, ownerAId, {
          store_name: `Phase5 Store A Updated ${unique}`,
          display_settings: {
            promo_image_url: 'javascript:alert(1)',
          },
        }),
      (err) => err instanceof BadRequestException,
    );

    // 4. Update store profile & display preferences -> persists & emits DISPLAY_SETTINGS_UPDATED
    const updatedStore = await storesService.updateStoreProfile(storeAId, ownerAId, {
      store_name: `ஸ்ரீ சக்தி மார்ட் / Sri Sakthi Mart ${unique}`,
      address: '42 Bazaar Road, Chennai 600001',
      logo_url: 'https://cdn.example.com/sakthi-logo.png',
      preferred_language: 'EN_TA',
      display_settings: {
        language_mode: 'EN_TA',
        page_duration_seconds: 15,
        scroll_speed: 4,
        rows_per_page: 8,
        footer_text: 'Thank you for shopping! | நன்றி மீண்டும் வருக!',
        promo_image_url: 'https://cdn.example.com/sakthi-promo.jpg',
      },
    });

    assert.equal(updatedStore.logo_url, 'https://cdn.example.com/sakthi-logo.png');
    assert.equal(updatedStore.address, '42 Bazaar Road, Chennai 600001');
    assert.equal(updatedStore.display_settings.scroll_speed, 4);
    assert.equal(updatedStore.display_settings.page_duration_seconds, 15);
    assert.equal(updatedStore.display_settings.rows_per_page, 8);
    assert.equal(
      updatedStore.display_settings.promo_image_url,
      'https://cdn.example.com/sakthi-promo.jpg',
    );

    const displaySettings = await displaysService.getDisplaySettings(storeAId);
    assert.equal(displaySettings.store.logo_url, 'https://cdn.example.com/sakthi-logo.png');
    assert.equal(displaySettings.settings.scroll_speed, 4);
    assert.equal(
      displaySettings.settings.promo_image_url,
      'https://cdn.example.com/sakthi-promo.jpg',
    );
    const displayDatasetA = await displaysService.getDisplayData(storeAId);
    assert.equal(
      displayDatasetA.settings.promo_image_url,
      'https://cdn.example.com/sakthi-promo.jpg',
    );

    // Verify Store B remains completely isolated (no promo image leaked)
    const displayDatasetB = await displaysService.getDisplayData(storeBId);
    assert.equal(displayDatasetB.settings.promo_image_url, null);

    // Verify multi-image Display Images, individual durations, reorder, replace, enable/disable & transition time
    const multiImageStore = await storesService.updateStoreProfile(storeAId, ownerAId, {
      store_name: `ஸ்ரீ சக்தி மார்ட் / Sri Sakthi Mart ${unique}`,
      display_settings: {
        page_duration_seconds: 180,
        image_display_duration_seconds: 120,
        image_transition_ms: 850,
        promo_images: [
          {
            id: 'slide-1',
            image_url: 'https://cdn.example.com/banner-1.jpg',
            duration_seconds: 60,
            enabled: true,
            sort_order: 0,
          },
          {
            id: 'slide-2',
            image_url: 'https://cdn.example.com/banner-2.webp',
            duration_seconds: 240,
            enabled: true,
            sort_order: 1,
          },
          {
            id: 'slide-disabled',
            image_url: 'https://cdn.example.com/banner-hidden.png',
            duration_seconds: 120,
            enabled: false,
            sort_order: 2,
          },
        ],
      },
    });
    assert.equal(multiImageStore.display_settings.page_duration_seconds, 180);
    assert.equal(multiImageStore.display_settings.image_display_duration_seconds, 120);
    assert.equal(multiImageStore.display_settings.image_transition_ms, 850);
    assert.equal(multiImageStore.display_settings.promo_images?.length, 3);
    assert.equal(
      multiImageStore.display_settings.promo_image_url,
      'https://cdn.example.com/banner-1.jpg',
    );

    const multiDisplayA = await displaysService.getDisplayData(storeAId);
    assert.equal(multiDisplayA.settings.page_duration_seconds, 180);
    assert.equal(multiDisplayA.settings.image_transition_ms, 850);
    assert.equal(multiDisplayA.settings.promo_images?.length, 3);
    assert.equal(multiDisplayA.settings.promo_images?.[1].duration_seconds, 240);
    assert.equal(multiDisplayA.settings.promo_images?.[2].enabled, false);

    // Store B isolation for multi-image & timing
    const multiDisplayB = await displaysService.getDisplayData(storeBId);
    assert.equal(multiDisplayB.settings.promo_images?.length ?? 0, 0);
    assert.equal(multiDisplayB.settings.display_theme, 'green');

    // Verify per-store display_theme persistence (presets + custom hex) & cross-store isolation
    const themedStoreA = await storesService.updateStoreProfile(storeAId, ownerAId, {
      store_name: `ஸ்ரீ சக்தி மார்ட் / Sri Sakthi Mart ${unique}`,
      display_settings: {
        display_theme: 'navy',
      },
    });
    assert.equal(themedStoreA.display_settings.display_theme, 'navy');
    const themedDisplayDataA = await displaysService.getDisplayData(storeAId);
    assert.equal(themedDisplayDataA.settings.display_theme, 'navy');

    const customThemedStoreA = await storesService.updateStoreProfile(storeAId, ownerAId, {
      store_name: `ஸ்ரீ சக்தி மார்ட் / Sri Sakthi Mart ${unique}`,
      display_settings: {
        display_theme: '#e11d48',
      },
    });
    assert.equal(customThemedStoreA.display_settings.display_theme, '#E11D48');
    const customDisplayDataA = await displaysService.getDisplayData(storeAId);
    assert.equal(customDisplayDataA.settings.display_theme, '#E11D48');
    const themedDisplaySettingsA = await displaysService.getDisplaySettings(storeAId);
    assert.equal(themedDisplaySettingsA.settings.display_theme, '#E11D48');
    const themedDisplayDataB = await displaysService.getDisplayData(storeBId);
    assert.equal(themedDisplayDataB.settings.display_theme, 'green');

    await assert.rejects(
      () =>
        storesService.updateStoreProfile(storeAId, ownerAId, {
          store_name: `ஸ்ரீ சக்தி மார்ட் / Sri Sakthi Mart ${unique}`,
          display_settings: {
            display_theme: 'invalid-colour',
          },
        }),
      (err) => err.status === 400,
    );

    // Verify removing Display Image clears it and broadcasts update
    const clearedStore = await storesService.updateStoreProfile(storeAId, ownerAId, {
      store_name: `ஸ்ரீ சக்தி மார்ட் / Sri Sakthi Mart ${unique}`,
      display_settings: {
        promo_images: [],
      },
    });
    assert.equal(clearedStore.display_settings.promo_image_url, null);
    assert.equal(clearedStore.display_settings.promo_images?.length, 0);
    const displayAfterClear = await displaysService.getDisplayData(storeAId);
    assert.equal(displayAfterClear.settings.promo_image_url, null);
    assert.equal(displayAfterClear.settings.promo_images?.length, 0);
    assert.ok(
      emittedEvents.some(
        (ev) =>
          ev.storeId === storeAId && ev.payload.event === 'display.settings.updated',
      ),
    );

    // 5. Verify DashboardSummary matches PostgreSQL including recent_device_syncs
    const summary = await dashboardService.getSummary(storeAId);
    assert.equal(summary.total_products, 1);
    assert.equal(summary.active_categories, 1);
    assert.equal(summary.paired_displays, 1);
    assert.equal(summary.online_displays, 1);
    assert.equal(summary.offline_displays, 0);
    assert.equal(summary.language_mode, 'EN_TA');
    assert.ok(summary.recent_price_changes.length >= 2);
    assert.ok(summary.recent_device_syncs.length >= 2);
    assert.equal(summary.recent_device_syncs[0].sync_status, 'FAILED');
    assert.equal(summary.recent_device_syncs[0].error_code, 'NETWORK_TIMEOUT');

    // 6. Verify Notifications creation, read persistence, and cross-store isolation
    const notifsA = await notificationsService.listForOwner(storeAId, ownerAId, 50);
    assert.ok(notifsA.items.length >= 5);
    assert.equal(notifsA.unread_count, notifsA.items.length);
    const types = new Set(notifsA.items.map((n) => n.type));
    assert.ok(types.has('PRODUCT_CREATED'));
    assert.ok(types.has('PRICE_UPDATED'));
    assert.ok(types.has('DEVICE_PAIRED'));
    assert.ok(types.has('DEVICE_SYNC_FAILED'));
    assert.ok(types.has('STORE_SETTINGS_UPDATED'));

    // Cross-store check: Store B owner sees 0 Store A notifications & cannot mark Store A notification read
    const notifsB = await notificationsService.listForOwner(storeBId, ownerBId, 50);
    assert.equal(notifsB.items.length, 0);
    assert.equal(notifsB.unread_count, 0);

    await assert.rejects(
      () => notificationsService.markAsRead(storeBId, ownerBId, notifsA.items[0].id),
      (err) => err instanceof NotFoundException,
    );

    // Mark one read & verify persistence
    const markedOne = await notificationsService.markAsRead(
      storeAId,
      ownerAId,
      notifsA.items[0].id,
    );
    assert.ok(markedOne.read_at);

    const afterOne = await notificationsService.listForOwner(storeAId, ownerAId, 50);
    assert.equal(afterOne.unread_count, notifsA.items.length - 1);

    // Mark all read & verify persistence
    const markedAll = await notificationsService.markAllAsRead(storeAId, ownerAId);
    assert.equal(markedAll.updated_count, notifsA.items.length - 1);

    const afterAll = await notificationsService.listForOwner(storeAId, ownerAId, 50);
    assert.equal(afterAll.unread_count, 0);

    // 7. Delete notifications by time period (validation + cross-store isolation + audit)
    const todayIst = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Kolkata',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date());

    await assert.rejects(
      () =>
        notificationsService.deleteForOwnerByPeriod(storeAId, ownerAId, {
          from_date: '2026-12-10',
          to_date: '2026-12-01',
        }),
      (err) => err.status === 400,
    );

    await assert.rejects(
      () =>
        notificationsService.deleteForOwnerByPeriod(storeAId, ownerAId, {
          from_date: '2026-02-31',
          to_date: '2026-03-01',
        }),
      (err) => err.status === 400,
    );

    // Store B deletes 0 of Store A's notifications
    const storeBDel = await notificationsService.deleteForOwnerByPeriod(
      storeBId,
      ownerBId,
      {
        from_date: todayIst,
        to_date: todayIst,
      },
    );
    assert.equal(storeBDel.deleted_count, 0);

    const beforeDelCount = afterAll.total;
    assert.ok(beforeDelCount >= 5);

    const storeADel = await notificationsService.deleteForOwnerByPeriod(
      storeAId,
      ownerAId,
      {
        from_date: todayIst,
        to_date: todayIst,
      },
    );
    assert.equal(storeADel.deleted_count, beforeDelCount);

    const afterDel = await notificationsService.listForOwner(storeAId, ownerAId, 50);
    assert.equal(afterDel.total, 0);
    assert.equal(afterDel.items.length, 0);

    const notifAudit = await prisma.auditLog.findFirst({
      where: {
        store_id: storeAId,
        action: 'NOTIFICATIONS_DELETED',
      },
    });
    assert.ok(notifAudit, 'Expected NOTIFICATIONS_DELETED audit log entry');
  } finally {
    if (createdPairingIds.length > 0) {
      await prisma.pairingCode.deleteMany({ where: { id: { in: createdPairingIds } } });
    }
    if (storeAId) {
      await prisma.notification.deleteMany({ where: { store_id: storeAId } });
      await prisma.auditLog.deleteMany({ where: { store_id: storeAId } });
      await prisma.deviceSyncLog.deleteMany({ where: { store_id: storeAId } });
      await prisma.displayDevice.deleteMany({ where: { store_id: storeAId } });
      await prisma.displaySetting.deleteMany({ where: { store_id: storeAId } });
      await prisma.priceHistory.deleteMany({ where: { store_id: storeAId } });
      await prisma.productPrice.deleteMany({ where: { product: { store_id: storeAId } } });
      await prisma.product.deleteMany({ where: { store_id: storeAId } });
      await prisma.category.deleteMany({ where: { store_id: storeAId } });
    }
    if (storeBId) {
      await prisma.notification.deleteMany({ where: { store_id: storeBId } });
      await prisma.auditLog.deleteMany({ where: { store_id: storeBId } });
    }
    if (ownerAId || ownerBId) {
      await prisma.user.deleteMany({
        where: { id: { in: [ownerAId, ownerBId].filter(Boolean) } },
      });
    }
    if (storeAId || storeBId) {
      await prisma.store.deleteMany({
        where: { id: { in: [storeAId, storeBId].filter(Boolean) } },
      });
    }
    await prisma.$disconnect();
  }
});

test('SuperAdminService.deleteStore deletes store and dependent records cleanly without touching other stores (PostgreSQL)', async (t) => {
  if (!process.env.DATABASE_URL) {
    t.skip('DATABASE_URL not configured');
    return;
  }

  const prisma = new PrismaClient();
  await prisma.$connect();

  const emittedEvents = [];
  const realtimeStub = {
    emitStoreEvent: (storeId, payload) => emittedEvents.push({ storeId, payload }),
  };

  const superAdminService = new SuperAdminService(prisma, realtimeStub);
  const notificationsService = new NotificationsService(prisma);
  const productsService = new ProductsService(prisma, realtimeStub, notificationsService);

  const unique = `${Date.now()}_${Math.floor(Math.random() * 10000)}`;
  let adminId = null;
  let targetStoreId = null;
  let keepStoreId = null;
  let keepOwnerId = null;

  try {
    const admin = await prisma.user.create({
      data: {
        store_id: null,
        full_name: `Delete Test Admin ${unique}`,
        email: `delete.admin.${unique}@durozen.test`,
        password_hash: 'hash_placeholder',
        role: 'SUPER_ADMIN',
        status: 'ACTIVE',
      },
    });
    adminId = admin.id;

    const targetCreated = await superAdminService.createStore(adminId, {
      store_name: `Delete Me Store ${unique}`,
      address: '10 Test Rd',
      preferred_language: 'EN_TA',
      owner_name: `Delete Owner ${unique}`,
      owner_email: `delete.owner.${unique}@durozen.test`,
      temporary_password: 'TempDelete123',
    });
    targetStoreId = targetCreated.store.id;

    const keepCreated = await superAdminService.createStore(adminId, {
      store_name: `Keep Me Store ${unique}`,
      preferred_language: 'EN_TA',
      owner_name: `Keep Owner ${unique}`,
      owner_email: `keep.owner.${unique}@durozen.test`,
      temporary_password: 'TempKeep123',
    });
    keepStoreId = keepCreated.store.id;
    keepOwnerId = keepCreated.owner.id;

    // Populate target store with category, product + price + history, offer, device + sync log, pairing code, refresh token
    const category = await prisma.category.create({
      data: {
        store_id: targetStoreId,
        category_name: 'Temp Cat',
        is_active: true,
      },
    });
    await productsService.createProduct(targetStoreId, targetCreated.owner.id, {
      product_name: 'Temp Product / தற்காலிக பொருள்',
      category_id: category.id,
      unit: '1 KG',
      selling_price: 95,
      is_active: true,
      display_enabled: true,
    });
    await prisma.offer.create({
      data: {
        store_id: targetStoreId,
        title: 'Temp Offer',
        status: 'ACTIVE',
      },
    });
    const device = await prisma.displayDevice.create({
      data: {
        store_id: targetStoreId,
        device_name: 'TV 1',
        device_code: `DEL-${unique.slice(-8)}`,
        credential_hash: 'hash',
        status: 'ONLINE',
      },
    });
    await prisma.deviceSyncLog.create({
      data: {
        store_id: targetStoreId,
        device_id: device.id,
        sync_version: 1,
        sync_status: 'SUCCESS',
        completed_at: new Date(),
      },
    });
    await prisma.pairingCode.create({
      data: {
        code: `DL${unique.slice(-6)}`,
        store_id: targetStoreId,
        status: 'CONFIRMED',
        expires_at: new Date(Date.now() + 60_000),
      },
    });
    await prisma.refreshToken.create({
      data: {
        user_id: targetCreated.owner.id,
        token_hash: `del_tok_${unique}`,
        expires_at: new Date(Date.now() + 60_000),
      },
    });

    const deleted = await superAdminService.deleteStore(adminId, targetStoreId);
    assert.deepEqual(deleted, { id: targetStoreId, deleted: true });

    // Target store and owner are removed
    assert.equal(await prisma.store.findUnique({ where: { id: targetStoreId } }), null);
    assert.equal(
      await prisma.user.findUnique({ where: { id: targetCreated.owner.id } }),
      null,
    );

    // Realtime device.revoked sent for deleted store's device
    assert.ok(
      emittedEvents.some(
        (e) =>
          e.storeId === targetStoreId &&
          e.payload.event === 'device.revoked' &&
          e.payload.device_id === device.id,
      ),
    );

    // Platform audit log records STORE_DELETED
    const deleteAudit = await prisma.auditLog.findFirst({
      where: {
        action: 'STORE_DELETED',
        entity_id: targetStoreId,
        actor_user_id: adminId,
      },
    });
    assert.ok(deleteAudit);

    // Non-target store remains completely intact
    assert.ok(await prisma.store.findUnique({ where: { id: keepStoreId } }));
    assert.ok(await prisma.user.findUnique({ where: { id: keepOwnerId } }));
  } finally {
    if (adminId) {
      await prisma.auditLog.deleteMany({ where: { actor_user_id: adminId } });
    }
    if (keepStoreId) {
      await prisma.auditLog.deleteMany({ where: { store_id: keepStoreId } });
      await prisma.displaySetting.deleteMany({ where: { store_id: keepStoreId } });
    }
    if (keepOwnerId) {
      await prisma.user.deleteMany({ where: { id: keepOwnerId } });
    }
    if (keepStoreId) {
      await prisma.store.deleteMany({ where: { id: keepStoreId } });
    }
    if (adminId) {
      await prisma.user.deleteMany({ where: { id: adminId } });
    }
    await prisma.$disconnect();
  }
});

test('SuperAdminService.deleteAuditLogsByPeriod removes only target IST date range and logs AUDIT_LOGS_DELETED (PostgreSQL)', async (t) => {
  if (!process.env.DATABASE_URL) {
    t.skip('DATABASE_URL not configured');
    return;
  }

  const prisma = new PrismaClient();
  await prisma.$connect();

  const realtimeStub = { emitStoreEvent: () => {} };
  const superAdminService = new SuperAdminService(prisma, realtimeStub);
  const unique = `${Date.now()}_${Math.floor(Math.random() * 10000)}`;
  let adminId = null;
  let oldKeepId = null;

  try {
    const admin = await prisma.user.create({
      data: {
        store_id: null,
        full_name: `Audit Cleanup Admin ${unique}`,
        email: `audit.cleanup.${unique}@durozen.test`,
        password_hash: 'hash_placeholder',
        role: 'SUPER_ADMIN',
        status: 'ACTIVE',
      },
    });
    adminId = admin.id;

    // Seed two synthetic historical audit records in far-past isolated dates so live records are untouched
    const deleteWindowDate = new Date('2019-06-15T10:00:00.000+05:30');
    const keepWindowDate = new Date('2019-06-20T10:00:00.000+05:30');

    const logInWindow = await prisma.auditLog.create({
      data: {
        store_id: null,
        actor_user_id: adminId,
        action: `TEST_AUDIT_IN_RANGE_${unique}`,
        entity_type: 'audit_log',
        created_at: deleteWindowDate,
      },
    });
    const logOutsideWindow = await prisma.auditLog.create({
      data: {
        store_id: null,
        actor_user_id: adminId,
        action: `TEST_AUDIT_OUTSIDE_${unique}`,
        entity_type: 'audit_log',
        created_at: keepWindowDate,
      },
    });
    oldKeepId = logOutsideWindow.id;

    // Reject invalid date ranges
    await assert.rejects(
      () =>
        superAdminService.deleteAuditLogsByPeriod(adminId, {
          from_date: '2019-06-18',
          to_date: '2019-06-10',
        }),
      (err) => err.status === 400,
    );
    await assert.rejects(
      () =>
        superAdminService.deleteAuditLogsByPeriod(adminId, {
          from_date: '2019-02-30',
          to_date: '2019-03-01',
        }),
      (err) => err.status === 400,
    );

    const res = await superAdminService.deleteAuditLogsByPeriod(adminId, {
      from_date: '2019-06-14',
      to_date: '2019-06-16',
    });
    assert.equal(res.deleted_count, 1);

    assert.equal(
      await prisma.auditLog.findUnique({ where: { id: logInWindow.id } }),
      null,
    );
    assert.ok(await prisma.auditLog.findUnique({ where: { id: logOutsideWindow.id } }));

    const cleanupAudit = await prisma.auditLog.findFirst({
      where: {
        actor_user_id: adminId,
        action: 'AUDIT_LOGS_DELETED',
      },
    });
    assert.ok(cleanupAudit);
  } finally {
    if (oldKeepId) {
      await prisma.auditLog.deleteMany({ where: { id: oldKeepId } });
    }
    if (adminId) {
      await prisma.auditLog.deleteMany({ where: { actor_user_id: adminId } });
      await prisma.user.deleteMany({ where: { id: adminId } });
    }
    await prisma.$disconnect();
  }
});

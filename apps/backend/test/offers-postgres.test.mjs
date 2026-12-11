import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { PrismaClient } = require('@prisma/client');
const { NestFactory } = require('@nestjs/core');
const { ValidationPipe, NotFoundException, UnprocessableEntityException } = require('@nestjs/common');
const { io: ioClient } = require('socket.io-client');
const { AppModule } = require('../dist/app.module.js');
const { OffersService } = require('../dist/modules/offers/offers.service.js');
const { DisplaysService } = require('../dist/modules/displays/displays.service.js');

async function pairStoreDisplay(displaysService, prisma, storeId, ownerId, name) {
  const pairing = await displaysService.generateOwnerPairingCode(storeId, ownerId, name);
  const exchanged = await displaysService.exchangePairingCode(pairing.code, '1.0.0');
  const row = await prisma.displayDevice.findUnique({
    where: { device_code: exchanged.device_code },
  });
  return { id: row.id, token: exchanged.device_token };
}

test('Offers Management & Store Isolation: CRUD, validation, schedule status, Display API & Socket.IO store rooms (PostgreSQL)', async (t) => {
  if (!process.env.DATABASE_URL || !process.env.DEVICE_TOKEN_SECRET) {
    t.skip('DATABASE_URL or DEVICE_TOKEN_SECRET not configured');
    return;
  }

  const prisma = new PrismaClient();
  await prisma.$connect();

  const app = await NestFactory.create(AppModule, { logger: false });
  app.setGlobalPrefix('api/v1');
  app.useGlobalPipes(
    new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
  );
  await app.listen(0);
  const address = app.getHttpServer().address();
  const baseUrl = `http://127.0.0.1:${address.port}`;

  const offersService = app.get(OffersService);
  const displaysService = app.get(DisplaysService);

  const unique = `${Date.now()}_${Math.floor(Math.random() * 10000)}`;
  let storeAId = null;
  let storeBId = null;
  let ownerAId = null;
  let ownerBId = null;
  const socketList = [];

  try {
    const storeA = await prisma.store.create({
      data: { store_name: `Offers Store A ${unique}`, status: 'ACTIVE' },
    });
    const storeB = await prisma.store.create({
      data: { store_name: `Offers Store B ${unique}`, status: 'ACTIVE' },
    });
    storeAId = storeA.id;
    storeBId = storeB.id;

    const ownerA = await prisma.user.create({
      data: {
        store_id: storeAId,
        full_name: 'Owner Offers A',
        email: `offers_a_${unique}@example.com`,
        password_hash: 'hash',
        role: 'STORE_OWNER',
      },
    });
    const ownerB = await prisma.user.create({
      data: {
        store_id: storeBId,
        full_name: 'Owner Offers B',
        email: `offers_b_${unique}@example.com`,
        password_hash: 'hash',
        role: 'STORE_OWNER',
      },
    });
    ownerAId = ownerA.id;
    ownerBId = ownerB.id;

    const tvA = await pairStoreDisplay(displaysService, prisma, storeAId, ownerAId, 'Store A TV');
    const tvB = await pairStoreDisplay(displaysService, prisma, storeBId, ownerBId, 'Store B TV');

    const eventsA = [];
    const eventsB = [];
    const connectSocket = (token, list) =>
      new Promise((resolve, reject) => {
        const s = ioClient(`${baseUrl}/realtime`, {
          auth: { token },
          transports: ['websocket'],
          reconnection: false,
        });
        socketList.push(s);
        s.on('connect', () => resolve(s));
        s.on('connect_error', reject);
        s.on('offer.created', (p) => list.push({ event: 'offer.created', p }));
        s.on('offer.updated', (p) => list.push({ event: 'offer.updated', p }));
        s.on('offer.deleted', (p) => list.push({ event: 'offer.deleted', p }));
      });

    await Promise.all([connectSocket(tvA.token, eventsA), connectSocket(tvB.token, eventsB)]);

    const nowMs = Date.now();
    const activeStart = new Date(nowMs - 60_000).toISOString();
    const activeEnd = new Date(nowMs + 3_600_000).toISOString();
    const futureStart = new Date(nowMs + 3_600_000).toISOString();
    const futureEnd = new Date(nowMs + 7_200_000).toISOString();
    const pastStart = new Date(nowMs - 7_200_000).toISOString();
    const pastEnd = new Date(nowMs - 60_000).toISOString();

    // 1. Validation checks: offer_price >= original_price and invalid date range
    await assert.rejects(
      () =>
        offersService.createOffer(storeAId, ownerAId, {
          title: 'Invalid Price Offer',
          product_name: 'Sugar',
          original_price: 50,
          offer_price: 50,
          starts_at: activeStart,
          ends_at: activeEnd,
        }),
      (err) => err instanceof UnprocessableEntityException,
    );

    await assert.rejects(
      () =>
        offersService.createOffer(storeAId, ownerAId, {
          title: 'Invalid Date Offer',
          product_name: 'Sugar',
          original_price: 50,
          offer_price: 40,
          starts_at: activeEnd,
          ends_at: activeStart,
        }),
      (err) => err instanceof UnprocessableEntityException,
    );

    // 2. Create Offer 1 (with image, default 600s = 10 min) and Offer 2 (custom 60s = 1 min)
    const sampleImageUri = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
    const offer1 = await offersService.createOffer(storeAId, ownerAId, {
      title: 'Weekend Rice Offer / வார இறுதி சலுகை',
      description: 'Fresh Ponni Rice counter special',
      product_name: 'Ponni Rice 5 KG / பொன்னி அரிசி',
      image_url: sampleImageUri,
      original_price: 360,
      offer_price: 299,
      discount_percentage: 16.94,
      starts_at: activeStart,
      ends_at: activeEnd,
      background_color: '#1d4ed8',
      status: 'ACTIVE',
    });
    assert.equal(offer1.display_duration_seconds, 600);
    assert.equal(offer1.effective_status, 'ACTIVE');
    assert.equal(offer1.image_url, sampleImageUri);
    assert.equal(offer1.background_color, '#1D4ED8');

    await assert.rejects(
      () =>
        offersService.createOffer(storeAId, ownerAId, {
          title: 'Invalid Background Color Offer',
          product_name: 'Sugar',
          original_price: 50,
          offer_price: 40,
          starts_at: activeStart,
          ends_at: activeEnd,
          background_color: 'blue',
        }),
      (err) => err instanceof UnprocessableEntityException,
    );

    const offer2 = await offersService.createOffer(storeAId, ownerAId, {
      title: 'Sunflower Oil Offer',
      product_name: 'Gold Winner Oil 1L',
      original_price: 185,
      offer_price: 155,
      starts_at: activeStart,
      ends_at: activeEnd,
      display_duration_seconds: 60,
      repeat_after_seconds: 900,
      status: 'ACTIVE',
    });
    assert.equal(offer2.display_duration_seconds, 60);
    assert.equal(offer2.repeat_after_seconds, 900);
    assert.equal(offer2.background_color, null);

    // Scheduled & Expired offers
    const scheduledOffer = await offersService.createOffer(storeAId, ownerAId, {
      title: 'Tomorrow Special',
      product_name: 'Almonds 250g',
      original_price: 290,
      offer_price: 240,
      starts_at: futureStart,
      ends_at: futureEnd,
      status: 'ACTIVE',
    });
    assert.equal(scheduledOffer.effective_status, 'SCHEDULED');

    const expiredOffer = await offersService.createOffer(storeAId, ownerAId, {
      title: 'Yesterday Flash Deal',
      product_name: 'Dates 500g',
      original_price: 190,
      offer_price: 150,
      starts_at: pastStart,
      ends_at: pastEnd,
      status: 'ACTIVE',
    });
    assert.equal(expiredOffer.effective_status, 'EXPIRED');

    // Wait briefly for WebSocket delivery
    await new Promise((r) => setTimeout(r, 250));
    assert.ok(eventsA.some((e) => e.event === 'offer.created'), 'Store A TV should receive offer.created');
    assert.equal(eventsB.length, 0, 'Store B TV must NOT receive Store A offer events');

    // 2b. Create a ready-made Poster (optional dates, no product prices) and reject missing poster image
    await assert.rejects(
      () =>
        offersService.createOffer(storeAId, ownerAId, {
          promotion_type: 'POSTER',
          title: 'Missing Image Poster',
          display_duration_seconds: 300,
        }),
      (err) => err instanceof UnprocessableEntityException,
    );

    const poster1 = await offersService.createOffer(storeAId, ownerAId, {
      promotion_type: 'POSTER',
      title: 'Festival Poster Banner',
      image_url: sampleImageUri,
      display_duration_seconds: 300,
      background_color: '#DC2626',
      status: 'ACTIVE',
    });
    assert.equal(poster1.promotion_type, 'POSTER');
    assert.equal(poster1.effective_status, 'ACTIVE');
    assert.equal(poster1.starts_at, null);
    assert.equal(poster1.ends_at, null);
    assert.equal(poster1.original_price, null);
    assert.equal(poster1.repeat_after_seconds, 300);
    assert.equal(poster1.background_color, null);

    // Reject out-of-range repeat_after_seconds (< 5 or > 86400)
    await assert.rejects(
      () =>
        offersService.createOffer(storeAId, ownerAId, {
          promotion_type: 'POSTER',
          title: 'Invalid Repeat Poster',
          image_url: sampleImageUri,
          repeat_after_seconds: 2,
        }),
      (err) => err instanceof UnprocessableEntityException,
    );

    // 3. List offers & posters + overview summary + type & search filters
    const listedA = await offersService.listOffers(storeAId, {});
    assert.equal(listedA.summary.total, 5);
    assert.equal(listedA.summary.offers_count, 4);
    assert.equal(listedA.summary.posters_count, 1);
    assert.equal(listedA.summary.active, 3);
    assert.equal(listedA.summary.scheduled, 1);
    assert.equal(listedA.summary.expired, 1);

    const postersOnly = await offersService.listOffers(storeAId, { type: 'POSTER' });
    assert.equal(postersOnly.items.length, 1);
    assert.equal(postersOnly.items[0].id, poster1.id);

    const searchRes = await offersService.listOffers(storeAId, { search: 'Ponni', status: 'ACTIVE' });
    assert.equal(searchRes.items.length, 1);
    assert.equal(searchRes.items[0].id, offer1.id);

    // 3b. Edit Offer 1 background_color -> persisted & emitted to Store A Display Data
    const editedOffer1 = await offersService.updateOffer(storeAId, ownerAId, offer1.id, {
      title: offer1.title,
      description: offer1.description,
      product_name: offer1.product_name,
      image_url: offer1.image_url,
      original_price: offer1.original_price,
      offer_price: offer1.offer_price,
      discount_percentage: offer1.discount_percentage,
      starts_at: activeStart,
      ends_at: activeEnd,
      display_duration_seconds: offer1.display_duration_seconds,
      repeat_after_seconds: offer1.repeat_after_seconds,
      background_color: '#facc15',
      status: 'ACTIVE',
    });
    assert.equal(editedOffer1.background_color, '#FACC15');

    // 4. Display Data API isolation & expiration filtering (returns both Offers & Posters)
    const displayDataA = await displaysService.getDisplayData(storeAId);
    assert.ok(Array.isArray(displayDataA.offers));
    assert.equal(displayDataA.offers.length, 4); // Offer 1, Offer 2, Scheduled Offer 3, Poster 1
    const offer1OnDisplay = displayDataA.offers.find((o) => o.id === offer1.id);
    assert.equal(offer1OnDisplay.background_color, '#FACC15');
    const posterOnDisplay = displayDataA.offers.find(
      (o) => o.id === poster1.id && o.promotion_type === 'POSTER',
    );
    assert.ok(posterOnDisplay);
    assert.equal(posterOnDisplay.repeat_after_seconds, 300);
    assert.equal(posterOnDisplay.background_color, null);
    const offer2OnDisplay = displayDataA.offers.find((o) => o.id === offer2.id);
    assert.equal(offer2OnDisplay.repeat_after_seconds, 900);
    assert.ok(!displayDataA.offers.some((o) => o.id === expiredOffer.id));

    const displayDataB = await displaysService.getDisplayData(storeBId);
    assert.equal(displayDataB.offers.length, 0);

    // 5. Cross-store isolation on CRUD
    await assert.rejects(
      () => offersService.updateOfferStatus(storeBId, ownerBId, offer1.id, { status: 'PAUSED' }),
      (err) => err instanceof NotFoundException,
    );
    await assert.rejects(
      () => offersService.deleteOffer(storeBId, ownerBId, offer1.id),
      (err) => err instanceof NotFoundException,
    );

    // 6. Pause Offer 1 -> emits offer.updated & removes from Display Data
    const paused = await offersService.updateOfferStatus(storeAId, ownerAId, offer1.id, {
      status: 'PAUSED',
    });
    assert.equal(paused.effective_status, 'PAUSED');

    const afterPauseDisplayA = await displaysService.getDisplayData(storeAId);
    assert.ok(!afterPauseDisplayA.offers.some((o) => o.id === offer1.id));

    // 7. Delete Offer 2 -> soft-deleted, emits offer.deleted & removed from Display Data
    const deleted = await offersService.deleteOffer(storeAId, ownerAId, offer2.id);
    assert.equal(deleted.deleted, true);

    await new Promise((r) => setTimeout(r, 200));
    assert.ok(eventsA.some((e) => e.event === 'offer.updated'));
    assert.ok(eventsA.some((e) => e.event === 'offer.deleted'));
    assert.equal(eventsB.length, 0);

    const afterDeleteDisplayA = await displaysService.getDisplayData(storeAId);
    assert.ok(!afterDeleteDisplayA.offers.some((o) => o.id === offer2.id));
  } finally {
    for (const s of socketList) {
      s.disconnect();
    }
    const storeIds = [storeAId, storeBId].filter(Boolean);
    if (storeIds.length > 0) {
      await prisma.offer.deleteMany({ where: { store_id: { in: storeIds } } });
      await prisma.deviceSyncLog.deleteMany({ where: { store_id: { in: storeIds } } });
      await prisma.pairingCode.deleteMany({ where: { store_id: { in: storeIds } } });
      await prisma.displayDevice.deleteMany({ where: { store_id: { in: storeIds } } });
      await prisma.notification.deleteMany({ where: { store_id: { in: storeIds } } });
      await prisma.auditLog.deleteMany({ where: { store_id: { in: storeIds } } });
      await prisma.user.deleteMany({ where: { store_id: { in: storeIds } } });
      await prisma.store.deleteMany({ where: { id: { in: storeIds } } });
    }
    await app.close();
    await prisma.$disconnect();
  }
});

test('BOGO & Combo Offers: product selection, quantities, savings math, cross-store isolation & Display Data API (PostgreSQL)', async (t) => {
  if (!process.env.DATABASE_URL || !process.env.DEVICE_TOKEN_SECRET) {
    t.skip('DATABASE_URL or DEVICE_TOKEN_SECRET not configured');
    return;
  }

  const prisma = new PrismaClient();
  await prisma.$connect();

  const app = await NestFactory.create(AppModule, { logger: false });
  app.setGlobalPrefix('api/v1');
  app.useGlobalPipes(
    new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
  );
  await app.listen(0);

  const offersService = app.get(OffersService);
  const displaysService = app.get(DisplaysService);

  const unique = `bogo_combo_${Date.now()}_${Math.floor(Math.random() * 10000)}`;
  let storeAId = null;
  let storeBId = null;

  try {
    const storeA = await prisma.store.create({
      data: { store_name: `Combo Store A ${unique}`, status: 'ACTIVE' },
    });
    const storeB = await prisma.store.create({
      data: { store_name: `Combo Store B ${unique}`, status: 'ACTIVE' },
    });
    storeAId = storeA.id;
    storeBId = storeB.id;

    const ownerA = await prisma.user.create({
      data: {
        store_id: storeAId,
        full_name: 'Owner Combo A',
        email: `combo_a_${unique}@example.com`,
        password_hash: 'hash',
        role: 'STORE_OWNER',
      },
    });
    const ownerB = await prisma.user.create({
      data: {
        store_id: storeBId,
        full_name: 'Owner Combo B',
        email: `combo_b_${unique}@example.com`,
        password_hash: 'hash',
        role: 'STORE_OWNER',
      },
    });

    const catA = await prisma.category.create({
      data: { store_id: storeAId, category_name: 'Grocery', sort_order: 1 },
    });
    const catB = await prisma.category.create({
      data: { store_id: storeBId, category_name: 'Other', sort_order: 1 },
    });

    const riceA = await prisma.product.create({
      data: {
        store_id: storeAId,
        category_id: catA.id,
        product_name: 'Ponni Rice 5 KG / பொன்னி அரிசி',
        unit: 'Pack',
        image_url: 'https://cdn.example.com/rice.jpg',
        is_active: true,
        display_enabled: true,
        current_price: {
          create: {
            selling_price: 400,
            updated_by: ownerA.id,
          },
        },
      },
    });

    const oilA = await prisma.product.create({
      data: {
        store_id: storeAId,
        category_id: catA.id,
        product_name: 'Gold Winner Oil 1L / எண்ணெய்',
        unit: 'L',
        image_url: 'https://cdn.example.com/oil.jpg',
        is_active: true,
        display_enabled: true,
        current_price: {
          create: {
            selling_price: 180,
            updated_by: ownerA.id,
          },
        },
      },
    });

    const sugarB = await prisma.product.create({
      data: {
        store_id: storeBId,
        category_id: catB.id,
        product_name: 'Store B Sugar 1 KG',
        unit: 'KG',
        is_active: true,
        display_enabled: true,
        current_price: {
          create: {
            selling_price: 55,
            updated_by: ownerB.id,
          },
        },
      },
    });

    const nowMs = Date.now();
    const startsAt = new Date(nowMs - 60_000).toISOString();
    const endsAt = new Date(nowMs + 3_600_000).toISOString();

    // 1. BOGO Offer with different free product (Buy 2 Rice @ 400 = 800, Get 1 Oil @ 180 Free -> Worth 980)
    const bogoOffer = await offersService.createOffer(storeAId, ownerA.id, {
      promotion_type: 'OFFER',
      offer_kind: 'BOGO',
      title: 'Buy 2 Get 1 Free Oil',
      offer_config: {
        main_product_id: riceA.id,
        buy_quantity: 2,
        free_quantity: 1,
        free_product_id: oilA.id,
      },
      starts_at: startsAt,
      ends_at: endsAt,
      display_duration_seconds: 300,
      repeat_after_seconds: 600,
      background_color: '#1D4ED8',
      status: 'ACTIVE',
    });

    assert.equal(bogoOffer.offer_kind, 'BOGO');
    assert.equal(bogoOffer.original_price, 980);
    assert.equal(bogoOffer.offer_price, 800);
    assert.equal(bogoOffer.background_color, '#1D4ED8');
    assert.equal(bogoOffer.offer_config?.buy_quantity, 2);
    assert.equal(bogoOffer.offer_config?.free_quantity, 1);
    assert.equal(bogoOffer.offer_config?.free_product_id, oilA.id);

    // 2. Reject BOGO referencing Store B product
    await assert.rejects(
      () =>
        offersService.createOffer(storeAId, ownerA.id, {
          promotion_type: 'OFFER',
          offer_kind: 'BOGO',
          title: 'Cross Store BOGO',
          offer_config: {
            main_product_id: riceA.id,
            buy_quantity: 1,
            free_quantity: 1,
            free_product_id: sugarB.id,
          },
          starts_at: startsAt,
          ends_at: endsAt,
        }),
      (err) => err instanceof UnprocessableEntityException,
    );

    // 3. Combo Offer: 2x Rice (800) + 1x Oil (180) = Combined 980, Combo Price 825 -> Savings 155
    const comboBannerUrl = 'https://cdn.example.com/combo-bundle.jpg';
    const comboOffer = await offersService.createOffer(storeAId, ownerA.id, {
      promotion_type: 'OFFER',
      offer_kind: 'COMBO',
      title: 'Family Kitchen Combo / குடும்ப காம்போ',
      image_url: comboBannerUrl,
      offer_config: {
        items: [
          { product_id: riceA.id, quantity: 2 },
          { product_id: oilA.id, quantity: 1 },
        ],
        combo_price: 825,
      },
      offer_price: 825,
      starts_at: startsAt,
      ends_at: endsAt,
      display_duration_seconds: 420,
      repeat_after_seconds: 300,
      background_color: '#FACC15',
      status: 'ACTIVE',
    });

    assert.equal(comboOffer.offer_kind, 'COMBO');
    assert.equal(comboOffer.image_url, comboBannerUrl);
    assert.equal(comboOffer.original_price, 980);
    assert.equal(comboOffer.offer_price, 825);
    assert.equal(comboOffer.offer_config?.savings_amount, 155);
    assert.equal(comboOffer.offer_config?.items.length, 2);
    assert.equal(comboOffer.background_color, '#FACC15');

    // Combo without uploaded image must stay image_url=null (never falls back to individual product image)
    const noImgCombo = await offersService.createOffer(storeAId, ownerA.id, {
      promotion_type: 'OFFER',
      offer_kind: 'COMBO',
      title: 'No Image Combo',
      offer_config: {
        items: [
          { product_id: riceA.id, quantity: 1 },
          { product_id: oilA.id, quantity: 1 },
        ],
      },
      offer_price: 520,
      starts_at: startsAt,
      ends_at: endsAt,
    });
    assert.equal(noImgCombo.image_url, null);

    // 4. Reject Combo with combo price >= combined original price or Store B product
    await assert.rejects(
      () =>
        offersService.createOffer(storeAId, ownerA.id, {
          promotion_type: 'OFFER',
          offer_kind: 'COMBO',
          title: 'Invalid High Combo Price',
          offer_config: {
            items: [
              { product_id: riceA.id, quantity: 1 },
              { product_id: oilA.id, quantity: 1 },
            ],
          },
          offer_price: 580,
          starts_at: startsAt,
          ends_at: endsAt,
        }),
      (err) => err instanceof UnprocessableEntityException,
    );

    // 5. Verify Display Data API includes BOGO & Combo configs for Store A only
    const displayA = await displaysService.getDisplayData(storeAId);
    const displayBogo = displayA.offers?.find((o) => o.id === bogoOffer.id);
    const displayCombo = displayA.offers?.find((o) => o.id === comboOffer.id);
    assert.equal(displayBogo?.offer_kind, 'BOGO');
    assert.equal(displayBogo?.offer_config?.free_quantity, 1);
    assert.equal(displayCombo?.offer_kind, 'COMBO');
    assert.equal(displayCombo?.offer_config?.savings_amount, 155);

    const displayB = await displaysService.getDisplayData(storeBId);
    assert.equal(displayB.offers?.length, 0);
  } finally {
    const storeIds = [storeAId, storeBId].filter(Boolean);
    if (storeIds.length > 0) {
      await prisma.offer.deleteMany({ where: { store_id: { in: storeIds } } });
      await prisma.priceHistory.deleteMany({ where: { store_id: { in: storeIds } } });
      await prisma.productPrice.deleteMany({
        where: { product: { store_id: { in: storeIds } } },
      });
      await prisma.product.deleteMany({ where: { store_id: { in: storeIds } } });
      await prisma.category.deleteMany({ where: { store_id: { in: storeIds } } });
      await prisma.notification.deleteMany({ where: { store_id: { in: storeIds } } });
      await prisma.auditLog.deleteMany({ where: { store_id: { in: storeIds } } });
      await prisma.user.deleteMany({ where: { store_id: { in: storeIds } } });
      await prisma.store.deleteMany({ where: { id: { in: storeIds } } });
    }
    await app.close();
    await prisma.$disconnect();
  }
});

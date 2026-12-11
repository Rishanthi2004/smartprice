import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { NestFactory } = require('@nestjs/core');
const { ValidationPipe } = require('@nestjs/common');
const { io } = require('socket.io-client');
const { PrismaClient } = require('@prisma/client');
const { AppModule } = require('../dist/app.module.js');
const { ApiExceptionFilter } = require('../dist/common/filters/http-exception.filter.js');
const { DisplaysService } = require('../dist/modules/displays/displays.service.js');
const { ProductsService } = require('../dist/modules/products/products.service.js');

function waitForEvent(socket, eventName, timeoutMs = 4000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`Timed out waiting for socket event "${eventName}"`));
    }, timeoutMs);
    socket.once(eventName, (payload) => {
      clearTimeout(timer);
      resolve(payload);
    });
  });
}

function waitForConnect(socket, timeoutMs = 4000) {
  return new Promise((resolve, reject) => {
    if (socket.connected) return resolve();
    const timer = setTimeout(() => reject(new Error('Socket connect timeout')), timeoutMs);
    socket.once('connect', () => {
      clearTimeout(timer);
      resolve();
    });
    socket.once('connect_error', (err) => {
      clearTimeout(timer);
      reject(err);
    });
  });
}

function waitForDisconnect(socket, timeoutMs = 4000) {
  return new Promise((resolve, reject) => {
    if (!socket.connected) return resolve();
    const timer = setTimeout(() => reject(new Error('Socket disconnect timeout')), timeoutMs);
    socket.once('disconnect', (reason) => {
      clearTimeout(timer);
      resolve(reason);
    });
  });
}

test('Phase 4 E2E: Display Data API, Socket.IO store rooms, real-time price updates, cross-store isolation & revocation', async (t) => {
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
  app.useGlobalFilters(new ApiExceptionFilter());
  await app.listen(0);

  const address = app.getHttpServer().address();
  const baseUrl = `http://127.0.0.1:${address.port}`;

  const displaysService = app.get(DisplaysService);
  const productsService = app.get(ProductsService);

  const uniqueSuffix = Date.now();
  let storeAId = null;
  let storeBId = null;
  const createdCodeIds = [];
  const socketsToClose = [];

  try {
    const storeA = await prisma.store.create({
      data: {
        store_name: `Realtime Store A ${uniqueSuffix}`,
        preferred_language: 'EN_TA',
        status: 'ACTIVE',
      },
    });
    storeAId = storeA.id;

    await prisma.displaySetting.create({
      data: {
        store_id: storeAId,
        layout_type: 'FULL_PRICE_LIST',
        language_mode: 'EN_TA',
        page_duration_seconds: 10,
        rows_per_page: 8,
        footer_text: 'Store A Footer / கடை A',
      },
    });

    const storeB = await prisma.store.create({
      data: {
        store_name: `Realtime Store B ${uniqueSuffix}`,
        preferred_language: 'EN_TA',
        status: 'ACTIVE',
      },
    });
    storeBId = storeB.id;

    const ownerA = await prisma.user.create({
      data: {
        store_id: storeAId,
        full_name: 'Owner RT A',
        email: `rt-a-${uniqueSuffix}@smartprice.local`,
        password_hash: 'test-hash',
        role: 'STORE_OWNER',
        status: 'ACTIVE',
      },
    });

    const catA = await prisma.category.create({
      data: {
        store_id: storeAId,
        category_name: 'Rice / அரிசி',
        sort_order: 1,
        is_active: true,
      },
    });

    const prodA = await productsService.createProduct(storeAId, ownerA.id, {
      product_name: 'Ponni Rice / பொன்னி அரிசி',
      category_id: catA.id,
      unit: '1 KG',
      selling_price: 60,
      offer_price: 55,
      display_enabled: true,
    });

    // Pair Device A to Store A and Device B to Store B
    const codeA = await displaysService.generateOwnerPairingCode(
      storeAId,
      ownerA.id,
      'Counter TV A',
    );
    createdCodeIds.push(codeA.id);
    const credsA = await displaysService.exchangePairingCode(codeA.code, '1.0.0');

    const codeB = await displaysService.generateOwnerPairingCode(
      storeBId,
      ownerA.id,
      'Counter TV B',
    );
    createdCodeIds.push(codeB.id);
    const credsB = await displaysService.exchangePairingCode(codeB.code, '1.0.0');

    // Create an additional hidden product to verify display_enabled filtering
    await productsService.createProduct(storeAId, ownerA.id, {
      product_name: 'Hidden Salt / மறைக்கப்பட்ட உப்பு',
      category_id: catA.id,
      unit: '1 KG',
      selling_price: 20,
      display_enabled: false,
    });

    // 0. Unpaired request is rejected (401)
    const unauthRes = await fetch(`${baseUrl}/api/v1/display/data`);
    assert.equal(unauthRes.status, 401);

    // 1. Fetch real dataset & settings over HTTP using Device A token
    const dataRes = await fetch(`${baseUrl}/api/v1/display/data`, {
      headers: { Authorization: `Bearer ${credsA.device_token}` },
    });
    assert.equal(dataRes.status, 200);
    const dataJson = await dataRes.json();
    assert.equal(dataJson.data.store.name, `Realtime Store A ${uniqueSuffix}`);
    assert.equal(dataJson.data.store.language_mode, 'EN_TA');
    assert.equal(dataJson.data.products.length, 1);
    assert.equal(dataJson.data.products[0].name, 'Ponni Rice / பொன்னி அரிசி');
    assert.equal(dataJson.data.products[0].name_en, 'Ponni Rice');
    assert.equal(dataJson.data.products[0].name_ta, 'பொன்னி அரிசி');
    assert.equal(dataJson.data.products[0].display_enabled, true);
    assert.equal(dataJson.data.products[0].category_name, 'Rice / அரிசி');
    assert.equal(dataJson.data.products[0].unit, '1 KG');
    assert.equal(dataJson.data.products[0].selling_price, 60);
    assert.equal(dataJson.data.products[0].offer_price, 55);

    const settingsRes = await fetch(`${baseUrl}/api/v1/display/settings`, {
      headers: { Authorization: `Bearer ${credsA.device_token}` },
    });
    assert.equal(settingsRes.status, 200);
    const settingsJson = await settingsRes.json();
    assert.equal(settingsJson.data.settings.rows_per_page, 8);

    // 2. Store B device gets ZERO Store A products
    const dataBRes = await fetch(`${baseUrl}/api/v1/display/data`, {
      headers: { Authorization: `Bearer ${credsB.device_token}` },
    });
    assert.equal(dataBRes.status, 200);
    const dataBJson = await dataBRes.json();
    assert.equal(dataBJson.data.products.length, 0);

    // 3. Connect Socket.IO clients: allowed Origin connects cleanly; disallowed Origin is rejected
    const blockedOriginSocket = io(`${baseUrl}/realtime`, {
      auth: { token: credsA.device_token },
      extraHeaders: { Origin: 'https://evil.example.com' },
      transports: ['websocket'],
      reconnection: false,
    });
    socketsToClose.push(blockedOriginSocket);
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Disallowed origin socket was not rejected')), 3000);
      blockedOriginSocket.once('connect_error', () => {
        clearTimeout(timer);
        resolve();
      });
      blockedOriginSocket.once('disconnect', () => {
        clearTimeout(timer);
        resolve();
      });
    });
    assert.equal(blockedOriginSocket.connected, false);

    // Also test HTTP polling handshake CORS header rejection for disallowed origin
    const blockedPollingRes = await fetch(
      `${baseUrl}/socket.io/?EIO=4&transport=polling`,
      { headers: { Origin: 'https://evil.example.com' } },
    );
    assert.equal(blockedPollingRes.headers.get('access-control-allow-origin'), null);

    const allowedPollingRes = await fetch(
      `${baseUrl}/socket.io/?EIO=4&transport=polling`,
      { headers: { Origin: 'http://localhost:5173' } },
    );
    assert.equal(
      allowedPollingRes.headers.get('access-control-allow-origin'),
      'http://localhost:5173',
    );

    const socketA = io(`${baseUrl}/realtime`, {
      auth: { token: credsA.device_token },
      extraHeaders: { Origin: 'http://localhost:5173' },
      reconnection: false,
    });
    const socketB = io(`${baseUrl}/realtime`, {
      auth: { token: credsB.device_token },
      reconnection: false,
    });
    socketsToClose.push(socketA, socketB);

    await Promise.all([waitForConnect(socketA), waitForConnect(socketB)]);

    let storeBReceivedStoreAEvent = false;
    socketB.on('product.price.updated', () => {
      storeBReceivedStoreAEvent = true;
    });

    // 4. Update product price in Store A -> Device A receives real-time update; Device B does not
    const priceEventPromise = waitForEvent(socketA, 'product.price.updated');
    await productsService.updateProductPrice(storeAId, ownerA.id, prodA.id, {
      selling_price: 68,
      offer_price: 62,
      confirm_change: true,
    });
    const priceEvent = await priceEventPromise;
    assert.equal(priceEvent.store_id, storeAId);

    await new Promise((r) => setTimeout(r, 150));
    assert.equal(storeBReceivedStoreAEvent, false);

    // Device A fetches updated dataset & reports sync-status
    const refreshedRes = await fetch(`${baseUrl}/api/v1/display/data`, {
      headers: { Authorization: `Bearer ${credsA.device_token}` },
    });
    const refreshedJson = await refreshedRes.json();
    assert.equal(refreshedJson.data.products[0].selling_price, 68);
    assert.equal(refreshedJson.data.products[0].offer_price, 62);

    const syncRes = await fetch(`${baseUrl}/api/v1/display/sync-status`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${credsA.device_token}`,
      },
      body: JSON.stringify({
        sync_version: refreshedJson.data.dataset_version,
        sync_status: 'SUCCESS',
      }),
    });
    assert.equal(syncRes.status, 200);
    const syncJson = await syncRes.json();
    assert.equal(syncJson.data.device_id, credsA.device_id);
    assert.ok(syncJson.data.last_sync_at);

    // Verify Device B was NOT updated by Device A's sync-status report
    const statusBRes = await fetch(`${baseUrl}/api/v1/display/status`, {
      headers: { Authorization: `Bearer ${credsB.device_token}` },
    });
    const statusBJson = await statusBRes.json();
    assert.equal(statusBJson.data.last_sync_at, null);

    // 5. Revoke Device A -> socket receives device.revoked, disconnects, HTTP & reconnect blocked
    const revokedEventPromise = waitForEvent(socketA, 'device.revoked');
    const disconnectPromise = waitForDisconnect(socketA);
    await displaysService.revokeDevice(storeAId, ownerA.id, credsA.device_id);
    await revokedEventPromise;
    await disconnectPromise;

    const blockedRes = await fetch(`${baseUrl}/api/v1/display/data`, {
      headers: { Authorization: `Bearer ${credsA.device_token}` },
    });
    assert.equal(blockedRes.status, 401);

    const reconnectSocket = io(`${baseUrl}/realtime`, {
      auth: { token: credsA.device_token },
      reconnection: false,
    });
    socketsToClose.push(reconnectSocket);
    await waitForDisconnect(reconnectSocket);
  } finally {
    for (const s of socketsToClose) {
      s.disconnect();
    }
    await app.close();

    if (createdCodeIds.length > 0) {
      await prisma.pairingCode.deleteMany({
        where: { id: { in: createdCodeIds } },
      });
    }
    if (storeAId) {
      await prisma.auditLog.deleteMany({ where: { store_id: storeAId } });
      await prisma.deviceSyncLog.deleteMany({ where: { store_id: storeAId } });
      await prisma.displayDevice.deleteMany({ where: { store_id: storeAId } });
      await prisma.priceHistory.deleteMany({ where: { store_id: storeAId } });
      await prisma.productPrice.deleteMany({
        where: { product: { store_id: storeAId } },
      });
      await prisma.product.deleteMany({ where: { store_id: storeAId } });
      await prisma.category.deleteMany({ where: { store_id: storeAId } });
      await prisma.displaySetting.deleteMany({ where: { store_id: storeAId } });
      await prisma.user.deleteMany({ where: { store_id: storeAId } });
      await prisma.store.deleteMany({ where: { id: storeAId } });
    }
    if (storeBId) {
      await prisma.auditLog.deleteMany({ where: { store_id: storeBId } });
      await prisma.deviceSyncLog.deleteMany({ where: { store_id: storeBId } });
      await prisma.displayDevice.deleteMany({ where: { store_id: storeBId } });
      await prisma.store.deleteMany({ where: { id: storeBId } });
    }
    await prisma.$disconnect();
  }
});

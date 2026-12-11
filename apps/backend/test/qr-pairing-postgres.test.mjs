import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { NestFactory } = require('@nestjs/core');
const { ValidationPipe } = require('@nestjs/common');
const { JwtService } = require('@nestjs/jwt');
const { PrismaClient } = require('@prisma/client');
const { AppModule } = require('../dist/app.module.js');
const { ApiExceptionFilter } = require('../dist/common/filters/http-exception.filter.js');

async function jsonFetch(url, options = {}) {
  const res = await fetch(url, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
  });
  const body = await res.json().catch(() => null);
  return { status: res.status, body };
}

test('QR Code Device Pairing: E2E flow, expiry, single-use replay protection, auth/cross-store isolation, revocation & manual fallback', async (t) => {
  if (
    !process.env.DATABASE_URL ||
    !process.env.DEVICE_TOKEN_SECRET ||
    !process.env.JWT_ACCESS_SECRET
  ) {
    t.skip('DATABASE_URL, DEVICE_TOKEN_SECRET, or JWT_ACCESS_SECRET not configured');
    return;
  }

  const prisma = new PrismaClient();
  await prisma.$connect();

  const app = await NestFactory.create(AppModule, { logger: false });
  app.setGlobalPrefix('api/v1');
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      transform: true,
      forbidNonWhitelisted: true,
    }),
  );
  app.useGlobalFilters(new ApiExceptionFilter());
  await app.listen(0, '127.0.0.1');
  const port = app.getHttpServer().address().port;
  const baseUrl = `http://127.0.0.1:${port}/api/v1`;

  const jwtService = new JwtService({});
  const unique = `${Date.now()}_${Math.floor(Math.random() * 10000)}`;
  let storeAId = null;
  let storeBId = null;
  let ownerAId = null;
  let ownerBId = null;
  let superAdminId = null;
  const createdPairingIds = [];

  try {
    const storeA = await prisma.store.create({
      data: {
        store_name: `QR Store A ${unique}`,
        preferred_language: 'EN_TA',
        status: 'ACTIVE',
      },
    });
    storeAId = storeA.id;

    const storeB = await prisma.store.create({
      data: {
        store_name: `QR Store B ${unique}`,
        preferred_language: 'EN_TA',
        status: 'ACTIVE',
      },
    });
    storeBId = storeB.id;

    const ownerA = await prisma.user.create({
      data: {
        store_id: storeAId,
        full_name: `QR Owner A ${unique}`,
        email: `qr.owner.a.${unique}@durozen.test`,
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
        full_name: `QR Owner B ${unique}`,
        email: `qr.owner.b.${unique}@durozen.test`,
        password_hash: 'hash_placeholder',
        role: 'STORE_OWNER',
        status: 'ACTIVE',
        password_reset_required: false,
      },
    });
    ownerBId = ownerB.id;

    const superAdmin = await prisma.user.create({
      data: {
        store_id: null,
        full_name: `QR Super Admin ${unique}`,
        email: `qr.super.${unique}@durozen.test`,
        password_hash: 'hash_placeholder',
        role: 'SUPER_ADMIN',
        status: 'ACTIVE',
        password_reset_required: false,
      },
    });
    superAdminId = superAdmin.id;

    const accessSecret = process.env.JWT_ACCESS_SECRET;
    const ownerAToken = await jwtService.signAsync(
      { sub: ownerA.id, email: ownerA.email, role: 'STORE_OWNER', store_id: storeAId, type: 'access' },
      { secret: accessSecret, expiresIn: '15m' },
    );
    const ownerBToken = await jwtService.signAsync(
      { sub: ownerB.id, email: ownerB.email, role: 'STORE_OWNER', store_id: storeBId, type: 'access' },
      { secret: accessSecret, expiresIn: '15m' },
    );
    const superAdminToken = await jwtService.signAsync(
      { sub: superAdmin.id, email: superAdmin.email, role: 'SUPER_ADMIN', store_id: null, type: 'access' },
      { secret: accessSecret, expiresIn: '15m' },
    );

    const catA = await prisma.category.create({
      data: { store_id: storeAId, category_name: 'Beverages / பானங்கள்', is_active: true },
    });
    const prodA = await prisma.product.create({
      data: {
        store_id: storeAId,
        category_id: catA.id,
        product_name: 'Filter Coffee / பில்டர் காபி',
        unit: '500 g',
        is_active: true,
        display_enabled: true,
      },
    });
    await prisma.productPrice.create({
      data: {
        product_id: prodA.id,
        selling_price: '280.00',
        offer_price: '250.00',
        updated_by: ownerAId,
      },
    });

    const catB = await prisma.category.create({
      data: { store_id: storeBId, category_name: 'Bakery / பேக்கரி', is_active: true },
    });
    const prodB = await prisma.product.create({
      data: {
        store_id: storeBId,
        category_id: catB.id,
        product_name: 'Store B Secret Bread',
        unit: '1 Pack',
        is_active: true,
        display_enabled: true,
      },
    });
    await prisma.productPrice.create({
      data: { product_id: prodB.id, selling_price: '60.00', updated_by: ownerBId },
    });

    // 1. TV generates QR code request
    const qrReq = await jsonFetch(`${baseUrl}/displays/qr/request`, {
      method: 'POST',
      body: JSON.stringify({
        device_label: 'TV Display (1920x1080)',
        screen_resolution: '1920x1080',
        app_version: '1.1.0',
      }),
    });
    assert.equal(qrReq.status, 201);
    const qrData = qrReq.body.data;
    createdPairingIds.push(qrData.pairing_id);
    assert.ok(qrData.qr_token.length >= 32);
    assert.equal(qrData.ttl_seconds, 120);
    assert.equal(qrData.status, 'PENDING');
    assert.ok(!qrData.qr_payload.includes('device_secret'));

    // Verify ONLY SHA-256 hash is stored in DB (not plaintext token)
    const dbRow = await prisma.pairingCode.findUnique({ where: { id: qrData.pairing_id } });
    const expectedHash = createHash('sha256').update(qrData.qr_token).digest('hex');
    assert.equal(dbRow.qr_token_hash, expectedHash);
    assert.equal(dbRow.device_label, 'TV Display (1920x1080)');

    // TV cannot exchange before Owner approval
    const earlyExchange = await jsonFetch(`${baseUrl}/displays/qr/exchange`, {
      method: 'POST',
      body: JSON.stringify({ qr_token: qrData.qr_token }),
    });
    assert.equal(earlyExchange.status, 400);
    assert.equal(earlyExchange.body.error_code, 'QR_PAIRING_NOT_CONFIRMED');

    // 8. Unauthorized callers & Super Admin rejected from owner QR endpoints
    const unauthValidate = await jsonFetch(`${baseUrl}/displays/qr/validate`, {
      method: 'POST',
      body: JSON.stringify({ qr_token: qrData.qr_payload }),
    });
    assert.equal(unauthValidate.status, 401);

    const superConfirm = await jsonFetch(`${baseUrl}/displays/qr/confirm`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${superAdminToken}` },
      body: JSON.stringify({ qr_token: qrData.qr_payload, device_name: 'Bad Admin Claim' }),
    });
    assert.equal(superConfirm.status, 403);

    // 2. Owner A scans / validates QR payload
    const validated = await jsonFetch(`${baseUrl}/displays/qr/validate`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${ownerAToken}` },
      body: JSON.stringify({ qr_token: qrData.qr_payload }),
    });
    assert.equal(validated.status, 200);
    assert.equal(validated.body.data.pairing_id, qrData.pairing_id);
    assert.equal(
      validated.body.data.detected_device.screen_resolution,
      '1920x1080',
    );
    assert.equal(validated.body.data.manual_code, qrData.manual_code);

    // 3. Owner A confirms QR pairing
    const confirmed = await jsonFetch(`${baseUrl}/displays/qr/confirm`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${ownerAToken}` },
      body: JSON.stringify({
        qr_token: qrData.qr_payload,
        device_name: 'Main Entrance QR TV',
      }),
    });
    assert.equal(confirmed.status, 200);
    assert.equal(confirmed.body.data.status, 'CONFIRMED');
    assert.equal(confirmed.body.data.device_name, 'Main Entrance QR TV');

    // 9. Store B Owner cannot validate or claim QR already claimed by Store A
    const crossValidate = await jsonFetch(`${baseUrl}/displays/qr/validate`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${ownerBToken}` },
      body: JSON.stringify({ qr_token: qrData.qr_payload }),
    });
    assert.equal(crossValidate.status, 409);
    assert.equal(crossValidate.body.error_code, 'QR_TOKEN_ALREADY_CLAIMED');

    const crossConfirm = await jsonFetch(`${baseUrl}/displays/qr/confirm`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${ownerBToken}` },
      body: JSON.stringify({ qr_token: qrData.qr_payload, device_name: 'Hijack TV' }),
    });
    assert.equal(crossConfirm.status, 409);

    // TV polls status -> CONFIRMED
    const statusPoll = await jsonFetch(`${baseUrl}/displays/qr/status`, {
      method: 'POST',
      body: JSON.stringify({ qr_token: qrData.qr_token }),
    });
    assert.equal(statusPoll.status, 200);
    assert.equal(statusPoll.body.data.status, 'CONFIRMED');
    assert.equal(statusPoll.body.data.device_name, 'Main Entrance QR TV');

    // 4. TV exchanges QR token for device credentials (without exposing device_secret)
    const exchange = await jsonFetch(`${baseUrl}/displays/qr/exchange`, {
      method: 'POST',
      body: JSON.stringify({ qr_token: qrData.qr_token, app_version: '1.1.0' }),
    });
    assert.equal(exchange.status, 200);
    const pairedCreds = exchange.body.data;
    assert.equal(pairedCreds.store_id, storeAId);
    assert.equal(pairedCreds.device_name, 'Main Entrance QR TV');
    assert.ok(pairedCreds.device_token);
    assert.equal(pairedCreds.device_secret, undefined);

    // 7. Reused QR token is rejected (atomic single-use)
    const replayExchange = await jsonFetch(`${baseUrl}/displays/qr/exchange`, {
      method: 'POST',
      body: JSON.stringify({ qr_token: qrData.qr_token }),
    });
    assert.equal(replayExchange.status, 409);
    assert.equal(replayExchange.body.error_code, 'QR_TOKEN_ALREADY_USED');

    const replayValidate = await jsonFetch(`${baseUrl}/displays/qr/validate`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${ownerAToken}` },
      body: JSON.stringify({ qr_token: qrData.qr_payload }),
    });
    assert.equal(replayValidate.status, 409);

    // 5. TV loads ONLY Store A products
    const displayData = await jsonFetch(`${baseUrl}/display/data`, {
      headers: { Authorization: `Bearer ${pairedCreds.device_token}` },
    });
    assert.equal(displayData.status, 200);
    const productNames = displayData.body.data.products.map((p) => p.name);
    assert.ok(productNames.includes('Filter Coffee / பில்டர் காபி'));
    assert.ok(!productNames.includes('Store B Secret Bread'));

    // 6. Expired QR token is rejected cleanly
    const expiredQrReq = await jsonFetch(`${baseUrl}/displays/qr/request`, {
      method: 'POST',
      body: JSON.stringify({}),
    });
    const expiredQr = expiredQrReq.body.data;
    createdPairingIds.push(expiredQr.pairing_id);
    await prisma.pairingCode.update({
      where: { id: expiredQr.pairing_id },
      data: { expires_at: new Date(Date.now() - 5000) },
    });

    const expiredValidate = await jsonFetch(`${baseUrl}/displays/qr/validate`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${ownerAToken}` },
      body: JSON.stringify({ qr_token: expiredQr.qr_token }),
    });
    assert.equal(expiredValidate.status, 400);
    assert.equal(expiredValidate.body.error_code, 'QR_TOKEN_EXPIRED');

    const expiredStatus = await jsonFetch(`${baseUrl}/displays/qr/status`, {
      method: 'POST',
      body: JSON.stringify({ qr_token: expiredQr.qr_token }),
    });
    assert.equal(expiredStatus.status, 200);
    assert.equal(expiredStatus.body.data.status, 'EXPIRED');

    // 10. Revoked device cannot reconnect / fetch display data
    const revokeRes = await jsonFetch(
      `${baseUrl}/displays/${pairedCreds.device_id}/revoke`,
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${ownerAToken}` },
        body: JSON.stringify({}),
      },
    );
    assert.equal(revokeRes.status, 200);

    const revokedData = await jsonFetch(`${baseUrl}/display/data`, {
      headers: { Authorization: `Bearer ${pairedCreds.device_token}` },
    });
    assert.equal(revokedData.status, 401);
    assert.equal(revokedData.body.error_code, 'DEVICE_REVOKED');

    // 11. Manual fallback pairing continues working seamlessly
    const manualReq = await jsonFetch(`${baseUrl}/displays/pairing-codes`, {
      method: 'POST',
      body: JSON.stringify({}),
    });
    assert.equal(manualReq.status, 201);
    createdPairingIds.push(manualReq.body.data.id);

    const manualConfirm = await jsonFetch(`${baseUrl}/displays/pair`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${ownerBToken}` },
      body: JSON.stringify({
        code: manualReq.body.data.code,
        device_name: 'Store B Manual Display',
      }),
    });
    assert.equal(manualConfirm.status, 200);

    const manualExchange = await jsonFetch(`${baseUrl}/displays/exchange`, {
      method: 'POST',
      body: JSON.stringify({ code: manualReq.body.data.code }),
    });
    assert.equal(manualExchange.status, 200);
    assert.equal(manualExchange.body.data.store_id, storeBId);
  } finally {
    await app.close();
    if (createdPairingIds.length > 0) {
      await prisma.pairingCode.deleteMany({ where: { id: { in: createdPairingIds } } });
    }
    for (const sid of [storeAId, storeBId].filter(Boolean)) {
      await prisma.notification.deleteMany({ where: { store_id: sid } });
      await prisma.auditLog.deleteMany({ where: { store_id: sid } });
      await prisma.deviceSyncLog.deleteMany({ where: { store_id: sid } });
      await prisma.displayDevice.deleteMany({ where: { store_id: sid } });
      await prisma.priceHistory.deleteMany({ where: { store_id: sid } });
      await prisma.productPrice.deleteMany({ where: { product: { store_id: sid } } });
      await prisma.product.deleteMany({ where: { store_id: sid } });
      await prisma.category.deleteMany({ where: { store_id: sid } });
    }
    const uids = [ownerAId, ownerBId, superAdminId].filter(Boolean);
    if (uids.length > 0) {
      await prisma.user.deleteMany({ where: { id: { in: uids } } });
    }
    const sids = [storeAId, storeBId].filter(Boolean);
    if (sids.length > 0) {
      await prisma.store.deleteMany({ where: { id: { in: sids } } });
    }
    await prisma.$disconnect();
  }
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { PrismaClient } = require('@prisma/client');
const { JwtService } = require('@nestjs/jwt');
const { DisplaysService } = require('../dist/modules/displays/displays.service.js');
const { DeviceAuthGuard } = require('../dist/common/guards/device-auth.guard.js');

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

test('DisplaysService & DeviceAuthGuard live PostgreSQL pairing, exchange, auth, revocation, and tenant isolation', async (t) => {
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
  const displaysService = new DisplaysService(
    prisma,
    jwtService,
    configService,
    realtimeStub,
  );
  const deviceAuthGuard = new DeviceAuthGuard(jwtService, configService, prisma);

  const uniqueSuffix = Date.now();
  let storeAId = null;
  let storeBId = null;
  const createdCodeIds = [];

  try {
    const storeA = await prisma.store.create({
      data: {
        store_name: `Display Store A ${uniqueSuffix}`,
        preferred_language: 'EN_TA',
        status: 'ACTIVE',
      },
    });
    storeAId = storeA.id;

    const storeB = await prisma.store.create({
      data: {
        store_name: `Display Store B ${uniqueSuffix}`,
        preferred_language: 'EN_TA',
        status: 'ACTIVE',
      },
    });
    storeBId = storeB.id;

    const ownerA = await prisma.user.create({
      data: {
        store_id: storeAId,
        full_name: 'Display Owner A',
        email: `disp-owner-a-${uniqueSuffix}@smartprice.local`,
        password_hash: 'test-hash',
        role: 'STORE_OWNER',
        status: 'ACTIVE',
      },
    });

    // 1. Generate public pairing code (PENDING) & confirm via Store Owner
    const publicCode = await displaysService.createPublicPairingCode();
    createdCodeIds.push(publicCode.id);
    assert.equal(publicCode.code.length, 6);
    assert.equal(publicCode.status, 'PENDING');

    // Unconfirmed code cannot be exchanged yet
    await assert.rejects(
      () => displaysService.exchangePairingCode(publicCode.code, '1.0.0'),
      (err) => err.status === 400,
    );

    const confirmed = await displaysService.confirmPairingCode(
      storeAId,
      ownerA.id,
      publicCode.code,
      'Billing Counter 43" TV',
    );
    assert.equal(confirmed.status, 'CONFIRMED');

    // 2. Exchange confirmed code for device credentials
    const exchanged = await displaysService.exchangePairingCode(
      publicCode.code,
      '1.0.0',
    );
    assert.equal(exchanged.store_id, storeAId);
    assert.equal(exchanged.device_name, 'Billing Counter 43" TV');
    assert.ok(exchanged.device_token);
    assert.equal('device_secret' in exchanged, false);
    assert.equal(exchanged.device_secret, undefined);

    // 3. Reject reused pairing code
    await assert.rejects(
      () => displaysService.exchangePairingCode(publicCode.code, '1.0.0'),
      (err) => err.status === 409,
    );

    // 4. Reject expired pairing code
    const expiredCodeRow = await prisma.pairingCode.create({
      data: {
        code: `EXP${String(uniqueSuffix).slice(-3)}`,
        store_id: storeAId,
        device_name: 'Expired TV',
        status: 'CONFIRMED',
        expires_at: new Date(Date.now() - 60_000),
      },
    });
    createdCodeIds.push(expiredCodeRow.id);

    await assert.rejects(
      () => displaysService.exchangePairingCode(expiredCodeRow.code, '1.0.0'),
      (err) => err.status === 400,
    );

    // 5. Verify store-scoped listing never exposes credential_hash
    const storeAList = await displaysService.listStoreDisplays(storeAId, {});
    assert.equal(storeAList.devices.length, 1);
    assert.equal(storeAList.devices[0].id, exchanged.device_id);
    assert.equal('credential_hash' in storeAList.devices[0], false);

    // 6. Verify DeviceAuthGuard accepts valid device token and updates heartbeat
    const validReq = {
      headers: { authorization: `Bearer ${exchanged.device_token}` },
    };
    const ctx = {
      switchToHttp: () => ({ getRequest: () => validReq }),
    };
    assert.equal(await deviceAuthGuard.canActivate(ctx), true);
    assert.equal(validReq.device.storeId, storeAId);
    assert.equal(validReq.device.deviceId, exchanged.device_id);

    const hb = await displaysService.recordHeartbeat(
      exchanged.device_id,
      storeAId,
      '1.0.1',
    );
    assert.equal(hb.status, 'ONLINE');

    // 7. Cross-store isolation: Store B cannot see or revoke Store A's device
    const storeBList = await displaysService.listStoreDisplays(storeBId, {});
    assert.equal(storeBList.devices.length, 0);
    await assert.rejects(
      () => displaysService.revokeDevice(storeBId, ownerA.id, exchanged.device_id),
      (err) => err.status === 404,
    );

    // 8. Revoke device & verify DeviceAuthGuard rejects subsequent access
    const revoked = await displaysService.revokeDevice(
      storeAId,
      ownerA.id,
      exchanged.device_id,
    );
    assert.equal(revoked.status, 'REVOKED');
    assert.ok(emittedEvents.some((e) => e.payload.event === 'device.revoked'));

    await assert.rejects(
      () => deviceAuthGuard.canActivate(ctx),
      (err) => err.status === 401 && err.getResponse().error_code === 'DEVICE_REVOKED',
    );

    // 8b. Cross-store delete rejected & owner delete removes device + sync logs cleanly
    await assert.rejects(
      () => displaysService.deleteDevice(storeBId, ownerA.id, exchanged.device_id),
      (err) => err.status === 404,
    );
    await prisma.deviceSyncLog.create({
      data: {
        store_id: storeAId,
        device_id: exchanged.device_id,
        sync_version: 1,
        sync_status: 'SUCCESS',
      },
    });
    const deleted = await displaysService.deleteDevice(
      storeAId,
      ownerA.id,
      exchanged.device_id,
    );
    assert.equal(deleted.deleted, true);
    const listAfterDelete = await displaysService.listStoreDisplays(storeAId, {});
    assert.equal(listAfterDelete.devices.length, 0);

    // 9. Owner-generated code flow
    const ownerGen = await displaysService.generateOwnerPairingCode(
      storeAId,
      ownerA.id,
      'Aisle 2 TV',
    );
    createdCodeIds.push(ownerGen.id);
    assert.equal(ownerGen.status, 'CONFIRMED');
  } finally {
    if (createdCodeIds.length > 0) {
      await prisma.pairingCode.deleteMany({
        where: { id: { in: createdCodeIds } },
      });
    }
    if (storeAId) {
      await prisma.auditLog.deleteMany({ where: { store_id: storeAId } });
      await prisma.deviceSyncLog.deleteMany({ where: { store_id: storeAId } });
      await prisma.displayDevice.deleteMany({ where: { store_id: storeAId } });
      await prisma.user.deleteMany({ where: { store_id: storeAId } });
      await prisma.store.deleteMany({ where: { id: storeAId } });
    }
    if (storeBId) {
      await prisma.store.deleteMany({ where: { id: storeBId } });
    }
    await prisma.$disconnect();
  }
});

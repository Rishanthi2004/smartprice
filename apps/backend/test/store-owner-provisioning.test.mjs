import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { randomUUID } from 'node:crypto';

const require = createRequire(import.meta.url);
const bcrypt = require('bcryptjs');
const { JwtService } = require('@nestjs/jwt');
const { Reflector } = require('@nestjs/core');
const { SuperAdminService } = require('../dist/modules/super-admin/super-admin.service.js');
const { AuthService } = require('../dist/modules/auth/auth.service.js');
const { DashboardService } = require('../dist/modules/dashboard/dashboard.service.js');
const { StoresService } = require('../dist/modules/stores/stores.service.js');
const { JwtAuthGuard, RolesGuard } = require('../dist/common/guards/owner-auth.guard.js');
const { ROLES_KEY } = require('../dist/common/decorators/current-user.decorator.js');

function createMockConfigService() {
  const values = {
    JWT_ACCESS_SECRET: 'test-access-secret-minimum-32-chars-long',
    JWT_REFRESH_SECRET: 'test-refresh-secret-minimum-32-chars-long',
    JWT_ACCESS_EXPIRES_IN: '15m',
    JWT_REFRESH_EXPIRES_IN: '7d',
  };
  return {
    get: (k) => values[k],
    getOrThrow: (k) => values[k],
  };
}

function createStoreDbDouble() {
  const stores = [];
  const displaySettings = [];
  const users = [];
  const products = [];
  const categories = [];
  const devices = [];
  const priceHistory = [];
  const refreshTokens = [];
  const auditLogs = [];
  const platformSettings = [
    {
      id: randomUUID(),
      key: 'default',
      platform_name: 'DUROZEN SMARTPRICE',
      support_email: 'support@durozen.in',
      default_language: 'EN_TA',
      default_timezone: 'Asia/Kolkata',
      default_page_duration_seconds: 12,
      default_rows_per_page: 10,
      updated_at: new Date(),
    },
  ];

  const api = {
    platformSetting: {
      findUnique: async ({ where }) =>
        platformSettings.find((p) => p.key === where.key) ?? null,
    },
    store: {
      create: async ({ data }) => {
        const now = new Date();
        const row = {
          id: randomUUID(),
          logo_url: null,
          address: null,
          timezone: 'Asia/Kolkata',
          preferred_language: 'EN_TA',
          status: 'ACTIVE',
          dataset_version: 1,
          created_at: now,
          updated_at: now,
          ...data,
        };
        stores.push(row);
        return row;
      },
      findUnique: async ({ where, include }) => {
        const row = stores.find((s) => s.id === where.id);
        if (!row) return null;
        const result = { ...row };
        if (include?.users) {
          result.users = users.filter(
            (u) => u.store_id === row.id && u.role === 'STORE_OWNER',
          );
        }
        if (include?.display_settings) {
          result.display_settings =
            displaySettings.find((d) => d.store_id === row.id) ?? null;
        }
        if (include?._count) {
          result._count = {
            users: users.filter((u) => u.store_id === row.id && u.role === 'STORE_OWNER')
              .length,
            products: products.filter((p) => p.store_id === row.id && !p.deleted_at)
              .length,
            display_devices: devices.filter(
              (d) => d.store_id === row.id && d.status !== 'REVOKED',
            ).length,
          };
        }
        return result;
      },
      findMany: async () =>
        stores.map((row) => ({
          ...row,
          users: users.filter((u) => u.store_id === row.id && u.role === 'STORE_OWNER'),
          _count: {
            users: users.filter((u) => u.store_id === row.id && u.role === 'STORE_OWNER')
              .length,
            products: products.filter((p) => p.store_id === row.id && !p.deleted_at)
              .length,
            display_devices: devices.filter(
              (d) => d.store_id === row.id && d.status !== 'REVOKED',
            ).length,
          },
        })),
      update: async ({ where, data }) => {
        const idx = stores.findIndex((s) => s.id === where.id);
        stores[idx] = { ...stores[idx], ...data, updated_at: new Date() };
        return stores[idx];
      },
    },
    displaySetting: {
      create: async ({ data }) => {
        const row = { id: randomUUID(), footer_text: null, updated_at: new Date(), ...data };
        displaySettings.push(row);
        return row;
      },
      findUnique: async ({ where }) =>
        displaySettings.find((d) => d.store_id === where.store_id) ?? null,
    },
    user: {
      create: async ({ data }) => {
        const now = new Date();
        const row = {
          id: randomUUID(),
          phone: null,
          last_login_at: null,
          password_reset_required: false,
          password_reset_at: null,
          created_at: now,
          updated_at: now,
          ...data,
        };
        users.push(row);
        return {
          ...row,
          store: row.store_id ? stores.find((s) => s.id === row.store_id) ?? null : null,
        };
      },
      findFirst: async ({ where }) => {
        const emailTarget = where?.email?.equals?.toLowerCase();
        const found = users.find((u) => {
          if (emailTarget && u.email?.toLowerCase() !== emailTarget) return false;
          if (where?.phone && u.phone !== where.phone) return false;
          if (where?.id) {
            if (typeof where.id === 'string' && u.id !== where.id) return false;
            if (typeof where.id === 'object' && where.id.not && u.id === where.id.not) {
              return false;
            }
          }
          if (where?.role && u.role !== where.role) return false;
          return true;
        });
        if (!found) return null;
        return {
          ...found,
          store: found.store_id ? stores.find((s) => s.id === found.store_id) ?? null : null,
        };
      },
      findUnique: async ({ where }) => {
        const found = users.find(
          (u) =>
            (where.id && u.id === where.id) ||
            (where.email && u.email === where.email) ||
            (where.phone && u.phone === where.phone),
        );
        if (!found) return null;
        return {
          ...found,
          store: found.store_id ? stores.find((s) => s.id === found.store_id) ?? null : null,
        };
      },
      findMany: async ({ where }) =>
        users
          .filter(
            (u) =>
              (!where?.store_id || u.store_id === where.store_id) &&
              (!where?.role || u.role === where.role),
          )
          .map((u) => ({
            ...u,
            store: u.store_id ? stores.find((s) => s.id === u.store_id) ?? null : null,
          })),
      update: async ({ where, data }) => {
        const idx = users.findIndex((u) => u.id === where.id);
        users[idx] = { ...users[idx], ...data };
        const updated = users[idx];
        return {
          ...updated,
          store: updated.store_id
            ? stores.find((s) => s.id === updated.store_id) ?? null
            : null,
        };
      },
    },
    product: {
      count: async ({ where }) =>
        products.filter((p) => p.store_id === where.store_id && !p.deleted_at && p.is_active)
          .length,
    },
    category: {
      count: async ({ where }) =>
        categories.filter((c) => c.store_id === where.store_id && c.is_active).length,
    },
    displayDevice: {
      count: async ({ where }) =>
        devices.filter(
          (d) =>
            d.store_id === where.store_id &&
            (typeof where.status === 'string'
              ? d.status === where.status
              : d.status !== where.status?.not),
        ).length,
      findMany: async ({ where }) =>
        devices.filter(
          (d) =>
            d.store_id === where.store_id &&
            (!where.status
              ? true
              : typeof where.status === 'string'
                ? d.status === where.status
                : d.status !== where.status?.not),
        ),
    },
    deviceSyncLog: {
      findMany: async () => [],
    },
    priceHistory: {
      findMany: async ({ where }) =>
        priceHistory.filter((h) => h.store_id === where.store_id),
    },
    refreshToken: {
      create: async ({ data }) => {
        const row = { id: randomUUID(), revoked_at: null, ...data };
        refreshTokens.push(row);
        return row;
      },
      findUnique: async ({ where }) => {
        const row = refreshTokens.find((t) => t.token_hash === where.token_hash);
        if (!row) return null;
        const u = users.find((x) => x.id === row.user_id);
        return {
          ...row,
          user: {
            ...u,
            store: u?.store_id ? stores.find((s) => s.id === u.store_id) ?? null : null,
          },
        };
      },
      update: async ({ where, data }) => {
        const idx = refreshTokens.findIndex((t) => t.id === where.id);
        refreshTokens[idx] = { ...refreshTokens[idx], ...data };
        return refreshTokens[idx];
      },
      updateMany: async ({ where, data }) => {
        for (let i = 0; i < refreshTokens.length; i++) {
          const t = refreshTokens[i];
          const matchUser =
            !where.user_id ||
            (typeof where.user_id === 'string'
              ? t.user_id === where.user_id
              : where.user_id.in.includes(t.user_id));
          const matchHash = !where.token_hash || t.token_hash === where.token_hash;
          if (matchUser && matchHash && t.revoked_at === null) {
            refreshTokens[i] = { ...t, ...data };
          }
        }
        return { count: 1 };
      },
    },
    auditLog: {
      create: async ({ data }) => {
        auditLogs.push({ id: randomUUID(), created_at: new Date(), ...data });
        return data;
      },
    },
    $transaction: async (fn) => fn(api),
    _users: users,
    _stores: stores,
    _products: products,
    _auditLogs: auditLogs,
  };

  return api;
}

test('Super Admin store + owner provisioning, first-login password change, status lifecycle, and cross-store isolation', async () => {
  const prisma = createStoreDbDouble();
  const jwtService = new JwtService({});
  const configService = createMockConfigService();
  const reflector = new Reflector();
  const realtimeStub = { emitStoreEvent: () => {} };

  const superAdmin = await prisma.user.create({
    data: {
      store_id: null,
      full_name: 'Durozen Super Admin',
      email: 'superadmin@durozen.com',
      password_hash: await bcrypt.hash('SuperPass123!', 10),
      role: 'SUPER_ADMIN',
      status: 'ACTIVE',
      password_reset_required: false,
    },
  });

  const superAdminService = new SuperAdminService(prisma, realtimeStub);
  const authService = new AuthService(prisma, jwtService, configService);
  const dashboardService = new DashboardService(prisma);
  const storesService = new StoresService(prisma, realtimeStub);
  const jwtGuard = new JwtAuthGuard(jwtService, configService, prisma, reflector);
  const rolesGuard = new RolesGuard(reflector);

  // 1. Create Store A + Owner A in transaction
  const createdA = await superAdminService.createStore(superAdmin.id, {
    store_name: 'Kaveri Super Market / காவேரி சூப்பர் மார்க்கெட்',
    address: '12 Main Road, Madurai',
    preferred_language: 'EN_TA',
    owner_name: 'Karthik Raja',
    owner_email: 'karthik@kaveri.local',
    owner_phone: '+919876543210',
    temporary_password: 'TempStorePass1',
  });

  assert.equal(createdA.store.store_name, 'Kaveri Super Market / காவேரி சூப்பர் மார்க்கெட்');
  assert.equal(createdA.store.preferred_language, 'EN_TA');
  assert.equal(createdA.owner.email, 'karthik@kaveri.local');
  assert.equal(createdA.owner.store_id, createdA.store.id);
  assert.equal(createdA.owner.password_reset_required, true);
  assert.equal('password_hash' in createdA.owner, false);

  const storedOwnerA = prisma._users.find((u) => u.email === 'karthik@kaveri.local');
  assert.notEqual(storedOwnerA.password_hash, 'TempStorePass1');
  assert.equal(await bcrypt.compare('TempStorePass1', storedOwnerA.password_hash), true);
  assert.ok(prisma._auditLogs.some((l) => l.action === 'STORE_CREATED'));
  assert.ok(prisma._auditLogs.some((l) => l.action === 'STORE_OWNER_CREATED'));

  // 2. Duplicate owner email rejected
  await assert.rejects(
    () =>
      superAdminService.createStore(superAdmin.id, {
        store_name: 'Duplicate Email Store',
        owner_name: 'Other Person',
        owner_email: 'KARTHIK@kaveri.local',
        temporary_password: 'TempStorePass2',
      }),
    (err) => err.status === 409,
  );

  // 3. Create Store B + Owner B for cross-store isolation test
  const createdB = await superAdminService.createStore(superAdmin.id, {
    store_name: 'Meenakshi Mart / மீனாட்சி மார்ட்',
    preferred_language: 'EN_TA',
    owner_name: 'Selvi',
    owner_email: 'selvi@meenakshi.local',
    temporary_password: 'TempStorePass9',
  });

  // Seed products only in Store B
  prisma._products.push({
    id: randomUUID(),
    store_id: createdB.store.id,
    is_active: true,
    deleted_at: null,
  });

  // 4. View Store & Edit Store
  const detailA = await superAdminService.getStoreById(createdA.store.id);
  assert.equal(detailA.owners.length, 1);
  assert.equal(detailA.owners[0].email, 'karthik@kaveri.local');
  assert.equal(detailA.display_settings?.language_mode, 'EN_TA');

  const editedA = await superAdminService.updateStore(superAdmin.id, createdA.store.id, {
    store_name: 'Kaveri Departmental Store / காவேரி டிபார்ட்மென்டல் ஸ்டோர்',
    address: '14 Main Road, Madurai',
    preferred_language: 'EN_TA',
  });
  assert.equal(
    editedA.store_name,
    'Kaveri Departmental Store / காவேரி டிபார்ட்மென்டல் ஸ்டோர்',
  );

  // 5. Owner A logs in -> forced password change -> accesses only Store A dashboard
  const loginA = await authService.login('karthik@kaveri.local', 'TempStorePass1');
  assert.equal(loginA.session.user.password_reset_required, true);

  const changedA = await authService.changePassword(
    loginA.session.user.id,
    'TempStorePass1',
    'PermanentPass2026',
  );
  assert.equal(changedA.session.user.password_reset_required, false);

  const ownerDashboardA = await dashboardService.getSummary(changedA.session.user.store_id);
  assert.equal(ownerDashboardA.total_products, 0);
  const ownerDashboardB = await dashboardService.getSummary(createdB.store.id);
  assert.equal(ownerDashboardB.total_products, 1);

  const ownerStoreProfileA = await storesService.getStoreProfile(
    changedA.session.user.store_id,
  );
  assert.equal(ownerStoreProfileA.id, createdA.store.id);
  assert.notEqual(ownerStoreProfileA.id, createdB.store.id);

  // 6. Owner A blocked from /super-admin endpoints
  const ownerReq = { headers: { authorization: `Bearer ${changedA.session.access_token}` } };
  const handler = () => {};
  const cls = class {};
  Reflect.defineMetadata(ROLES_KEY, ['SUPER_ADMIN'], handler);
  const ctx = {
    switchToHttp: () => ({ getRequest: () => ownerReq }),
    getHandler: () => handler,
    getClass: () => cls,
  };
  assert.equal(await jwtGuard.canActivate(ctx), true);
  assert.throws(() => rolesGuard.canActivate(ctx), (err) => err.status === 403);

  // 7. Suspend Store A blocks Owner A login and logs audit record; Activate restores
  await superAdminService.updateStoreStatus(superAdmin.id, createdA.store.id, 'SUSPENDED');
  assert.ok(prisma._auditLogs.some((l) => l.action === 'STORE_STATUS_SUSPENDED'));
  await assert.rejects(
    () => authService.login('karthik@kaveri.local', 'PermanentPass2026'),
    (err) => err.status === 403,
  );

  await superAdminService.updateStoreStatus(superAdmin.id, createdA.store.id, 'ACTIVE');
  assert.ok(prisma._auditLogs.some((l) => l.action === 'STORE_STATUS_ACTIVE'));
  const reloginA = await authService.login('karthik@kaveri.local', 'PermanentPass2026');
  assert.equal(reloginA.session.user.store_id, createdA.store.id);

  // 8. Combined listStores includes owners, edit owner details, and owner status toggle
  const listed = await superAdminService.listStores();
  const storeAInList = listed.find((s) => s.id === createdA.store.id);
  assert.equal(storeAInList.owners.length, 1);
  assert.equal(storeAInList.owners[0].email, 'karthik@kaveri.local');

  const editedOwnerA = await superAdminService.updateOwner(
    superAdmin.id,
    createdA.owner.id,
    {
      full_name: 'Karthik Raja M',
      email: 'karthik.m@kaveri.local',
      phone: '+919876543211',
      store_id: createdA.store.id,
    },
  );
  assert.equal(editedOwnerA.full_name, 'Karthik Raja M');
  assert.equal(editedOwnerA.email, 'karthik.m@kaveri.local');
  assert.ok(prisma._auditLogs.some((l) => l.action === 'STORE_OWNER_UPDATED'));

  const disabledOwner = await superAdminService.updateOwnerStatus(
    superAdmin.id,
    createdA.owner.id,
    'DISABLED',
  );
  assert.equal(disabledOwner.status, 'DISABLED');
  await assert.rejects(
    () => authService.login('karthik.m@kaveri.local', 'PermanentPass2026'),
    (err) => err.status === 401,
  );

  const reactivatedOwner = await superAdminService.updateOwnerStatus(
    superAdmin.id,
    createdA.owner.id,
    'ACTIVE',
  );
  assert.equal(reactivatedOwner.status, 'ACTIVE');

  // 9. Super Admin resets Store Owner password -> forces password change on login -> allows normal dashboard afterwards
  const activeSessionBeforeReset = await authService.login(
    'karthik.m@kaveri.local',
    'PermanentPass2026',
  );

  // Weak temporary passwords rejected
  await assert.rejects(
    () =>
      superAdminService.resetOwnerPassword(
        superAdmin.id,
        createdA.owner.id,
        'onlyletters',
      ),
    (err) => err.status === 400,
  );
  await assert.rejects(
    () => superAdminService.resetOwnerPassword(superAdmin.id, createdA.owner.id, 'short1'),
    (err) => err.status === 400,
  );

  // Cannot reset a Super Admin account via owner password reset
  await assert.rejects(
    () => superAdminService.resetOwnerPassword(superAdmin.id, superAdmin.id, 'TempPass999'),
    (err) => err.status === 404,
  );

  // Valid temporary password reset
  await superAdminService.resetOwnerPassword(
    superAdmin.id,
    createdA.owner.id,
    'TempReset2026',
  );
  assert.ok(prisma._auditLogs.some((l) => l.action === 'STORE_OWNER_PASSWORD_RESET'));

  const updatedOwnerRow = prisma._users.find((u) => u.id === createdA.owner.id);
  assert.equal(updatedOwnerRow.password_reset_required, true);
  assert.notEqual(updatedOwnerRow.password_hash, 'TempReset2026');
  assert.ok(updatedOwnerRow.password_hash.startsWith('$2'));

  // Previous refresh token is revoked and old permanent password no longer logs in
  await assert.rejects(
    () => authService.refresh(activeSessionBeforeReset.refreshToken),
    (err) => err.status === 401,
  );
  await assert.rejects(
    () => authService.login('karthik.m@kaveri.local', 'PermanentPass2026'),
    (err) => err.status === 401,
  );

  // Logging in with temporary password succeeds with password_reset_required = true
  const tempLogin = await authService.login('karthik.m@kaveri.local', 'TempReset2026');
  assert.equal(tempLogin.session.user.password_reset_required, true);

  // Normal Owner APIs are blocked by JwtAuthGuard until temporary password is changed
  const ownerDashboardBlockedCtx = {
    switchToHttp: () => ({
      getRequest: () => ({
        headers: { authorization: `Bearer ${tempLogin.session.access_token}` },
      }),
    }),
    getHandler: () => () => {},
    getClass: () => class {},
  };
  await assert.rejects(
    () => jwtGuard.canActivate(ownerDashboardBlockedCtx),
    (err) => err.status === 403 && err.getResponse().error_code === 'PASSWORD_CHANGE_REQUIRED',
  );

  // Owner creates a new permanent password
  const afterOwnerResetChange = await authService.changePassword(
    tempLogin.session.user.id,
    'TempReset2026',
    'FreshOwnerPass2026',
  );
  assert.equal(afterOwnerResetChange.session.user.password_reset_required, false);

  // Owner can now pass JwtAuthGuard and access store dashboard normally
  const ownerDashboardAllowedCtx = {
    switchToHttp: () => ({
      getRequest: () => ({
        headers: { authorization: `Bearer ${afterOwnerResetChange.session.access_token}` },
      }),
    }),
    getHandler: () => () => {},
    getClass: () => class {},
  };
  assert.equal(await jwtGuard.canActivate(ownerDashboardAllowedCtx), true);

  // Temporary password no longer works after owner changes it
  await assert.rejects(
    () => authService.login('karthik.m@kaveri.local', 'TempReset2026'),
    (err) => err.status === 401,
  );
  const normalLoginAfterChange = await authService.login(
    'karthik.m@kaveri.local',
    'FreshOwnerPass2026',
  );
  assert.equal(normalLoginAfterChange.session.user.password_reset_required, false);
});

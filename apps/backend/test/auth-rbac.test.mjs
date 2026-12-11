import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { randomUUID } from 'node:crypto';

const require = createRequire(import.meta.url);
const bcrypt = require('bcryptjs');
const { JwtService } = require('@nestjs/jwt');
const { Reflector } = require('@nestjs/core');
const { AuthService } = require('../dist/modules/auth/auth.service.js');
const { JwtAuthGuard, RolesGuard } = require('../dist/common/guards/owner-auth.guard.js');
const {
  ALLOW_PASSWORD_RESET_PENDING_KEY,
  ROLES_KEY,
} = require('../dist/common/decorators/current-user.decorator.js');

function createMockConfigService() {
  const values = {
    JWT_ACCESS_SECRET: 'test-access-secret-minimum-32-chars-long',
    JWT_REFRESH_SECRET: 'test-refresh-secret-minimum-32-chars-long',
    JWT_ACCESS_EXPIRES_IN: '15m',
    JWT_REFRESH_EXPIRES_IN: '7d',
  };
  return {
    get: (k) => values[k],
    getOrThrow: (k) => {
      if (!values[k]) throw new Error(`Missing config ${k}`);
      return values[k];
    },
  };
}

function createInMemoryPrisma({ store, superAdmin, storeOwner }) {
  const users = [superAdmin, storeOwner];
  const stores = [store];
  const refreshTokens = [];
  const auditLogs = [];

  const api = {
    user: {
      findFirst: async ({ where }) => {
        const emailTarget = where?.email?.equals?.toLowerCase();
        const found = users.find((u) => u.email?.toLowerCase() === emailTarget);
        if (!found) return null;
        return {
          ...found,
          store: found.store_id ? stores.find((s) => s.id === found.store_id) ?? null : null,
        };
      },
      findUnique: async ({ where }) => {
        const found = users.find((u) => u.id === where.id);
        if (!found) return null;
        return {
          ...found,
          store: found.store_id ? stores.find((s) => s.id === found.store_id) ?? null : null,
        };
      },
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
        let count = 0;
        for (let i = 0; i < refreshTokens.length; i++) {
          const t = refreshTokens[i];
          const matchHash = !where.token_hash || t.token_hash === where.token_hash;
          const matchUser = !where.user_id || t.user_id === where.user_id;
          const matchRevoked = where.revoked_at === undefined || t.revoked_at === where.revoked_at;
          if (matchHash && matchUser && matchRevoked) {
            refreshTokens[i] = { ...t, ...data };
            count++;
          }
        }
        return { count };
      },
    },
    auditLog: {
      create: async ({ data }) => {
        auditLogs.push(data);
        return data;
      },
    },
    $transaction: async (fn) => fn(api),
    _refreshTokens: refreshTokens,
    _auditLogs: auditLogs,
    _users: users,
  };

  return api;
}

function makeExecutionContext({ headers = {}, handlerMeta = {}, user = undefined }) {
  const req = { headers, user };
  const handler = () => {};
  const cls = class {};
  if (handlerMeta.roles) Reflect.defineMetadata(ROLES_KEY, handlerMeta.roles, handler);
  if (handlerMeta.allowPendingReset) {
    Reflect.defineMetadata(ALLOW_PASSWORD_RESET_PENDING_KEY, true, handler);
  }
  return {
    switchToHttp: () => ({ getRequest: () => req }),
    getHandler: () => handler,
    getClass: () => cls,
    req,
  };
}

test('Auth, RBAC, refresh revocation, and first-login password change flows', async () => {
  const storeId = randomUUID();
  const store = {
    id: storeId,
    store_name: 'Test Store / சோதனை கடை',
    logo_url: null,
    preferred_language: 'EN_TA',
    timezone: 'Asia/Kolkata',
    status: 'ACTIVE',
  };

  const superAdmin = {
    id: randomUUID(),
    store_id: null,
    full_name: 'Platform Admin',
    email: 'superadmin@test.local',
    password_hash: await bcrypt.hash('AdminPass123!', 10),
    role: 'SUPER_ADMIN',
    status: 'ACTIVE',
    password_reset_required: false,
    last_login_at: null,
  };

  const storeOwner = {
    id: randomUUID(),
    store_id: storeId,
    full_name: 'Owner One',
    email: 'owner@test.local',
    password_hash: await bcrypt.hash('TempPass123!', 10),
    role: 'STORE_OWNER',
    status: 'ACTIVE',
    password_reset_required: true,
    last_login_at: null,
  };

  const prisma = createInMemoryPrisma({ store, superAdmin, storeOwner });
  const jwtService = new JwtService({});
  const configService = createMockConfigService();
  const reflector = new Reflector();

  const authService = new AuthService(prisma, jwtService, configService);
  const jwtGuard = new JwtAuthGuard(jwtService, configService, prisma, reflector);
  const rolesGuard = new RolesGuard(reflector);

  // 1. Super Admin valid login
  const adminLogin = await authService.login('superadmin@test.local', 'AdminPass123!');
  assert.equal(adminLogin.session.user.role, 'SUPER_ADMIN');
  assert.equal(adminLogin.session.user.store_id, null);
  assert.equal('password_hash' in adminLogin.session.user, false);

  // 2. Store Owner valid login (with password_reset_required = true)
  const ownerLogin = await authService.login('owner@test.local', 'TempPass123!');
  assert.equal(ownerLogin.session.user.role, 'STORE_OWNER');
  assert.equal(ownerLogin.session.user.store_id, storeId);
  assert.equal(ownerLogin.session.user.password_reset_required, true);

  // 3. Invalid credentials rejection
  await assert.rejects(
    () => authService.login('owner@test.local', 'WrongPassword'),
    (err) => err.status === 401,
  );

  // 4. First-login password change enforcement in JwtAuthGuard
  const blockedCtx = makeExecutionContext({
    headers: { authorization: `Bearer ${ownerLogin.session.access_token}` },
  });
  await assert.rejects(
    () => jwtGuard.canActivate(blockedCtx),
    (err) => err.status === 403 && err.getResponse().error_code === 'PASSWORD_CHANGE_REQUIRED',
  );

  // Allowed on @AllowPasswordResetPending() endpoint
  const allowedChangeCtx = makeExecutionContext({
    headers: { authorization: `Bearer ${ownerLogin.session.access_token}` },
    handlerMeta: { allowPendingReset: true },
  });
  assert.equal(await jwtGuard.canActivate(allowedChangeCtx), true);

  // Weak or reused password rejected
  await assert.rejects(
    () => authService.changePassword(storeOwner.id, 'TempPass123!', 'TempPass123!'),
    (err) => err.status === 400,
  );
  await assert.rejects(
    () => authService.changePassword(storeOwner.id, 'TempPass123!', 'onlyletters'),
    (err) => err.status === 400,
  );

  // Valid password change clears password_reset_required and revokes old refresh token
  const changed = await authService.changePassword(
    storeOwner.id,
    'TempPass123!',
    'NewOwnerPass99',
  );
  assert.equal(changed.session.user.password_reset_required, false);
  await assert.rejects(
    () => authService.refresh(ownerLogin.refreshToken),
    (err) => err.status === 401,
  );

  // 5. Session refresh succeeds with rotated token
  const refreshed = await authService.refresh(changed.refreshToken);
  assert.equal(refreshed.session.user.email, 'owner@test.local');

  // 6. Logout revokes refresh token
  await authService.logout(refreshed.refreshToken);
  await assert.rejects(
    () => authService.refresh(refreshed.refreshToken),
    (err) => err.status === 401,
  );

  // 7 & 8. Store Owner blocked from SUPER_ADMIN routes; SUPER_ADMIN allowed
  const ownerAfterChangeCtx = makeExecutionContext({
    headers: { authorization: `Bearer ${changed.session.access_token}` },
    handlerMeta: { roles: ['SUPER_ADMIN'] },
  });
  assert.equal(await jwtGuard.canActivate(ownerAfterChangeCtx), true);
  assert.throws(
    () => rolesGuard.canActivate(ownerAfterChangeCtx),
    (err) => err.status === 403,
  );

  const adminOnSuperAdminCtx = makeExecutionContext({
    headers: { authorization: `Bearer ${adminLogin.session.access_token}` },
    handlerMeta: { roles: ['SUPER_ADMIN'] },
  });
  assert.equal(await jwtGuard.canActivate(adminOnSuperAdminCtx), true);
  assert.equal(rolesGuard.canActivate(adminOnSuperAdminCtx), true);

  // 9. Super Admin blocked from STORE_OWNER-only routes
  const adminOnOwnerCtx = makeExecutionContext({
    headers: { authorization: `Bearer ${adminLogin.session.access_token}` },
    handlerMeta: { roles: ['STORE_OWNER'] },
  });
  assert.equal(await jwtGuard.canActivate(adminOnOwnerCtx), true);
  assert.throws(
    () => rolesGuard.canActivate(adminOnOwnerCtx),
    (err) => err.status === 403,
  );
});

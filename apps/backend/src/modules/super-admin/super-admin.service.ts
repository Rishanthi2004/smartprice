import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import * as bcrypt from 'bcryptjs';
import {
  DEFAULT_PAGE_DURATION_SECONDS,
  REALTIME_EVENTS,
  type CreateStoreWithOwnerResult,
  type DeviceStatus,
  type GlobalDeviceItem,
  type LanguageMode,
  type PlatformAdminItem,
  type PlatformAuditLogItem,
  type PlatformMonitoringSummary,
  type PlatformOwnerItem,
  type PlatformSettingsData,
  type PlatformStoreDetail,
  type PlatformStoreItem,
  type StoreStatus,
  type SuperAdminDashboardSummary,
  type UserRole,
  type UserStatus,
} from '@smartprice/shared';
import { PrismaService } from '../../prisma/prisma.service';
import { IstDateRangeDto, parseIstDateRange } from '../../common/utils/date-range';
import { RealtimeGateway } from '../../realtime/realtime.gateway';
import type {
  CreateOwnerDto,
  CreateStoreDto,
  CreateSuperAdminDto,
  UpdatePlatformSettingsDto,
  UpdateStoreAdminDto,
} from './super-admin.dto';

@Injectable()
export class SuperAdminService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly realtime: RealtimeGateway,
  ) {}

  async getDashboard(): Promise<SuperAdminDashboardSummary> {
    const [
      totalStores,
      activeStores,
      suspendedStores,
      totalOwners,
      totalSuperAdmins,
      totalPairedDisplays,
      onlineDisplays,
      recentLogs,
    ] = await Promise.all([
      this.prisma.store.count(),
      this.prisma.store.count({ where: { status: 'ACTIVE' } }),
      this.prisma.store.count({ where: { status: 'SUSPENDED' } }),
      this.prisma.user.count({ where: { role: 'STORE_OWNER' } }),
      this.prisma.user.count({ where: { role: 'SUPER_ADMIN' } }),
      this.prisma.displayDevice.count({ where: { status: { not: 'REVOKED' } } }),
      this.prisma.displayDevice.count({ where: { status: 'ONLINE' } }),
      this.getAuditLogs(10),
    ]);

    return {
      total_stores: totalStores,
      active_stores: activeStores,
      suspended_stores: suspendedStores,
      total_owners: totalOwners,
      total_super_admins: totalSuperAdmins,
      total_paired_displays: totalPairedDisplays,
      online_displays: onlineDisplays,
      offline_displays: Math.max(0, totalPairedDisplays - onlineDisplays),
      recent_audit_logs: recentLogs,
    };
  }

  async listStores(): Promise<PlatformStoreItem[]> {
    const stores = await this.prisma.store.findMany({
      orderBy: { created_at: 'desc' },
      include: {
        users: {
          where: { role: 'STORE_OWNER' },
          orderBy: { created_at: 'asc' },
          select: {
            id: true,
            full_name: true,
            email: true,
            phone: true,
            status: true,
            password_reset_required: true,
            last_login_at: true,
          },
        },
        _count: {
          select: {
            users: { where: { role: 'STORE_OWNER' } },
            products: { where: { deleted_at: null } },
            display_devices: { where: { status: { not: 'REVOKED' } } },
          },
        },
      },
    });

    return stores.map((s) => this.mapStore(s));
  }

  async getStoreById(storeId: string): Promise<PlatformStoreDetail> {
    const store = await this.prisma.store.findUnique({
      where: { id: storeId },
      include: {
        users: {
          where: { role: 'STORE_OWNER' },
          orderBy: { created_at: 'asc' },
          select: {
            id: true,
            full_name: true,
            email: true,
            phone: true,
            status: true,
            password_reset_required: true,
            last_login_at: true,
          },
        },
        display_settings: {
          select: {
            language_mode: true,
            page_duration_seconds: true,
            rows_per_page: true,
          },
        },
        _count: {
          select: {
            users: { where: { role: 'STORE_OWNER' } },
            products: { where: { deleted_at: null } },
            display_devices: { where: { status: { not: 'REVOKED' } } },
          },
        },
      },
    });

    if (!store) {
      throw new NotFoundException({
        error_code: 'STORE_NOT_FOUND',
        message: 'Store not found',
      });
    }

    return {
      ...this.mapStore(store),
      display_settings: store.display_settings
        ? {
            language_mode: store.display_settings.language_mode as LanguageMode,
            page_duration_seconds: store.display_settings.page_duration_seconds,
            rows_per_page: store.display_settings.rows_per_page,
          }
        : null,
    };
  }

  async createStore(
    actorUserId: string,
    dto: CreateStoreDto,
  ): Promise<CreateStoreWithOwnerResult> {
    const ownerEmail = dto.owner_email.trim().toLowerCase();
    const ownerPhone = dto.owner_phone?.trim() || null;

    if (
      !/[A-Za-z]/.test(dto.temporary_password) ||
      !/[0-9]/.test(dto.temporary_password)
    ) {
      throw new BadRequestException({
        error_code: 'WEAK_TEMPORARY_PASSWORD',
        message:
          'Temporary password must be at least 8 characters and include letters and numbers',
      });
    }

    const existingEmail = await this.prisma.user.findFirst({
      where: { email: { equals: ownerEmail, mode: 'insensitive' } },
      select: { id: true },
    });
    if (existingEmail) {
      throw new ConflictException({
        error_code: 'EMAIL_ALREADY_EXISTS',
        message: 'An account with this owner email already exists',
      });
    }

    if (ownerPhone) {
      const existingPhone = await this.prisma.user.findUnique({
        where: { phone: ownerPhone },
        select: { id: true },
      });
      if (existingPhone) {
        throw new ConflictException({
          error_code: 'PHONE_ALREADY_EXISTS',
          message: 'An account with this contact number already exists',
        });
      }
    }

    const platformDefaults = await this.prisma.platformSetting.findUnique({
      where: { key: 'default' },
    });

    const language =
      dto.preferred_language ||
      (platformDefaults?.default_language as LanguageMode) ||
      'EN_TA';
    const timezone =
      dto.timezone || platformDefaults?.default_timezone || 'Asia/Kolkata';

    const passwordHash = await bcrypt.hash(dto.temporary_password, 12);
    const now = new Date();

    const { store, owner } = await this.prisma.$transaction(async (tx) => {
      const createdStore = await tx.store.create({
        data: {
          store_name: dto.store_name.trim(),
          address: dto.address?.trim() || null,
          preferred_language: language,
          timezone,
          status: 'ACTIVE',
        },
      });

      await tx.displaySetting.create({
        data: {
          store_id: createdStore.id,
          layout_type: 'FULL_PRICE_LIST',
          language_mode: language,
          page_duration_seconds:
            platformDefaults?.default_page_duration_seconds ??
            DEFAULT_PAGE_DURATION_SECONDS,
          scroll_speed: 1,
          rows_per_page: platformDefaults?.default_rows_per_page ?? 10,
        },
      });

      const createdOwner = await tx.user.create({
        data: {
          store_id: createdStore.id,
          full_name: dto.owner_name.trim(),
          email: ownerEmail,
          phone: ownerPhone,
          password_hash: passwordHash,
          role: 'STORE_OWNER',
          status: 'ACTIVE',
          password_reset_required: true,
          password_reset_at: now,
        },
      });

      await tx.auditLog.create({
        data: {
          store_id: createdStore.id,
          actor_user_id: actorUserId,
          action: 'STORE_CREATED',
          entity_type: 'store',
          entity_id: createdStore.id,
          metadata_json: {
            store_name: createdStore.store_name,
            preferred_language: createdStore.preferred_language,
          },
        },
      });

      await tx.auditLog.create({
        data: {
          store_id: createdStore.id,
          actor_user_id: actorUserId,
          action: 'STORE_OWNER_CREATED',
          entity_type: 'user',
          entity_id: createdOwner.id,
          metadata_json: {
            owner_email: createdOwner.email,
            password_reset_required: true,
          },
        },
      });

      return { store: createdStore, owner: createdOwner };
    });

    const storeDetail = await this.getStoreById(store.id);

    return {
      store: storeDetail,
      owner: {
        id: owner.id,
        full_name: owner.full_name,
        email: owner.email || '',
        phone: owner.phone,
        store_id: owner.store_id,
        store_name: store.store_name,
        status: owner.status as UserStatus,
        password_reset_required: owner.password_reset_required,
        last_login_at: null,
        created_at: owner.created_at.toISOString(),
      },
    };
  }

  async updateStore(
    actorUserId: string,
    storeId: string,
    dto: UpdateStoreAdminDto,
  ): Promise<PlatformStoreItem> {
    await this.ensureStoreExists(storeId);

    await this.prisma.$transaction(async (tx) => {
      await tx.store.update({
        where: { id: storeId },
        data: {
          store_name: dto.store_name.trim(),
          ...(dto.address !== undefined ? { address: dto.address?.trim() || null } : {}),
          ...(dto.preferred_language
            ? { preferred_language: dto.preferred_language }
            : {}),
          ...(dto.timezone ? { timezone: dto.timezone } : {}),
        },
      });

      await tx.auditLog.create({
        data: {
          store_id: storeId,
          actor_user_id: actorUserId,
          action: 'STORE_UPDATED_BY_ADMIN',
          entity_type: 'store',
          entity_id: storeId,
          metadata_json: { store_name: dto.store_name.trim() },
        },
      });
    });

    return this.getStoreById(storeId);
  }

  async updateStoreStatus(
    actorUserId: string,
    storeId: string,
    status: StoreStatus,
  ): Promise<PlatformStoreItem> {
    await this.ensureStoreExists(storeId);

    await this.prisma.$transaction(async (tx) => {
      await tx.store.update({
        where: { id: storeId },
        data: { status },
      });

      if (status !== 'ACTIVE') {
        const owners = await tx.user.findMany({
          where: { store_id: storeId, role: 'STORE_OWNER' },
          select: { id: true },
        });
        if (owners.length > 0) {
          await tx.refreshToken.updateMany({
            where: {
              user_id: { in: owners.map((o) => o.id) },
              revoked_at: null,
            },
            data: { revoked_at: new Date() },
          });
        }
      }

      await tx.auditLog.create({
        data: {
          store_id: storeId,
          actor_user_id: actorUserId,
          action: `STORE_STATUS_${status}`,
          entity_type: 'store',
          entity_id: storeId,
          metadata_json: { status },
        },
      });
    });

    return this.getStoreById(storeId);
  }

  async deleteStore(
    actorUserId: string,
    storeId: string,
  ): Promise<{ id: string; deleted: true }> {
    const store = await this.prisma.store.findUnique({
      where: { id: storeId },
      select: { id: true, store_name: true },
    });

    if (!store) {
      throw new NotFoundException({
        error_code: 'STORE_NOT_FOUND',
        message: 'Store not found',
      });
    }

    const devices = await this.prisma.displayDevice.findMany({
      where: { store_id: storeId },
      select: { id: true },
    });

    await this.prisma.$transaction(async (tx) => {
      const [owners, products] = await Promise.all([
        tx.user.findMany({
          where: { store_id: storeId, role: 'STORE_OWNER' },
          select: { id: true },
        }),
        tx.product.findMany({
          where: { store_id: storeId },
          select: { id: true },
        }),
      ]);

      const ownerIds = owners.map((o) => o.id);
      const productIds = products.map((p) => p.id);

      await tx.deviceSyncLog.deleteMany({ where: { store_id: storeId } });
      await tx.pairingCode.deleteMany({ where: { store_id: storeId } });
      await tx.notification.deleteMany({ where: { store_id: storeId } });

      if (ownerIds.length > 0) {
        await tx.priceHistory.deleteMany({
          where: {
            OR: [{ store_id: storeId }, { changed_by: { in: ownerIds } }],
          },
        });
      } else {
        await tx.priceHistory.deleteMany({ where: { store_id: storeId } });
      }

      if (productIds.length > 0 || ownerIds.length > 0) {
        await tx.productPrice.deleteMany({
          where: {
            OR: [
              ...(productIds.length > 0 ? [{ product_id: { in: productIds } }] : []),
              ...(ownerIds.length > 0 ? [{ updated_by: { in: ownerIds } }] : []),
            ],
          },
        });
      }

      await tx.product.deleteMany({ where: { store_id: storeId } });
      await tx.category.deleteMany({ where: { store_id: storeId } });
      await tx.offer.deleteMany({ where: { store_id: storeId } });
      await tx.displaySetting.deleteMany({ where: { store_id: storeId } });
      await tx.auditLog.deleteMany({ where: { store_id: storeId } });

      if (ownerIds.length > 0) {
        await tx.refreshToken.deleteMany({
          where: { user_id: { in: ownerIds } },
        });
      }

      await tx.displayDevice.deleteMany({ where: { store_id: storeId } });

      if (ownerIds.length > 0) {
        await tx.user.deleteMany({
          where: { id: { in: ownerIds }, role: 'STORE_OWNER' },
        });
      }

      await tx.store.delete({ where: { id: storeId } });

      await tx.auditLog.create({
        data: {
          store_id: null,
          actor_user_id: actorUserId,
          action: 'STORE_DELETED',
          entity_type: 'store',
          entity_id: storeId,
          metadata_json: { store_name: store.store_name },
        },
      });
    });

    const nowIso = new Date().toISOString();
    for (const device of devices) {
      this.realtime.emitStoreEvent(storeId, {
        event: REALTIME_EVENTS.DEVICE_REVOKED,
        store_id: storeId,
        device_id: device.id,
        dataset_version: 0,
        occurred_at: nowIso,
      });
    }

    return { id: storeId, deleted: true };
  }

  async listOwners(): Promise<PlatformOwnerItem[]> {
    const owners = await this.prisma.user.findMany({
      where: { role: 'STORE_OWNER' },
      orderBy: { created_at: 'desc' },
      include: {
        store: { select: { id: true, store_name: true } },
      },
    });

    return owners.map((o) => ({
      id: o.id,
      full_name: o.full_name,
      email: o.email || '',
      phone: o.phone,
      store_id: o.store_id,
      store_name: o.store?.store_name || null,
      status: o.status as UserStatus,
      password_reset_required: o.password_reset_required,
      last_login_at: o.last_login_at ? o.last_login_at.toISOString() : null,
      created_at: o.created_at.toISOString(),
    }));
  }

  async createOwner(
    actorUserId: string,
    dto: CreateOwnerDto,
  ): Promise<PlatformOwnerItem> {
    await this.ensureStoreExists(dto.store_id);
    const email = dto.email.trim().toLowerCase();

    const existing = await this.prisma.user.findFirst({
      where: { email: { equals: email, mode: 'insensitive' } },
    });
    if (existing) {
      throw new ConflictException({
        error_code: 'EMAIL_ALREADY_EXISTS',
        message: 'An account with this email already exists',
      });
    }

    const passwordHash = await bcrypt.hash(dto.password, 12);
    const now = new Date();
    const created = await this.prisma.$transaction(async (tx) => {
      const owner = await tx.user.create({
        data: {
          store_id: dto.store_id,
          full_name: dto.full_name.trim(),
          email,
          phone: dto.phone?.trim() || null,
          password_hash: passwordHash,
          role: 'STORE_OWNER',
          status: 'ACTIVE',
          password_reset_required: true,
          password_reset_at: now,
        },
        include: {
          store: { select: { id: true, store_name: true } },
        },
      });

      await tx.auditLog.create({
        data: {
          store_id: dto.store_id,
          actor_user_id: actorUserId,
          action: 'STORE_OWNER_CREATED',
          entity_type: 'user',
          entity_id: owner.id,
          metadata_json: { email: owner.email },
        },
      });

      return owner;
    });

    return {
      id: created.id,
      full_name: created.full_name,
      email: created.email || '',
      phone: created.phone,
      store_id: created.store_id,
      store_name: created.store?.store_name || null,
      status: created.status as UserStatus,
      password_reset_required: created.password_reset_required,
      last_login_at: null,
      created_at: created.created_at.toISOString(),
    };
  }

  async updateOwner(
    actorUserId: string,
    ownerId: string,
    dto: {
      full_name: string;
      email: string;
      phone?: string | null;
      store_id?: string;
    },
  ): Promise<PlatformOwnerItem> {
    const owner = await this.prisma.user.findFirst({
      where: { id: ownerId, role: 'STORE_OWNER' },
    });
    if (!owner) {
      throw new NotFoundException({
        error_code: 'OWNER_NOT_FOUND',
        message: 'Store owner account not found',
      });
    }

    const email = dto.email.trim().toLowerCase();
    const phone = dto.phone?.trim() || null;
    const nextStoreId = dto.store_id ?? owner.store_id ?? undefined;

    if (nextStoreId) {
      await this.ensureStoreExists(nextStoreId);
    }

    const existingEmail = await this.prisma.user.findFirst({
      where: {
        email: { equals: email, mode: 'insensitive' },
        id: { not: ownerId },
      },
      select: { id: true },
    });
    if (existingEmail) {
      throw new ConflictException({
        error_code: 'EMAIL_ALREADY_EXISTS',
        message: 'An account with this email already exists',
      });
    }

    if (phone) {
      const existingPhone = await this.prisma.user.findFirst({
        where: { phone, id: { not: ownerId } },
        select: { id: true },
      });
      if (existingPhone) {
        throw new ConflictException({
          error_code: 'PHONE_ALREADY_EXISTS',
          message: 'An account with this contact number already exists',
        });
      }
    }

    const storeChanged = Boolean(nextStoreId && nextStoreId !== owner.store_id);
    const emailChanged = email !== (owner.email || '').toLowerCase();

    const updated = await this.prisma.$transaction(async (tx) => {
      const user = await tx.user.update({
        where: { id: ownerId },
        data: {
          full_name: dto.full_name.trim(),
          email,
          phone,
          ...(nextStoreId ? { store_id: nextStoreId } : {}),
        },
        include: { store: { select: { id: true, store_name: true } } },
      });

      if (storeChanged || emailChanged) {
        await tx.refreshToken.updateMany({
          where: { user_id: ownerId, revoked_at: null },
          data: { revoked_at: new Date() },
        });
      }

      await tx.auditLog.create({
        data: {
          store_id: user.store_id,
          actor_user_id: actorUserId,
          action: 'STORE_OWNER_UPDATED',
          entity_type: 'user',
          entity_id: ownerId,
          metadata_json: {
            email: user.email,
            store_id: user.store_id,
          },
        },
      });

      return user;
    });

    return {
      id: updated.id,
      full_name: updated.full_name,
      email: updated.email || '',
      phone: updated.phone,
      store_id: updated.store_id,
      store_name: updated.store?.store_name || null,
      status: updated.status as UserStatus,
      password_reset_required: updated.password_reset_required,
      last_login_at: updated.last_login_at ? updated.last_login_at.toISOString() : null,
      created_at: updated.created_at.toISOString(),
    };
  }

  async assignOwnerStore(
    actorUserId: string,
    ownerId: string,
    storeId: string,
  ): Promise<PlatformOwnerItem> {
    await this.ensureStoreExists(storeId);
    const owner = await this.prisma.user.findFirst({
      where: { id: ownerId, role: 'STORE_OWNER' },
    });
    if (!owner) {
      throw new NotFoundException({
        error_code: 'OWNER_NOT_FOUND',
        message: 'Store owner account not found',
      });
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const user = await tx.user.update({
        where: { id: ownerId },
        data: { store_id: storeId },
        include: { store: { select: { id: true, store_name: true } } },
      });

      await tx.refreshToken.updateMany({
        where: { user_id: ownerId, revoked_at: null },
        data: { revoked_at: new Date() },
      });

      await tx.auditLog.create({
        data: {
          store_id: storeId,
          actor_user_id: actorUserId,
          action: 'STORE_OWNER_REASSIGNED',
          entity_type: 'user',
          entity_id: ownerId,
          metadata_json: { previous_store_id: owner.store_id, new_store_id: storeId },
        },
      });

      return user;
    });

    return {
      id: updated.id,
      full_name: updated.full_name,
      email: updated.email || '',
      phone: updated.phone,
      store_id: updated.store_id,
      store_name: updated.store?.store_name || null,
      status: updated.status as UserStatus,
      password_reset_required: updated.password_reset_required,
      last_login_at: updated.last_login_at ? updated.last_login_at.toISOString() : null,
      created_at: updated.created_at.toISOString(),
    };
  }

  async updateOwnerStatus(
    actorUserId: string,
    ownerId: string,
    status: UserStatus,
  ): Promise<PlatformOwnerItem> {
    const owner = await this.prisma.user.findFirst({
      where: { id: ownerId, role: 'STORE_OWNER' },
    });
    if (!owner) {
      throw new NotFoundException({
        error_code: 'OWNER_NOT_FOUND',
        message: 'Store owner account not found',
      });
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const user = await tx.user.update({
        where: { id: ownerId },
        data: { status },
        include: { store: { select: { id: true, store_name: true } } },
      });

      if (status !== 'ACTIVE') {
        await tx.refreshToken.updateMany({
          where: { user_id: ownerId, revoked_at: null },
          data: { revoked_at: new Date() },
        });
      }

      await tx.auditLog.create({
        data: {
          store_id: owner.store_id,
          actor_user_id: actorUserId,
          action: `STORE_OWNER_STATUS_${status}`,
          entity_type: 'user',
          entity_id: ownerId,
        },
      });

      return user;
    });

    return {
      id: updated.id,
      full_name: updated.full_name,
      email: updated.email || '',
      phone: updated.phone,
      store_id: updated.store_id,
      store_name: updated.store?.store_name || null,
      status: updated.status as UserStatus,
      password_reset_required: updated.password_reset_required,
      last_login_at: updated.last_login_at ? updated.last_login_at.toISOString() : null,
      created_at: updated.created_at.toISOString(),
    };
  }

  async resetOwnerPassword(
    actorUserId: string,
    ownerId: string,
    temporaryPassword: string,
  ): Promise<void> {
    if (
      !temporaryPassword ||
      temporaryPassword.length < 8 ||
      !/[A-Za-z]/.test(temporaryPassword) ||
      !/[0-9]/.test(temporaryPassword)
    ) {
      throw new BadRequestException({
        error_code: 'WEAK_TEMPORARY_PASSWORD',
        message: 'Temporary password must be at least 8 characters and include letters and numbers',
      });
    }

    const owner = await this.prisma.user.findFirst({
      where: { id: ownerId, role: 'STORE_OWNER' },
    });
    if (!owner) {
      throw new NotFoundException({
        error_code: 'OWNER_NOT_FOUND',
        message: 'Store owner account not found',
      });
    }

    const passwordHash = await bcrypt.hash(temporaryPassword, 12);
    const now = new Date();

    await this.prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: ownerId },
        data: {
          password_hash: passwordHash,
          password_reset_required: true,
          password_reset_at: now,
        },
      });

      await tx.refreshToken.updateMany({
        where: { user_id: ownerId, revoked_at: null },
        data: { revoked_at: now },
      });

      await tx.auditLog.create({
        data: {
          store_id: owner.store_id,
          actor_user_id: actorUserId,
          action: 'STORE_OWNER_PASSWORD_RESET',
          entity_type: 'user',
          entity_id: ownerId,
        },
      });
    });
  }

  async listSuperAdmins(): Promise<PlatformAdminItem[]> {
    const admins = await this.prisma.user.findMany({
      where: { role: 'SUPER_ADMIN' },
      orderBy: { created_at: 'desc' },
    });

    return admins.map((a) => ({
      id: a.id,
      full_name: a.full_name,
      email: a.email || '',
      status: a.status as UserStatus,
      last_login_at: a.last_login_at ? a.last_login_at.toISOString() : null,
      created_at: a.created_at.toISOString(),
    }));
  }

  async createSuperAdmin(
    actorUserId: string,
    dto: CreateSuperAdminDto,
  ): Promise<PlatformAdminItem> {
    const email = dto.email.trim().toLowerCase();
    const existing = await this.prisma.user.findFirst({
      where: { email: { equals: email, mode: 'insensitive' } },
    });

    if (existing) {
      throw new ConflictException({
        error_code: 'EMAIL_ALREADY_EXISTS',
        message: 'An account with this email already exists',
      });
    }

    const passwordHash = await bcrypt.hash(dto.password, 12);
    const created = await this.prisma.$transaction(async (tx) => {
      const admin = await tx.user.create({
        data: {
          store_id: null,
          full_name: dto.full_name.trim(),
          email,
          password_hash: passwordHash,
          role: 'SUPER_ADMIN',
          status: 'ACTIVE',
        },
      });

      await tx.auditLog.create({
        data: {
          store_id: null,
          actor_user_id: actorUserId,
          action: 'SUPER_ADMIN_CREATED',
          entity_type: 'user',
          entity_id: admin.id,
          metadata_json: { email: admin.email },
        },
      });

      return admin;
    });

    return {
      id: created.id,
      full_name: created.full_name,
      email: created.email || '',
      status: created.status as UserStatus,
      last_login_at: null,
      created_at: created.created_at.toISOString(),
    };
  }

  async updateSuperAdminStatus(
    actorUserId: string,
    adminId: string,
    status: UserStatus,
  ): Promise<PlatformAdminItem> {
    if (actorUserId === adminId && status !== 'ACTIVE') {
      throw new BadRequestException({
        error_code: 'CANNOT_DISABLE_SELF',
        message: 'You cannot deactivate your own Super Admin account',
      });
    }

    const admin = await this.prisma.user.findFirst({
      where: { id: adminId, role: 'SUPER_ADMIN' },
    });
    if (!admin) {
      throw new NotFoundException({
        error_code: 'ADMIN_NOT_FOUND',
        message: 'Super Admin account not found',
      });
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const user = await tx.user.update({
        where: { id: adminId },
        data: { status },
      });

      if (status !== 'ACTIVE') {
        await tx.refreshToken.updateMany({
          where: { user_id: adminId, revoked_at: null },
          data: { revoked_at: new Date() },
        });
      }

      await tx.auditLog.create({
        data: {
          store_id: null,
          actor_user_id: actorUserId,
          action: `SUPER_ADMIN_STATUS_${status}`,
          entity_type: 'user',
          entity_id: adminId,
        },
      });

      return user;
    });

    return {
      id: updated.id,
      full_name: updated.full_name,
      email: updated.email || '',
      status: updated.status as UserStatus,
      last_login_at: updated.last_login_at ? updated.last_login_at.toISOString() : null,
      created_at: updated.created_at.toISOString(),
    };
  }

  async listGlobalDevices(): Promise<GlobalDeviceItem[]> {
    const devices = await this.prisma.displayDevice.findMany({
      orderBy: { paired_at: 'desc' },
      include: {
        store: { select: { store_name: true } },
        sync_logs: {
          orderBy: { started_at: 'desc' },
          take: 1,
        },
      },
    });

    return devices.map((d) => ({
      id: d.id,
      store_id: d.store_id,
      store_name: d.store.store_name,
      device_name: d.device_name,
      device_code: d.device_code,
      status: d.status as DeviceStatus,
      paired_at: d.paired_at.toISOString(),
      last_seen_at: d.last_seen_at ? d.last_seen_at.toISOString() : null,
      last_sync_at: d.last_sync_at ? d.last_sync_at.toISOString() : null,
      revoked_at: d.revoked_at ? d.revoked_at.toISOString() : null,
      app_version: d.app_version,
      latest_sync_status: d.sync_logs[0]?.sync_status ?? null,
      latest_error_code: d.sync_logs[0]?.error_code ?? null,
    }));
  }

  async revokeDevice(actorUserId: string, deviceId: string): Promise<void> {
    const device = await this.prisma.displayDevice.findUnique({
      where: { id: deviceId },
    });
    if (!device) {
      throw new NotFoundException({
        error_code: 'DEVICE_NOT_FOUND',
        message: 'Display device not found',
      });
    }

    const now = new Date();
    const store = await this.prisma.$transaction(async (tx) => {
      await tx.displayDevice.update({
        where: { id: deviceId },
        data: { status: 'REVOKED', revoked_at: now },
      });

      const updatedStore = await tx.store.findUnique({
        where: { id: device.store_id },
        select: { dataset_version: true },
      });

      await tx.auditLog.create({
        data: {
          store_id: device.store_id,
          actor_user_id: actorUserId,
          action: 'DEVICE_REVOKED_BY_SUPER_ADMIN',
          entity_type: 'display_device',
          entity_id: deviceId,
          metadata_json: { device_code: device.device_code },
        },
      });

      return updatedStore;
    });

    this.realtime.emitStoreEvent(device.store_id, {
      event: REALTIME_EVENTS.DEVICE_REVOKED,
      store_id: device.store_id,
      device_id: deviceId,
      dataset_version: store?.dataset_version ?? 1,
      occurred_at: now.toISOString(),
    });
  }

  async getMonitoring(): Promise<PlatformMonitoringSummary> {
    let databaseStatus: 'connected' | 'disconnected' = 'disconnected';
    try {
      await this.prisma.$queryRaw`SELECT 1`;
      databaseStatus = 'connected';
    } catch {
      databaseStatus = 'disconnected';
    }

    const [groupedDevices, failures] = await Promise.all([
      this.prisma.displayDevice.groupBy({
        by: ['status'],
        _count: { _all: true },
      }),
      this.prisma.deviceSyncLog.findMany({
        where: { sync_status: 'FAILED' },
        orderBy: { started_at: 'desc' },
        take: 15,
        include: {
          store: { select: { store_name: true } },
          device: { select: { device_name: true, device_code: true } },
        },
      }),
    ]);

    const devicesByStatus: Record<DeviceStatus, number> = {
      PAIRED: 0,
      ONLINE: 0,
      OFFLINE: 0,
      SYNCING: 0,
      REVOKED: 0,
    };

    for (const row of groupedDevices) {
      devicesByStatus[row.status as DeviceStatus] = row._count._all;
    }

    return {
      backend_status: 'ok',
      database_status: databaseStatus,
      checked_at: new Date().toISOString(),
      devices_by_status: devicesByStatus,
      recent_sync_failures: failures.map((f) => ({
        id: f.id,
        store_name: f.store.store_name,
        device_name: f.device.device_name,
        device_code: f.device.device_code,
        sync_version: f.sync_version,
        error_code: f.error_code,
        started_at: f.started_at.toISOString(),
      })),
    };
  }

  async getAuditLogs(limit = 50): Promise<PlatformAuditLogItem[]> {
    const safeLimit = Math.min(Math.max(limit, 1), 200);
    const logs = await this.prisma.auditLog.findMany({
      orderBy: { created_at: 'desc' },
      take: safeLimit,
      include: {
        store: { select: { store_name: true } },
        actor_user: { select: { full_name: true, email: true, role: true } },
      },
    });

    return logs.map((l) => ({
      id: l.id,
      store_id: l.store_id,
      store_name: l.store?.store_name || null,
      actor_user_id: l.actor_user_id,
      actor_name: l.actor_user?.full_name || null,
      actor_email: l.actor_user?.email || null,
      actor_role: (l.actor_user?.role as UserRole) || null,
      action: l.action,
      entity_type: l.entity_type,
      entity_id: l.entity_id,
      metadata_json: (l.metadata_json as Record<string, unknown> | null) ?? null,
      created_at: l.created_at.toISOString(),
    }));
  }

  async deleteAuditLogsByPeriod(
    actorUserId: string,
    dto: IstDateRangeDto,
  ): Promise<{ deleted_count: number; from_date: string; to_date: string }> {
    const { fromDate, toDate } = parseIstDateRange(dto.from_date, dto.to_date);

    const deletedCount = await this.prisma.$transaction(async (tx) => {
      const result = await tx.auditLog.deleteMany({
        where: {
          created_at: {
            gte: fromDate,
            lte: toDate,
          },
        },
      });

      await tx.auditLog.create({
        data: {
          store_id: null,
          actor_user_id: actorUserId,
          action: 'AUDIT_LOGS_DELETED',
          entity_type: 'audit_log',
          metadata_json: {
            from_date: dto.from_date,
            to_date: dto.to_date,
            deleted_count: result.count,
          },
        },
      });

      return result.count;
    });

    return {
      deleted_count: deletedCount,
      from_date: dto.from_date,
      to_date: dto.to_date,
    };
  }

  async getPlatformSettings(): Promise<PlatformSettingsData> {
    const settings = await this.prisma.platformSetting.upsert({
      where: { key: 'default' },
      create: {
        key: 'default',
        platform_name: 'DUROZEN SMARTPRICE',
        support_email: 'support@durozen.in',
        default_language: 'EN_TA',
        default_timezone: 'Asia/Kolkata',
        default_page_duration_seconds: DEFAULT_PAGE_DURATION_SECONDS,
        default_rows_per_page: 10,
      },
      update: {},
    });

    return {
      id: settings.id,
      platform_name: settings.platform_name,
      support_email: settings.support_email,
      default_language: settings.default_language as LanguageMode,
      default_timezone: settings.default_timezone,
      default_page_duration_seconds: settings.default_page_duration_seconds,
      default_rows_per_page: settings.default_rows_per_page,
      updated_at: settings.updated_at.toISOString(),
    };
  }

  async updatePlatformSettings(
    actorUserId: string,
    dto: UpdatePlatformSettingsDto,
  ): Promise<PlatformSettingsData> {
    const updated = await this.prisma.$transaction(async (tx) => {
      const settings = await tx.platformSetting.upsert({
        where: { key: 'default' },
        create: {
          key: 'default',
          platform_name: dto.platform_name.trim(),
          support_email: dto.support_email.trim().toLowerCase(),
          default_language: dto.default_language,
          default_timezone: dto.default_timezone,
          default_page_duration_seconds: dto.default_page_duration_seconds,
          default_rows_per_page: dto.default_rows_per_page,
        },
        update: {
          platform_name: dto.platform_name.trim(),
          support_email: dto.support_email.trim().toLowerCase(),
          default_language: dto.default_language,
          default_timezone: dto.default_timezone,
          default_page_duration_seconds: dto.default_page_duration_seconds,
          default_rows_per_page: dto.default_rows_per_page,
        },
      });

      await tx.auditLog.create({
        data: {
          store_id: null,
          actor_user_id: actorUserId,
          action: 'PLATFORM_SETTINGS_UPDATED',
          entity_type: 'platform_settings',
          entity_id: settings.id,
          metadata_json: {
            default_language: settings.default_language,
            default_timezone: settings.default_timezone,
          },
        },
      });

      return settings;
    });

    return {
      id: updated.id,
      platform_name: updated.platform_name,
      support_email: updated.support_email,
      default_language: updated.default_language as LanguageMode,
      default_timezone: updated.default_timezone,
      default_page_duration_seconds: updated.default_page_duration_seconds,
      default_rows_per_page: updated.default_rows_per_page,
      updated_at: updated.updated_at.toISOString(),
    };
  }

  private async ensureStoreExists(storeId: string): Promise<void> {
    const exists = await this.prisma.store.findUnique({
      where: { id: storeId },
      select: { id: true },
    });
    if (!exists) {
      throw new NotFoundException({
        error_code: 'STORE_NOT_FOUND',
        message: 'Target store not found',
      });
    }
  }

  private mapStore(s: {
    id: string;
    store_name: string;
    address: string | null;
    logo_url: string | null;
    timezone: string;
    preferred_language: string;
    status: string;
    created_at: Date;
    updated_at: Date;
    users?: Array<{
      id: string;
      full_name: string;
      email: string | null;
      phone: string | null;
      status: string;
      password_reset_required: boolean;
      last_login_at: Date | null;
    }>;
    _count: {
      users: number;
      products: number;
      display_devices: number;
    };
  }): PlatformStoreItem {
    return {
      id: s.id,
      store_name: s.store_name,
      address: s.address,
      logo_url: s.logo_url,
      timezone: s.timezone,
      preferred_language: s.preferred_language as LanguageMode,
      status: s.status as StoreStatus,
      owner_count: s._count.users,
      product_count: s._count.products,
      display_count: s._count.display_devices,
      owners: (s.users || []).map((u) => ({
        id: u.id,
        full_name: u.full_name,
        email: u.email || '',
        phone: u.phone,
        status: u.status as UserStatus,
        password_reset_required: u.password_reset_required,
        last_login_at: u.last_login_at ? u.last_login_at.toISOString() : null,
      })),
      created_at: s.created_at.toISOString(),
      updated_at: s.updated_at.toISOString(),
    };
  }
}

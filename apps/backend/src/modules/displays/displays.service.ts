import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcryptjs';
import { createHash, randomBytes, randomInt } from 'crypto';
import type { Prisma } from '@prisma/client';
import {
  DEFAULT_DISPLAY_IMAGE_DURATION_SECONDS,
  DEFAULT_DISPLAY_THEME,
  DEFAULT_IMAGE_TRANSITION_MS,
  DEFAULT_LANGUAGE_MODE,
  DEFAULT_PAGE_DURATION_SECONDS,
  REALTIME_EVENTS,
  type DeviceExchangeResponse,
  type DeviceStatus,
  type DeviceStatusResponse,
  type DisplayDataset,
  type DisplayDeviceItem,
  type DisplayLayoutType,
  type DisplaySettingsResponse,
  type DisplayThemeId,
  type LanguageMode,
  type OfferConfig,
  type OfferKind,
  type PairingCodeItem,
  type PromotionType,
  type QrPairingRequestResponse,
  type QrPairingStatusResponse,
  type QrPairingValidateResponse,
  type StoreDisplaysResponse,
} from '@smartprice/shared';
import { serializeDisplayImages } from '../../common/utils/display-images';
import { PrismaService } from '../../prisma/prisma.service';
import { RealtimeGateway } from '../../realtime/realtime.gateway';
import { NotificationsService } from '../notifications/notifications.service';
import type {
  ListDisplaysQueryDto,
  ReportSyncStatusDto,
  RequestQrPairingDto,
} from './displays.dto';

const PAIRING_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const OFFLINE_THRESHOLD_MS = 5 * 60 * 1000;

@Injectable()
export class DisplaysService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
    private readonly realtime: RealtimeGateway,
    @Optional() private readonly notifications?: NotificationsService,
  ) {}

  async listStoreDisplays(
    storeId: string,
    query?: ListDisplaysQueryDto,
  ): Promise<StoreDisplaysResponse> {
    const search = query?.search?.trim();
    const now = new Date();

    const [devices, codes] = await Promise.all([
      this.prisma.displayDevice.findMany({
        where: {
          store_id: storeId,
          ...(search
            ? {
                OR: [
                  { device_name: { contains: search, mode: 'insensitive' } },
                  { device_code: { contains: search, mode: 'insensitive' } },
                ],
              }
            : {}),
        },
        orderBy: { paired_at: 'desc' },
        include: {
          sync_logs: {
            orderBy: { started_at: 'desc' },
            take: 1,
          },
        },
      }),
      this.prisma.pairingCode.findMany({
        where: {
          store_id: storeId,
          status: { in: ['PENDING', 'CONFIRMED'] },
          expires_at: { gt: now },
        },
        orderBy: { created_at: 'desc' },
        take: 10,
      }),
    ]);

    const mappedDevices: DisplayDeviceItem[] = devices
      .map((d) => {
        const effectiveStatus = this.computeEffectiveStatus(
          d.status as DeviceStatus,
          d.last_seen_at,
          now,
        );
        return {
          id: d.id,
          store_id: d.store_id,
          device_name: d.device_name,
          device_code: d.device_code,
          status: effectiveStatus,
          paired_at: d.paired_at.toISOString(),
          last_seen_at: d.last_seen_at ? d.last_seen_at.toISOString() : null,
          last_sync_at: d.last_sync_at ? d.last_sync_at.toISOString() : null,
          revoked_at: d.revoked_at ? d.revoked_at.toISOString() : null,
          app_version: d.app_version,
          latest_sync_status: d.sync_logs[0]?.sync_status ?? null,
          latest_error_code: d.sync_logs[0]?.error_code ?? null,
        };
      })
      .filter((d) => !query?.status || query.status === 'ALL' || d.status === query.status);

    const mappedCodes: PairingCodeItem[] = codes.map((c) => ({
      id: c.id,
      code: c.code,
      device_name: c.device_name,
      status: c.status,
      expires_at: c.expires_at.toISOString(),
      created_at: c.created_at.toISOString(),
    }));

    return {
      devices: mappedDevices,
      pairing_codes: mappedCodes,
    };
  }

  /**
   * Unpaired Display App generates a cryptographically random temporary QR pairing token.
   * Only the SHA-256 hash is persisted; permanent secrets are never included in QR content.
   */
  async requestQrPairing(dto?: RequestQrPairingDto): Promise<QrPairingRequestResponse> {
    const ttlSeconds = this.getQrPairingTtlSeconds();
    const rawToken = randomBytes(32).toString('base64url');
    const tokenHash = this.hashQrToken(rawToken);
    const manualCode = await this.generateUniqueCode();
    const expiresAt = new Date(Date.now() + ttlSeconds * 1000);

    const screenRes = dto?.screen_resolution?.trim() || null;
    const appVersion = dto?.app_version?.trim() || '1.0.0';
    const rawLabel = dto?.device_label?.trim();
    const deviceLabel =
      rawLabel ||
      (screenRes ? `TV Display (${screenRes})` : 'SmartPrice TV Display');

    const created = await this.prisma.pairingCode.create({
      data: {
        code: manualCode,
        qr_token_hash: tokenHash,
        store_id: null,
        device_name: null,
        device_label: deviceLabel.slice(0, 160),
        device_metadata: {
          app_version: appVersion,
          screen_resolution: screenRes,
        },
        status: 'PENDING',
        expires_at: expiresAt,
      },
    });

    const qrPayload = JSON.stringify({
      v: 1,
      type: 'SMARTPRICE_PAIR',
      token: rawToken,
    });

    return {
      pairing_id: created.id,
      qr_token: rawToken,
      qr_payload: qrPayload,
      manual_code: created.code,
      status: 'PENDING',
      expires_at: created.expires_at.toISOString(),
      ttl_seconds: ttlSeconds,
    };
  }

  /**
   * Authenticated Store Owner validates a scanned QR token before approving pairing.
   */
  async validateQrPairingToken(
    storeId: string,
    rawTokenInput: string,
  ): Promise<QrPairingValidateResponse> {
    const record = await this.resolveActiveQrRecord(rawTokenInput, storeId);
    const metadata = (record.device_metadata ?? {}) as {
      app_version?: string | null;
      screen_resolution?: string | null;
    };

    return {
      pairing_id: record.id,
      manual_code: record.code,
      status: record.status as 'PENDING' | 'CONFIRMED',
      expires_at: record.expires_at.toISOString(),
      detected_device: {
        suggested_name:
          record.device_name || record.device_label || `TV Display (${record.code})`,
        device_label: record.device_label,
        app_version: metadata.app_version ?? null,
        screen_resolution: metadata.screen_resolution ?? null,
        requested_at: record.created_at.toISOString(),
      },
    };
  }

  /**
   * Authenticated Store Owner explicitly approves QR pairing for their store.
   */
  async confirmQrPairing(
    storeId: string,
    userId: string,
    rawTokenInput: string,
    deviceName: string,
  ): Promise<PairingCodeItem> {
    const cleanName = deviceName.trim();
    const record = await this.resolveActiveQrRecord(rawTokenInput, storeId);
    const now = new Date();

    const updated = await this.prisma.$transaction(async (tx) => {
      const claim = await tx.pairingCode.updateMany({
        where: {
          id: record.id,
          qr_token_hash: record.qr_token_hash,
          expires_at: { gt: now },
          OR: [
            { status: 'PENDING', store_id: null },
            { status: 'CONFIRMED', store_id: storeId },
          ],
        },
        data: {
          store_id: storeId,
          device_name: cleanName,
          status: 'CONFIRMED',
        },
      });

      if (claim.count === 0) {
        throw new ConflictException({
          error_code: 'QR_TOKEN_ALREADY_CLAIMED',
          message: 'QR pairing request was already claimed or expired',
        });
      }

      const row = await tx.pairingCode.findUniqueOrThrow({ where: { id: record.id } });

      await tx.auditLog.create({
        data: {
          store_id: storeId,
          actor_user_id: userId,
          action: 'QR_PAIRING_CONFIRMED',
          entity_type: 'pairing_code',
          entity_id: row.id,
          metadata_json: {
            device_name: cleanName,
            manual_code: row.code,
          },
        },
      });

      return row;
    });

    return {
      id: updated.id,
      code: updated.code,
      device_name: updated.device_name,
      status: updated.status,
      expires_at: updated.expires_at.toISOString(),
      created_at: updated.created_at.toISOString(),
    };
  }

  /**
   * Public status check for the TV holding the temporary qr_token.
   */
  async getQrPairingStatus(rawTokenInput: string): Promise<QrPairingStatusResponse> {
    const rawToken = this.parseQrTokenInput(rawTokenInput);
    const tokenHash = this.hashQrToken(rawToken);
    const now = new Date();

    const record = await this.prisma.pairingCode.findUnique({
      where: { qr_token_hash: tokenHash },
      select: {
        id: true,
        status: true,
        device_name: true,
        expires_at: true,
      },
    });

    if (!record) {
      throw new NotFoundException({
        error_code: 'QR_TOKEN_INVALID',
        message: 'Invalid QR pairing token',
      });
    }

    if (
      (record.status === 'PENDING' || record.status === 'CONFIRMED') &&
      record.expires_at <= now
    ) {
      await this.prisma.pairingCode.updateMany({
        where: { id: record.id, status: { in: ['PENDING', 'CONFIRMED'] } },
        data: { status: 'EXPIRED' },
      });
      return {
        pairing_id: record.id,
        status: 'EXPIRED',
        device_name: null,
        expires_at: record.expires_at.toISOString(),
      };
    }

    return {
      pairing_id: record.id,
      status: record.status,
      device_name: record.status === 'CONFIRMED' ? record.device_name : null,
      expires_at: record.expires_at.toISOString(),
    };
  }

  /**
   * Display App atomically exchanges an owner-approved temporary QR token for device credentials.
   * Never exposes permanent device secrets inside the response or logs.
   */
  async exchangeQrPairingToken(
    rawTokenInput: string,
    appVersion?: string,
  ): Promise<DeviceExchangeResponse> {
    const rawToken = this.parseQrTokenInput(rawTokenInput);
    const tokenHash = this.hashQrToken(rawToken);
    const now = new Date();

    const record = await this.prisma.pairingCode.findUnique({
      where: { qr_token_hash: tokenHash },
      include: { store: true },
    });

    if (!record) {
      throw new NotFoundException({
        error_code: 'QR_TOKEN_INVALID',
        message: 'Invalid QR pairing token',
      });
    }

    if (record.status === 'EXCHANGED') {
      throw new ConflictException({
        error_code: 'QR_TOKEN_ALREADY_USED',
        message: 'QR pairing token has already been used',
      });
    }

    if (record.expires_at <= now || record.status === 'EXPIRED') {
      await this.prisma.pairingCode.updateMany({
        where: { id: record.id, status: { in: ['PENDING', 'CONFIRMED'] } },
        data: { status: 'EXPIRED' },
      });
      throw new BadRequestException({
        error_code: 'QR_TOKEN_EXPIRED',
        message: 'QR pairing token has expired',
      });
    }

    if (record.status !== 'CONFIRMED' || !record.store_id || !record.store) {
      throw new BadRequestException({
        error_code: 'QR_PAIRING_NOT_CONFIRMED',
        message: 'Waiting for Store Owner approval',
      });
    }

    if (record.store.status !== 'ACTIVE') {
      throw new BadRequestException({
        error_code: 'STORE_INACTIVE',
        message: 'Target store is suspended or inactive',
      });
    }

    const deviceSecret = randomBytes(32).toString('hex');
    const credentialHash = await bcrypt.hash(deviceSecret, 10);
    const deviceCode = await this.generateUniqueDeviceCode();
    const deviceName = record.device_name || record.device_label || `Display ${deviceCode}`;
    const storeId = record.store_id;
    const storeName = record.store.store_name;

    const device = await this.prisma.$transaction(async (tx) => {
      const claim = await tx.pairingCode.updateMany({
        where: {
          id: record.id,
          qr_token_hash: tokenHash,
          status: 'CONFIRMED',
          expires_at: { gt: now },
        },
        data: {
          status: 'EXCHANGED',
          used_at: now,
        },
      });

      if (claim.count === 0) {
        throw new ConflictException({
          error_code: 'QR_TOKEN_ALREADY_USED',
          message: 'QR pairing token has already been used or expired',
        });
      }

      return this.createPairedDeviceRecord(
        tx,
        storeId,
        deviceName,
        deviceCode,
        credentialHash,
        appVersion,
        now,
        'QR',
      );
    });

    const deviceToken = await this.signDeviceToken(device);

    return {
      device_id: device.id,
      device_code: device.device_code,
      device_name: device.device_name,
      store_id: device.store_id,
      store_name: storeName,
      device_token: deviceToken,
      paired_at: device.paired_at.toISOString(),
    };
  }

  /**
   * Unpaired Display App generates a short-lived PENDING pairing code.
   */
  async createPublicPairingCode(): Promise<PairingCodeItem & { ttl_seconds: number }> {
    const ttlSeconds = this.getPairingTtlSeconds();
    const code = await this.generateUniqueCode();
    const expiresAt = new Date(Date.now() + ttlSeconds * 1000);

    const created = await this.prisma.pairingCode.create({
      data: {
        code,
        store_id: null,
        device_name: null,
        status: 'PENDING',
        expires_at: expiresAt,
      },
    });

    return {
      id: created.id,
      code: created.code,
      device_name: created.device_name,
      status: created.status,
      expires_at: created.expires_at.toISOString(),
      created_at: created.created_at.toISOString(),
      ttl_seconds: ttlSeconds,
    };
  }

  /**
   * Authenticated Store Owner generates a store-bound CONFIRMED one-time pairing code.
   */
  async generateOwnerPairingCode(
    storeId: string,
    userId: string,
    deviceName: string,
  ): Promise<PairingCodeItem & { ttl_seconds: number }> {
    const ttlSeconds = this.getPairingTtlSeconds();
    const code = await this.generateUniqueCode();
    const expiresAt = new Date(Date.now() + ttlSeconds * 1000);
    const cleanName = deviceName.trim();

    const created = await this.prisma.$transaction(async (tx) => {
      const row = await tx.pairingCode.create({
        data: {
          code,
          store_id: storeId,
          device_name: cleanName,
          status: 'CONFIRMED',
          expires_at: expiresAt,
        },
      });

      await tx.auditLog.create({
        data: {
          store_id: storeId,
          actor_user_id: userId,
          action: 'PAIRING_CODE_GENERATED',
          entity_type: 'pairing_code',
          entity_id: row.id,
          metadata_json: { device_name: cleanName },
        },
      });

      return row;
    });

    return {
      id: created.id,
      code: created.code,
      device_name: created.device_name,
      status: created.status,
      expires_at: created.expires_at.toISOString(),
      created_at: created.created_at.toISOString(),
      ttl_seconds: ttlSeconds,
    };
  }

  /**
   * Store Owner confirms a PENDING pairing code shown on a Display App.
   */
  async confirmPairingCode(
    storeId: string,
    userId: string,
    rawCode: string,
    deviceName: string,
  ): Promise<PairingCodeItem> {
    const code = this.normalizeCode(rawCode);
    const cleanName = deviceName.trim();
    const now = new Date();

    const record = await this.prisma.pairingCode.findUnique({ where: { code } });
    if (!record) {
      throw new NotFoundException({
        error_code: 'PAIRING_CODE_INVALID',
        message: 'Pairing code not found',
      });
    }

    if (record.status === 'EXCHANGED') {
      throw new ConflictException({
        error_code: 'PAIRING_CODE_ALREADY_USED',
        message: 'Pairing code has already been used',
      });
    }

    if (record.status === 'CANCELLED') {
      throw new BadRequestException({
        error_code: 'PAIRING_CODE_CANCELLED',
        message: 'Pairing code was cancelled',
      });
    }

    if (record.expires_at <= now || record.status === 'EXPIRED') {
      await this.prisma.pairingCode.updateMany({
        where: { id: record.id, status: { in: ['PENDING', 'CONFIRMED'] } },
        data: { status: 'EXPIRED' },
      });
      throw new BadRequestException({
        error_code: 'PAIRING_CODE_EXPIRED',
        message: 'Pairing code has expired. Request a new code on the display.',
      });
    }

    if (record.status === 'CONFIRMED' && record.store_id !== storeId) {
      throw new ConflictException({
        error_code: 'PAIRING_CODE_ALREADY_CLAIMED',
        message: 'Pairing code is already claimed by another store',
      });
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const row = await tx.pairingCode.update({
        where: { id: record.id },
        data: {
          store_id: storeId,
          device_name: cleanName,
          status: 'CONFIRMED',
        },
      });

      await tx.auditLog.create({
        data: {
          store_id: storeId,
          actor_user_id: userId,
          action: 'PAIRING_CODE_CONFIRMED',
          entity_type: 'pairing_code',
          entity_id: row.id,
          metadata_json: { device_name: cleanName },
        },
      });

      return row;
    });

    return {
      id: updated.id,
      code: updated.code,
      device_name: updated.device_name,
      status: updated.status,
      expires_at: updated.expires_at.toISOString(),
      created_at: updated.created_at.toISOString(),
    };
  }

  /**
   * Display App exchanges a single-use CONFIRMED pairing code for dedicated device credentials.
   */
  async exchangePairingCode(
    rawCode: string,
    appVersion?: string,
  ): Promise<DeviceExchangeResponse> {
    const code = this.normalizeCode(rawCode);
    const now = new Date();

    const record = await this.prisma.pairingCode.findUnique({
      where: { code },
      include: { store: true },
    });

    if (!record) {
      throw new NotFoundException({
        error_code: 'PAIRING_CODE_INVALID',
        message: 'Invalid pairing code',
      });
    }

    if (record.status === 'EXCHANGED') {
      throw new ConflictException({
        error_code: 'PAIRING_CODE_ALREADY_USED',
        message: 'Pairing code has already been used',
      });
    }

    if (record.expires_at <= now || record.status === 'EXPIRED') {
      await this.prisma.pairingCode.updateMany({
        where: { id: record.id, status: { in: ['PENDING', 'CONFIRMED'] } },
        data: { status: 'EXPIRED' },
      });
      throw new BadRequestException({
        error_code: 'PAIRING_CODE_EXPIRED',
        message: 'Pairing code has expired',
      });
    }

    if (record.status !== 'CONFIRMED' || !record.store_id || !record.store) {
      throw new BadRequestException({
        error_code: 'PAIRING_CODE_NOT_CONFIRMED',
        message: 'Waiting for Store Owner confirmation',
      });
    }

    if (record.store.status !== 'ACTIVE') {
      throw new BadRequestException({
        error_code: 'STORE_INACTIVE',
        message: 'Target store is suspended or inactive',
      });
    }

    const deviceSecret = randomBytes(32).toString('hex');
    const credentialHash = await bcrypt.hash(deviceSecret, 10);
    const deviceCode = await this.generateUniqueDeviceCode();
    const deviceName = record.device_name || `Display ${deviceCode}`;
    const storeId = record.store_id;
    const storeName = record.store.store_name;

    const device = await this.prisma.$transaction(async (tx) => {
      // Atomic single-use claim to prevent race-condition double exchange
      const claim = await tx.pairingCode.updateMany({
        where: {
          id: record.id,
          status: 'CONFIRMED',
          expires_at: { gt: now },
        },
        data: {
          status: 'EXCHANGED',
          used_at: now,
        },
      });

      if (claim.count === 0) {
        throw new ConflictException({
          error_code: 'PAIRING_CODE_ALREADY_USED',
          message: 'Pairing code has already been exchanged or expired',
        });
      }

      return this.createPairedDeviceRecord(
        tx,
        storeId,
        deviceName,
        deviceCode,
        credentialHash,
        appVersion,
        now,
        'MANUAL_CODE',
      );
    });

    const deviceToken = await this.signDeviceToken(device);

    return {
      device_id: device.id,
      device_code: device.device_code,
      device_name: device.device_name,
      store_id: device.store_id,
      store_name: storeName,
      device_token: deviceToken,
      paired_at: device.paired_at.toISOString(),
    };
  }

  async revokeDevice(
    storeId: string,
    userId: string,
    deviceId: string,
  ): Promise<DisplayDeviceItem> {
    const device = await this.prisma.displayDevice.findFirst({
      where: { id: deviceId, store_id: storeId },
    });

    if (!device) {
      throw new NotFoundException({
        error_code: 'DEVICE_NOT_FOUND',
        message: 'Display device not found in this store',
      });
    }

    const now = new Date();
    const { updated, datasetVersion } = await this.prisma.$transaction(async (tx) => {
      const revoked = await tx.displayDevice.update({
        where: { id: deviceId },
        data: {
          status: 'REVOKED',
          revoked_at: now,
        },
      });

      const store = await tx.store.findUnique({
        where: { id: storeId },
        select: { dataset_version: true },
      });

      await tx.auditLog.create({
        data: {
          store_id: storeId,
          actor_user_id: userId,
          action: 'DEVICE_REVOKED',
          entity_type: 'display_device',
          entity_id: deviceId,
          metadata_json: {
            device_code: revoked.device_code,
            device_name: revoked.device_name,
          },
        },
      });

      await this.notifications?.notifyStoreOwners(
        storeId,
        'DEVICE_REVOKED',
        `Display "${revoked.device_name}" (${revoked.device_code}) access revoked.`,
        tx,
      );

      return { updated: revoked, datasetVersion: store?.dataset_version ?? 1 };
    });

    this.realtime.emitStoreEvent(storeId, {
      event: REALTIME_EVENTS.DEVICE_REVOKED,
      store_id: storeId,
      device_id: deviceId,
      dataset_version: datasetVersion,
      occurred_at: now.toISOString(),
    });

    return {
      id: updated.id,
      store_id: updated.store_id,
      device_name: updated.device_name,
      device_code: updated.device_code,
      status: 'REVOKED',
      paired_at: updated.paired_at.toISOString(),
      last_seen_at: updated.last_seen_at ? updated.last_seen_at.toISOString() : null,
      last_sync_at: updated.last_sync_at ? updated.last_sync_at.toISOString() : null,
      revoked_at: updated.revoked_at ? updated.revoked_at.toISOString() : null,
      app_version: updated.app_version,
      latest_sync_status: null,
      latest_error_code: null,
    };
  }

  async deleteDevice(
    storeId: string,
    userId: string,
    deviceId: string,
  ): Promise<{ id: string; deleted: true }> {
    const device = await this.prisma.displayDevice.findFirst({
      where: { id: deviceId, store_id: storeId },
    });

    if (!device) {
      throw new NotFoundException({
        error_code: 'DEVICE_NOT_FOUND',
        message: 'Display device not found in this store',
      });
    }

    const now = new Date();
    const datasetVersion = await this.prisma.$transaction(async (tx) => {
      await tx.deviceSyncLog.deleteMany({
        where: { device_id: deviceId, store_id: storeId },
      });

      await tx.displayDevice.delete({
        where: { id: deviceId },
      });

      const store = await tx.store.findUnique({
        where: { id: storeId },
        select: { dataset_version: true },
      });

      await tx.auditLog.create({
        data: {
          store_id: storeId,
          actor_user_id: userId,
          action: 'DEVICE_DELETED',
          entity_type: 'display_device',
          entity_id: deviceId,
          metadata_json: {
            device_code: device.device_code,
            device_name: device.device_name,
          },
        },
      });

      await this.notifications?.notifyStoreOwners(
        storeId,
        'DEVICE_DELETED',
        `Display "${device.device_name}" (${device.device_code}) deleted from store.`,
        tx,
      );

      return store?.dataset_version ?? 1;
    });

    this.realtime.emitStoreEvent(storeId, {
      event: REALTIME_EVENTS.DEVICE_REVOKED,
      store_id: storeId,
      device_id: deviceId,
      dataset_version: datasetVersion,
      occurred_at: now.toISOString(),
    });

    return { id: deviceId, deleted: true };
  }

  async recordHeartbeat(
    deviceId: string,
    storeId: string,
    appVersion?: string,
  ): Promise<DeviceStatusResponse> {
    const now = new Date();
    const updated = await this.prisma.displayDevice.update({
      where: { id: deviceId },
      data: {
        status: 'ONLINE',
        last_seen_at: now,
        ...(appVersion ? { app_version: appVersion.trim() } : {}),
      },
      include: {
        store: { select: { store_name: true } },
      },
    });

    return {
      device_id: updated.id,
      device_code: updated.device_code,
      device_name: updated.device_name,
      store_id: storeId,
      store_name: updated.store.store_name,
      status: updated.status as DeviceStatus,
      last_seen_at: updated.last_seen_at ? updated.last_seen_at.toISOString() : null,
      last_sync_at: updated.last_sync_at ? updated.last_sync_at.toISOString() : null,
    };
  }

  async getDeviceStatus(deviceId: string, storeId: string): Promise<DeviceStatusResponse> {
    const device = await this.prisma.displayDevice.findFirst({
      where: { id: deviceId, store_id: storeId },
      include: { store: { select: { store_name: true } } },
    });

    if (!device) {
      throw new NotFoundException({
        error_code: 'DEVICE_NOT_FOUND',
        message: 'Display device not found',
      });
    }

    return {
      device_id: device.id,
      device_code: device.device_code,
      device_name: device.device_name,
      store_id: device.store_id,
      store_name: device.store.store_name,
      status: device.status as DeviceStatus,
      last_seen_at: device.last_seen_at ? device.last_seen_at.toISOString() : null,
      last_sync_at: device.last_sync_at ? device.last_sync_at.toISOString() : null,
    };
  }

  async getDisplayData(storeId: string): Promise<DisplayDataset> {
    const now = new Date();
    const [store, products, activeOffers] = await Promise.all([
      this.prisma.store.findUnique({
        where: { id: storeId },
        include: { display_settings: true },
      }),
      this.prisma.product.findMany({
        where: {
          store_id: storeId,
          is_active: true,
          display_enabled: true,
          deleted_at: null,
          category: { is_active: true },
        },
        orderBy: [
          { category: { sort_order: 'asc' } },
          { display_order: 'asc' },
          { product_name: 'asc' },
        ],
        include: {
          category: { select: { id: true, category_name: true } },
          current_price: true,
        },
      }),
      this.prisma.offer.findMany({
        where: {
          store_id: storeId,
          status: 'ACTIVE',
          deleted_at: null,
          OR: [{ ends_at: null }, { ends_at: { gte: now } }],
        },
        orderBy: [{ created_at: 'asc' }],
      }),
    ]);

    if (!store) {
      throw new NotFoundException({
        error_code: 'STORE_NOT_FOUND',
        message: 'Store not found',
      });
    }

    const ds = store.display_settings;
    const languageMode = (ds?.language_mode ||
      store.preferred_language ||
      DEFAULT_LANGUAGE_MODE) as LanguageMode;

    const publishedProducts = products
      .filter((p) => p.current_price && Number(p.current_price.selling_price) > 0)
      .map((p, index) => {
        const { name_en, name_ta } = this.splitBilingualProductName(p.product_name);
        return {
          id: p.id,
          name: p.product_name,
          name_en,
          name_ta,
          unit: p.unit,
          selling_price: Number(p.current_price!.selling_price),
          offer_price:
            p.current_price!.offer_price !== null &&
            p.current_price!.offer_price !== undefined
              ? Number(p.current_price!.offer_price)
              : null,
          image_url: p.image_url ?? null,
          display_enabled: p.display_enabled,
          display_order: p.display_order || index + 1,
          category_id: p.category.id,
          category_name: p.category.category_name,
        };
      });

    return {
      dataset_version: store.dataset_version,
      generated_at: new Date().toISOString(),
      store: {
        name: store.store_name,
        logo_url: store.logo_url,
        language_mode: languageMode,
      },
      settings: {
        layout: (ds?.layout_type || 'FULL_PRICE_LIST') as DisplayLayoutType,
        page_duration_seconds:
          ds?.page_duration_seconds ?? DEFAULT_PAGE_DURATION_SECONDS,
        rows_per_page: ds?.rows_per_page ?? 10,
        scroll_speed: ds?.scroll_speed ?? 1,
        footer_text: ds?.footer_text ?? null,
        promo_image_url: ds?.promo_image_url ?? null,
        promo_images: serializeDisplayImages(
          ds?.promo_images,
          ds?.promo_image_url,
          ds?.image_display_duration_seconds ?? DEFAULT_DISPLAY_IMAGE_DURATION_SECONDS,
        ),
        image_display_duration_seconds:
          ds?.image_display_duration_seconds ?? DEFAULT_DISPLAY_IMAGE_DURATION_SECONDS,
        image_transition_ms:
          ds?.image_transition_ms ?? DEFAULT_IMAGE_TRANSITION_MS,
        display_theme: (ds?.display_theme || DEFAULT_DISPLAY_THEME) as DisplayThemeId,
      },
      products: publishedProducts,
      offers: activeOffers
        .filter((o) => {
          if (o.promotion_type === 'POSTER') {
            return Boolean(o.image_url?.trim());
          }
          return (
            o.original_price !== null &&
            o.offer_price !== null &&
            Number(o.original_price) > 0 &&
            Number(o.offer_price) > 0 &&
            Number(o.offer_price) < Number(o.original_price)
          );
        })
        .map((o) => {
          const promoType = (o.promotion_type || 'OFFER') as PromotionType;
          const kind =
            promoType === 'POSTER'
              ? 'DAILY'
              : ((o.offer_kind || 'DAILY') as OfferKind);
          return {
            id: o.id,
            promotion_type: promoType,
            offer_kind: kind,
            offer_config:
              promoType === 'POSTER' || kind === 'DAILY'
                ? null
                : ((o.offer_config as OfferConfig | null) ?? null),
            title: o.title,
            description: o.description,
            product_name: o.product_name,
            image_url: o.image_url,
            original_price:
              o.original_price !== null && o.original_price !== undefined
                ? Number(o.original_price)
                : null,
            offer_price:
              o.offer_price !== null && o.offer_price !== undefined
                ? Number(o.offer_price)
                : null,
            discount_percentage:
              o.discount_percentage !== null && o.discount_percentage !== undefined
                ? Number(o.discount_percentage)
                : null,
            starts_at: o.starts_at ? o.starts_at.toISOString() : null,
            ends_at: o.ends_at ? o.ends_at.toISOString() : null,
            display_duration_seconds: o.display_duration_seconds,
            repeat_after_seconds: o.repeat_after_seconds,
            background_color:
              promoType === 'POSTER' ? null : (o.background_color ?? null),
          };
        }),
    };
  }

  async getDisplaySettings(storeId: string): Promise<DisplaySettingsResponse> {
    const store = await this.prisma.store.findUnique({
      where: { id: storeId },
      include: { display_settings: true },
    });

    if (!store) {
      throw new NotFoundException({
        error_code: 'STORE_NOT_FOUND',
        message: 'Store not found',
      });
    }

    const ds = store.display_settings;
    const languageMode = (ds?.language_mode ||
      store.preferred_language ||
      DEFAULT_LANGUAGE_MODE) as LanguageMode;

    return {
      dataset_version: store.dataset_version,
      generated_at: new Date().toISOString(),
      store: {
        name: store.store_name,
        logo_url: store.logo_url,
        language_mode: languageMode,
      },
      settings: {
        layout: (ds?.layout_type || 'FULL_PRICE_LIST') as DisplayLayoutType,
        page_duration_seconds:
          ds?.page_duration_seconds ?? DEFAULT_PAGE_DURATION_SECONDS,
        rows_per_page: ds?.rows_per_page ?? 10,
        scroll_speed: ds?.scroll_speed ?? 1,
        footer_text: ds?.footer_text ?? null,
        promo_image_url: ds?.promo_image_url ?? null,
        promo_images: serializeDisplayImages(
          ds?.promo_images,
          ds?.promo_image_url,
          ds?.image_display_duration_seconds ?? DEFAULT_DISPLAY_IMAGE_DURATION_SECONDS,
        ),
        image_display_duration_seconds:
          ds?.image_display_duration_seconds ?? DEFAULT_DISPLAY_IMAGE_DURATION_SECONDS,
        image_transition_ms:
          ds?.image_transition_ms ?? DEFAULT_IMAGE_TRANSITION_MS,
        display_theme: (ds?.display_theme || DEFAULT_DISPLAY_THEME) as DisplayThemeId,
      },
    };
  }

  async reportSyncStatus(
    deviceId: string,
    storeId: string,
    dto: ReportSyncStatusDto,
  ): Promise<DeviceStatusResponse> {
    const now = new Date();

    await this.prisma.$transaction(async (tx) => {
      await tx.deviceSyncLog.create({
        data: {
          store_id: storeId,
          device_id: deviceId,
          sync_version: dto.sync_version,
          sync_status: dto.sync_status,
          error_code: dto.error_code?.trim() || null,
          started_at: now,
          completed_at: dto.sync_status === 'PENDING' ? null : now,
        },
      });

      const updatedDevice = await tx.displayDevice.update({
        where: { id: deviceId },
        data: {
          status: 'ONLINE',
          last_seen_at: now,
          ...(dto.sync_status === 'SUCCESS' ? { last_sync_at: now } : {}),
        },
      });

      if (dto.sync_status === 'FAILED') {
        const cleanError = dto.error_code?.trim();
        await this.notifications?.notifyStoreOwners(
          storeId,
          'DEVICE_SYNC_FAILED',
          `Display "${updatedDevice.device_name}" (${updatedDevice.device_code}) sync failed${cleanError ? ` (${cleanError})` : ''}.`,
          tx,
        );
      }
    });

    return this.getDeviceStatus(deviceId, storeId);
  }

  private splitBilingualProductName(raw: string): { name_en: string; name_ta: string } {
    const tamilRegex = /[\u0B80-\u0BFF]/;
    const parts = raw
      .split(' / ')
      .map((p) => p.trim())
      .filter(Boolean);

    if (parts.length >= 2) {
      const taParts = parts.filter((p) => tamilRegex.test(p));
      const enParts = parts.filter((p) => !tamilRegex.test(p));
      return {
        name_en: enParts.join(' / ') || parts[0],
        name_ta: taParts.join(' / ') || parts.slice(1).join(' / '),
      };
    }

    if (tamilRegex.test(raw)) {
      return { name_en: raw.trim(), name_ta: raw.trim() };
    }

    return { name_en: raw.trim(), name_ta: '' };
  }

  private computeEffectiveStatus(
    storedStatus: DeviceStatus,
    lastSeenAt: Date | null,
    now: Date,
  ): DeviceStatus {
    if (storedStatus === 'REVOKED') return 'REVOKED';
    if (
      storedStatus === 'ONLINE' &&
      lastSeenAt &&
      now.getTime() - lastSeenAt.getTime() > OFFLINE_THRESHOLD_MS
    ) {
      return 'OFFLINE';
    }
    return storedStatus;
  }

  private getPairingTtlSeconds(): number {
    const raw = Number(this.configService.get<string>('PAIRING_CODE_TTL_SECONDS') || 300);
    return Number.isFinite(raw) && raw >= 60 ? raw : 300;
  }

  private getQrPairingTtlSeconds(): number {
    const raw = Number(this.configService.get<string>('QR_PAIRING_TTL_SECONDS') || 120);
    return Number.isFinite(raw) && raw >= 30 ? raw : 120;
  }

  private parseQrTokenInput(rawInput: string): string {
    const trimmed = rawInput.trim();
    if (!trimmed) {
      throw new BadRequestException({
        error_code: 'QR_TOKEN_INVALID',
        message: 'QR pairing token is required',
      });
    }

    if (trimmed.startsWith('{')) {
      try {
        const parsed = JSON.parse(trimmed) as { type?: string; token?: unknown };
        if (
          parsed.type === 'SMARTPRICE_PAIR' &&
          typeof parsed.token === 'string' &&
          parsed.token.trim().length >= 16
        ) {
          return parsed.token.trim();
        }
      } catch {
        throw new BadRequestException({
          error_code: 'QR_TOKEN_INVALID',
          message: 'Unrecognized QR pairing payload',
        });
      }
    }

    if (trimmed.length < 16) {
      throw new BadRequestException({
        error_code: 'QR_TOKEN_INVALID',
        message: 'Invalid QR pairing token format',
      });
    }

    return trimmed;
  }

  private hashQrToken(rawToken: string): string {
    return createHash('sha256').update(rawToken).digest('hex');
  }

  private async resolveActiveQrRecord(rawTokenInput: string, storeId: string) {
    const rawToken = this.parseQrTokenInput(rawTokenInput);
    const tokenHash = this.hashQrToken(rawToken);
    const now = new Date();

    const record = await this.prisma.pairingCode.findUnique({
      where: { qr_token_hash: tokenHash },
    });

    if (!record) {
      throw new NotFoundException({
        error_code: 'QR_TOKEN_INVALID',
        message: 'Invalid or unrecognized QR pairing code',
      });
    }

    if (record.status === 'EXCHANGED') {
      throw new ConflictException({
        error_code: 'QR_TOKEN_ALREADY_USED',
        message: 'This QR pairing code has already been used',
      });
    }

    if (record.status === 'CANCELLED') {
      throw new BadRequestException({
        error_code: 'QR_TOKEN_CANCELLED',
        message: 'This QR pairing request was cancelled',
      });
    }

    if (record.expires_at <= now || record.status === 'EXPIRED') {
      await this.prisma.pairingCode.updateMany({
        where: { id: record.id, status: { in: ['PENDING', 'CONFIRMED'] } },
        data: { status: 'EXPIRED' },
      });
      throw new BadRequestException({
        error_code: 'QR_TOKEN_EXPIRED',
        message: 'QR pairing code has expired. Refresh the TV screen to get a new QR code.',
      });
    }

    if (record.status === 'CONFIRMED' && record.store_id !== storeId) {
      throw new ConflictException({
        error_code: 'QR_TOKEN_ALREADY_CLAIMED',
        message: 'This QR pairing code has already been claimed by another store',
      });
    }

    return record;
  }

  private async createPairedDeviceRecord(
    tx: Prisma.TransactionClient,
    storeId: string,
    deviceName: string,
    deviceCode: string,
    credentialHash: string,
    appVersion: string | undefined,
    now: Date,
    pairingMethod: 'MANUAL_CODE' | 'QR',
  ) {
    const createdDevice = await tx.displayDevice.create({
      data: {
        store_id: storeId,
        device_name: deviceName,
        device_code: deviceCode,
        credential_hash: credentialHash,
        status: 'ONLINE',
        paired_at: now,
        last_seen_at: now,
        app_version: appVersion?.trim() || '1.0.0',
      },
    });

    await tx.deviceSyncLog.create({
      data: {
        store_id: storeId,
        device_id: createdDevice.id,
        sync_version: 0,
        sync_status: 'SUCCESS',
        started_at: now,
        completed_at: now,
      },
    });

    await tx.auditLog.create({
      data: {
        store_id: storeId,
        actor_device_id: createdDevice.id,
        action: 'DEVICE_PAIRED',
        entity_type: 'display_device',
        entity_id: createdDevice.id,
        metadata_json: {
          device_code: createdDevice.device_code,
          device_name: createdDevice.device_name,
          pairing_method: pairingMethod,
        },
      },
    });

    await this.notifications?.notifyStoreOwners(
      storeId,
      'DEVICE_PAIRED',
      `Display "${createdDevice.device_name}" (${createdDevice.device_code}) paired and ready.`,
      tx,
    );

    return createdDevice;
  }

  private async signDeviceToken(device: {
    id: string;
    store_id: string;
    device_code: string;
  }): Promise<string> {
    return this.jwtService.signAsync(
      {
        sub: device.id,
        store_id: device.store_id,
        device_code: device.device_code,
        token_type: 'display_device',
      },
      {
        secret: this.configService.getOrThrow<string>('DEVICE_TOKEN_SECRET'),
        expiresIn: '365d' as never,
      },
    );
  }

  private normalizeCode(raw: string): string {
    return raw.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  }

  private randomString(length: number): string {
    let out = '';
    for (let i = 0; i < length; i++) {
      out += PAIRING_ALPHABET[randomInt(0, PAIRING_ALPHABET.length)];
    }
    return out;
  }

  private async generateUniqueCode(): Promise<string> {
    for (let attempt = 0; attempt < 5; attempt++) {
      const candidate = this.randomString(6);
      const exists = await this.prisma.pairingCode.findUnique({
        where: { code: candidate },
        select: { id: true },
      });
      if (!exists) return candidate;
    }
    return `${this.randomString(4)}${randomInt(10, 99)}`;
  }

  private async generateUniqueDeviceCode(): Promise<string> {
    for (let attempt = 0; attempt < 5; attempt++) {
      const candidate = `SP-${this.randomString(6)}`;
      const exists = await this.prisma.displayDevice.findUnique({
        where: { device_code: candidate },
        select: { id: true },
      });
      if (!exists) return candidate;
    }
    return `SP-${randomBytes(4).toString('hex').toUpperCase()}`;
  }
}

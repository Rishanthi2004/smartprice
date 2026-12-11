import { Injectable } from '@nestjs/common';
import {
  DEFAULT_LANGUAGE_MODE,
  type DashboardSummary,
  type DeviceStatus,
  type LanguageMode,
} from '@smartprice/shared';
import { PrismaService } from '../../prisma/prisma.service';

const OFFLINE_THRESHOLD_MS = 5 * 60 * 1000;

@Injectable()
export class DashboardService {
  constructor(private readonly prisma: PrismaService) {}

  async getSummary(storeId: string): Promise<DashboardSummary> {
    const now = new Date();
    const [
      totalProducts,
      activeCategories,
      activeDevices,
      displaySettings,
      store,
      recentHistory,
      recentSyncLogs,
    ] = await Promise.all([
      this.prisma.product.count({
        where: { store_id: storeId, deleted_at: null, is_active: true },
      }),
      this.prisma.category.count({
        where: { store_id: storeId, is_active: true },
      }),
      this.prisma.displayDevice.findMany({
        where: { store_id: storeId, status: { not: 'REVOKED' } },
        select: { status: true, last_seen_at: true },
      }),
      this.prisma.displaySetting.findUnique({
        where: { store_id: storeId },
        select: { language_mode: true },
      }),
      this.prisma.store.findUnique({
        where: { id: storeId },
        select: { preferred_language: true },
      }),
      this.prisma.priceHistory.findMany({
        where: { store_id: storeId },
        orderBy: { changed_at: 'desc' },
        take: 6,
        include: {
          product: { select: { product_name: true, unit: true } },
          changed_by_user: { select: { full_name: true } },
        },
      }),
      this.prisma.deviceSyncLog.findMany({
        where: { store_id: storeId },
        orderBy: { started_at: 'desc' },
        take: 6,
        include: {
          device: {
            select: {
              id: true,
              device_name: true,
              device_code: true,
              status: true,
              last_seen_at: true,
            },
          },
        },
      }),
    ]);

    const computeDeviceStatus = (
      stored: DeviceStatus,
      lastSeenAt: Date | null,
    ): DeviceStatus => {
      if (stored === 'REVOKED') return 'REVOKED';
      if (
        stored === 'ONLINE' &&
        lastSeenAt &&
        now.getTime() - lastSeenAt.getTime() > OFFLINE_THRESHOLD_MS
      ) {
        return 'OFFLINE';
      }
      return stored;
    };

    const pairedDisplays = activeDevices.length;
    const onlineDisplays = activeDevices.filter(
      (d) => computeDeviceStatus(d.status as DeviceStatus, d.last_seen_at) === 'ONLINE',
    ).length;

    const languageMode = (displaySettings?.language_mode ||
      store?.preferred_language ||
      DEFAULT_LANGUAGE_MODE) as LanguageMode;

    return {
      total_products: totalProducts,
      active_categories: activeCategories,
      paired_displays: pairedDisplays,
      online_displays: onlineDisplays,
      offline_displays: Math.max(0, pairedDisplays - onlineDisplays),
      language_mode: languageMode,
      recent_price_changes: recentHistory.map((item) => ({
        id: item.id,
        product_id: item.product_id,
        product_name: item.product.product_name,
        unit: item.product.unit,
        old_selling_price:
          item.old_selling_price !== null ? Number(item.old_selling_price) : null,
        new_selling_price: Number(item.new_selling_price),
        old_offer_price:
          item.old_offer_price !== null ? Number(item.old_offer_price) : null,
        new_offer_price:
          item.new_offer_price !== null ? Number(item.new_offer_price) : null,
        changed_by_name: item.changed_by_user.full_name,
        changed_at: item.changed_at.toISOString(),
      })),
      recent_device_syncs: recentSyncLogs.map((log) => ({
        id: log.id,
        device_id: log.device_id,
        device_name: log.device.device_name,
        device_code: log.device.device_code,
        device_status: computeDeviceStatus(
          log.device.status as DeviceStatus,
          log.device.last_seen_at,
        ),
        sync_version: log.sync_version,
        sync_status: log.sync_status,
        error_code: log.error_code,
        started_at: log.started_at.toISOString(),
        completed_at: log.completed_at ? log.completed_at.toISOString() : null,
      })),
    };
  }
}

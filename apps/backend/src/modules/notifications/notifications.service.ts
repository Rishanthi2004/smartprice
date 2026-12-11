import { Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import type {
  NotificationsListResponse,
  OwnerNotificationItem,
} from '@smartprice/shared';
import {
  parseIstDateRange,
  type IstDateRangeDto,
} from '../../common/utils/date-range';
import { PrismaService } from '../../prisma/prisma.service';

@Injectable()
export class NotificationsService {
  constructor(private readonly prisma: PrismaService) {}

  async notifyStoreOwners(
    storeId: string,
    type: string,
    message: string,
    tx?: Prisma.TransactionClient,
  ): Promise<void> {
    const client = tx ?? this.prisma;
    const owners = await client.user.findMany({
      where: {
        store_id: storeId,
        role: 'STORE_OWNER',
        status: 'ACTIVE',
      },
      select: { id: true },
    });

    if (owners.length === 0) {
      return;
    }

    await client.notification.createMany({
      data: owners.map((owner) => ({
        store_id: storeId,
        user_id: owner.id,
        type,
        message,
      })),
    });
  }

  async listForOwner(
    storeId: string,
    userId: string,
    limit = 50,
  ): Promise<NotificationsListResponse> {
    const safeLimit = Math.min(Math.max(Number(limit) || 50, 1), 100);

    const [rows, unreadCount, total] = await Promise.all([
      this.prisma.notification.findMany({
        where: { store_id: storeId, user_id: userId },
        orderBy: { created_at: 'desc' },
        take: safeLimit,
      }),
      this.prisma.notification.count({
        where: { store_id: storeId, user_id: userId, read_at: null },
      }),
      this.prisma.notification.count({
        where: { store_id: storeId, user_id: userId },
      }),
    ]);

    return {
      items: rows.map((row) => ({
        id: row.id,
        store_id: row.store_id,
        user_id: row.user_id,
        type: row.type,
        message: row.message,
        read_at: row.read_at ? row.read_at.toISOString() : null,
        created_at: row.created_at.toISOString(),
      })),
      unread_count: unreadCount,
      total,
    };
  }

  async markAsRead(
    storeId: string,
    userId: string,
    notificationId: string,
  ): Promise<OwnerNotificationItem> {
    const existing = await this.prisma.notification.findFirst({
      where: {
        id: notificationId,
        store_id: storeId,
        user_id: userId,
      },
    });

    if (!existing) {
      throw new NotFoundException({
        error_code: 'NOTIFICATION_NOT_FOUND',
        message: 'Notification not found',
      });
    }

    const updated = existing.read_at
      ? existing
      : await this.prisma.notification.update({
          where: { id: existing.id },
          data: { read_at: new Date() },
        });

    return {
      id: updated.id,
      store_id: updated.store_id,
      user_id: updated.user_id,
      type: updated.type,
      message: updated.message,
      read_at: updated.read_at ? updated.read_at.toISOString() : null,
      created_at: updated.created_at.toISOString(),
    };
  }

  async markAllAsRead(
    storeId: string,
    userId: string,
  ): Promise<{ updated_count: number }> {
    const result = await this.prisma.notification.updateMany({
      where: {
        store_id: storeId,
        user_id: userId,
        read_at: null,
      },
      data: {
        read_at: new Date(),
      },
    });

    return { updated_count: result.count };
  }

  async deleteForOwnerByPeriod(
    storeId: string,
    userId: string,
    dto: IstDateRangeDto,
  ): Promise<{ deleted_count: number; from_date: string; to_date: string }> {
    const { fromDate, toDate } = parseIstDateRange(dto.from_date, dto.to_date);

    const deletedCount = await this.prisma.$transaction(async (tx) => {
      const result = await tx.notification.deleteMany({
        where: {
          store_id: storeId,
          user_id: userId,
          created_at: {
            gte: fromDate,
            lte: toDate,
          },
        },
      });

      await tx.auditLog.create({
        data: {
          store_id: storeId,
          actor_user_id: userId,
          action: 'NOTIFICATIONS_DELETED',
          entity_type: 'notification',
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
}

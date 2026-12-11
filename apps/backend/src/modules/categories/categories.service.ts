import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { REALTIME_EVENTS, type CategoryItem } from '@smartprice/shared';
import { PrismaService } from '../../prisma/prisma.service';
import { RealtimeGateway } from '../../realtime/realtime.gateway';
import type {
  CreateCategoryDto,
  ListCategoriesQueryDto,
  UpdateCategoryDto,
  UpdateCategoryStatusDto,
} from './categories.dto';

@Injectable()
export class CategoriesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly realtime: RealtimeGateway,
  ) {}

  async listCategories(
    storeId: string,
    query?: ListCategoriesQueryDto,
  ): Promise<CategoryItem[]> {
    const search = query?.search?.trim();

    const categories = await this.prisma.category.findMany({
      where: {
        store_id: storeId,
        ...(query?.status === 'ACTIVE'
          ? { is_active: true }
          : query?.status === 'INACTIVE'
            ? { is_active: false }
            : {}),
        ...(search
          ? { category_name: { contains: search, mode: 'insensitive' } }
          : {}),
      },
      orderBy: [{ sort_order: 'asc' }, { category_name: 'asc' }],
      include: {
        _count: {
          select: {
            products: { where: { deleted_at: null } },
          },
        },
      },
    });

    return categories.map((c) => this.mapCategory(c));
  }

  async createCategory(
    storeId: string,
    userId: string,
    dto: CreateCategoryDto,
  ): Promise<CategoryItem> {
    const cleanName = dto.category_name.trim();

    const existing = await this.prisma.category.findFirst({
      where: {
        store_id: storeId,
        category_name: { equals: cleanName, mode: 'insensitive' },
      },
      select: { id: true },
    });
    if (existing) {
      throw new ConflictException({
        error_code: 'CATEGORY_ALREADY_EXISTS',
        message: 'A category with this name already exists in your store',
      });
    }

    const created = await this.prisma.$transaction(async (tx) => {
      const category = await tx.category.create({
        data: {
          store_id: storeId,
          category_name: cleanName,
          sort_order: dto.sort_order ?? 0,
          is_active: true,
        },
        include: {
          _count: {
            select: { products: { where: { deleted_at: null } } },
          },
        },
      });

      await tx.auditLog.create({
        data: {
          store_id: storeId,
          actor_user_id: userId,
          action: 'CATEGORY_CREATED',
          entity_type: 'category',
          entity_id: category.id,
          metadata_json: { category_name: category.category_name },
        },
      });

      return category;
    });

    return this.mapCategory(created);
  }

  async updateCategory(
    storeId: string,
    userId: string,
    categoryId: string,
    dto: UpdateCategoryDto,
  ): Promise<CategoryItem> {
    await this.ensureStoreCategory(storeId, categoryId);
    const cleanName = dto.category_name.trim();

    const duplicate = await this.prisma.category.findFirst({
      where: {
        store_id: storeId,
        category_name: { equals: cleanName, mode: 'insensitive' },
        id: { not: categoryId },
      },
      select: { id: true },
    });
    if (duplicate) {
      throw new ConflictException({
        error_code: 'CATEGORY_ALREADY_EXISTS',
        message: 'Another category with this name already exists in your store',
      });
    }

    const { updated, datasetVersion } = await this.prisma.$transaction(async (tx) => {
      const category = await tx.category.update({
        where: { id: categoryId },
        data: {
          category_name: cleanName,
          ...(dto.sort_order !== undefined ? { sort_order: dto.sort_order } : {}),
        },
        include: {
          _count: {
            select: { products: { where: { deleted_at: null } } },
          },
        },
      });

      const store = await tx.store.update({
        where: { id: storeId },
        data: { dataset_version: { increment: 1 } },
        select: { dataset_version: true },
      });

      await tx.auditLog.create({
        data: {
          store_id: storeId,
          actor_user_id: userId,
          action: 'CATEGORY_UPDATED',
          entity_type: 'category',
          entity_id: categoryId,
          metadata_json: { category_name: category.category_name },
        },
      });

      return { updated: category, datasetVersion: store.dataset_version };
    });

    if (updated._count.products > 0) {
      this.realtime.emitStoreEvent(storeId, {
        event: REALTIME_EVENTS.PRODUCT_UPDATED,
        store_id: storeId,
        dataset_version: datasetVersion,
        occurred_at: new Date().toISOString(),
      });
    }

    return this.mapCategory(updated);
  }

  async updateCategoryStatus(
    storeId: string,
    userId: string,
    categoryId: string,
    dto: UpdateCategoryStatusDto,
  ): Promise<CategoryItem> {
    await this.ensureStoreCategory(storeId, categoryId);

    // Deactivation preserves all linked products & category_id FKs (no cascading deletion).
    const { updated, datasetVersion } = await this.prisma.$transaction(async (tx) => {
      const category = await tx.category.update({
        where: { id: categoryId },
        data: { is_active: dto.is_active },
        include: {
          _count: {
            select: { products: { where: { deleted_at: null } } },
          },
        },
      });

      const store = await tx.store.update({
        where: { id: storeId },
        data: { dataset_version: { increment: 1 } },
        select: { dataset_version: true },
      });

      await tx.auditLog.create({
        data: {
          store_id: storeId,
          actor_user_id: userId,
          action: dto.is_active ? 'CATEGORY_ACTIVATED' : 'CATEGORY_DEACTIVATED',
          entity_type: 'category',
          entity_id: categoryId,
          metadata_json: { linked_products: category._count.products },
        },
      });

      return { updated: category, datasetVersion: store.dataset_version };
    });

    if (updated._count.products > 0) {
      this.realtime.emitStoreEvent(storeId, {
        event: dto.is_active
          ? REALTIME_EVENTS.PRODUCT_UPDATED
          : REALTIME_EVENTS.PRODUCT_DISABLED,
        store_id: storeId,
        dataset_version: datasetVersion,
        occurred_at: new Date().toISOString(),
      });
    }

    return this.mapCategory(updated);
  }

  private async ensureStoreCategory(storeId: string, categoryId: string): Promise<void> {
    const exists = await this.prisma.category.findFirst({
      where: { id: categoryId, store_id: storeId },
      select: { id: true },
    });
    if (!exists) {
      throw new NotFoundException({
        error_code: 'CATEGORY_NOT_FOUND',
        message: 'Category not found in this store',
      });
    }
  }

  private mapCategory(c: {
    id: string;
    store_id: string;
    category_name: string;
    sort_order: number;
    is_active: boolean;
    created_at: Date;
    updated_at: Date;
    _count: { products: number };
  }): CategoryItem {
    return {
      id: c.id,
      store_id: c.store_id,
      category_name: c.category_name,
      sort_order: c.sort_order,
      is_active: c.is_active,
      product_count: c._count.products,
      created_at: c.created_at.toISOString(),
      updated_at: c.updated_at.toISOString(),
    };
  }
}

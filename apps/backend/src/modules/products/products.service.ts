import {
  BadRequestException,
  Injectable,
  NotFoundException,
  Optional,
  UnprocessableEntityException,
} from '@nestjs/common';
import {
  REALTIME_EVENTS,
  type PaginatedPriceHistoryResponse,
  type PaginatedProductsResponse,
  type ProductItem,
  type ProductPriceHistoryItem,
  type UpdatePriceResponse,
} from '@smartprice/shared';
import { normalizeOptionalImageSource } from '../../common/utils/image-validation';
import { PrismaService } from '../../prisma/prisma.service';
import { RealtimeGateway } from '../../realtime/realtime.gateway';
import { NotificationsService } from '../notifications/notifications.service';
import type {
  CreateProductDto,
  DeletePriceHistoryRangeDto,
  ListPriceHistoryQueryDto,
  ListProductsQueryDto,
  UpdateProductDto,
  UpdateProductPriceDto,
  UpdateProductStatusDto,
} from './products.dto';

@Injectable()
export class ProductsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly realtime: RealtimeGateway,
    @Optional() private readonly notifications?: NotificationsService,
  ) {}

  async listProducts(
    storeId: string,
    query: ListProductsQueryDto,
  ): Promise<PaginatedProductsResponse> {
    const page = query.page ?? 1;
    const limit = query.limit ?? 50;
    const search = query.search?.trim();

    const where = {
      store_id: storeId,
      deleted_at: null,
      ...(query.category_id ? { category_id: query.category_id } : {}),
      ...(query.status === 'ACTIVE'
        ? { is_active: true }
        : query.status === 'INACTIVE'
          ? { is_active: false }
          : {}),
      ...(search
        ? {
            OR: [
              { product_name: { contains: search, mode: 'insensitive' as const } },
              { sku: { contains: search, mode: 'insensitive' as const } },
            ],
          }
        : {}),
    };

    const [total, rows] = await Promise.all([
      this.prisma.product.count({ where }),
      this.prisma.product.findMany({
        where,
        orderBy: [{ display_order: 'asc' }, { product_name: 'asc' }],
        skip: (page - 1) * limit,
        take: limit,
        include: {
          category: { select: { category_name: true } },
          current_price: true,
        },
      }),
    ]);

    return {
      items: rows.map((row) => this.mapProduct(row)),
      total,
      page,
      limit,
    };
  }

  async getProductById(storeId: string, productId: string): Promise<ProductItem> {
    const product = await this.prisma.product.findFirst({
      where: {
        id: productId,
        store_id: storeId,
        deleted_at: null,
      },
      include: {
        category: { select: { category_name: true } },
        current_price: true,
      },
    });

    if (!product) {
      throw new NotFoundException({
        error_code: 'PRODUCT_NOT_FOUND',
        message: 'Product not found',
      });
    }

    return this.mapProduct(product);
  }

  async createProduct(
    storeId: string,
    userId: string,
    dto: CreateProductDto,
  ): Promise<ProductItem> {
    const cleanName = dto.product_name.trim();
    const cleanUnit = dto.unit.trim();
    if (!cleanName) {
      throw new BadRequestException({
        error_code: 'PRODUCT_NAME_REQUIRED',
        message: 'Product name is mandatory',
      });
    }
    if (!cleanUnit) {
      throw new BadRequestException({
        error_code: 'UNIT_REQUIRED',
        message: 'Unit is mandatory',
      });
    }

    const displayEnabled = dto.display_enabled ?? true;
    const imageUrl =
      normalizeOptionalImageSource(
        dto.image_url,
        'INVALID_PRODUCT_IMAGE',
        'Product image',
      ) ?? null;
    this.validatePricing(dto.selling_price, dto.offer_price, displayEnabled);
    await this.ensureStoreCategory(storeId, dto.category_id);

    const sellingStr = dto.selling_price.toFixed(2);
    const offerStr =
      dto.offer_price !== null && dto.offer_price !== undefined
        ? dto.offer_price.toFixed(2)
        : null;

    const { product, datasetVersion } = await this.prisma.$transaction(async (tx) => {
      const created = await tx.product.create({
        data: {
          store_id: storeId,
          category_id: dto.category_id,
          sku: dto.sku?.trim() || null,
          product_name: dto.product_name.trim(),
          unit: dto.unit.trim(),
          description: dto.description?.trim() || null,
          image_url: imageUrl,
          is_active: true,
          display_enabled: displayEnabled,
          display_order: dto.display_order ?? 0,
        },
      });

      await tx.productPrice.create({
        data: {
          product_id: created.id,
          selling_price: sellingStr,
          offer_price: offerStr,
          currency_code: 'INR',
          updated_by: userId,
        },
      });

      await tx.priceHistory.create({
        data: {
          store_id: storeId,
          product_id: created.id,
          old_selling_price: null,
          new_selling_price: sellingStr,
          old_offer_price: null,
          new_offer_price: offerStr,
          changed_by: userId,
          change_source: 'OWNER_WEB',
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
          action: 'PRODUCT_CREATED',
          entity_type: 'product',
          entity_id: created.id,
          metadata_json: {
            product_name: created.product_name,
            selling_price: sellingStr,
            offer_price: offerStr,
          },
        },
      });

      await this.notifications?.notifyStoreOwners(
        storeId,
        'PRODUCT_CREATED',
        `Product "${created.product_name}" added at ₹${sellingStr}${offerStr ? ` (Offer ₹${offerStr})` : ''}.`,
        tx,
      );

      return { product: created, datasetVersion: store.dataset_version };
    });

    if (displayEnabled) {
      this.realtime.emitStoreEvent(storeId, {
        event: REALTIME_EVENTS.PRODUCT_CREATED,
        store_id: storeId,
        dataset_version: datasetVersion,
        occurred_at: new Date().toISOString(),
      });
    }

    return this.getProductById(storeId, product.id);
  }

  async updateProduct(
    storeId: string,
    userId: string,
    productId: string,
    dto: UpdateProductDto,
  ): Promise<ProductItem> {
    const cleanName = dto.product_name.trim();
    const cleanUnit = dto.unit.trim();
    if (!cleanName) {
      throw new BadRequestException({
        error_code: 'PRODUCT_NAME_REQUIRED',
        message: 'Product name is mandatory',
      });
    }
    if (!cleanUnit) {
      throw new BadRequestException({
        error_code: 'UNIT_REQUIRED',
        message: 'Unit is mandatory',
      });
    }

    const existing = await this.ensureStoreProduct(storeId, productId);
    await this.ensureStoreCategory(storeId, dto.category_id);
    const imageUrl = normalizeOptionalImageSource(
      dto.image_url,
      'INVALID_PRODUCT_IMAGE',
      'Product image',
    );

    const nextActive = dto.is_active ?? existing.is_active;
    const nextDisplayEnabled = dto.display_enabled ?? existing.display_enabled;
    const hasPriceUpdate =
      dto.selling_price !== undefined || dto.offer_price !== undefined;

    const existingPriceRow = await this.prisma.productPrice.findUnique({
      where: { product_id: productId },
    });

    const nextSelling =
      dto.selling_price !== undefined
        ? dto.selling_price
        : existingPriceRow
          ? Number(existingPriceRow.selling_price)
          : 0;
    const nextOffer =
      dto.offer_price !== undefined
        ? dto.offer_price
        : existingPriceRow?.offer_price !== null &&
            existingPriceRow?.offer_price !== undefined
          ? Number(existingPriceRow.offer_price)
          : null;

    if (hasPriceUpdate) {
      this.validatePricing(
        nextSelling,
        nextOffer,
        nextActive && nextDisplayEnabled,
      );
    } else if (nextActive && nextDisplayEnabled) {
      await this.ensurePositivePublishedPrice(productId);
    }

    const nextSellingStr = nextSelling.toFixed(2);
    const nextOfferStr =
      nextOffer !== null && nextOffer !== undefined ? nextOffer.toFixed(2) : null;
    const oldSellingStr = existingPriceRow
      ? Number(existingPriceRow.selling_price).toFixed(2)
      : null;
    const oldOfferStr =
      existingPriceRow?.offer_price !== null &&
      existingPriceRow?.offer_price !== undefined
        ? Number(existingPriceRow.offer_price).toFixed(2)
        : null;
    const priceChanged =
      hasPriceUpdate &&
      (nextSellingStr !== oldSellingStr || nextOfferStr !== oldOfferStr);
    const now = new Date();

    const { updated, datasetVersion } = await this.prisma.$transaction(async (tx) => {
      const product = await tx.product.update({
        where: { id: productId },
        data: {
          category_id: dto.category_id,
          product_name: cleanName,
          unit: cleanUnit,
          ...(dto.sku !== undefined ? { sku: dto.sku?.trim() || null } : {}),
          ...(dto.description !== undefined
            ? { description: dto.description?.trim() || null }
            : {}),
          ...(imageUrl !== undefined ? { image_url: imageUrl } : {}),
          ...(dto.display_enabled !== undefined
            ? { display_enabled: dto.display_enabled }
            : {}),
          ...(dto.is_active !== undefined ? { is_active: dto.is_active } : {}),
          ...(dto.display_order !== undefined
            ? { display_order: dto.display_order }
            : {}),
        },
      });

      if (priceChanged) {
        await tx.productPrice.upsert({
          where: { product_id: productId },
          create: {
            product_id: productId,
            selling_price: nextSellingStr,
            offer_price: nextOfferStr,
            currency_code: 'INR',
            effective_at: now,
            updated_by: userId,
          },
          update: {
            selling_price: nextSellingStr,
            offer_price: nextOfferStr,
            effective_at: now,
            updated_by: userId,
          },
        });

        await tx.priceHistory.create({
          data: {
            store_id: storeId,
            product_id: productId,
            old_selling_price: oldSellingStr,
            new_selling_price: nextSellingStr,
            old_offer_price: oldOfferStr,
            new_offer_price: nextOfferStr,
            changed_by: userId,
            changed_at: now,
            change_source: 'OWNER_WEB',
          },
        });
      }

      const store = await tx.store.update({
        where: { id: storeId },
        data: { dataset_version: { increment: 1 } },
        select: { dataset_version: true },
      });

      await tx.auditLog.create({
        data: {
          store_id: storeId,
          actor_user_id: userId,
          action: priceChanged ? 'PRODUCT_PRICE_UPDATED' : 'PRODUCT_UPDATED',
          entity_type: 'product',
          entity_id: productId,
          metadata_json: {
            product_name: product.product_name,
            ...(priceChanged
              ? {
                  old_selling_price: oldSellingStr !== null ? Number(oldSellingStr) : null,
                  new_selling_price: Number(nextSellingStr),
                  old_offer_price: oldOfferStr !== null ? Number(oldOfferStr) : null,
                  new_offer_price: nextOfferStr !== null ? Number(nextOfferStr) : null,
                }
              : {}),
          },
        },
      });

      await this.notifications?.notifyStoreOwners(
        storeId,
        priceChanged ? 'PRICE_UPDATED' : 'PRODUCT_UPDATED',
        priceChanged
          ? `Product "${product.product_name}" updated to ₹${nextSellingStr}${nextOfferStr ? ` (Offer ₹${nextOfferStr})` : ''}.`
          : `Product "${product.product_name}" details updated.`,
        tx,
      );

      return { updated: product, datasetVersion: store.dataset_version };
    });

    const eventType =
      updated.is_active && updated.display_enabled
        ? priceChanged
          ? REALTIME_EVENTS.PRODUCT_PRICE_UPDATED
          : REALTIME_EVENTS.PRODUCT_UPDATED
        : REALTIME_EVENTS.PRODUCT_DISABLED;

    this.realtime.emitStoreEvent(storeId, {
      event: eventType,
      store_id: storeId,
      dataset_version: datasetVersion,
      occurred_at: now.toISOString(),
    });

    return this.getProductById(storeId, productId);
  }

  async updateProductStatus(
    storeId: string,
    userId: string,
    productId: string,
    dto: UpdateProductStatusDto,
  ): Promise<ProductItem> {
    const existing = await this.ensureStoreProduct(storeId, productId);
    const nextDisplayEnabled = dto.display_enabled ?? existing.display_enabled;
    if (dto.is_active && nextDisplayEnabled) {
      await this.ensurePositivePublishedPrice(productId);
    }

    const { updated, datasetVersion } = await this.prisma.$transaction(async (tx) => {
      const product = await tx.product.update({
        where: { id: productId },
        data: {
          is_active: dto.is_active,
          ...(dto.display_enabled !== undefined
            ? { display_enabled: dto.display_enabled }
            : {}),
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
          action: dto.is_active ? 'PRODUCT_ACTIVATED' : 'PRODUCT_DEACTIVATED',
          entity_type: 'product',
          entity_id: productId,
        },
      });

      await this.notifications?.notifyStoreOwners(
        storeId,
        dto.is_active ? 'PRODUCT_ACTIVATED' : 'PRODUCT_DEACTIVATED',
        `Product "${product.product_name}" ${dto.is_active ? 'activated' : 'deactivated'}.`,
        tx,
      );

      return { updated: product, datasetVersion: store.dataset_version };
    });

    this.realtime.emitStoreEvent(storeId, {
      event:
        updated.is_active && updated.display_enabled
          ? REALTIME_EVENTS.PRODUCT_UPDATED
          : REALTIME_EVENTS.PRODUCT_DISABLED,
      store_id: storeId,
      dataset_version: datasetVersion,
      occurred_at: new Date().toISOString(),
    });

    return this.getProductById(storeId, productId);
  }

  async updateProductPrice(
    storeId: string,
    userId: string,
    productId: string,
    dto: UpdateProductPriceDto,
  ): Promise<UpdatePriceResponse> {
    if (!dto.confirm_change) {
      throw new BadRequestException({
        error_code: 'PRICE_CONFIRMATION_REQUIRED',
        message: 'Price update must be explicitly confirmed before saving',
      });
    }

    const existing = await this.ensureStoreProduct(storeId, productId);
    this.validatePricing(
      dto.selling_price,
      dto.offer_price,
      existing.is_active && existing.display_enabled,
    );
    const sellingStr = dto.selling_price.toFixed(2);
    const offerStr =
      dto.offer_price !== null && dto.offer_price !== undefined
        ? dto.offer_price.toFixed(2)
        : null;
    const now = new Date();

    const { updatedPrice, historyId, datasetVersion } = await this.prisma.$transaction(
      async (tx) => {
        const currentPrice = await tx.productPrice.findUnique({
          where: { product_id: productId },
        });

        const savedPrice = await tx.productPrice.upsert({
          where: { product_id: productId },
          create: {
            product_id: productId,
            selling_price: sellingStr,
            offer_price: offerStr,
            currency_code: 'INR',
            effective_at: now,
            updated_by: userId,
          },
          update: {
            selling_price: sellingStr,
            offer_price: offerStr,
            effective_at: now,
            updated_by: userId,
          },
        });

        const historyRecord = await tx.priceHistory.create({
          data: {
            store_id: storeId,
            product_id: productId,
            old_selling_price: currentPrice ? currentPrice.selling_price : null,
            new_selling_price: sellingStr,
            old_offer_price: currentPrice ? currentPrice.offer_price : null,
            new_offer_price: offerStr,
            changed_by: userId,
            changed_at: now,
            change_source: 'OWNER_WEB',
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
            action: 'PRODUCT_PRICE_UPDATED',
            entity_type: 'product',
            entity_id: productId,
            metadata_json: {
              old_selling_price: currentPrice ? Number(currentPrice.selling_price) : null,
              new_selling_price: Number(sellingStr),
              old_offer_price:
                currentPrice?.offer_price !== null &&
                currentPrice?.offer_price !== undefined
                  ? Number(currentPrice.offer_price)
                  : null,
              new_offer_price: offerStr !== null ? Number(offerStr) : null,
            },
          },
        });

        await this.notifications?.notifyStoreOwners(
          storeId,
          'PRICE_UPDATED',
          `Price updated for "${existing.product_name}" to ₹${sellingStr}${offerStr ? ` (Offer ₹${offerStr})` : ''}.`,
          tx,
        );

        return {
          updatedPrice: savedPrice,
          historyId: historyRecord.id,
          datasetVersion: store.dataset_version,
        };
      },
    );

    if (existing.is_active && existing.display_enabled) {
      this.realtime.emitStoreEvent(storeId, {
        event: REALTIME_EVENTS.PRODUCT_PRICE_UPDATED,
        store_id: storeId,
        dataset_version: datasetVersion,
        occurred_at: now.toISOString(),
      });
    }

    return {
      update_id: historyId,
      product_id: productId,
      selling_price: Number(updatedPrice.selling_price),
      offer_price:
        updatedPrice.offer_price !== null ? Number(updatedPrice.offer_price) : null,
      dataset_version: datasetVersion,
      updated_at: updatedPrice.updated_at.toISOString(),
      sync_status: 'PENDING',
    };
  }

  async softDeleteProduct(
    storeId: string,
    userId: string,
    productId: string,
  ): Promise<{ id: string; deleted_at: string }> {
    const existing = await this.ensureStoreProduct(storeId, productId);
    const now = new Date();

    const { datasetVersion } = await this.prisma.$transaction(async (tx) => {
      await tx.product.update({
        where: { id: productId },
        data: {
          deleted_at: now,
          is_active: false,
          display_enabled: false,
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
          action: 'PRODUCT_DELETED',
          entity_type: 'product',
          entity_id: productId,
          metadata_json: {
            product_name: existing.product_name,
            soft_deleted: true,
          },
        },
      });

      await this.notifications?.notifyStoreOwners(
        storeId,
        'PRODUCT_DELETED',
        `Product "${existing.product_name}" deleted (price history preserved).`,
        tx,
      );

      return { datasetVersion: store.dataset_version };
    });

    this.realtime.emitStoreEvent(storeId, {
      event: REALTIME_EVENTS.PRODUCT_DISABLED,
      store_id: storeId,
      dataset_version: datasetVersion,
      occurred_at: now.toISOString(),
    });

    return {
      id: productId,
      deleted_at: now.toISOString(),
    };
  }

  async getProductPriceHistory(
    storeId: string,
    productId: string,
  ): Promise<ProductPriceHistoryItem[]> {
    await this.ensureStoreProduct(storeId, productId);

    const rows = await this.prisma.priceHistory.findMany({
      where: {
        store_id: storeId,
        product_id: productId,
      },
      orderBy: { changed_at: 'desc' },
      take: 50,
      include: {
        changed_by_user: { select: { full_name: true } },
      },
    });

    return rows.map((h) => ({
      id: h.id,
      store_id: h.store_id,
      product_id: h.product_id,
      old_selling_price:
        h.old_selling_price !== null ? Number(h.old_selling_price) : null,
      new_selling_price: Number(h.new_selling_price),
      old_offer_price: h.old_offer_price !== null ? Number(h.old_offer_price) : null,
      new_offer_price: h.new_offer_price !== null ? Number(h.new_offer_price) : null,
      changed_by: h.changed_by,
      changed_by_name: h.changed_by_user.full_name,
      changed_at: h.changed_at.toISOString(),
      change_source: h.change_source,
    }));
  }

  async listStorePriceHistory(
    storeId: string,
    query: ListPriceHistoryQueryDto,
  ): Promise<PaginatedPriceHistoryResponse> {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const search = query.search?.trim();

    let fromDate: Date | undefined;
    let toDate: Date | undefined;

    if (query.from_date) {
      const parsed = new Date(`${query.from_date}T00:00:00.000+05:30`);
      if (Number.isNaN(parsed.getTime())) {
        throw new BadRequestException({
          error_code: 'INVALID_FROM_DATE',
          message: 'Invalid from_date filter format (expected YYYY-MM-DD)',
        });
      }
      fromDate = parsed;
    }

    if (query.to_date) {
      const parsed = new Date(`${query.to_date}T23:59:59.999+05:30`);
      if (Number.isNaN(parsed.getTime())) {
        throw new BadRequestException({
          error_code: 'INVALID_TO_DATE',
          message: 'Invalid to_date filter format (expected YYYY-MM-DD)',
        });
      }
      toDate = parsed;
    }

    const where = {
      store_id: storeId,
      ...(query.product_id ? { product_id: query.product_id } : {}),
      ...(fromDate || toDate
        ? {
            changed_at: {
              ...(fromDate ? { gte: fromDate } : {}),
              ...(toDate ? { lte: toDate } : {}),
            },
          }
        : {}),
      ...(search
        ? {
            OR: [
              {
                product: {
                  product_name: { contains: search, mode: 'insensitive' as const },
                },
              },
              {
                product: {
                  sku: { contains: search, mode: 'insensitive' as const },
                },
              },
              {
                changed_by_user: {
                  full_name: { contains: search, mode: 'insensitive' as const },
                },
              },
            ],
          }
        : {}),
    };

    const [total, rows] = await Promise.all([
      this.prisma.priceHistory.count({ where }),
      this.prisma.priceHistory.findMany({
        where,
        orderBy: { changed_at: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
        include: {
          product: { select: { product_name: true, unit: true, sku: true } },
          changed_by_user: { select: { full_name: true } },
        },
      }),
    ]);

    return {
      items: rows.map((h) => ({
        id: h.id,
        store_id: h.store_id,
        product_id: h.product_id,
        product_name: h.product.product_name,
        unit: h.product.unit,
        sku: h.product.sku,
        old_selling_price:
          h.old_selling_price !== null ? Number(h.old_selling_price) : null,
        new_selling_price: Number(h.new_selling_price),
        old_offer_price: h.old_offer_price !== null ? Number(h.old_offer_price) : null,
        new_offer_price: h.new_offer_price !== null ? Number(h.new_offer_price) : null,
        changed_by: h.changed_by,
        changed_by_name: h.changed_by_user.full_name,
        changed_at: h.changed_at.toISOString(),
        change_source: h.change_source,
      })),
      total,
      page,
      limit,
    };
  }

  private parseIstBoundaryDate(
    dateStr: string,
    endOfDay: boolean,
    errorCode: string,
    label: string,
  ): Date {
    const [y, m, d] = dateStr.split('-').map(Number);
    const check = new Date(Date.UTC(y, m - 1, d));
    const parsed = new Date(
      `${dateStr}T${endOfDay ? '23:59:59.999' : '00:00:00.000'}+05:30`,
    );
    if (
      Number.isNaN(parsed.getTime()) ||
      check.getUTCFullYear() !== y ||
      check.getUTCMonth() + 1 !== m ||
      check.getUTCDate() !== d
    ) {
      throw new BadRequestException({
        error_code: errorCode,
        message: `${label} must be a valid calendar date (YYYY-MM-DD)`,
      });
    }
    return parsed;
  }

  async deleteStorePriceHistoryByPeriod(
    storeId: string,
    userId: string,
    dto: DeletePriceHistoryRangeDto,
  ): Promise<{ deleted_count: number; from_date: string; to_date: string }> {
    const fromDate = this.parseIstBoundaryDate(
      dto.from_date,
      false,
      'INVALID_FROM_DATE',
      'from_date',
    );
    const toDate = this.parseIstBoundaryDate(
      dto.to_date,
      true,
      'INVALID_TO_DATE',
      'to_date',
    );

    if (toDate.getTime() < fromDate.getTime()) {
      throw new BadRequestException({
        error_code: 'INVALID_DATE_RANGE',
        message: 'To date must be on or after From date',
      });
    }

    const deletedCount = await this.prisma.$transaction(async (tx) => {
      const result = await tx.priceHistory.deleteMany({
        where: {
          store_id: storeId,
          changed_at: {
            gte: fromDate,
            lte: toDate,
          },
        },
      });

      await tx.auditLog.create({
        data: {
          store_id: storeId,
          actor_user_id: userId,
          action: 'PRICE_HISTORY_DELETED',
          entity_type: 'price_history',
          metadata_json: {
            from_date: dto.from_date,
            to_date: dto.to_date,
            deleted_count: result.count,
          },
        },
      });

      await this.notifications?.notifyStoreOwners(
        storeId,
        'PRICE_HISTORY_DELETED',
        `Deleted ${result.count} price history record(s) between ${dto.from_date} and ${dto.to_date}.`,
        tx,
      );

      return result.count;
    });

    return {
      deleted_count: deletedCount,
      from_date: dto.from_date,
      to_date: dto.to_date,
    };
  }

  private validatePricing(
    sellingPrice: number,
    offerPrice?: number | null,
    publishedToScreen = true,
  ): void {
    if (!Number.isFinite(sellingPrice) || sellingPrice < 0) {
      throw new UnprocessableEntityException({
        error_code: 'INVALID_SELLING_PRICE',
        message: 'Selling price must be a non-negative monetary value',
      });
    }

    if (publishedToScreen && sellingPrice <= 0) {
      throw new UnprocessableEntityException({
        error_code: 'INVALID_SELLING_PRICE',
        message: 'Products published to the screen must have a valid price greater than ₹0.00',
      });
    }

    if (offerPrice !== null && offerPrice !== undefined) {
      if (!Number.isFinite(offerPrice) || offerPrice <= 0 || offerPrice >= sellingPrice) {
        throw new UnprocessableEntityException({
          error_code: 'INVALID_OFFER_PRICE',
          message:
            'Offer price must be greater than ₹0.00 and lower than the selling price',
        });
      }
    }
  }

  private async ensurePositivePublishedPrice(productId: string): Promise<void> {
    const price = await this.prisma.productPrice.findUnique({
      where: { product_id: productId },
      select: { selling_price: true },
    });
    if (!price || Number(price.selling_price) <= 0) {
      throw new UnprocessableEntityException({
        error_code: 'INVALID_SELLING_PRICE',
        message: 'Products published to the screen must have a valid price greater than ₹0.00',
      });
    }
  }

  private async ensureStoreCategory(storeId: string, categoryId: string): Promise<void> {
    const category = await this.prisma.category.findFirst({
      where: { id: categoryId, store_id: storeId },
      select: { id: true },
    });
    if (!category) {
      throw new NotFoundException({
        error_code: 'CATEGORY_NOT_FOUND',
        message: 'Category not found in this store',
      });
    }
  }

  private async ensureStoreProduct(storeId: string, productId: string) {
    const product = await this.prisma.product.findFirst({
      where: { id: productId, store_id: storeId, deleted_at: null },
      select: { id: true, product_name: true, is_active: true, display_enabled: true },
    });
    if (!product) {
      throw new NotFoundException({
        error_code: 'PRODUCT_NOT_FOUND',
        message: 'Product not found',
      });
    }
    return product;
  }

  private mapProduct(row: {
    id: string;
    store_id: string;
    category_id: string;
    sku: string | null;
    product_name: string;
    unit: string;
    description: string | null;
    image_url: string | null;
    is_active: boolean;
    display_enabled: boolean;
    display_order: number;
    created_at: Date;
    updated_at: Date;
    category: { category_name: string };
    current_price: {
      selling_price: unknown;
      offer_price: unknown | null;
      currency_code: string;
      updated_at: Date;
    } | null;
  }): ProductItem {
    return {
      id: row.id,
      store_id: row.store_id,
      category_id: row.category_id,
      category_name: row.category.category_name,
      sku: row.sku,
      product_name: row.product_name,
      unit: row.unit,
      description: row.description,
      image_url: row.image_url,
      is_active: row.is_active,
      display_enabled: row.display_enabled,
      display_order: row.display_order,
      selling_price: row.current_price ? Number(row.current_price.selling_price) : 0,
      offer_price:
        row.current_price?.offer_price !== null &&
        row.current_price?.offer_price !== undefined
          ? Number(row.current_price.offer_price)
          : null,
      currency_code: row.current_price?.currency_code || 'INR',
      price_updated_at: row.current_price
        ? row.current_price.updated_at.toISOString()
        : null,
      created_at: row.created_at.toISOString(),
      updated_at: row.updated_at.toISOString(),
    };
  }
}

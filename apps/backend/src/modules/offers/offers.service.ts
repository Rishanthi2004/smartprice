import {
  Injectable,
  NotFoundException,
  Optional,
  UnprocessableEntityException,
} from '@nestjs/common';
import { Prisma, type Offer } from '@prisma/client';
import {
  DEFAULT_OFFER_DISPLAY_DURATION_SECONDS,
  DEFAULT_REPEAT_AFTER_SECONDS,
  MAX_OFFER_DISPLAY_DURATION_SECONDS,
  MAX_REPEAT_AFTER_SECONDS,
  MIN_OFFER_DISPLAY_DURATION_SECONDS,
  MIN_REPEAT_AFTER_SECONDS,
  normalizeOfferBackgroundColor,
  REALTIME_EVENTS,
  type BogoOfferConfig,
  type ComboOfferConfig,
  type ComboOfferItemConfig,
  type OfferConfig,
  type OfferEffectiveStatus,
  type OfferItem,
  type OfferKind,
  type OfferStatus,
  type OffersOverviewSummary,
  type PaginatedOffersResponse,
  type PromotionType,
} from '@smartprice/shared';
import { normalizeOptionalImageSource } from '../../common/utils/image-validation';
import { PrismaService } from '../../prisma/prisma.service';
import { RealtimeGateway } from '../../realtime/realtime.gateway';
import { NotificationsService } from '../notifications/notifications.service';
import type {
  CreateOfferDto,
  ListOffersQueryDto,
  UpdateOfferDto,
  UpdateOfferStatusDto,
} from './offers.dto';

export function resolveOfferEffectiveStatus(
  offer: { status: string; starts_at: Date | null; ends_at: Date | null },
  now: Date = new Date(),
): OfferEffectiveStatus {
  if (offer.status === 'PAUSED') return 'PAUSED';
  if (offer.starts_at && now.getTime() < offer.starts_at.getTime()) return 'SCHEDULED';
  if (offer.ends_at && now.getTime() > offer.ends_at.getTime()) return 'EXPIRED';
  return 'ACTIVE';
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function toOfferItem(offer: Offer, now: Date = new Date()): OfferItem {
  const promotionType = (offer.promotion_type || 'OFFER') as PromotionType;
  const offerKind =
    promotionType === 'POSTER'
      ? 'DAILY'
      : ((offer.offer_kind || 'DAILY') as OfferKind);
  return {
    id: offer.id,
    store_id: offer.store_id,
    promotion_type: promotionType,
    offer_kind: offerKind,
    offer_config:
      promotionType === 'POSTER' || offerKind === 'DAILY'
        ? null
        : ((offer.offer_config as OfferConfig | null) ?? null),
    title: offer.title,
    description: offer.description,
    product_name: offer.product_name,
    image_url: offer.image_url,
    original_price:
      offer.original_price !== null && offer.original_price !== undefined
        ? Number(offer.original_price)
        : null,
    offer_price:
      offer.offer_price !== null && offer.offer_price !== undefined
        ? Number(offer.offer_price)
        : null,
    discount_percentage:
      offer.discount_percentage !== null && offer.discount_percentage !== undefined
        ? Number(offer.discount_percentage)
        : null,
    starts_at: offer.starts_at ? offer.starts_at.toISOString() : null,
    ends_at: offer.ends_at ? offer.ends_at.toISOString() : null,
    display_duration_seconds: offer.display_duration_seconds,
    repeat_after_seconds: offer.repeat_after_seconds,
    background_color:
      offer.promotion_type === 'POSTER' ? null : (offer.background_color ?? null),
    status: offer.status as OfferStatus,
    effective_status: resolveOfferEffectiveStatus(offer, now),
    created_at: offer.created_at.toISOString(),
    updated_at: offer.updated_at.toISOString(),
  };
}

@Injectable()
export class OffersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly realtime: RealtimeGateway,
    @Optional() private readonly notifications?: NotificationsService,
  ) {}

  private async validateOfferFields(
    storeId: string,
    dto: CreateOfferDto,
    forcedType?: PromotionType,
    fallbackOfferKind?: OfferKind,
  ): Promise<{
    promotion_type: PromotionType;
    offer_kind: OfferKind;
    offer_config: OfferConfig | null;
    title: string;
    description: string | null;
    product_name: string | null;
    image_url: string | null | undefined;
    original_price: string | null;
    offer_price: string | null;
    discount_percentage: string | null;
    starts_at: Date | null;
    ends_at: Date | null;
    display_duration_seconds: number;
    repeat_after_seconds: number;
    background_color: string | null;
    status: OfferStatus;
  }> {
    const promotionType: PromotionType = dto.promotion_type ?? forcedType ?? 'OFFER';

    const rawDuration =
      dto.display_duration_seconds ?? DEFAULT_OFFER_DISPLAY_DURATION_SECONDS;
    if (
      !Number.isInteger(rawDuration) ||
      rawDuration < MIN_OFFER_DISPLAY_DURATION_SECONDS ||
      rawDuration > MAX_OFFER_DISPLAY_DURATION_SECONDS
    ) {
      throw new UnprocessableEntityException({
        error_code: 'INVALID_DISPLAY_DURATION',
        message: `Display duration must be between ${MIN_OFFER_DISPLAY_DURATION_SECONDS} and ${MAX_OFFER_DISPLAY_DURATION_SECONDS} seconds`,
      });
    }

    const rawRepeat = dto.repeat_after_seconds ?? DEFAULT_REPEAT_AFTER_SECONDS;
    if (
      !Number.isInteger(rawRepeat) ||
      rawRepeat < MIN_REPEAT_AFTER_SECONDS ||
      rawRepeat > MAX_REPEAT_AFTER_SECONDS
    ) {
      throw new UnprocessableEntityException({
        error_code: 'INVALID_REPEAT_AFTER',
        message: `Repeat Offer After must be between ${MIN_REPEAT_AFTER_SECONDS} and ${MAX_REPEAT_AFTER_SECONDS} seconds`,
      });
    }

    const imageUrl = normalizeOptionalImageSource(
      dto.image_url,
      'INVALID_OFFER_IMAGE_URL',
      promotionType === 'POSTER' ? 'Promotional poster image' : 'Offer product image',
    );

    if (promotionType === 'POSTER') {
      if (!imageUrl) {
        throw new UnprocessableEntityException({
          error_code: 'POSTER_IMAGE_REQUIRED',
          message: 'A promotional poster image (JPG, PNG, or WebP) is required',
        });
      }

      const startsAt = dto.starts_at ? new Date(dto.starts_at) : null;
      const endsAt = dto.ends_at ? new Date(dto.ends_at) : null;
      if (startsAt && Number.isNaN(startsAt.getTime())) {
        throw new UnprocessableEntityException({
          error_code: 'INVALID_OFFER_DATES',
          message: 'Start date and time must be a valid date',
        });
      }
      if (endsAt && Number.isNaN(endsAt.getTime())) {
        throw new UnprocessableEntityException({
          error_code: 'INVALID_OFFER_DATES',
          message: 'End date and time must be a valid date',
        });
      }
      if (startsAt && endsAt && endsAt.getTime() <= startsAt.getTime()) {
        throw new UnprocessableEntityException({
          error_code: 'INVALID_OFFER_DATE_RANGE',
          message: 'Poster end date and time must be after start date and time',
        });
      }

      return {
        promotion_type: 'POSTER',
        offer_kind: 'DAILY',
        offer_config: null,
        title: dto.title?.trim() || 'Promotional Poster',
        description: dto.description?.trim() || null,
        product_name: null,
        image_url: imageUrl,
        original_price: null,
        offer_price: null,
        discount_percentage: null,
        starts_at: startsAt,
        ends_at: endsAt,
        display_duration_seconds: rawDuration,
        repeat_after_seconds: rawRepeat,
        background_color: null,
        status: dto.status ?? 'ACTIVE',
      };
    }

    let backgroundColor: string | null = null;
    if (
      dto.background_color !== null &&
      dto.background_color !== undefined &&
      dto.background_color.trim() !== ''
    ) {
      const normalized = normalizeOfferBackgroundColor(dto.background_color);
      if (!normalized) {
        throw new UnprocessableEntityException({
          error_code: 'INVALID_OFFER_BACKGROUND_COLOR',
          message: 'Background color must be a valid hex color (e.g. #065F46)',
        });
      }
      backgroundColor = normalized;
    }

    const offerKind: OfferKind = dto.offer_kind ?? fallbackOfferKind ?? 'DAILY';

    const title = dto.title?.trim() || '';
    if (!title) {
      throw new UnprocessableEntityException({
        error_code: 'OFFER_TITLE_REQUIRED',
        message: 'Offer title is required',
      });
    }

    const startsAt = dto.starts_at ? new Date(dto.starts_at) : null;
    const endsAt = dto.ends_at ? new Date(dto.ends_at) : null;
    if (
      !startsAt ||
      !endsAt ||
      Number.isNaN(startsAt.getTime()) ||
      Number.isNaN(endsAt.getTime())
    ) {
      throw new UnprocessableEntityException({
        error_code: 'INVALID_OFFER_DATES',
        message: 'Start and end timestamps must be valid dates',
      });
    }
    if (endsAt.getTime() <= startsAt.getTime()) {
      throw new UnprocessableEntityException({
        error_code: 'INVALID_OFFER_DATE_RANGE',
        message: 'Offer end date and time must be after the start date and time',
      });
    }

    if (offerKind === 'BOGO') {
      const cfg = (dto.offer_config ?? {}) as Record<string, unknown>;
      const mainProductId =
        typeof cfg.main_product_id === 'string' ? cfg.main_product_id.trim() : '';
      const freeProductId =
        typeof cfg.free_product_id === 'string' && cfg.free_product_id.trim()
          ? cfg.free_product_id.trim()
          : mainProductId;
      const buyQty = Math.round(Number(cfg.buy_quantity));
      const freeQty = Math.round(Number(cfg.free_quantity));

      if (!mainProductId) {
        throw new UnprocessableEntityException({
          error_code: 'BOGO_MAIN_PRODUCT_REQUIRED',
          message: 'Please select a main product for the Buy One Get One offer',
        });
      }
      if (!Number.isInteger(buyQty) || buyQty < 1 || buyQty > 100) {
        throw new UnprocessableEntityException({
          error_code: 'INVALID_BOGO_BUY_QTY',
          message: 'Buy quantity must be a whole number of at least 1',
        });
      }
      if (!Number.isInteger(freeQty) || freeQty < 1 || freeQty > 100) {
        throw new UnprocessableEntityException({
          error_code: 'INVALID_BOGO_FREE_QTY',
          message: 'Free quantity must be a whole number of at least 1',
        });
      }

      const lookupIds =
        freeProductId === mainProductId
          ? [mainProductId]
          : [mainProductId, freeProductId];
      const dbProducts = await this.prisma.product.findMany({
        where: {
          id: { in: lookupIds },
          store_id: storeId,
          deleted_at: null,
          is_active: true,
        },
        include: { current_price: true },
      });

      const byId = new Map(dbProducts.map((p) => [p.id, p]));
      const mainProduct = byId.get(mainProductId);
      const freeProduct = byId.get(freeProductId);
      if (!mainProduct || !mainProduct.current_price || Number(mainProduct.current_price.selling_price) <= 0) {
        throw new UnprocessableEntityException({
          error_code: 'BOGO_PRODUCT_UNAVAILABLE',
          message: 'Selected main product was not found or has no valid selling price in this store',
        });
      }
      if (!freeProduct || !freeProduct.current_price || Number(freeProduct.current_price.selling_price) <= 0) {
        throw new UnprocessableEntityException({
          error_code: 'BOGO_FREE_PRODUCT_UNAVAILABLE',
          message: 'Selected free product was not found or has no valid selling price in this store',
        });
      }

      const mainPrice = round2(Number(mainProduct.current_price.selling_price));
      const freePrice = round2(Number(freeProduct.current_price.selling_price));
      const combinedOriginal = round2(buyQty * mainPrice + freeQty * freePrice);
      const offerPayPrice = round2(buyQty * mainPrice);
      const computedDiscountPct =
        dto.discount_percentage !== null && dto.discount_percentage !== undefined
          ? round2(dto.discount_percentage)
          : round2(((combinedOriginal - offerPayPrice) / combinedOriginal) * 100);

      const bogoConfig: BogoOfferConfig = {
        main_product_id: mainProduct.id,
        main_product_name: mainProduct.product_name,
        main_product_image_url: mainProduct.image_url ?? null,
        main_product_price: mainPrice,
        buy_quantity: buyQty,
        free_quantity: freeQty,
        free_product_id: freeProduct.id,
        free_product_name: freeProduct.product_name,
        free_product_image_url: freeProduct.image_url ?? null,
        free_product_price: freePrice,
      };

      const defaultBogoLabel =
        freeProduct.id === mainProduct.id
          ? `Buy ${buyQty} Get ${freeQty} Free • ${mainProduct.product_name}`
          : `Buy ${buyQty} ${mainProduct.product_name} + Get ${freeQty} ${freeProduct.product_name} Free`;

      return {
        promotion_type: 'OFFER',
        offer_kind: 'BOGO',
        offer_config: bogoConfig,
        title,
        description: dto.description?.trim() || null,
        product_name: (dto.product_name?.trim() || defaultBogoLabel).slice(0, 255),
        image_url:
          imageUrl !== undefined
            ? imageUrl
            : (mainProduct.image_url ?? freeProduct.image_url ?? null),
        original_price: combinedOriginal.toFixed(2),
        offer_price: offerPayPrice.toFixed(2),
        discount_percentage:
          computedDiscountPct > 0 && computedDiscountPct < 100
            ? computedDiscountPct.toFixed(2)
            : null,
        starts_at: startsAt,
        ends_at: endsAt,
        display_duration_seconds: rawDuration,
        repeat_after_seconds: rawRepeat,
        background_color: backgroundColor,
        status: dto.status ?? 'ACTIVE',
      };
    }

    if (offerKind === 'COMBO') {
      const cfg = (dto.offer_config ?? {}) as Record<string, unknown>;
      const rawItems = Array.isArray(cfg.items) ? cfg.items : [];
      if (rawItems.length < 2) {
        throw new UnprocessableEntityException({
          error_code: 'COMBO_ITEMS_REQUIRED',
          message: 'Please select at least 2 products for a Combo Offer',
        });
      }

      const qtyByProductId = new Map<string, number>();
      const orderedIds: string[] = [];
      for (const entry of rawItems) {
        const rec = entry as Record<string, unknown>;
        const pid = typeof rec?.product_id === 'string' ? rec.product_id.trim() : '';
        const qty = Math.round(Number(rec?.quantity));
        if (!pid || !Number.isInteger(qty) || qty < 1 || qty > 100) {
          throw new UnprocessableEntityException({
            error_code: 'INVALID_COMBO_ITEM',
            message: 'Every combo item must specify a valid product and quantity of at least 1',
          });
        }
        if (!qtyByProductId.has(pid)) orderedIds.push(pid);
        qtyByProductId.set(pid, (qtyByProductId.get(pid) ?? 0) + qty);
      }

      if (orderedIds.length < 2) {
        throw new UnprocessableEntityException({
          error_code: 'COMBO_MULTIPLE_PRODUCTS_REQUIRED',
          message: 'A Combo Offer must include at least 2 distinct products',
        });
      }

      const dbProducts = await this.prisma.product.findMany({
        where: {
          id: { in: orderedIds },
          store_id: storeId,
          deleted_at: null,
          is_active: true,
        },
        include: { current_price: true },
      });
      const byId = new Map(dbProducts.map((p) => [p.id, p]));

      const comboItems: ComboOfferItemConfig[] = [];
      let combinedOriginal = 0;
      for (const pid of orderedIds) {
        const product = byId.get(pid);
        if (!product || !product.current_price || Number(product.current_price.selling_price) <= 0) {
          throw new UnprocessableEntityException({
            error_code: 'COMBO_PRODUCT_UNAVAILABLE',
            message: 'One or more selected combo products are unavailable or lack a valid price in this store',
          });
        }
        const unitPrice = round2(Number(product.current_price.selling_price));
        const qty = qtyByProductId.get(pid) ?? 1;
        combinedOriginal = round2(combinedOriginal + unitPrice * qty);
        comboItems.push({
          product_id: product.id,
          product_name: product.product_name,
          product_image_url: product.image_url ?? null,
          unit: product.unit,
          unit_price: unitPrice,
          quantity: qty,
        });
      }

      const rawComboPrice =
        dto.offer_price !== null && dto.offer_price !== undefined
          ? Number(dto.offer_price)
          : Number(cfg.combo_price);
      if (
        !Number.isFinite(rawComboPrice) ||
        rawComboPrice <= 0 ||
        rawComboPrice >= combinedOriginal
      ) {
        throw new UnprocessableEntityException({
          error_code: 'INVALID_COMBO_PRICE',
          message: 'Special combo price must be greater than zero and lower than the combined original price',
        });
      }

      const comboPrice = round2(rawComboPrice);
      const savingsAmount = round2(combinedOriginal - comboPrice);
      const computedDiscountPct =
        dto.discount_percentage !== null && dto.discount_percentage !== undefined
          ? round2(dto.discount_percentage)
          : round2((savingsAmount / combinedOriginal) * 100);

      const comboConfig: ComboOfferConfig = {
        items: comboItems,
        combined_original_price: combinedOriginal,
        combo_price: comboPrice,
        savings_amount: savingsAmount,
      };

      const defaultComboLabel = comboItems
        .map((item) => `${item.product_name} × ${item.quantity}`)
        .join(' + ')
        .slice(0, 255);

      return {
        promotion_type: 'OFFER',
        offer_kind: 'COMBO',
        offer_config: comboConfig,
        title,
        description: dto.description?.trim() || null,
        product_name: (dto.product_name?.trim() || defaultComboLabel).slice(0, 255),
        image_url: imageUrl,
        original_price: combinedOriginal.toFixed(2),
        offer_price: comboPrice.toFixed(2),
        discount_percentage:
          computedDiscountPct > 0 && computedDiscountPct < 100
            ? computedDiscountPct.toFixed(2)
            : null,
        starts_at: startsAt,
        ends_at: endsAt,
        display_duration_seconds: rawDuration,
        repeat_after_seconds: rawRepeat,
        background_color: backgroundColor,
        status: dto.status ?? 'ACTIVE',
      };
    }

    const productName = dto.product_name?.trim() || '';
    if (!productName) {
      throw new UnprocessableEntityException({
        error_code: 'OFFER_PRODUCT_NAME_REQUIRED',
        message: 'Product name is required',
      });
    }

    if (
      dto.original_price === null ||
      dto.original_price === undefined ||
      !Number.isFinite(dto.original_price) ||
      dto.original_price <= 0
    ) {
      throw new UnprocessableEntityException({
        error_code: 'INVALID_ORIGINAL_PRICE',
        message: 'Original price must be greater than zero',
      });
    }

    if (
      dto.offer_price === null ||
      dto.offer_price === undefined ||
      !Number.isFinite(dto.offer_price) ||
      dto.offer_price <= 0 ||
      dto.offer_price >= dto.original_price
    ) {
      throw new UnprocessableEntityException({
        error_code: 'INVALID_OFFER_PRICE',
        message: 'Offer price must be greater than zero and lower than original price',
      });
    }

    let discountPct: string | null = null;
    if (dto.discount_percentage !== null && dto.discount_percentage !== undefined) {
      if (
        !Number.isFinite(dto.discount_percentage) ||
        dto.discount_percentage <= 0 ||
        dto.discount_percentage >= 100
      ) {
        throw new UnprocessableEntityException({
          error_code: 'INVALID_DISCOUNT_PERCENTAGE',
          message: 'Discount percentage must be between 0.01 and 99.99',
        });
      }
      discountPct = dto.discount_percentage.toFixed(2);
    }

    return {
      promotion_type: 'OFFER',
      offer_kind: 'DAILY',
      offer_config: null,
      title,
      description: dto.description?.trim() || null,
      product_name: productName,
      image_url: imageUrl,
      original_price: dto.original_price.toFixed(2),
      offer_price: dto.offer_price.toFixed(2),
      discount_percentage: discountPct,
      starts_at: startsAt,
      ends_at: endsAt,
      display_duration_seconds: rawDuration,
      repeat_after_seconds: rawRepeat,
      background_color: backgroundColor,
      status: dto.status ?? 'ACTIVE',
    };
  }

  async listOffers(
    storeId: string,
    query: ListOffersQueryDto = {},
  ): Promise<PaginatedOffersResponse> {
    const page = query.page ?? 1;
    const limit = query.limit ?? 50;
    const search = query.search?.trim().toLowerCase() || '';
    const statusFilter = query.status ?? 'ALL';
    const typeFilter = query.type ?? 'ALL';
    const now = new Date();

    const allStoreOffers = await this.prisma.offer.findMany({
      where: {
        store_id: storeId,
        deleted_at: null,
      },
      orderBy: [{ created_at: 'desc' }],
    });

    const mapped = allStoreOffers.map((item) => toOfferItem(item, now));

    const summary: OffersOverviewSummary = {
      total: mapped.length,
      offers_count: 0,
      posters_count: 0,
      active: 0,
      scheduled: 0,
      paused: 0,
      expired: 0,
    };
    for (const item of mapped) {
      if (item.promotion_type === 'POSTER') summary.posters_count += 1;
      else summary.offers_count += 1;

      if (item.effective_status === 'ACTIVE') summary.active += 1;
      else if (item.effective_status === 'SCHEDULED') summary.scheduled += 1;
      else if (item.effective_status === 'PAUSED') summary.paused += 1;
      else summary.expired += 1;
    }

    const filtered = mapped.filter((item) => {
      if (typeFilter !== 'ALL' && item.promotion_type !== typeFilter) {
        return false;
      }
      if (statusFilter !== 'ALL' && item.effective_status !== statusFilter) {
        return false;
      }
      if (search) {
        const hay = `${item.title} ${item.product_name ?? ''} ${item.description ?? ''} ${item.promotion_type}`.toLowerCase();
        if (!hay.includes(search)) return false;
      }
      return true;
    });

    const offset = (page - 1) * limit;
    const items = filtered.slice(offset, offset + limit);

    return {
      items,
      total: filtered.length,
      page,
      limit,
      summary,
    };
  }

  async getOfferById(storeId: string, offerId: string): Promise<OfferItem> {
    const offer = await this.prisma.offer.findFirst({
      where: { id: offerId, store_id: storeId, deleted_at: null },
    });
    if (!offer) {
      throw new NotFoundException({
        error_code: 'OFFER_NOT_FOUND',
        message: 'Offer not found for this store',
      });
    }
    return toOfferItem(offer);
  }

  async createOffer(
    storeId: string,
    userId: string,
    dto: CreateOfferDto,
  ): Promise<OfferItem> {
    const validated = await this.validateOfferFields(storeId, dto);
    const now = new Date();

    const { created, datasetVersion } = await this.prisma.$transaction(async (tx) => {
      const offer = await tx.offer.create({
        data: {
          store_id: storeId,
          promotion_type: validated.promotion_type,
          offer_kind: validated.offer_kind,
          offer_config:
            validated.offer_config !== null
              ? (validated.offer_config as unknown as Prisma.InputJsonValue)
              : Prisma.JsonNull,
          title: validated.title,
          description: validated.description,
          product_name: validated.product_name,
          image_url: validated.image_url ?? null,
          original_price: validated.original_price,
          offer_price: validated.offer_price,
          discount_percentage: validated.discount_percentage,
          starts_at: validated.starts_at,
          ends_at: validated.ends_at,
          display_duration_seconds: validated.display_duration_seconds,
          repeat_after_seconds: validated.repeat_after_seconds,
          background_color: validated.background_color,
          status: validated.status,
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
          action: 'OFFER_CREATED',
          entity_type: 'offer',
          entity_id: offer.id,
          metadata_json: {
            promotion_type: offer.promotion_type,
            offer_kind: offer.offer_kind,
            title: offer.title,
            product_name: offer.product_name,
            offer_price: offer.offer_price !== null ? Number(offer.offer_price) : null,
            display_duration_seconds: offer.display_duration_seconds,
            repeat_after_seconds: offer.repeat_after_seconds,
            background_color: offer.background_color,
          },
        },
      });

      const label = offer.promotion_type === 'POSTER' ? 'Poster' : 'Offer';
      await this.notifications?.notifyStoreOwners(
        storeId,
        'OFFER_CREATED',
        `${label} "${offer.title}" created and synced to store TV displays.`,
        tx,
      );

      return { created: offer, datasetVersion: store.dataset_version };
    });

    this.realtime.emitStoreEvent(storeId, {
      event: REALTIME_EVENTS.OFFER_CREATED,
      store_id: storeId,
      dataset_version: datasetVersion,
      occurred_at: now.toISOString(),
    });

    return toOfferItem(created, now);
  }

  async updateOffer(
    storeId: string,
    userId: string,
    offerId: string,
    dto: UpdateOfferDto,
  ): Promise<OfferItem> {
    const existing = await this.prisma.offer.findFirst({
      where: { id: offerId, store_id: storeId, deleted_at: null },
    });
    if (!existing) {
      throw new NotFoundException({
        error_code: 'OFFER_NOT_FOUND',
        message: 'Offer not found for this store',
      });
    }

    const validated = await this.validateOfferFields(
      storeId,
      dto,
      existing.promotion_type as PromotionType,
      (existing.offer_kind || 'DAILY') as OfferKind,
    );
    const now = new Date();

    const { updated, datasetVersion } = await this.prisma.$transaction(async (tx) => {
      const offer = await tx.offer.update({
        where: { id: offerId },
        data: {
          promotion_type: validated.promotion_type,
          offer_kind: validated.offer_kind,
          offer_config:
            validated.offer_config !== null
              ? (validated.offer_config as unknown as Prisma.InputJsonValue)
              : Prisma.JsonNull,
          title: validated.title,
          description: validated.description,
          product_name: validated.product_name,
          ...(validated.image_url !== undefined
            ? { image_url: validated.image_url }
            : {}),
          original_price: validated.original_price,
          offer_price: validated.offer_price,
          discount_percentage: validated.discount_percentage,
          starts_at: validated.starts_at,
          ends_at: validated.ends_at,
          display_duration_seconds: validated.display_duration_seconds,
          repeat_after_seconds: validated.repeat_after_seconds,
          background_color: validated.background_color,
          status: validated.status,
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
          action: 'OFFER_UPDATED',
          entity_type: 'offer',
          entity_id: offerId,
          metadata_json: {
            promotion_type: offer.promotion_type,
            offer_kind: offer.offer_kind,
            title: offer.title,
            offer_price: offer.offer_price !== null ? Number(offer.offer_price) : null,
            display_duration_seconds: offer.display_duration_seconds,
            repeat_after_seconds: offer.repeat_after_seconds,
            background_color: offer.background_color,
            status: offer.status,
          },
        },
      });

      const label = offer.promotion_type === 'POSTER' ? 'Poster' : 'Offer';
      await this.notifications?.notifyStoreOwners(
        storeId,
        'OFFER_UPDATED',
        `${label} "${offer.title}" updated and synced to store TV displays.`,
        tx,
      );

      return { updated: offer, datasetVersion: store.dataset_version };
    });

    this.realtime.emitStoreEvent(storeId, {
      event: REALTIME_EVENTS.OFFER_UPDATED,
      store_id: storeId,
      dataset_version: datasetVersion,
      occurred_at: now.toISOString(),
    });

    return toOfferItem(updated, now);
  }

  async updateOfferStatus(
    storeId: string,
    userId: string,
    offerId: string,
    dto: UpdateOfferStatusDto,
  ): Promise<OfferItem> {
    const existing = await this.prisma.offer.findFirst({
      where: { id: offerId, store_id: storeId, deleted_at: null },
    });
    if (!existing) {
      throw new NotFoundException({
        error_code: 'OFFER_NOT_FOUND',
        message: 'Offer not found for this store',
      });
    }

    const now = new Date();
    const { updated, datasetVersion } = await this.prisma.$transaction(async (tx) => {
      const offer = await tx.offer.update({
        where: { id: offerId },
        data: { status: dto.status },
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
          action: 'OFFER_STATUS_CHANGED',
          entity_type: 'offer',
          entity_id: offerId,
          metadata_json: { status: dto.status },
        },
      });

      await this.notifications?.notifyStoreOwners(
        storeId,
        'OFFER_STATUS_CHANGED',
        `Offer "${offer.title}" ${dto.status === 'ACTIVE' ? 'activated' : 'paused'}.`,
        tx,
      );

      return { updated: offer, datasetVersion: store.dataset_version };
    });

    this.realtime.emitStoreEvent(storeId, {
      event: REALTIME_EVENTS.OFFER_UPDATED,
      store_id: storeId,
      dataset_version: datasetVersion,
      occurred_at: now.toISOString(),
    });

    return toOfferItem(updated, now);
  }

  async deleteOffer(
    storeId: string,
    userId: string,
    offerId: string,
  ): Promise<{ id: string; deleted: true }> {
    const existing = await this.prisma.offer.findFirst({
      where: { id: offerId, store_id: storeId, deleted_at: null },
    });
    if (!existing) {
      throw new NotFoundException({
        error_code: 'OFFER_NOT_FOUND',
        message: 'Offer not found for this store',
      });
    }

    const now = new Date();
    const datasetVersion = await this.prisma.$transaction(async (tx) => {
      await tx.offer.update({
        where: { id: offerId },
        data: { deleted_at: now },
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
          action: 'OFFER_DELETED',
          entity_type: 'offer',
          entity_id: offerId,
          metadata_json: { title: existing.title },
        },
      });

      await this.notifications?.notifyStoreOwners(
        storeId,
        'OFFER_DELETED',
        `Offer "${existing.title}" deleted.`,
        tx,
      );

      return store.dataset_version;
    });

    this.realtime.emitStoreEvent(storeId, {
      event: REALTIME_EVENTS.OFFER_DELETED,
      store_id: storeId,
      dataset_version: datasetVersion,
      occurred_at: now.toISOString(),
    });

    return { id: offerId, deleted: true };
  }
}

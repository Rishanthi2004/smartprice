import {
  BadRequestException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import {
  DEFAULT_DISPLAY_IMAGE_DURATION_SECONDS,
  DEFAULT_DISPLAY_THEME,
  DEFAULT_IMAGE_TRANSITION_MS,
  DEFAULT_LANGUAGE_MODE,
  DEFAULT_PAGE_DURATION_SECONDS,
  isValidDisplayThemeValue,
  normalizeDisplayThemeValue,
  REALTIME_EVENTS,
  type DisplayImageItem,
  type DisplayLayoutType,
  type DisplayThemeId,
  type LanguageMode,
  type StoreProfileData,
} from '@smartprice/shared';
import { PrismaService } from '../../prisma/prisma.service';
import {
  clampDisplayImageDurationSeconds,
  serializeDisplayImages,
} from '../../common/utils/display-images';
import { normalizeOptionalImageSource } from '../../common/utils/image-validation';
import { RealtimeGateway } from '../../realtime/realtime.gateway';
import { NotificationsService } from '../notifications/notifications.service';
import type { UpdateStoreProfileDto } from './stores.dto';

@Injectable()
export class StoresService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly realtime: RealtimeGateway,
    @Optional() private readonly notifications?: NotificationsService,
  ) {}

  async getStoreProfile(storeId: string): Promise<StoreProfileData> {
    const store = await this.prisma.store.findUnique({
      where: { id: storeId },
      include: { display_settings: true },
    });

    if (!store) {
      throw new NotFoundException({
        error_code: 'STORE_NOT_FOUND',
        message: 'Store profile not found',
      });
    }

    const ds = store.display_settings;
    const defaultImgDuration =
      ds?.image_display_duration_seconds ?? DEFAULT_DISPLAY_IMAGE_DURATION_SECONDS;
    const promoImages = serializeDisplayImages(
      ds?.promo_images,
      ds?.promo_image_url,
      defaultImgDuration,
    );
    const primaryEnabledUrl =
      promoImages.find((img) => img.enabled)?.image_url ?? null;

    return {
      id: store.id,
      store_name: store.store_name,
      logo_url: store.logo_url,
      address: store.address,
      timezone: store.timezone,
      preferred_language: store.preferred_language as LanguageMode,
      display_settings: {
        layout_type: (ds?.layout_type || 'FULL_PRICE_LIST') as DisplayLayoutType,
        language_mode: (ds?.language_mode ||
          store.preferred_language ||
          DEFAULT_LANGUAGE_MODE) as LanguageMode,
        page_duration_seconds:
          ds?.page_duration_seconds ?? DEFAULT_PAGE_DURATION_SECONDS,
        scroll_speed: ds?.scroll_speed ?? 1,
        rows_per_page: ds?.rows_per_page ?? 10,
        footer_text: ds?.footer_text ?? null,
        promo_image_url: ds?.promo_image_url ?? primaryEnabledUrl,
        promo_images: promoImages,
        image_display_duration_seconds: defaultImgDuration,
        image_transition_ms:
          ds?.image_transition_ms ?? DEFAULT_IMAGE_TRANSITION_MS,
        display_theme: normalizeDisplayThemeValue(
          ds?.display_theme || DEFAULT_DISPLAY_THEME,
        ) as DisplayThemeId,
      },
    };
  }

  async updateStoreProfile(
    storeId: string,
    userId: string,
    dto: UpdateStoreProfileDto,
  ): Promise<StoreProfileData> {
    const trimmedLogo = normalizeOptionalImageSource(
      dto.logo_url,
      'INVALID_LOGO_URL',
      'Store logo',
    );

    const dsInput = dto.display_settings;
    if (
      dsInput?.display_theme !== undefined &&
      !isValidDisplayThemeValue(dsInput.display_theme)
    ) {
      throw new BadRequestException({
        error_code: 'INVALID_DISPLAY_THEME',
        message: 'Display theme must be a supported colour preset or #RRGGBB hex code',
      });
    }

    const normalizedDisplayTheme =
      dsInput?.display_theme !== undefined
        ? normalizeDisplayThemeValue(dsInput.display_theme)
        : undefined;

    const defaultImgDuration = clampDisplayImageDurationSeconds(
      dsInput?.image_display_duration_seconds,
      DEFAULT_DISPLAY_IMAGE_DURATION_SECONDS,
    );

    let normalizedImages: DisplayImageItem[] | undefined;
    let derivedPrimaryUrl: string | null | undefined;

    if (dsInput?.promo_images !== undefined) {
      normalizedImages = dsInput.promo_images.map((item, idx) => {
        const cleanUrl = normalizeOptionalImageSource(
          item.image_url,
          'INVALID_DISPLAY_IMAGE_URL',
          `Display image #${idx + 1}`,
        );
        if (!cleanUrl) {
          throw new BadRequestException({
            error_code: 'INVALID_DISPLAY_IMAGE_URL',
            message: `Display image #${idx + 1} must be a valid JPG, PNG, or WebP image`,
          });
        }
        return {
          id: item.id.trim() || `img-${idx + 1}`,
          image_url: cleanUrl,
          duration_seconds: clampDisplayImageDurationSeconds(
            item.duration_seconds,
            defaultImgDuration,
          ),
          enabled: item.enabled !== false,
          sort_order:
            typeof item.sort_order === 'number' && Number.isFinite(item.sort_order)
              ? Math.round(item.sort_order)
              : idx,
        };
      });
      normalizedImages.sort((a, b) => a.sort_order - b.sort_order);
      normalizedImages = normalizedImages.map((img, idx) => ({
        ...img,
        sort_order: idx,
      }));
      derivedPrimaryUrl =
        normalizedImages.find((img) => img.enabled)?.image_url ?? null;
    } else if (dsInput?.promo_image_url !== undefined) {
      const trimmedPromoImage = normalizeOptionalImageSource(
        dsInput.promo_image_url,
        'INVALID_DISPLAY_IMAGE_URL',
        'Display image',
      );
      derivedPrimaryUrl = trimmedPromoImage ?? null;
      normalizedImages = derivedPrimaryUrl
        ? [
            {
              id: 'legacy-primary',
              image_url: derivedPrimaryUrl,
              duration_seconds: defaultImgDuration,
              enabled: true,
              sort_order: 0,
            },
          ]
        : [];
    }

    const updatedStore = await this.prisma.$transaction(async (tx) => {
      const store = await tx.store.update({
        where: { id: storeId },
        data: {
          store_name: dto.store_name.trim(),
          ...(dto.address !== undefined ? { address: dto.address?.trim() || null } : {}),
          ...(trimmedLogo !== undefined ? { logo_url: trimmedLogo } : {}),
          ...(dto.preferred_language ? { preferred_language: dto.preferred_language } : {}),
          ...(dto.timezone ? { timezone: dto.timezone } : {}),
          dataset_version: { increment: 1 },
        },
      });

      const ds = dto.display_settings;
      await tx.displaySetting.upsert({
        where: { store_id: storeId },
        create: {
          store_id: storeId,
          language_mode: ds?.language_mode ?? store.preferred_language,
          page_duration_seconds:
            ds?.page_duration_seconds ?? DEFAULT_PAGE_DURATION_SECONDS,
          scroll_speed: ds?.scroll_speed ?? 1,
          rows_per_page: ds?.rows_per_page ?? 10,
          footer_text: ds?.footer_text?.trim() || null,
          promo_image_url: derivedPrimaryUrl ?? null,
          ...(normalizedImages !== undefined
            ? { promo_images: normalizedImages as unknown as Prisma.InputJsonValue }
            : {}),
          image_display_duration_seconds: defaultImgDuration,
          image_transition_ms:
            ds?.image_transition_ms ?? DEFAULT_IMAGE_TRANSITION_MS,
          display_theme: normalizedDisplayTheme ?? DEFAULT_DISPLAY_THEME,
        },
        update: {
          ...(ds?.language_mode ? { language_mode: ds.language_mode } : {}),
          ...(ds?.page_duration_seconds !== undefined
            ? { page_duration_seconds: ds.page_duration_seconds }
            : {}),
          ...(ds?.scroll_speed !== undefined ? { scroll_speed: ds.scroll_speed } : {}),
          ...(ds?.rows_per_page !== undefined ? { rows_per_page: ds.rows_per_page } : {}),
          ...(ds?.footer_text !== undefined
            ? { footer_text: ds.footer_text?.trim() || null }
            : {}),
          ...(derivedPrimaryUrl !== undefined
            ? { promo_image_url: derivedPrimaryUrl }
            : {}),
          ...(normalizedImages !== undefined
            ? { promo_images: normalizedImages as unknown as Prisma.InputJsonValue }
            : {}),
          ...(ds?.image_display_duration_seconds !== undefined
            ? { image_display_duration_seconds: defaultImgDuration }
            : {}),
          ...(ds?.image_transition_ms !== undefined
            ? { image_transition_ms: ds.image_transition_ms }
            : {}),
          ...(normalizedDisplayTheme !== undefined
            ? { display_theme: normalizedDisplayTheme }
            : {}),
        },
      });

      await tx.auditLog.create({
        data: {
          store_id: storeId,
          actor_user_id: userId,
          action: 'STORE_SETTINGS_UPDATED',
          entity_type: 'store',
          entity_id: storeId,
        },
      });

      await this.notifications?.notifyStoreOwners(
        storeId,
        'STORE_SETTINGS_UPDATED',
        `Store settings and display preferences updated for "${store.store_name}".`,
        tx,
      );

      return store;
    });

    this.realtime.emitStoreEvent(storeId, {
      event: REALTIME_EVENTS.DISPLAY_SETTINGS_UPDATED,
      store_id: storeId,
      dataset_version: updatedStore.dataset_version,
      occurred_at: new Date().toISOString(),
    });

    return this.getStoreProfile(storeId);
  }
}

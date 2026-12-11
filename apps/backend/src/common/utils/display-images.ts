import {
  DEFAULT_DISPLAY_IMAGE_DURATION_SECONDS,
  MAX_DISPLAY_IMAGE_DURATION_SECONDS,
  MIN_DISPLAY_IMAGE_DURATION_SECONDS,
  type DisplayImageItem,
} from '@smartprice/shared';

export function clampDisplayImageDurationSeconds(
  raw: number | null | undefined,
  fallbackSeconds = DEFAULT_DISPLAY_IMAGE_DURATION_SECONDS,
): number {
  const base =
    typeof raw === 'number' && Number.isFinite(raw)
      ? Math.round(raw)
      : fallbackSeconds;
  return Math.min(
    Math.max(base, MIN_DISPLAY_IMAGE_DURATION_SECONDS),
    MAX_DISPLAY_IMAGE_DURATION_SECONDS,
  );
}

/**
 * Serializes stored display images into an ordered DisplayImageItem array,
 * falling back cleanly to legacy single promo_image_url if promo_images is null.
 */
export function serializeDisplayImages(
  rawPromoImages: unknown,
  fallbackPromoImageUrl: string | null | undefined,
  defaultDurationSeconds = DEFAULT_DISPLAY_IMAGE_DURATION_SECONDS,
): DisplayImageItem[] {
  const safeDefaultDuration = clampDisplayImageDurationSeconds(
    defaultDurationSeconds,
    DEFAULT_DISPLAY_IMAGE_DURATION_SECONDS,
  );

  if (Array.isArray(rawPromoImages)) {
    return rawPromoImages
      .map((entry, idx): DisplayImageItem | null => {
        if (!entry || typeof entry !== 'object') return null;
        const rec = entry as Record<string, unknown>;
        const imageUrl =
          typeof rec.image_url === 'string' ? rec.image_url.trim() : '';
        if (!imageUrl) return null;
        const id =
          typeof rec.id === 'string' && rec.id.trim()
            ? rec.id.trim()
            : `img-${idx + 1}`;
        const duration = clampDisplayImageDurationSeconds(
          typeof rec.duration_seconds === 'number'
            ? rec.duration_seconds
            : Number(rec.duration_seconds),
          safeDefaultDuration,
        );
        const enabled = rec.enabled !== false;
        const sortOrder =
          typeof rec.sort_order === 'number' && Number.isFinite(rec.sort_order)
            ? Math.round(rec.sort_order)
            : idx;

        return {
          id,
          image_url: imageUrl,
          duration_seconds: duration,
          enabled,
          sort_order: sortOrder,
        };
      })
      .filter((item): item is DisplayImageItem => item !== null)
      .sort((a, b) => a.sort_order - b.sort_order)
      .map((item, idx) => ({ ...item, sort_order: idx }));
  }

  const legacyUrl = fallbackPromoImageUrl?.trim() || '';
  if (legacyUrl) {
    return [
      {
        id: 'legacy-primary',
        image_url: legacyUrl,
        duration_seconds: safeDefaultDuration,
        enabled: true,
        sort_order: 0,
      },
    ];
  }

  return [];
}

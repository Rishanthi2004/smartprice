import {
  DEFAULT_DISPLAY_IMAGE_DURATION_SECONDS,
  DEFAULT_IMAGE_TRANSITION_MS,
  MAX_DISPLAY_IMAGE_DURATION_SECONDS,
  MAX_IMAGE_TRANSITION_MS,
  MIN_DISPLAY_IMAGE_DURATION_SECONDS,
  MIN_IMAGE_TRANSITION_MS,
  type DisplayDataset,
  type DisplayImageItem,
} from '@smartprice/shared';

export function resolveImageDurationMs(
  item: Pick<DisplayImageItem, 'duration_seconds'> | null | undefined,
  defaultSeconds?: number | null,
): number {
  const fallback =
    typeof defaultSeconds === 'number' && Number.isFinite(defaultSeconds)
      ? Math.round(defaultSeconds)
      : DEFAULT_DISPLAY_IMAGE_DURATION_SECONDS;
  const raw =
    item && typeof item.duration_seconds === 'number' && Number.isFinite(item.duration_seconds)
      ? Math.round(item.duration_seconds)
      : fallback;
  const clamped = Math.min(
    Math.max(raw, MIN_DISPLAY_IMAGE_DURATION_SECONDS),
    MAX_DISPLAY_IMAGE_DURATION_SECONDS,
  );
  return clamped * 1000;
}

export function resolveImageTransitionMs(transitionMs?: number | null): number {
  const raw =
    typeof transitionMs === 'number' && Number.isFinite(transitionMs)
      ? Math.round(transitionMs)
      : DEFAULT_IMAGE_TRANSITION_MS;
  return Math.min(Math.max(raw, MIN_IMAGE_TRANSITION_MS), MAX_IMAGE_TRANSITION_MS);
}

/**
 * Resolves ordered enabled promotional display images for the right TV showcase.
 * Preserves legacy single promo_image_url only when promo_images is not specified.
 */
export function getEnabledDisplayImages(
  settings: DisplayDataset['settings'] | null | undefined,
): DisplayImageItem[] {
  if (!settings) return [];
  const defaultSec = Math.min(
    Math.max(
      Math.round(
        settings.image_display_duration_seconds ??
          DEFAULT_DISPLAY_IMAGE_DURATION_SECONDS,
      ),
      MIN_DISPLAY_IMAGE_DURATION_SECONDS,
    ),
    MAX_DISPLAY_IMAGE_DURATION_SECONDS,
  );

  if (Array.isArray(settings.promo_images)) {
    return settings.promo_images
      .filter((img) => img && img.enabled !== false && Boolean(img.image_url?.trim()))
      .slice()
      .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0))
      .map((img, idx) => ({
        id: img.id || `img-${idx + 1}`,
        image_url: img.image_url.trim(),
        duration_seconds: Math.round(resolveImageDurationMs(img, defaultSec) / 1000),
        enabled: true,
        sort_order: idx,
      }));
  }

  const legacyUrl = settings.promo_image_url?.trim() || '';
  if (!legacyUrl) return [];
  return [
    {
      id: 'legacy-primary',
      image_url: legacyUrl,
      duration_seconds: defaultSec,
      enabled: true,
      sort_order: 0,
    },
  ];
}

export function getNextImageIndex(currentIndex: number, totalImages: number): number {
  if (totalImages <= 1) return 0;
  const safeCurrent = ((currentIndex % totalImages) + totalImages) % totalImages;
  return (safeCurrent + 1) % totalImages;
}

export function canRotateDisplayImages(
  enabledImageCount: number,
  isDocumentVisible: boolean,
): boolean {
  return enabledImageCount > 1 && isDocumentVisible;
}

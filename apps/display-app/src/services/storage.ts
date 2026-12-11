import type { DeviceExchangeResponse, DisplayDataset } from '@smartprice/shared';

const DATASET_STORAGE_PREFIX = 'smartprice_display_dataset_v1';
const LAST_SYNC_AT_PREFIX = 'smartprice_last_sync_at_v1';
const DEVICE_CREDENTIALS_KEY = 'smartprice_device_credentials_v1';

export type StoredDeviceCredentials = DeviceExchangeResponse;

interface ScopedDatasetEnvelope {
  store_id: string;
  device_id: string;
  dataset: DisplayDataset;
}

function getDatasetKey(storeId: string, deviceId: string): string {
  return `${DATASET_STORAGE_PREFIX}:${storeId}:${deviceId}`;
}

function getLastSyncKey(storeId: string, deviceId: string): string {
  return `${LAST_SYNC_AT_PREFIX}:${storeId}:${deviceId}`;
}

export function isValidDisplayDataset(candidate: unknown): candidate is DisplayDataset {
  if (!candidate || typeof candidate !== 'object') return false;
  const ds = candidate as Partial<DisplayDataset>;

  if (typeof ds.dataset_version !== 'number' || !Number.isFinite(ds.dataset_version)) {
    return false;
  }
  if (!ds.store || typeof ds.store.name !== 'string' || !ds.store.name.trim()) {
    return false;
  }
  if (
    !ds.settings ||
    typeof ds.settings.page_duration_seconds !== 'number' ||
    typeof ds.settings.rows_per_page !== 'number' ||
    (ds.settings.display_theme !== undefined &&
      ds.settings.display_theme !== null &&
      typeof ds.settings.display_theme !== 'string')
  ) {
    return false;
  }
  if (ds.settings.promo_images !== undefined) {
    if (!Array.isArray(ds.settings.promo_images)) return false;
    for (const img of ds.settings.promo_images) {
      if (
        !img ||
        typeof img.id !== 'string' ||
        typeof img.image_url !== 'string' ||
        typeof img.duration_seconds !== 'number' ||
        !Number.isFinite(img.duration_seconds) ||
        img.duration_seconds <= 0 ||
        typeof img.enabled !== 'boolean'
      ) {
        return false;
      }
    }
  }
  if (!Array.isArray(ds.products)) {
    return false;
  }

  for (const item of ds.products) {
    if (
      !item ||
      typeof item.id !== 'string' ||
      typeof item.name !== 'string' ||
      typeof item.unit !== 'string' ||
      typeof item.selling_price !== 'number' ||
      !Number.isFinite(item.selling_price) ||
      item.selling_price <= 0 ||
      (item.image_url !== undefined &&
        item.image_url !== null &&
        typeof item.image_url !== 'string')
    ) {
      return false;
    }
  }

  if (ds.offers !== undefined) {
    if (!Array.isArray(ds.offers)) return false;
    for (const offer of ds.offers) {
      if (
        !offer ||
        typeof offer.id !== 'string' ||
        typeof offer.title !== 'string' ||
        typeof offer.display_duration_seconds !== 'number' ||
        !Number.isFinite(offer.display_duration_seconds) ||
        (offer.repeat_after_seconds !== undefined &&
          (typeof offer.repeat_after_seconds !== 'number' ||
            !Number.isFinite(offer.repeat_after_seconds) ||
            offer.repeat_after_seconds <= 0)) ||
        (offer.background_color !== undefined &&
          offer.background_color !== null &&
          typeof offer.background_color !== 'string')
      ) {
        return false;
      }

      if (offer.promotion_type === 'POSTER') {
        if (typeof offer.image_url !== 'string' || !offer.image_url.trim()) {
          return false;
        }
      } else {
        if (
          typeof offer.product_name !== 'string' ||
          typeof offer.original_price !== 'number' ||
          !Number.isFinite(offer.original_price) ||
          offer.original_price <= 0 ||
          typeof offer.offer_price !== 'number' ||
          !Number.isFinite(offer.offer_price) ||
          offer.offer_price <= 0 ||
          offer.offer_price >= offer.original_price
        ) {
          return false;
        }
      }
    }
  }

  return true;
}

/**
 * Atomic, device/store-scoped local cache helper (SRS Section 7.4 & 10.3).
 * Replaces cached dataset only after full structural validation succeeds.
 */
export function loadCachedDataset(
  storeId: string,
  deviceId: string,
): DisplayDataset | null {
  try {
    const raw = localStorage.getItem(getDatasetKey(storeId, deviceId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<ScopedDatasetEnvelope>;
    if (
      parsed.store_id !== storeId ||
      parsed.device_id !== deviceId ||
      !isValidDisplayDataset(parsed.dataset)
    ) {
      return null;
    }
    return parsed.dataset;
  } catch {
    return null;
  }
}

export function saveCachedDataset(
  storeId: string,
  deviceId: string,
  dataset: DisplayDataset,
): boolean {
  if (!storeId || !deviceId || !isValidDisplayDataset(dataset)) {
    return false;
  }
  const envelope: ScopedDatasetEnvelope = {
    store_id: storeId,
    device_id: deviceId,
    dataset,
  };
  localStorage.setItem(getDatasetKey(storeId, deviceId), JSON.stringify(envelope));
  return true;
}

export function clearCachedDataset(storeId: string, deviceId: string): void {
  localStorage.removeItem(getDatasetKey(storeId, deviceId));
  localStorage.removeItem(getLastSyncKey(storeId, deviceId));
}

export function loadLastSyncAt(storeId: string, deviceId: string): string | null {
  return localStorage.getItem(getLastSyncKey(storeId, deviceId));
}

export function saveLastSyncAt(storeId: string, deviceId: string, iso: string): void {
  localStorage.setItem(getLastSyncKey(storeId, deviceId), iso);
}

export function getDeviceCredentials(): StoredDeviceCredentials | null {
  try {
    const raw = localStorage.getItem(DEVICE_CREDENTIALS_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StoredDeviceCredentials;
    if (!parsed.device_id || !parsed.device_token || !parsed.store_id) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function saveDeviceCredentials(creds: StoredDeviceCredentials): void {
  localStorage.setItem(DEVICE_CREDENTIALS_KEY, JSON.stringify(creds));
}

export function clearDeviceCredentials(): void {
  localStorage.removeItem(DEVICE_CREDENTIALS_KEY);
}

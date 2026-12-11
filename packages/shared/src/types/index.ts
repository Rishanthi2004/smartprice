import type {
  DeviceStatus,
  DisplayLayoutType,
  LanguageMode,
  OfferEffectiveStatus,
  OfferKind,
  OfferStatus,
  PromotionType,
  RealtimeEventType,
  StoreStatus,
  UserRole,
  UserStatus,
} from '../constants';

export interface ApiErrorResponse {
  error_code: string;
  message: string;
  details?: Record<string, unknown> | string[];
  request_id: string;
}

export interface ApiSuccessResponse<T> {
  success: true;
  message?: string;
  data: T;
}

export interface AuthStoreSummary {
  id: string;
  store_name: string;
  logo_url: string | null;
  preferred_language: LanguageMode;
  timezone: string;
}

export interface AuthUser {
  id: string;
  store_id: string | null;
  full_name: string;
  email: string;
  role: UserRole;
  password_reset_required: boolean;
  last_login_at: string | null;
  store: AuthStoreSummary | null;
}

export interface AuthSessionPayload {
  access_token: string;
  user: AuthUser;
}

export interface RecentPriceChangeItem {
  id: string;
  product_id: string;
  product_name: string;
  unit: string;
  old_selling_price: number | null;
  new_selling_price: number;
  old_offer_price: number | null;
  new_offer_price: number | null;
  changed_by_name: string;
  changed_at: string;
}

export type DeviceSyncStatus = 'PENDING' | 'SUCCESS' | 'FAILED';

export interface DeviceSyncSummaryItem {
  id: string;
  device_id: string;
  device_name: string;
  device_code: string;
  device_status: DeviceStatus;
  sync_version: number;
  sync_status: DeviceSyncStatus;
  error_code: string | null;
  started_at: string;
  completed_at: string | null;
}

export interface DashboardSummary {
  total_products: number;
  active_categories: number;
  paired_displays: number;
  online_displays: number;
  offline_displays: number;
  language_mode: LanguageMode;
  recent_price_changes: RecentPriceChangeItem[];
  recent_device_syncs: DeviceSyncSummaryItem[];
}

export type DisplayThemePresetId =
  | 'green'
  | 'emerald'
  | 'teal'
  | 'cyan'
  | 'sky'
  | 'blue'
  | 'navy'
  | 'indigo'
  | 'purple'
  | 'magenta'
  | 'pink'
  | 'rose'
  | 'red'
  | 'maroon'
  | 'orange'
  | 'amber'
  | 'brown'
  | 'black';

export type DisplayThemeId = DisplayThemePresetId | `#${string}`;

export interface DisplayThemePalette {
  id: DisplayThemeId;
  label: string;
  swatchHex: string;
  pageBgGradient: string;
  borderHex: string;
  logoGradient: string;
  accentTextHex: string;
  accentDarkTextHex: string;
  softBgHex: string;
  softBorderHex: string;
  tableHeaderGradient: string;
  tableHeaderBorderHex: string;
  rowOddBgHex: string;
  primaryAccentHex: string;
  offerBadgeBgHex: string;
  offerBadgeTextHex: string;
  priceHighlightHex: string;
  buttonBgHex: string;
  buttonHoverBgHex: string;
  buttonBorderHex: string;
  buttonTextHex: string;
}

export interface DisplayImageItem {
  id: string;
  image_url: string;
  duration_seconds: number;
  enabled: boolean;
  sort_order: number;
}

export interface StoreProfileData {
  id: string;
  store_name: string;
  logo_url: string | null;
  address: string | null;
  timezone: string;
  preferred_language: LanguageMode;
  display_settings: {
    layout_type: DisplayLayoutType;
    language_mode: LanguageMode;
    page_duration_seconds: number;
    scroll_speed: number;
    rows_per_page: number;
    footer_text: string | null;
    promo_image_url?: string | null;
    promo_images?: DisplayImageItem[];
    image_display_duration_seconds?: number;
    image_transition_ms?: number;
    display_theme?: DisplayThemeId;
  };
}

export interface StoreOwnerSummary {
  id: string;
  full_name: string;
  email: string;
  phone: string | null;
  status: UserStatus;
  password_reset_required: boolean;
  last_login_at: string | null;
}

export interface PlatformStoreItem {
  id: string;
  store_name: string;
  address: string | null;
  logo_url: string | null;
  timezone: string;
  preferred_language: LanguageMode;
  status: StoreStatus;
  owner_count: number;
  product_count: number;
  display_count: number;
  owners: StoreOwnerSummary[];
  created_at: string;
  updated_at: string;
}

export interface PlatformStoreDetail extends PlatformStoreItem {
  display_settings: {
    language_mode: LanguageMode;
    page_duration_seconds: number;
    rows_per_page: number;
  } | null;
}

export interface CreateStoreWithOwnerResult {
  store: PlatformStoreItem;
  owner: PlatformOwnerItem;
}

export interface PlatformOwnerItem {
  id: string;
  full_name: string;
  email: string;
  phone: string | null;
  store_id: string | null;
  store_name: string | null;
  status: UserStatus;
  password_reset_required: boolean;
  last_login_at: string | null;
  created_at: string;
}

export interface PlatformAdminItem {
  id: string;
  full_name: string;
  email: string;
  status: UserStatus;
  last_login_at: string | null;
  created_at: string;
}

export interface GlobalDeviceItem {
  id: string;
  store_id: string;
  store_name: string;
  device_name: string;
  device_code: string;
  status: DeviceStatus;
  paired_at: string;
  last_seen_at: string | null;
  last_sync_at: string | null;
  revoked_at: string | null;
  app_version: string | null;
  latest_sync_status: 'PENDING' | 'SUCCESS' | 'FAILED' | null;
  latest_error_code: string | null;
}

export interface PlatformAuditLogItem {
  id: string;
  store_id: string | null;
  store_name: string | null;
  actor_user_id: string | null;
  actor_name: string | null;
  actor_email: string | null;
  actor_role: UserRole | null;
  action: string;
  entity_type: string;
  entity_id: string | null;
  metadata_json: Record<string, unknown> | null;
  created_at: string;
}

export interface PlatformMonitoringSummary {
  backend_status: 'ok';
  database_status: 'connected' | 'disconnected';
  checked_at: string;
  devices_by_status: Record<DeviceStatus, number>;
  recent_sync_failures: Array<{
    id: string;
    store_name: string;
    device_name: string;
    device_code: string;
    sync_version: number;
    error_code: string | null;
    started_at: string;
  }>;
}

export interface PlatformSettingsData {
  id: string;
  platform_name: string;
  support_email: string;
  default_language: LanguageMode;
  default_timezone: string;
  default_page_duration_seconds: number;
  default_rows_per_page: number;
  updated_at: string;
}

export interface SuperAdminDashboardSummary {
  total_stores: number;
  active_stores: number;
  suspended_stores: number;
  total_owners: number;
  total_super_admins: number;
  total_paired_displays: number;
  online_displays: number;
  offline_displays: number;
  recent_audit_logs: PlatformAuditLogItem[];
}

export interface CategoryItem {
  id: string;
  store_id: string;
  category_name: string;
  sort_order: number;
  is_active: boolean;
  product_count: number;
  created_at: string;
  updated_at: string;
}

export interface ProductItem {
  id: string;
  store_id: string;
  category_id: string;
  category_name: string;
  sku: string | null;
  product_name: string;
  unit: string;
  description: string | null;
  image_url: string | null;
  is_active: boolean;
  display_enabled: boolean;
  display_order: number;
  selling_price: number;
  offer_price: number | null;
  currency_code: string;
  price_updated_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface PaginatedProductsResponse {
  items: ProductItem[];
  total: number;
  page: number;
  limit: number;
}

export interface UpdatePriceResponse {
  update_id: string;
  product_id: string;
  selling_price: number;
  offer_price: number | null;
  dataset_version: number;
  updated_at: string;
  sync_status: 'PENDING' | 'SYNCED';
}

export interface ProductPriceHistoryItem {
  id: string;
  store_id: string;
  product_id: string;
  old_selling_price: number | null;
  new_selling_price: number;
  old_offer_price: number | null;
  new_offer_price: number | null;
  changed_by: string;
  changed_by_name: string;
  changed_at: string;
  change_source: string;
}

export interface StorePriceHistoryItem extends ProductPriceHistoryItem {
  product_name: string;
  unit: string;
  sku: string | null;
}

export interface PaginatedPriceHistoryResponse {
  items: StorePriceHistoryItem[];
  total: number;
  page: number;
  limit: number;
}

export interface PreviewCategory {
  id: string;
  category_name: string;
  sort_order: number;
  is_active: boolean;
  product_count: number;
}

export interface PreviewProduct {
  id: string;
  sku: string | null;
  product_name: string;
  category_name: string;
  unit: string;
  selling_price: number;
  offer_price: number | null;
  is_active: boolean;
  display_enabled: boolean;
}

export interface PreviewDisplayDevice {
  id: string;
  device_name: string;
  device_code: string;
  status: DeviceStatus;
  last_sync_at: string | null;
  app_version: string | null;
}

export interface DisplayDeviceItem {
  id: string;
  store_id: string;
  device_name: string;
  device_code: string;
  status: DeviceStatus;
  paired_at: string;
  last_seen_at: string | null;
  last_sync_at: string | null;
  revoked_at: string | null;
  app_version: string | null;
  latest_sync_status: 'PENDING' | 'SUCCESS' | 'FAILED' | null;
  latest_error_code: string | null;
}

export interface PairingCodeItem {
  id: string;
  code: string;
  device_name: string | null;
  status: 'PENDING' | 'CONFIRMED' | 'EXCHANGED' | 'EXPIRED' | 'CANCELLED';
  expires_at: string;
  created_at: string;
}

export interface StoreDisplaysResponse {
  devices: DisplayDeviceItem[];
  pairing_codes: PairingCodeItem[];
}

export interface DeviceExchangeResponse {
  device_id: string;
  device_code: string;
  device_name: string;
  store_id: string;
  store_name: string;
  device_token: string;
  device_secret?: string;
  paired_at: string;
}

export interface QrPairingRequestPayload {
  device_label?: string;
  app_version?: string;
  screen_resolution?: string;
}

export interface QrPairingRequestResponse {
  pairing_id: string;
  qr_token: string;
  qr_payload: string;
  manual_code: string;
  status: 'PENDING';
  expires_at: string;
  ttl_seconds: number;
}

export interface QrPairingValidateResponse {
  pairing_id: string;
  manual_code: string;
  status: 'PENDING' | 'CONFIRMED';
  expires_at: string;
  detected_device: {
    suggested_name: string;
    device_label: string | null;
    app_version: string | null;
    screen_resolution: string | null;
    requested_at: string;
  };
}

export interface QrPairingStatusResponse {
  pairing_id: string;
  status: 'PENDING' | 'CONFIRMED' | 'EXCHANGED' | 'EXPIRED' | 'CANCELLED';
  device_name: string | null;
  expires_at: string;
}

export interface DeviceStatusResponse {
  device_id: string;
  device_code: string;
  device_name: string;
  store_id: string;
  store_name: string;
  status: DeviceStatus;
  last_seen_at: string | null;
  last_sync_at: string | null;
}

export interface DisplayDatasetProduct {
  id: string;
  name: string;
  name_en: string;
  name_ta: string;
  unit: string;
  selling_price: number;
  offer_price: number | null;
  image_url?: string | null;
  display_enabled: boolean;
  display_order: number;
  category_id?: string;
  category_name?: string;
}

export interface DisplayDataset {
  dataset_version: number;
  generated_at: string;
  store: {
    name: string;
    logo_url: string | null;
    language_mode: LanguageMode;
  };
  settings: {
    layout: DisplayLayoutType;
    page_duration_seconds: number;
    rows_per_page: number;
    scroll_speed: number;
    footer_text: string | null;
    promo_image_url?: string | null;
    promo_images?: DisplayImageItem[];
    image_display_duration_seconds?: number;
    image_transition_ms?: number;
    display_theme?: DisplayThemeId;
  };
  products: DisplayDatasetProduct[];
  offers?: DisplayOfferItem[];
}

export interface BogoOfferConfig {
  main_product_id: string;
  main_product_name: string;
  main_product_image_url: string | null;
  main_product_price: number;
  buy_quantity: number;
  free_quantity: number;
  free_product_id: string;
  free_product_name: string;
  free_product_image_url: string | null;
  free_product_price: number;
}

export interface ComboOfferItemConfig {
  product_id: string;
  product_name: string;
  product_image_url: string | null;
  unit: string;
  unit_price: number;
  quantity: number;
}

export interface ComboOfferConfig {
  items: ComboOfferItemConfig[];
  combined_original_price: number;
  combo_price: number;
  savings_amount: number;
}

export type OfferConfig = BogoOfferConfig | ComboOfferConfig;

export interface OfferItem {
  id: string;
  store_id: string;
  promotion_type: PromotionType;
  offer_kind: OfferKind;
  offer_config: OfferConfig | null;
  title: string;
  description: string | null;
  product_name: string | null;
  image_url: string | null;
  original_price: number | null;
  offer_price: number | null;
  discount_percentage: number | null;
  starts_at: string | null;
  ends_at: string | null;
  display_duration_seconds: number;
  repeat_after_seconds: number;
  background_color: string | null;
  status: OfferStatus;
  effective_status: OfferEffectiveStatus;
  created_at: string;
  updated_at: string;
}

export interface OffersOverviewSummary {
  total: number;
  offers_count: number;
  posters_count: number;
  active: number;
  scheduled: number;
  paused: number;
  expired: number;
}

export interface PaginatedOffersResponse {
  items: OfferItem[];
  total: number;
  page: number;
  limit: number;
  summary: OffersOverviewSummary;
}

export interface DisplayOfferItem {
  id: string;
  promotion_type?: PromotionType;
  offer_kind?: OfferKind;
  offer_config?: OfferConfig | null;
  title: string;
  description: string | null;
  product_name: string | null;
  image_url: string | null;
  original_price: number | null;
  offer_price: number | null;
  discount_percentage: number | null;
  starts_at: string | null;
  ends_at: string | null;
  display_duration_seconds: number;
  repeat_after_seconds?: number;
  background_color?: string | null;
}

export interface DisplaySettingsResponse {
  dataset_version: number;
  generated_at: string;
  store: {
    name: string;
    logo_url: string | null;
    language_mode: LanguageMode;
  };
  settings: {
    layout: DisplayLayoutType;
    page_duration_seconds: number;
    rows_per_page: number;
    scroll_speed: number;
    footer_text: string | null;
    promo_image_url?: string | null;
    promo_images?: DisplayImageItem[];
    image_display_duration_seconds?: number;
    image_transition_ms?: number;
    display_theme?: DisplayThemeId;
  };
}

export interface RealtimeStoreEvent {
  event: RealtimeEventType;
  store_id: string;
  dataset_version: number;
  occurred_at: string;
  device_id?: string;
}

export interface OwnerNotificationItem {
  id: string;
  store_id: string;
  user_id: string;
  type: string;
  message: string;
  read_at: string | null;
  created_at: string;
}

export interface NotificationsListResponse {
  items: OwnerNotificationItem[];
  unread_count: number;
  total: number;
}

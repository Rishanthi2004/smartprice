import type {
  ApiErrorResponse,
  ApiSuccessResponse,
  AuthSessionPayload,
  AuthUser,
  CategoryItem,
  CreateStoreWithOwnerResult,
  DashboardSummary,
  DeviceStatus,
  DisplayDeviceItem,
  DisplayImageItem,
  DisplayThemeId,
  GlobalDeviceItem,
  LanguageMode,
  NotificationsListResponse,
  OfferConfig,
  OfferEffectiveStatus,
  OfferItem,
  OfferKind,
  OfferStatus,
  OwnerNotificationItem,
  PaginatedOffersResponse,
  PaginatedPriceHistoryResponse,
  PaginatedProductsResponse,
  PairingCodeItem,
  PlatformAdminItem,
  PlatformAuditLogItem,
  PlatformMonitoringSummary,
  PlatformOwnerItem,
  PlatformSettingsData,
  PlatformStoreDetail,
  PlatformStoreItem,
  ProductItem,
  ProductPriceHistoryItem,
  PromotionType,
  QrPairingValidateResponse,
  StoreDisplaysResponse,
  StoreProfileData,
  StoreStatus,
  SuperAdminDashboardSummary,
  UpdatePriceResponse,
  UserRole,
  UserStatus,
} from '@smartprice/shared';

const API_BASE =
  process.env.NEXT_PUBLIC_API_URL ||
  (process.env.NODE_ENV === 'production' ? '/api/v1' : 'http://localhost:4000/api/v1');

export function getHomeRouteForRole(role: UserRole): string {
  return role === 'SUPER_ADMIN' ? '/super-admin' : '/dashboard';
}

export class ApiClientError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(message: string, status = 500, code = 'API_ERROR') {
    super(message);
    this.status = status;
    this.code = code;
  }
}

let refreshPromise: Promise<boolean> | null = null;

async function attemptRefresh(): Promise<boolean> {
  if (!refreshPromise) {
    refreshPromise = fetch(`${API_BASE}/auth/refresh`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    })
      .then((res) => res.ok)
      .catch(() => false)
      .finally(() => {
        refreshPromise = null;
      });
  }
  return refreshPromise;
}

async function request<T>(
  path: string,
  options: RequestInit = {},
  retryOnUnauthorized = true,
): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
  });

  if (
    res.status === 401 &&
    retryOnUnauthorized &&
    !path.startsWith('/auth/login') &&
    !path.startsWith('/auth/refresh')
  ) {
    const refreshed = await attemptRefresh();
    if (refreshed) {
      return request<T>(path, options, false);
    }
  }

  const json = await res.json().catch(() => null);

  if (!res.ok) {
    const err = json as ApiErrorResponse | null;
    if (
      res.status === 403 &&
      err?.error_code === 'PASSWORD_CHANGE_REQUIRED' &&
      typeof window !== 'undefined' &&
      window.location.pathname !== '/change-password' &&
      window.location.pathname !== '/login'
    ) {
      window.location.assign('/change-password');
    }
    throw new ApiClientError(
      err?.message || `Request failed (${res.status})`,
      res.status,
      err?.error_code || 'REQUEST_FAILED',
    );
  }

  const ok = json as ApiSuccessResponse<T>;
  return ok.data;
}

export const api = {
  login(email: string, password: string): Promise<AuthSessionPayload> {
    return request<AuthSessionPayload>(
      '/auth/login',
      {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      },
      false,
    );
  },

  logout(): Promise<null> {
    return request<null>(
      '/auth/logout',
      {
        method: 'POST',
        body: JSON.stringify({}),
      },
      false,
    );
  },

  getMe(): Promise<AuthUser> {
    return request<AuthUser>('/auth/me');
  },

  changePassword(
    currentPassword: string,
    newPassword: string,
  ): Promise<AuthSessionPayload> {
    return request<AuthSessionPayload>('/auth/change-password', {
      method: 'POST',
      body: JSON.stringify({
        current_password: currentPassword,
        new_password: newPassword,
      }),
    });
  },

  getDashboard(): Promise<DashboardSummary> {
    return request<DashboardSummary>('/dashboard');
  },

  getStore(): Promise<StoreProfileData> {
    return request<StoreProfileData>('/store');
  },

  updateStore(payload: {
    store_name: string;
    address: string | null;
    logo_url?: string | null;
    preferred_language: LanguageMode;
    display_settings: {
      language_mode: LanguageMode;
      page_duration_seconds: number;
      scroll_speed?: number;
      rows_per_page: number;
      footer_text: string | null;
      promo_image_url?: string | null;
      promo_images?: DisplayImageItem[];
      image_display_duration_seconds?: number;
      image_transition_ms?: number;
      display_theme?: DisplayThemeId;
    };
  }): Promise<StoreProfileData> {
    return request<StoreProfileData>('/store', {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  },

  listNotifications(limit = 50): Promise<NotificationsListResponse> {
    return request<NotificationsListResponse>(`/notifications?limit=${limit}`);
  },

  markNotificationRead(id: string): Promise<OwnerNotificationItem> {
    return request<OwnerNotificationItem>(`/notifications/${id}/read`, {
      method: 'PATCH',
      body: JSON.stringify({}),
    });
  },

  markAllNotificationsRead(): Promise<{ updated_count: number }> {
    return request<{ updated_count: number }>('/notifications/read-all', {
      method: 'POST',
      body: JSON.stringify({}),
    });
  },

  deleteNotificationsByPeriod(params: {
    from_date: string;
    to_date: string;
  }): Promise<{ deleted_count: number; from_date: string; to_date: string }> {
    const query = new URLSearchParams({
      from_date: params.from_date,
      to_date: params.to_date,
    });
    return request<{ deleted_count: number; from_date: string; to_date: string }>(
      `/notifications?${query.toString()}`,
      {
        method: 'DELETE',
      },
    );
  },

  listCategories(params?: {
    search?: string;
    status?: 'ALL' | 'ACTIVE' | 'INACTIVE';
  }): Promise<CategoryItem[]> {
    const query = new URLSearchParams();
    if (params?.search) query.set('search', params.search);
    if (params?.status && params.status !== 'ALL') query.set('status', params.status);
    const qs = query.toString();
    return request<CategoryItem[]>(`/categories${qs ? `?${qs}` : ''}`);
  },

  createCategory(payload: {
    category_name: string;
    sort_order?: number;
  }): Promise<CategoryItem> {
    return request<CategoryItem>('/categories', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  updateCategory(
    id: string,
    payload: { category_name: string; sort_order?: number },
  ): Promise<CategoryItem> {
    return request<CategoryItem>(`/categories/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  },

  updateCategoryStatus(id: string, isActive: boolean): Promise<CategoryItem> {
    return request<CategoryItem>(`/categories/${id}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ is_active: isActive }),
    });
  },

  listProducts(params?: {
    search?: string;
    category_id?: string;
    status?: 'ALL' | 'ACTIVE' | 'INACTIVE';
    page?: number;
    limit?: number;
  }): Promise<PaginatedProductsResponse> {
    const query = new URLSearchParams();
    if (params?.search) query.set('search', params.search);
    if (params?.category_id && params.category_id !== 'ALL') {
      query.set('category_id', params.category_id);
    }
    if (params?.status && params.status !== 'ALL') query.set('status', params.status);
    if (params?.page) query.set('page', String(params.page));
    if (params?.limit) query.set('limit', String(params.limit));
    const qs = query.toString();
    return request<PaginatedProductsResponse>(`/products${qs ? `?${qs}` : ''}`);
  },

  createProduct(payload: {
    product_name: string;
    category_id: string;
    unit: string;
    selling_price: number;
    offer_price?: number | null;
    sku?: string | null;
    description?: string | null;
    image_url?: string | null;
    display_enabled?: boolean;
  }): Promise<ProductItem> {
    return request<ProductItem>('/products', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  updateProduct(
    id: string,
    payload: {
      product_name: string;
      category_id: string;
      unit: string;
      selling_price?: number;
      offer_price?: number | null;
      sku?: string | null;
      description?: string | null;
      image_url?: string | null;
      display_enabled?: boolean;
      is_active?: boolean;
    },
  ): Promise<ProductItem> {
    return request<ProductItem>(`/products/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  },

  updateProductStatus(id: string, isActive: boolean): Promise<ProductItem> {
    return request<ProductItem>(`/products/${id}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ is_active: isActive }),
    });
  },

  updateProductPrice(
    id: string,
    payload: {
      selling_price: number;
      offer_price: number | null;
      confirm_change: boolean;
    },
  ): Promise<UpdatePriceResponse> {
    return request<UpdatePriceResponse>(`/products/${id}/price`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  },

  deleteProduct(id: string): Promise<{ id: string; deleted_at: string }> {
    return request<{ id: string; deleted_at: string }>(`/products/${id}`, {
      method: 'DELETE',
    });
  },

  getProductPriceHistory(id: string): Promise<ProductPriceHistoryItem[]> {
    return request<ProductPriceHistoryItem[]>(`/products/${id}/price-history`);
  },

  listOffers(params?: {
    search?: string;
    status?: 'ALL' | OfferEffectiveStatus;
    type?: 'ALL' | PromotionType;
    page?: number;
    limit?: number;
  }): Promise<PaginatedOffersResponse> {
    const query = new URLSearchParams();
    if (params?.search) query.set('search', params.search);
    if (params?.status && params.status !== 'ALL') query.set('status', params.status);
    if (params?.type && params.type !== 'ALL') query.set('type', params.type);
    if (params?.page) query.set('page', String(params.page));
    if (params?.limit) query.set('limit', String(params.limit));
    const qs = query.toString();
    return request<PaginatedOffersResponse>(`/offers${qs ? `?${qs}` : ''}`);
  },

  createOffer(payload: {
    promotion_type?: PromotionType;
    offer_kind?: OfferKind;
    offer_config?: OfferConfig | null;
    title?: string;
    description?: string | null;
    product_name?: string | null;
    image_url?: string | null;
    original_price?: number | null;
    offer_price?: number | null;
    discount_percentage?: number | null;
    starts_at?: string | null;
    ends_at?: string | null;
    display_duration_seconds: number;
    repeat_after_seconds: number;
    background_color?: string | null;
    status: OfferStatus;
  }): Promise<OfferItem> {
    return request<OfferItem>('/offers', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  updateOffer(
    id: string,
    payload: {
      promotion_type?: PromotionType;
      offer_kind?: OfferKind;
      offer_config?: OfferConfig | null;
      title?: string;
      description?: string | null;
      product_name?: string | null;
      image_url?: string | null;
      original_price?: number | null;
      offer_price?: number | null;
      discount_percentage?: number | null;
      starts_at?: string | null;
      ends_at?: string | null;
      display_duration_seconds: number;
      repeat_after_seconds: number;
      background_color?: string | null;
      status: OfferStatus;
    },
  ): Promise<OfferItem> {
    return request<OfferItem>(`/offers/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  },

  updateOfferStatus(id: string, status: OfferStatus): Promise<OfferItem> {
    return request<OfferItem>(`/offers/${id}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
  },

  deleteOffer(id: string): Promise<{ id: string; deleted: true }> {
    return request<{ id: string; deleted: true }>(`/offers/${id}`, {
      method: 'DELETE',
    });
  },

  listPriceHistory(params?: {
    search?: string;
    product_id?: string;
    from_date?: string;
    to_date?: string;
    page?: number;
    limit?: number;
  }): Promise<PaginatedPriceHistoryResponse> {
    const query = new URLSearchParams();
    if (params?.search) query.set('search', params.search);
    if (params?.product_id) query.set('product_id', params.product_id);
    if (params?.from_date) query.set('from_date', params.from_date);
    if (params?.to_date) query.set('to_date', params.to_date);
    if (params?.page) query.set('page', String(params.page));
    if (params?.limit) query.set('limit', String(params.limit));
    const qs = query.toString();
    return request<PaginatedPriceHistoryResponse>(
      `/price-history${qs ? `?${qs}` : ''}`,
    );
  },

  deletePriceHistoryByPeriod(params: {
    from_date: string;
    to_date: string;
  }): Promise<{ deleted_count: number; from_date: string; to_date: string }> {
    const query = new URLSearchParams({
      from_date: params.from_date,
      to_date: params.to_date,
    });
    return request<{ deleted_count: number; from_date: string; to_date: string }>(
      `/price-history?${query.toString()}`,
      {
        method: 'DELETE',
      },
    );
  },

  listDisplays(params?: {
    search?: string;
    status?: 'ALL' | DeviceStatus;
  }): Promise<StoreDisplaysResponse> {
    const query = new URLSearchParams();
    if (params?.search) query.set('search', params.search);
    if (params?.status && params.status !== 'ALL') query.set('status', params.status);
    const qs = query.toString();
    return request<StoreDisplaysResponse>(`/displays${qs ? `?${qs}` : ''}`);
  },

  generateDisplayPairingCode(
    deviceName: string,
  ): Promise<PairingCodeItem & { ttl_seconds: number }> {
    return request<PairingCodeItem & { ttl_seconds: number }>(
      '/displays/generate-code',
      {
        method: 'POST',
        body: JSON.stringify({ device_name: deviceName }),
      },
    );
  },

  confirmDisplayPairing(
    code: string,
    deviceName: string,
  ): Promise<PairingCodeItem> {
    return request<PairingCodeItem>('/displays/pair', {
      method: 'POST',
      body: JSON.stringify({ code, device_name: deviceName }),
    });
  },

  validateQrPairing(qrToken: string): Promise<QrPairingValidateResponse> {
    return request<QrPairingValidateResponse>('/displays/qr/validate', {
      method: 'POST',
      body: JSON.stringify({ qr_token: qrToken }),
    });
  },

  confirmQrPairing(qrToken: string, deviceName: string): Promise<PairingCodeItem> {
    return request<PairingCodeItem>('/displays/qr/confirm', {
      method: 'POST',
      body: JSON.stringify({ qr_token: qrToken, device_name: deviceName }),
    });
  },

  revokeDisplay(id: string): Promise<DisplayDeviceItem> {
    return request<DisplayDeviceItem>(`/displays/${id}/revoke`, {
      method: 'POST',
      body: JSON.stringify({}),
    });
  },

  deleteDisplay(id: string): Promise<{ id: string; deleted: true }> {
    return request<{ id: string; deleted: true }>(`/displays/${id}`, {
      method: 'DELETE',
    });
  },
};

export const superAdminApi = {
  getDashboard(): Promise<SuperAdminDashboardSummary> {
    return request<SuperAdminDashboardSummary>('/super-admin/dashboard');
  },

  listStores(): Promise<PlatformStoreItem[]> {
    return request<PlatformStoreItem[]>('/super-admin/stores');
  },

  getStore(id: string): Promise<PlatformStoreDetail> {
    return request<PlatformStoreDetail>(`/super-admin/stores/${id}`);
  },

  createStore(payload: {
    store_name: string;
    address?: string | null;
    preferred_language?: LanguageMode;
    timezone?: string;
    owner_name: string;
    owner_email: string;
    owner_phone?: string | null;
    temporary_password: string;
  }): Promise<CreateStoreWithOwnerResult> {
    return request<CreateStoreWithOwnerResult>('/super-admin/stores', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  updateStore(
    id: string,
    payload: {
      store_name: string;
      address?: string | null;
      preferred_language?: LanguageMode;
      timezone?: string;
    },
  ): Promise<PlatformStoreItem> {
    return request<PlatformStoreItem>(`/super-admin/stores/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  },

  updateStoreStatus(id: string, status: StoreStatus): Promise<PlatformStoreItem> {
    return request<PlatformStoreItem>(`/super-admin/stores/${id}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
  },

  deleteStore(id: string): Promise<{ id: string; deleted: true }> {
    return request<{ id: string; deleted: true }>(`/super-admin/stores/${id}`, {
      method: 'DELETE',
    });
  },

  listOwners(): Promise<PlatformOwnerItem[]> {
    return request<PlatformOwnerItem[]>('/super-admin/owners');
  },

  createOwner(payload: {
    full_name: string;
    email: string;
    phone?: string | null;
    store_id: string;
    password: string;
  }): Promise<PlatformOwnerItem> {
    return request<PlatformOwnerItem>('/super-admin/owners', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  updateOwner(
    ownerId: string,
    payload: {
      full_name: string;
      email: string;
      phone?: string | null;
      store_id?: string;
    },
  ): Promise<PlatformOwnerItem> {
    return request<PlatformOwnerItem>(`/super-admin/owners/${ownerId}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  },

  assignOwnerStore(ownerId: string, storeId: string): Promise<PlatformOwnerItem> {
    return request<PlatformOwnerItem>(`/super-admin/owners/${ownerId}/assign-store`, {
      method: 'PATCH',
      body: JSON.stringify({ store_id: storeId }),
    });
  },

  updateOwnerStatus(ownerId: string, status: UserStatus): Promise<PlatformOwnerItem> {
    return request<PlatformOwnerItem>(`/super-admin/owners/${ownerId}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
  },

  resetOwnerPassword(ownerId: string, temporaryPassword: string): Promise<null> {
    return request<null>(`/super-admin/owners/${ownerId}/reset-password`, {
      method: 'POST',
      body: JSON.stringify({ temporary_password: temporaryPassword }),
    });
  },

  listAdmins(): Promise<PlatformAdminItem[]> {
    return request<PlatformAdminItem[]>('/super-admin/admins');
  },

  createAdmin(payload: {
    full_name: string;
    email: string;
    password: string;
  }): Promise<PlatformAdminItem> {
    return request<PlatformAdminItem>('/super-admin/admins', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  updateAdminStatus(adminId: string, status: UserStatus): Promise<PlatformAdminItem> {
    return request<PlatformAdminItem>(`/super-admin/admins/${adminId}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
  },

  listDevices(): Promise<GlobalDeviceItem[]> {
    return request<GlobalDeviceItem[]>('/super-admin/devices');
  },

  revokeDevice(deviceId: string): Promise<null> {
    return request<null>(`/super-admin/devices/${deviceId}/revoke`, {
      method: 'POST',
      body: JSON.stringify({}),
    });
  },

  getMonitoring(): Promise<PlatformMonitoringSummary> {
    return request<PlatformMonitoringSummary>('/super-admin/monitoring');
  },

  getAuditLogs(limit = 50): Promise<PlatformAuditLogItem[]> {
    return request<PlatformAuditLogItem[]>(`/super-admin/audit-logs?limit=${limit}`);
  },

  deleteAuditLogsByPeriod(range: {
    from_date: string;
    to_date: string;
  }): Promise<{ deleted_count: number; from_date: string; to_date: string }> {
    const qs = new URLSearchParams({
      from_date: range.from_date,
      to_date: range.to_date,
    });
    return request<{ deleted_count: number; from_date: string; to_date: string }>(
      `/super-admin/audit-logs?${qs.toString()}`,
      {
        method: 'DELETE',
      },
    );
  },

  getSettings(): Promise<PlatformSettingsData> {
    return request<PlatformSettingsData>('/super-admin/settings');
  },

  updateSettings(payload: {
    platform_name: string;
    support_email: string;
    default_language: LanguageMode;
    default_timezone: string;
    default_page_duration_seconds: number;
    default_rows_per_page: number;
  }): Promise<PlatformSettingsData> {
    return request<PlatformSettingsData>('/super-admin/settings', {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  },
};

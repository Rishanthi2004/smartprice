import type {
  ApiErrorResponse,
  ApiSuccessResponse,
  DeviceExchangeResponse,
  DeviceStatusResponse,
  DisplayDataset,
  DisplaySettingsResponse,
  PairingCodeItem,
  QrPairingRequestPayload,
  QrPairingRequestResponse,
  QrPairingStatusResponse,
} from '@smartprice/shared';

const API_BASE =
  import.meta.env.VITE_API_URL ||
  (import.meta.env.PROD
    ? typeof window !== 'undefined'
      ? `${window.location.origin}/api/v1`
      : '/api/v1'
    : 'http://localhost:4000/api/v1');
const APP_VERSION = import.meta.env.VITE_APP_VERSION || '1.0.0';

export class DisplayApiError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(message: string, status = 500, code = 'API_ERROR') {
    super(message);
    this.status = status;
    this.code = code;
  }
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
  });

  const json = await res.json().catch(() => null);
  if (!res.ok) {
    const err = json as ApiErrorResponse | null;
    throw new DisplayApiError(
      err?.message || `Request failed (${res.status})`,
      res.status,
      err?.error_code || 'REQUEST_FAILED',
    );
  }

  return (json as ApiSuccessResponse<T>).data;
}

export const displayApi = {
  requestPairingCode(): Promise<PairingCodeItem & { ttl_seconds: number }> {
    return request<PairingCodeItem & { ttl_seconds: number }>(
      '/displays/pairing-codes',
      {
        method: 'POST',
        body: JSON.stringify({}),
      },
    );
  },

  exchangePairingCode(code: string): Promise<DeviceExchangeResponse> {
    return request<DeviceExchangeResponse>('/displays/exchange', {
      method: 'POST',
      body: JSON.stringify({ code, app_version: APP_VERSION }),
    });
  },

  requestQrPairing(
    payload?: QrPairingRequestPayload,
  ): Promise<QrPairingRequestResponse> {
    return request<QrPairingRequestResponse>('/displays/qr/request', {
      method: 'POST',
      body: JSON.stringify({
        app_version: APP_VERSION,
        ...(payload || {}),
      }),
    });
  },

  getQrPairingStatus(qrToken: string): Promise<QrPairingStatusResponse> {
    return request<QrPairingStatusResponse>('/displays/qr/status', {
      method: 'POST',
      body: JSON.stringify({ qr_token: qrToken }),
    });
  },

  exchangeQrPairing(qrToken: string): Promise<DeviceExchangeResponse> {
    return request<DeviceExchangeResponse>('/displays/qr/exchange', {
      method: 'POST',
      body: JSON.stringify({ qr_token: qrToken, app_version: APP_VERSION }),
    });
  },

  getDisplayData(deviceToken: string): Promise<DisplayDataset> {
    return request<DisplayDataset>('/display/data', {
      headers: { Authorization: `Bearer ${deviceToken}` },
    });
  },

  getDisplaySettings(deviceToken: string): Promise<DisplaySettingsResponse> {
    return request<DisplaySettingsResponse>('/display/settings', {
      headers: { Authorization: `Bearer ${deviceToken}` },
    });
  },

  getStatus(deviceToken: string): Promise<DeviceStatusResponse> {
    return request<DeviceStatusResponse>('/display/status', {
      headers: { Authorization: `Bearer ${deviceToken}` },
    });
  },

  sendHeartbeat(deviceToken: string): Promise<DeviceStatusResponse> {
    return request<DeviceStatusResponse>('/display/heartbeat', {
      method: 'POST',
      headers: { Authorization: `Bearer ${deviceToken}` },
      body: JSON.stringify({ app_version: APP_VERSION }),
    });
  },

  reportSyncStatus(
    deviceToken: string,
    payload: {
      sync_version: number;
      sync_status: 'PENDING' | 'SUCCESS' | 'FAILED';
      error_code?: string | null;
    },
  ): Promise<DeviceStatusResponse> {
    return request<DeviceStatusResponse>('/display/sync-status', {
      method: 'POST',
      headers: { Authorization: `Bearer ${deviceToken}` },
      body: JSON.stringify(payload),
    });
  },
};

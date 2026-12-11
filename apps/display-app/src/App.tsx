import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  REALTIME_EVENTS,
  type DisplayDataset,
  type RealtimeStoreEvent,
} from '@smartprice/shared';
import { FullScreenOfferView } from './features/offers/FullScreenOfferView';
import {
  createInitialScheduleState,
  getEligibleOffers,
  getNextSchedulerWakeAtMs,
  reconcileScheduleState,
  resolvePriceListDwellMs,
} from './features/offers/offer-scheduler';
import { PairingView } from './features/pairing/PairingView';
import { PriceBoardView } from './features/price-board/PriceBoardView';
import { displayApi, DisplayApiError } from './services/api';
import { createDisplaySocket } from './services/socket';
import {
  clearCachedDataset,
  clearDeviceCredentials,
  getDeviceCredentials,
  loadCachedDataset,
  loadLastSyncAt,
  saveCachedDataset,
  saveLastSyncAt,
  type StoredDeviceCredentials,
} from './services/storage';

export function App() {
  const [credentials, setCredentials] = useState<StoredDeviceCredentials | null>(() =>
    getDeviceCredentials(),
  );
  const [dataset, setDataset] = useState<DisplayDataset | null>(() => {
    const creds = getDeviceCredentials();
    return creds ? loadCachedDataset(creds.store_id, creds.device_id) : null;
  });
  const [lastSyncAt, setLastSyncAt] = useState<string | null>(() => {
    const creds = getDeviceCredentials();
    return creds ? loadLastSyncAt(creds.store_id, creds.device_id) : null;
  });
  const [isOnline, setIsOnline] = useState<boolean>(
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );
  const [isSyncing, setIsSyncing] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const retryTimeoutRef = useRef<number | null>(null);
  const retryAttemptRef = useRef(0);
  const syncingRef = useRef(false);
  const datasetVersionRef = useRef<number | null>(dataset?.dataset_version ?? null);
  const socketConnectedRef = useRef(false);

  const totalPricePages = Math.max(
    1,
    Math.ceil(
      (dataset?.products.length ?? 0) /
        Math.max(1, dataset?.settings.rows_per_page ?? 10),
    ),
  );
  const priceListDwellMs = resolvePriceListDwellMs(
    dataset?.settings.page_duration_seconds,
    totalPricePages,
  );
  const [scheduleState, setScheduleState] = useState(() =>
    createInitialScheduleState(Date.now(), priceListDwellMs),
  );

  const handleRevoked = useCallback((creds: StoredDeviceCredentials) => {
    clearDeviceCredentials();
    clearCachedDataset(creds.store_id, creds.device_id);
    datasetVersionRef.current = null;
    setCredentials(null);
    setDataset(null);
    setLastSyncAt(null);
    setNotice('This display was revoked or deauthorized. Pair again to continue.');
  }, []);

  const syncDataset = useCallback(
    async (creds: StoredDeviceCredentials, minExpectedVersion?: number) => {
      if (syncingRef.current) return;
      if (
        minExpectedVersion !== undefined &&
        datasetVersionRef.current !== null &&
        datasetVersionRef.current >= minExpectedVersion
      ) {
        return;
      }

      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        setIsOnline(false);
        return;
      }

      syncingRef.current = true;
      setIsSyncing(true);

      try {
        const fresh = await displayApi.getDisplayData(creds.device_token);
        const saved = saveCachedDataset(creds.store_id, creds.device_id, fresh);
        if (!saved) {
          await displayApi
            .reportSyncStatus(creds.device_token, {
              sync_version: fresh?.dataset_version ?? 0,
              sync_status: 'FAILED',
              error_code: 'INVALID_DATASET_PAYLOAD',
            })
            .catch(() => {});
          return;
        }

        const syncedIso = new Date().toISOString();
        saveLastSyncAt(creds.store_id, creds.device_id, syncedIso);
        datasetVersionRef.current = fresh.dataset_version;
        setDataset(fresh);
        setLastSyncAt(syncedIso);
        setIsOnline(true);
        retryAttemptRef.current = 0;

        await displayApi
          .reportSyncStatus(creds.device_token, {
            sync_version: fresh.dataset_version,
            sync_status: 'SUCCESS',
          })
          .catch(() => {});
      } catch (err) {
        if (
          err instanceof DisplayApiError &&
          (err.code === 'DEVICE_REVOKED' ||
            err.code === 'DEVICE_NOT_FOUND' ||
            err.code === 'INVALID_DEVICE_TOKEN')
        ) {
          handleRevoked(creds);
          return;
        }

        setIsOnline(false);

        const attempt = Math.min(retryAttemptRef.current + 1, 6);
        retryAttemptRef.current = attempt;
        const baseDelay = Math.min(30000, 1000 * 2 ** attempt);
        const jitter = Math.floor(Math.random() * 1000);

        if (retryTimeoutRef.current) {
          window.clearTimeout(retryTimeoutRef.current);
        }
        retryTimeoutRef.current = window.setTimeout(() => {
          void syncDataset(creds);
        }, baseDelay + jitter);
      } finally {
        syncingRef.current = false;
        setIsSyncing(false);
      }
    },
    [handleRevoked],
  );

  useEffect(() => {
    if (!credentials) return;

    // Load device-scoped cache immediately on boot/restart (even when offline)
    const cached = loadCachedDataset(credentials.store_id, credentials.device_id);
    if (cached) {
      datasetVersionRef.current = cached.dataset_version;
      setDataset(cached);
      setLastSyncAt(loadLastSyncAt(credentials.store_id, credentials.device_id));
    }

    if (typeof navigator === 'undefined' || navigator.onLine) {
      void syncDataset(credentials);
    } else {
      setIsOnline(false);
    }

    const socket = createDisplaySocket(credentials.device_token);

    socket.on('connect', () => {
      socketConnectedRef.current = true;
      setIsOnline(true);
      void syncDataset(credentials);
    });

    socket.on('disconnect', () => {
      socketConnectedRef.current = false;
      setIsOnline(false);
    });

    socket.on('connect_error', () => {
      socketConnectedRef.current = false;
      setIsOnline(false);
    });

    const onDataChanged = (payload?: RealtimeStoreEvent) => {
      void syncDataset(credentials, payload?.dataset_version);
    };

    const onDeviceRevoked = (payload?: RealtimeStoreEvent) => {
      if (!payload?.device_id || payload.device_id === credentials.device_id) {
        handleRevoked(credentials);
      }
    };

    socket.on(REALTIME_EVENTS.PRODUCT_CREATED, onDataChanged);
    socket.on(REALTIME_EVENTS.PRODUCT_UPDATED, onDataChanged);
    socket.on(REALTIME_EVENTS.PRODUCT_PRICE_UPDATED, onDataChanged);
    socket.on(REALTIME_EVENTS.PRODUCT_DISABLED, onDataChanged);
    socket.on(REALTIME_EVENTS.DISPLAY_SETTINGS_UPDATED, onDataChanged);
    socket.on(REALTIME_EVENTS.OFFER_CREATED, onDataChanged);
    socket.on(REALTIME_EVENTS.OFFER_UPDATED, onDataChanged);
    socket.on(REALTIME_EVENTS.OFFER_DELETED, onDataChanged);
    socket.on(REALTIME_EVENTS.DEVICE_REVOKED, onDeviceRevoked);

    const handleBrowserOnline = () => {
      setIsOnline(true);
      void syncDataset(credentials);
    };
    const handleBrowserOffline = () => {
      setIsOnline(false);
    };

    window.addEventListener('online', handleBrowserOnline);
    window.addEventListener('offline', handleBrowserOffline);

    // Safe fallback polling if WebSocket drops; lightweight heartbeat when connected
    const fallbackTimer = window.setInterval(() => {
      if (typeof navigator !== 'undefined' && !navigator.onLine) return;
      if (!socketConnectedRef.current) {
        void syncDataset(credentials);
      } else {
        void displayApi.sendHeartbeat(credentials.device_token).catch(() => {});
      }
    }, 30000);

    return () => {
      if (retryTimeoutRef.current) {
        window.clearTimeout(retryTimeoutRef.current);
      }
      window.clearInterval(fallbackTimer);
      window.removeEventListener('online', handleBrowserOnline);
      window.removeEventListener('offline', handleBrowserOffline);
      socket.disconnect();
    };
  }, [credentials, syncDataset, handleRevoked]);

  const datasetOffers = dataset?.offers;
  const datasetVersion = dataset?.dataset_version ?? 0;

  // Reconcile immediately when offers dataset updates (pause, delete, edit, reconnect sync)
  useEffect(() => {
    setScheduleState((prev) =>
      reconcileScheduleState(prev, datasetOffers, Date.now(), priceListDwellMs),
    );
  }, [datasetOffers, datasetVersion, priceListDwellMs]);

  // Single display-level scheduler timer driven by next wake timestamp (handles per-item Repeat Offer After cooldowns)
  useEffect(() => {
    if (!credentials) return;

    const nowMs = Date.now();
    const wakeAtMs = getNextSchedulerWakeAtMs(scheduleState, datasetOffers, nowMs);
    if (wakeAtMs === null) {
      return;
    }

    const delayMs = Math.max(50, Math.min(wakeAtMs - nowMs, 2_147_483_647));
    const timer = window.setTimeout(() => {
      setScheduleState((prev) =>
        reconcileScheduleState(prev, datasetOffers, Date.now(), priceListDwellMs),
      );
    }, delayMs);

    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        setScheduleState((prev) =>
          reconcileScheduleState(prev, datasetOffers, Date.now(), priceListDwellMs),
        );
      }
    };
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [credentials, datasetOffers, scheduleState, priceListDwellMs]);

  const eligibleOffers = useMemo(
    () => getEligibleOffers(dataset?.offers, Date.now()),
    [dataset?.offers],
  );
  const activeOffer = useMemo(() => {
    if (scheduleState.mode !== 'OFFER' || !scheduleState.activeOfferId) {
      return null;
    }
    return eligibleOffers.find((o) => o.id === scheduleState.activeOfferId) ?? null;
  }, [scheduleState.mode, scheduleState.activeOfferId, eligibleOffers]);

  const eligibleOfferCount = eligibleOffers.length;
  const offerPosition = activeOffer
    ? Math.max(1, eligibleOffers.findIndex((o) => o.id === activeOffer.id) + 1)
    : 0;

  if (!credentials) {
    return (
      <main className="h-screen w-screen overflow-hidden bg-slate-50">
        <PairingView
          initialNotice={notice}
          onPaired={(creds) => {
            setNotice(null);
            datasetVersionRef.current = null;
            setCredentials(creds);
          }}
        />
      </main>
    );
  }

  if (activeOffer) {
    return (
      <FullScreenOfferView
        offer={activeOffer}
        storeName={dataset?.store.name || credentials.store_name}
        storeLogoUrl={dataset?.store.logo_url ?? null}
        deviceCode={credentials.device_code}
        isOnline={isOnline}
        isSyncing={isSyncing}
        lastSyncAt={lastSyncAt}
        offerPositionLabel={
          eligibleOfferCount > 1
            ? `Offer ${Math.min(offerPosition, eligibleOfferCount)} of ${eligibleOfferCount}`
            : undefined
        }
      />
    );
  }

  return (
    <PriceBoardView
      dataset={dataset}
      fallbackStoreName={credentials.store_name}
      deviceCode={credentials.device_code}
      isOnline={isOnline}
      isSyncing={isSyncing}
      lastSyncAt={lastSyncAt}
    />
  );
}

export default App;

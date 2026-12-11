import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import QRCode from 'qrcode';
import type {
  DeviceExchangeResponse,
  QrPairingRequestResponse,
} from '@smartprice/shared';
import { displayApi, DisplayApiError } from '../../services/api';
import { saveDeviceCredentials } from '../../services/storage';

interface PairingViewProps {
  initialNotice?: string | null;
  onPaired: (creds: DeviceExchangeResponse) => void;
}

type QrUiPhase = 'LOADING' | 'WAITING' | 'CONFIRMING' | 'PAIRED' | 'EXPIRED';

export function PairingView({ initialNotice, onPaired }: PairingViewProps) {
  const [qrSession, setQrSession] = useState<QrPairingRequestResponse | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [phase, setPhase] = useState<QrUiPhase>('LOADING');
  const [secondsLeft, setSecondsLeft] = useState(0);
  const [manualCode, setManualCode] = useState('');
  const [statusMessage, setStatusMessage] = useState<string | null>(
    initialNotice || 'Waiting for Store Owner approval...',
  );
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const exchangingRef = useRef(false);
  const autoRefreshingRef = useRef(false);

  const requestNewQr = useCallback(async () => {
    setError(null);
    setPhase('LOADING');
    exchangingRef.current = false;
    autoRefreshingRef.current = false;

    const screenRes =
      typeof window !== 'undefined'
        ? `${window.innerWidth}x${window.innerHeight}`
        : undefined;

    try {
      const data = await displayApi.requestQrPairing({
        device_label: screenRes ? `TV Display (${screenRes})` : 'SmartPrice TV Display',
        screen_resolution: screenRes,
      });

      const dataUrl = await QRCode.toDataURL(data.qr_payload, {
        width: 320,
        margin: 2,
        errorCorrectionLevel: 'M',
        color: {
          dark: '#0F172A',
          light: '#FFFFFF',
        },
      });

      setQrSession(data);
      setQrDataUrl(dataUrl);
      const remaining = Math.max(
        0,
        Math.floor((new Date(data.expires_at).getTime() - Date.now()) / 1000),
      );
      setSecondsLeft(remaining);
      setPhase('WAITING');
      setStatusMessage(
        initialNotice || 'Waiting for Store Owner approval via QR scan or fallback code...',
      );
    } catch (err) {
      setPhase('EXPIRED');
      setError(
        err instanceof DisplayApiError
          ? err.message
          : 'Unable to reach backend to generate QR pairing code.',
      );
    }
  }, [initialNotice]);

  useEffect(() => {
    void requestNewQr();
  }, [requestNewQr]);

  // Countdown timer + automatic refresh when expired
  useEffect(() => {
    if (!qrSession || phase === 'PAIRED' || phase === 'CONFIRMING') return;

    const timer = window.setInterval(() => {
      const remaining = Math.max(
        0,
        Math.floor((new Date(qrSession.expires_at).getTime() - Date.now()) / 1000),
      );
      setSecondsLeft(remaining);

      if (remaining <= 0 && !autoRefreshingRef.current && !exchangingRef.current) {
        autoRefreshingRef.current = true;
        setPhase('EXPIRED');
        setStatusMessage('QR code expired — generating a fresh QR code...');
        window.setTimeout(() => {
          void requestNewQr();
        }, 1000);
      }
    }, 1000);

    return () => window.clearInterval(timer);
  }, [qrSession, phase, requestNewQr]);

  // Poll QR pairing status and atomically exchange once Store Owner approves
  useEffect(() => {
    if (!qrSession || secondsLeft <= 0 || phase !== 'WAITING') return;

    const poller = window.setInterval(async () => {
      if (exchangingRef.current) return;

      try {
        const statusRes = await displayApi.getQrPairingStatus(qrSession.qr_token);
        if (statusRes.status === 'CONFIRMED') {
          exchangingRef.current = true;
          setPhase('CONFIRMING');
          setStatusMessage(
            `Approved${statusRes.device_name ? ` as "${statusRes.device_name}"` : ''}. Connecting price board...`,
          );

          const creds = await displayApi.exchangeQrPairing(qrSession.qr_token);
          saveDeviceCredentials(creds);
          setPhase('PAIRED');
          onPaired(creds);
        } else if (statusRes.status === 'EXPIRED' || statusRes.status === 'EXCHANGED') {
          if (!autoRefreshingRef.current) {
            autoRefreshingRef.current = true;
            setPhase('EXPIRED');
            void requestNewQr();
          }
        }
      } catch (err) {
        if (
          err instanceof DisplayApiError &&
          (err.code === 'QR_TOKEN_EXPIRED' || err.code === 'QR_TOKEN_ALREADY_USED')
        ) {
          exchangingRef.current = false;
          if (!autoRefreshingRef.current) {
            autoRefreshingRef.current = true;
            setPhase('EXPIRED');
            void requestNewQr();
          }
        }
      }
    }, 2500);

    return () => window.clearInterval(poller);
  }, [qrSession, secondsLeft, phase, onPaired, requestNewQr]);

  const handleManualExchange = async (e: FormEvent) => {
    e.preventDefault();
    const clean = manualCode.trim().toUpperCase();
    if (clean.length < 4) {
      setError('Enter the pairing code generated in the Store Owner Portal.');
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      const creds = await displayApi.exchangePairingCode(clean);
      saveDeviceCredentials(creds);
      setPhase('PAIRED');
      onPaired(creds);
    } catch (err) {
      setError(
        err instanceof DisplayApiError
          ? err.message
          : 'Failed to pair using the entered code.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  const mins = String(Math.floor(secondsLeft / 60)).padStart(2, '0');
  const secs = String(secondsLeft % 60).padStart(2, '0');

  const phaseBadge =
    phase === 'CONFIRMING' || phase === 'PAIRED'
      ? { label: 'PAIRED / CONNECTING', classes: 'bg-emerald-100 text-emerald-800 border-emerald-300' }
      : phase === 'EXPIRED'
        ? { label: 'EXPIRED — REFRESHING', classes: 'bg-amber-100 text-amber-800 border-amber-300' }
        : { label: 'WAITING FOR APPROVAL', classes: 'bg-slate-100 text-slate-800 border-slate-300' };

  return (
    <section className="flex h-full w-full items-center justify-center overflow-y-auto bg-slate-50 p-4 sm:p-6 lg:p-10">
      <div className="grid w-full max-w-5xl grid-cols-1 gap-6 rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8 lg:grid-cols-2 lg:gap-8 lg:p-10">
        {/* Left: Primary QR Pairing Panel */}
        <div className="flex flex-col justify-between border-b border-slate-200 pb-6 lg:border-r lg:border-b-0 lg:pr-8 lg:pb-0">
          <div>
            <div className="flex items-center gap-3">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-700 text-base font-extrabold text-white">
                ₹
              </div>
              <p className="text-xs font-bold uppercase tracking-widest text-emerald-700 sm:text-sm">
                DUROZEN SMARTPRICE • TV Kiosk
              </p>
            </div>
            <h1 className="mt-3 text-2xl font-bold text-slate-900 sm:text-3xl lg:text-4xl">
              Pair This TV Display
            </h1>
            <p className="mt-1.5 text-sm font-medium text-emerald-800 sm:text-base">
              Scan this QR code using the Owner Panel
            </p>
            <p className="mt-1 text-xs text-slate-500 sm:text-sm">
              Open <span className="font-semibold text-slate-700">Display Devices → Add Display Device → Scan QR Code</span> in the Owner Portal and approve this screen.
            </p>
          </div>

          <div className="my-5 flex flex-col items-center rounded-2xl border border-emerald-200 bg-emerald-50/60 p-5 text-center sm:p-6">
            <span
              className={`mb-3 inline-flex items-center rounded-full border px-3 py-1 text-[11px] font-bold uppercase tracking-wider ${phaseBadge.classes}`}
            >
              {phaseBadge.label}
            </span>

            {qrDataUrl && phase !== 'EXPIRED' ? (
              <div className="rounded-2xl border border-slate-200 bg-white p-3 shadow-xs">
                <img
                  src={qrDataUrl}
                  alt="Scan this QR code using the DUROZEN SMARTPRICE Owner Panel"
                  className="h-44 w-44 sm:h-52 sm:w-52 lg:h-56 lg:w-56"
                />
              </div>
            ) : (
              <div className="flex h-44 w-44 items-center justify-center rounded-2xl border border-slate-200 bg-white text-xs font-medium text-slate-500 sm:h-52 sm:w-52 lg:h-56 lg:w-56">
                {phase === 'EXPIRED' ? 'Refreshing QR code...' : 'Generating QR code...'}
              </div>
            )}

            <div className="mt-3 flex flex-wrap items-center justify-center gap-3 text-xs sm:text-sm">
              <span className="font-semibold text-slate-700">
                {secondsLeft > 0 ? `Expires in ${mins}:${secs}` : 'Expired'}
              </span>
              {qrSession && (
                <span className="rounded-lg border border-slate-200 bg-white px-2.5 py-0.5 font-mono text-xs font-bold tracking-wider text-slate-800">
                  Fallback Code: {qrSession.manual_code}
                </span>
              )}
            </div>
          </div>

          <div className="flex items-center justify-between gap-4">
            <p className="text-xs text-slate-600">{statusMessage || 'Ready to pair'}</p>
            <button
              type="button"
              onClick={() => void requestNewQr()}
              className="shrink-0 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 sm:text-sm"
            >
              Refresh QR
            </button>
          </div>
        </div>

        {/* Right: Manual Fallback Code Entry */}
        <div className="flex flex-col justify-center">
          <h2 className="text-xl font-bold text-slate-900 sm:text-2xl">
            Manual Pairing Option
          </h2>
          <p className="mt-2 text-sm text-slate-600">
            No camera available? Enter the 6-character code generated in{' '}
            <span className="font-semibold text-slate-800">
              Owner Portal → Display Devices → Generate Code
            </span>{' '}
            or ask the owner to type the TV fallback code shown on the left.
          </p>

          {error && (
            <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
              {error}
            </div>
          )}

          <form onSubmit={handleManualExchange} className="mt-6 space-y-4">
            <div>
              <label className="block text-sm font-medium text-slate-700">
                Owner-Generated Pairing Code
              </label>
              <input
                type="text"
                value={manualCode}
                onChange={(e) => setManualCode(e.target.value)}
                placeholder="Enter 6-character code"
                className="mt-1.5 w-full rounded-xl border border-slate-300 px-4 py-3 font-mono text-xl uppercase tracking-widest text-slate-900 focus:border-emerald-700 focus:outline-none sm:text-2xl"
              />
            </div>
            <button
              type="submit"
              disabled={submitting}
              className="w-full rounded-xl bg-emerald-700 px-5 py-3 text-base font-semibold text-white hover:bg-emerald-800 disabled:opacity-60"
            >
              {submitting ? 'Pairing Display...' : 'Pair This Display'}
            </button>
          </form>
        </div>
      </div>
    </section>
  );
}

'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  Camera,
  CheckCircle2,
  Copy,
  Monitor,
  Plus,
  QrCode,
  RefreshCw,
  Search,
  Trash2,
  Unplug,
} from 'lucide-react';
import type {
  DeviceStatus,
  DisplayDeviceItem,
  PairingCodeItem,
  QrPairingValidateResponse,
} from '@smartprice/shared';
import { AppShell } from '@/components/app-shell';
import { useAuth } from '@/components/auth-context';
import { QrScannerPanel } from '@/components/qr-scanner-panel';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { StatusBadge } from '@/components/ui/status-badge';
import { useToast } from '@/components/ui/toast-provider';
import { api, ApiClientError } from '@/lib/api';
import { formatStoreDateTime } from '@/lib/format';

export default function DisplaysPage() {
  const { user } = useAuth();
  const toast = useToast();
  const [devices, setDevices] = useState<DisplayDeviceItem[]>([]);
  const [pairingCodes, setPairingCodes] = useState<PairingCodeItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | DeviceStatus>('ALL');

  // Add / Pair modal state
  const [pairModalOpen, setPairModalOpen] = useState(false);
  const [pairMode, setPairMode] = useState<'scan' | 'enter' | 'generate'>('scan');
  const [deviceName, setDeviceName] = useState('');
  const [pairingCodeInput, setPairingCodeInput] = useState('');
  const [scannedToken, setScannedToken] = useState<string | null>(null);
  const [scannedDevice, setScannedDevice] =
    useState<QrPairingValidateResponse | null>(null);
  const [validatingQr, setValidatingQr] = useState(false);
  const [qrScanError, setQrScanError] = useState(false);
  const [qrConfirmed, setQrConfirmed] = useState(false);
  const [generatedCode, setGeneratedCode] = useState<
    (PairingCodeItem & { ttl_seconds: number }) | null
  >(null);

  const [revokeTarget, setRevokeTarget] = useState<DisplayDeviceItem | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<DisplayDeviceItem | null>(null);

  const loadDisplays = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.listDisplays({
        search: query.trim() || undefined,
        status: statusFilter,
      });
      setDevices(res.devices);
      setPairingCodes(res.pairing_codes);
    } catch (err) {
      toast.error(
        err instanceof ApiClientError
          ? err.message
          : 'Unable to load display devices from the server.',
      );
    } finally {
      setLoading(false);
    }
  }, [query, statusFilter, toast]);

  useEffect(() => {
    if (user?.role === 'STORE_OWNER') {
      void loadDisplays();
    }
  }, [user, loadDisplays]);

  const openPairModal = () => {
    setPairMode('scan');
    setDeviceName('');
    setPairingCodeInput('');
    setScannedToken(null);
    setScannedDevice(null);
    setValidatingQr(false);
    setQrScanError(false);
    setQrConfirmed(false);
    setGeneratedCode(null);
    setPairModalOpen(true);
  };

  const resetQrScan = () => {
    setScannedToken(null);
    setScannedDevice(null);
    setQrScanError(false);
    setQrConfirmed(false);
    setDeviceName('');
  };

  const handleQrDetected = useCallback(
    async (rawPayload: string) => {
      setQrScanError(false);
      setValidatingQr(true);
      try {
        const validated = await api.validateQrPairing(rawPayload);
        setScannedToken(rawPayload);
        setScannedDevice(validated);
        setDeviceName(validated.detected_device.suggested_name || '');
      } catch (err) {
        toast.error(
          err instanceof ApiClientError
            ? err.message
            : 'Scanned QR code is invalid or expired.',
        );
        setQrScanError(true);
        setScannedToken(null);
        setScannedDevice(null);
      } finally {
        setValidatingQr(false);
      }
    },
    [toast],
  );

  const handlePairSubmit = async (e: FormEvent) => {
    e.preventDefault();

    if (deviceName.trim().length < 2) {
      toast.error('Display name must be at least 2 characters.');
      return;
    }

    setSaving(true);
    try {
      if (pairMode === 'scan') {
        if (!scannedToken || !scannedDevice) {
          toast.error('Scan the QR code on your TV screen first.');
          setSaving(false);
          return;
        }
        await api.confirmQrPairing(scannedToken, deviceName.trim());
        setQrConfirmed(true);
        toast.success('Added successfully!');
        await loadDisplays();
        window.setTimeout(() => {
          void loadDisplays();
        }, 3000);
      } else if (pairMode === 'generate') {
        const created = await api.generateDisplayPairingCode(deviceName.trim());
        setGeneratedCode(created);
        toast.success('Saved successfully!');
        await loadDisplays();
      } else {
        const code = pairingCodeInput.trim().toUpperCase();
        if (code.length < 4) {
          toast.error('Enter the pairing code displayed on the TV screen.');
          setSaving(false);
          return;
        }
        await api.confirmDisplayPairing(code, deviceName.trim());
        setPairModalOpen(false);
        toast.success('Added successfully!');
        await loadDisplays();
      }
    } catch (err) {
      toast.error(
        err instanceof ApiClientError ? err.message : 'Failed to process pairing request.',
      );
    } finally {
      setSaving(false);
    }
  };

  const handleCopyCode = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      toast.success(`Copied pairing code ${code} to clipboard.`);
    } catch {
      toast.error('Unable to copy pairing code to clipboard.');
    }
  };

  const confirmDisconnect = async () => {
    if (!revokeTarget) return;
    setSaving(true);
    try {
      await api.revokeDisplay(revokeTarget.id);
      toast.success('Updated successfully!');
      setRevokeTarget(null);
      await loadDisplays();
    } catch (err) {
      toast.error(
        err instanceof ApiClientError ? err.message : 'Failed to disconnect device.',
      );
    } finally {
      setSaving(false);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setSaving(true);
    try {
      await api.deleteDisplay(deleteTarget.id);
      toast.success('Deleted successfully!');
      setDeleteTarget(null);
      await loadDisplays();
    } catch (err) {
      toast.error(
        err instanceof ApiClientError ? err.message : 'Failed to delete device.',
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <AppShell
      title="Display Devices"
      subtitle="Pair 43-inch Full HD TVs using single-use pairing codes, monitor connectivity, and revoke access."
      actions={
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void loadDisplays()}
            disabled={loading}
            className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
          <button
            type="button"
            onClick={openPairModal}
            className="inline-flex items-center gap-2 rounded-xl bg-emerald-700 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-800"
          >
            <Plus className="h-4 w-4" />
            <span>Add Display Device</span>
          </button>
        </div>
      }
    >
      <div className="space-y-5">
        {/* Active Pairing Codes */}
        {pairingCodes.length > 0 && (
          <section className="rounded-2xl border border-emerald-200 bg-emerald-50/60 p-4">
            <p className="text-xs font-semibold uppercase tracking-wider text-emerald-800">
              Active Pairing Codes (Single-Use)
            </p>
            <div className="mt-2.5 grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
              {pairingCodes.map((pc) => (
                <div
                  key={pc.id}
                  className="flex items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-white px-3.5 py-2.5"
                >
                  <div>
                    <p className="font-mono text-base font-bold tracking-wider text-slate-900">
                      {pc.code}
                    </p>
                    <p className="text-xs text-slate-600">
                      {pc.device_name || 'Pending Display'} •{' '}
                      <span className="font-medium text-emerald-700">{pc.status}</span>
                    </p>
                    <p className="text-[11px] text-slate-400">
                      Expires:{' '}
                      {formatStoreDateTime(pc.expires_at, user?.store?.timezone)}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleCopyCode(pc.code)}
                    aria-label={`Copy code ${pc.code}`}
                    className="rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-50"
                  >
                    <Copy className="h-4 w-4" />
                  </button>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Search & Filter Bar */}
        <div className="grid grid-cols-1 gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs md:grid-cols-3">
          <div className="relative md:col-span-2">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search display name or device code..."
              className="w-full rounded-xl border border-slate-300 py-2 pr-3 pl-9 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-700 focus:outline-none"
            />
          </div>

          <select
            aria-label="Filter by device status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'ALL' | DeviceStatus)}
            className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none"
          >
            <option value="ALL">All Statuses</option>
            <option value="ONLINE">Online</option>
            <option value="OFFLINE">Offline</option>
            <option value="PAIRED">Paired</option>
            <option value="REVOKED">Revoked</option>
          </select>
        </div>

        {/* Devices Table */}
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-5 py-3">Device Name</th>
                  <th className="px-5 py-3">Device Identifier</th>
                  <th className="px-5 py-3">Status</th>
                  <th className="px-5 py-3">Last Seen</th>
                  <th className="px-5 py-3">Last Successful Sync</th>
                  <th className="px-5 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loading && devices.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-5 py-10 text-center text-slate-500">
                      Loading display devices...
                    </td>
                  </tr>
                ) : devices.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-5 py-10 text-center text-slate-500">
                      No display devices paired yet. Click &quot;Add Display Device&quot; to
                      pair a TV screen.
                    </td>
                  </tr>
                ) : (
                  devices.map((device) => (
                    <tr key={device.id} className="hover:bg-slate-50/70">
                      <td className="px-5 py-3.5">
                        <div className="flex items-center gap-2.5 font-medium text-slate-900">
                          <Monitor className="h-4 w-4 text-slate-400" />
                          <span>{device.device_name}</span>
                        </div>
                        <p className="mt-0.5 text-xs text-slate-400">
                          v{device.app_version || '1.0.0'}
                        </p>
                      </td>
                      <td className="px-5 py-3.5 font-mono text-xs text-slate-600">
                        {device.device_code}
                      </td>
                      <td className="px-5 py-3.5">
                        <StatusBadge
                          tone={
                            device.status === 'ONLINE'
                              ? 'emerald'
                              : device.status === 'REVOKED'
                                ? 'rose'
                                : 'amber'
                          }
                        >
                          {device.status}
                        </StatusBadge>
                      </td>
                      <td className="px-5 py-3.5 text-slate-600">
                        {formatStoreDateTime(
                          device.last_seen_at,
                          user?.store?.timezone,
                        )}
                      </td>
                      <td className="px-5 py-3.5 text-slate-600">
                        {formatStoreDateTime(
                          device.last_sync_at || device.paired_at,
                          user?.store?.timezone,
                        )}
                      </td>
                      <td className="px-5 py-3.5 text-right">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          {device.status !== 'REVOKED' && (
                            <button
                              type="button"
                              onClick={() => setRevokeTarget(device)}
                              className="inline-flex items-center gap-1 rounded-lg border border-amber-200 bg-white px-2.5 py-1 text-xs font-medium text-amber-800 hover:bg-amber-50"
                            >
                              <Unplug className="h-3.5 w-3.5" />
                              <span>Disconnect</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(device)}
                            className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-white px-2.5 py-1 text-xs font-medium text-rose-700 hover:bg-rose-50"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            <span>Delete</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Add Display / Pairing Modal */}
      {pairModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <form
            onSubmit={handlePairSubmit}
            className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-xl"
          >
            <div className="flex items-center gap-2.5">
              <QrCode className="h-5 w-5 text-emerald-700" />
              <h2 className="text-lg font-bold text-slate-900">Add Display Device</h2>
            </div>

            <div className="mt-4 grid grid-cols-3 gap-1.5 rounded-xl bg-slate-100 p-1 text-xs font-semibold">
              <button
                type="button"
                onClick={() => {
                  setPairMode('scan');
                  setGeneratedCode(null);
                  resetQrScan();
                }}
                className={`flex items-center justify-center gap-1.5 rounded-lg px-2 py-2 transition ${
                  pairMode === 'scan'
                    ? 'bg-white text-emerald-800 shadow-xs'
                    : 'text-slate-600'
                }`}
              >
                <Camera className="h-3.5 w-3.5" />
                <span>Scan QR Code</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setPairMode('enter');
                  setGeneratedCode(null);
                  setScannedDevice(null);
                  setQrScanError(false);
                }}
                className={`rounded-lg px-2 py-2 transition ${
                  pairMode === 'enter'
                    ? 'bg-white text-emerald-800 shadow-xs'
                    : 'text-slate-600'
                }`}
              >
                Enter Code
              </button>
              <button
                type="button"
                onClick={() => {
                  setPairMode('generate');
                  setScannedDevice(null);
                  setQrScanError(false);
                }}
                className={`rounded-lg px-2 py-2 transition ${
                  pairMode === 'generate'
                    ? 'bg-white text-emerald-800 shadow-xs'
                    : 'text-slate-600'
                }`}
              >
                Generate Code
              </button>
            </div>

            {pairMode === 'scan' ? (
              <div className="mt-4 space-y-4">
                {qrConfirmed ? (
                  <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-5 text-center">
                    <CheckCircle2 className="mx-auto h-9 w-9 text-emerald-700" />
                    <p className="mt-2 text-base font-bold text-slate-900">
                      Display Approved!
                    </p>
                    <p className="mt-1 text-xs text-slate-600">
                      &ldquo;{deviceName.trim()}&rdquo; is receiving credentials and will show your live price board automatically.
                    </p>
                  </div>
                ) : scannedDevice ? (
                  <div className="space-y-4 rounded-2xl border border-emerald-200 bg-emerald-50/50 p-4">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-xs font-semibold uppercase tracking-wider text-emerald-800">
                          Detected TV Display
                        </p>
                        <p className="mt-1 text-sm font-bold text-slate-900">
                          {scannedDevice.detected_device.device_label || 'SmartPrice TV Display'}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={resetQrScan}
                        className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                      >
                        Scan Again
                      </button>
                    </div>

                    <div className="grid grid-cols-2 gap-2 rounded-xl border border-slate-200 bg-white p-3 text-xs">
                      <div>
                        <span className="text-slate-500">Resolution:</span>{' '}
                        <span className="font-semibold text-slate-800">
                          {scannedDevice.detected_device.screen_resolution || 'Standard TV'}
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-500">Fallback Code:</span>{' '}
                        <span className="font-mono font-bold text-slate-800">
                          {scannedDevice.manual_code}
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-500">App Version:</span>{' '}
                        <span className="font-semibold text-slate-800">
                          {scannedDevice.detected_device.app_version || '1.0.0'}
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-500">Status:</span>{' '}
                        <span className="font-semibold text-emerald-700">
                          {scannedDevice.status}
                        </span>
                      </div>
                    </div>

                    <div>
                      <label className="block text-sm font-medium text-slate-700">
                        Confirm Display Name
                      </label>
                      <input
                        type="text"
                        required
                        value={deviceName}
                        onChange={(e) => setDeviceName(e.target.value)}
                        placeholder='e.g. Main Counter 43" TV'
                        className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none"
                      />
                    </div>
                  </div>
                ) : (
                  <div className="space-y-3">
                    <QrScannerPanel
                      active={pairModalOpen && pairMode === 'scan' && !scannedDevice && !qrConfirmed}
                      onDetected={(val) => void handleQrDetected(val)}
                      onFallbackManual={() => {
                        setPairMode('enter');
                        setQrScanError(false);
                      }}
                    />
                    {validatingQr && (
                      <p className="text-center text-xs font-medium text-emerald-700">
                        Validating scanned QR code with backend...
                      </p>
                    )}
                    {qrScanError && (
                      <button
                        type="button"
                        onClick={resetQrScan}
                        className="w-full rounded-xl border border-slate-200 bg-white py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                      >
                        Scan Again
                      </button>
                    )}
                  </div>
                )}
              </div>
            ) : generatedCode ? (
              <div className="mt-4 rounded-2xl border border-emerald-200 bg-emerald-50/70 p-5 text-center">
                <p className="text-xs font-semibold uppercase tracking-wider text-emerald-800">
                  Enter this code on the Display App
                </p>
                <p className="mt-2 font-mono text-3xl font-extrabold tracking-widest text-slate-900">
                  {generatedCode.code}
                </p>
                <p className="mt-2 text-xs text-slate-600">
                  Display: <span className="font-medium">{generatedCode.device_name}</span>
                </p>
                <p className="mt-1 text-[11px] text-slate-500">
                  Single-use • Expires in {Math.round(generatedCode.ttl_seconds / 60)} minutes
                </p>
                <button
                  type="button"
                  onClick={() => void handleCopyCode(generatedCode.code)}
                  className="mt-3 inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 bg-white px-3 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-50"
                >
                  <Copy className="h-3.5 w-3.5" />
                  <span>Copy Code</span>
                </button>
              </div>
            ) : (
              <div className="mt-4 space-y-3">
                <div>
                  <label className="block text-sm font-medium text-slate-700">
                    Display Name
                  </label>
                  <input
                    type="text"
                    required
                    value={deviceName}
                    onChange={(e) => setDeviceName(e.target.value)}
                    placeholder='e.g. Main Counter 43" TV'
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none"
                  />
                </div>

                {pairMode === 'enter' && (
                  <div>
                    <label className="block text-sm font-medium text-slate-700">
                      Pairing Code (shown on TV)
                    </label>
                    <input
                      type="text"
                      required
                      value={pairingCodeInput}
                      onChange={(e) => setPairingCodeInput(e.target.value)}
                      placeholder="e.g. K7M9P2"
                      className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2 font-mono text-sm uppercase text-slate-900 focus:border-emerald-700 focus:outline-none"
                    />
                  </div>
                )}
              </div>
            )}

            <div className="mt-6 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPairModalOpen(false)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                {generatedCode || qrConfirmed ? 'Done' : 'Cancel'}
              </button>
              {!generatedCode && !qrConfirmed && (pairMode !== 'scan' || scannedDevice) && (
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-xl bg-emerald-700 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-60"
                >
                  {saving
                    ? 'Processing...'
                    : pairMode === 'generate'
                      ? 'Generate Code'
                      : 'Confirm Pairing'}
                </button>
              )}
            </div>
          </form>
        </div>
      )}

      {/* Disconnect Confirmation Modal */}
      <ConfirmDialog
        open={Boolean(revokeTarget)}
        title="Disconnect Display Device"
        tone="warning"
        confirmLabel="Disconnect"
        description={
          revokeTarget ? (
            <>
              Disconnecting{' '}
              <span className="font-semibold text-slate-900">
                {revokeTarget.device_name}
              </span>{' '}
              (<span className="font-mono">{revokeTarget.device_code}</span>) will
              immediately terminate its connection and stop syncing store data until paired again.
            </>
          ) : null
        }
        loading={saving}
        onCancel={() => setRevokeTarget(null)}
        onConfirm={() => void confirmDisconnect()}
      />

      {/* Delete Confirmation Modal */}
      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Display Device"
        description={
          deleteTarget ? (
            <>
              Permanently delete{' '}
              <span className="font-semibold text-slate-900">
                {deleteTarget.device_name}
              </span>{' '}
              (<span className="font-mono">{deleteTarget.device_code}</span>) from this store? This also disconnects the TV and removes its sync history.
            </>
          ) : null
        }
        loading={saving}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => void confirmDelete()}
      />
    </AppShell>
  );
}

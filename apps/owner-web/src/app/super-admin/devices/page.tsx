'use client';

import { useCallback, useEffect, useState } from 'react';
import { Monitor, RefreshCw, ShieldOff } from 'lucide-react';
import type { GlobalDeviceItem } from '@smartprice/shared';
import { SuperAdminShell } from '@/components/super-admin-shell';
import { useAuth } from '@/components/auth-context';
import { StatusBadge } from '@/components/ui/status-badge';
import { ApiClientError, superAdminApi } from '@/lib/api';
import { formatStoreDateTime } from '@/lib/format';

export default function SuperAdminDevicesPage() {
  const { user } = useAuth();
  const [devices, setDevices] = useState<GlobalDeviceItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setDevices(await superAdminApi.listDevices());
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to load devices.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (user?.role === 'SUPER_ADMIN') {
      void load();
    }
  }, [user, load]);

  const handleRevoke = async (deviceId: string) => {
    setError(null);
    try {
      await superAdminApi.revokeDevice(deviceId);
      await load();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to revoke device.');
    }
  };

  return (
    <SuperAdminShell
      title="Global Device Management"
      subtitle="Inspect display devices across all stores, review sync diagnostics, and revoke compromised devices."
      actions={
        <button
          type="button"
          onClick={() => void load()}
          disabled={loading}
          className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
        >
          <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh</span>
        </button>
      }
    >
      {error && (
        <div className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          {error}
        </div>
      )}

      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500">
              <tr>
                <th className="px-5 py-3">Device</th>
                <th className="px-5 py-3">Store</th>
                <th className="px-5 py-3">Status</th>
                <th className="px-5 py-3">Last Sync</th>
                <th className="px-5 py-3">Sync Diagnostic</th>
                <th className="px-5 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {devices.map((d) => (
                <tr key={d.id} className="hover:bg-slate-50/70">
                  <td className="px-5 py-3.5">
                    <div className="flex items-center gap-2 font-medium text-slate-900">
                      <Monitor className="h-4 w-4 text-slate-400" />
                      <span>{d.device_name}</span>
                    </div>
                    <p className="text-xs font-mono text-slate-500">{d.device_code}</p>
                  </td>
                  <td className="px-5 py-3.5 text-slate-700">{d.store_name}</td>
                  <td className="px-5 py-3.5">
                    <StatusBadge
                      tone={
                        d.status === 'ONLINE'
                          ? 'emerald'
                          : d.status === 'REVOKED'
                            ? 'rose'
                            : 'amber'
                      }
                    >
                      {d.status}
                    </StatusBadge>
                  </td>
                  <td className="px-5 py-3.5 text-slate-500">
                    {formatStoreDateTime(d.last_sync_at)}
                  </td>
                  <td className="px-5 py-3.5 text-xs text-slate-600">
                    {d.latest_error_code
                      ? `Error: ${d.latest_error_code}`
                      : d.latest_sync_status || 'No sync logs'}
                  </td>
                  <td className="px-5 py-3.5 text-right">
                    {d.status !== 'REVOKED' && (
                      <button
                        type="button"
                        onClick={() => void handleRevoke(d.id)}
                        className="inline-flex items-center gap-1 rounded-lg border border-rose-200 px-2.5 py-1 text-xs font-medium text-rose-700 hover:bg-rose-50"
                      >
                        <ShieldOff className="h-3.5 w-3.5" />
                        <span>Revoke</span>
                      </button>
                    )}
                  </td>
                </tr>
              ))}
              {!loading && devices.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-5 py-10 text-center text-slate-500">
                    No display devices paired across the platform yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </SuperAdminShell>
  );
}

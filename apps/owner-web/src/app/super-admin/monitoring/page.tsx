'use client';

import { useCallback, useEffect, useState } from 'react';
import { Activity, Database, RefreshCw, Server } from 'lucide-react';
import type { PlatformMonitoringSummary } from '@smartprice/shared';
import { SuperAdminShell } from '@/components/super-admin-shell';
import { useAuth } from '@/components/auth-context';
import { StatusBadge } from '@/components/ui/status-badge';
import { ApiClientError, superAdminApi } from '@/lib/api';
import { formatStoreDateTime } from '@/lib/format';

export default function SuperAdminMonitoringPage() {
  const { user } = useAuth();
  const [data, setData] = useState<PlatformMonitoringSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setData(await superAdminApi.getMonitoring());
    } catch (err) {
      setError(
        err instanceof ApiClientError ? err.message : 'Unable to load monitoring metrics.',
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (user?.role === 'SUPER_ADMIN') {
      void load();
    }
  }, [user, load]);

  return (
    <SuperAdminShell
      title="Platform Monitoring"
      subtitle="Live backend health, PostgreSQL connectivity, device states, and synchronization failures."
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
        <div className="mb-5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          {error}
        </div>
      )}

      <section className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium text-slate-500">Backend API</span>
            <Server className="h-5 w-5 text-emerald-700" />
          </div>
          <div className="mt-3">
            <StatusBadge tone="emerald">
              {data ? data.backend_status.toUpperCase() : 'CHECKING'}
            </StatusBadge>
          </div>
          <p className="mt-2 text-xs text-slate-500">
            Last check: {formatStoreDateTime(data?.checked_at)}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium text-slate-500">PostgreSQL Database</span>
            <Database className="h-5 w-5 text-emerald-700" />
          </div>
          <div className="mt-3">
            <StatusBadge
              tone={data?.database_status === 'connected' ? 'emerald' : 'rose'}
            >
              {data ? data.database_status.toUpperCase() : 'CHECKING'}
            </StatusBadge>
          </div>
          <p className="mt-2 text-xs text-slate-500">Primary tenant &amp; audit store</p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium text-slate-500">Device Health Matrix</span>
            <Activity className="h-5 w-5 text-emerald-700" />
          </div>
          <div className="mt-3 flex flex-wrap gap-2 text-xs text-slate-700">
            <span>Online: {data?.devices_by_status.ONLINE ?? '—'}</span>
            <span>• Offline: {data?.devices_by_status.OFFLINE ?? '—'}</span>
            <span>• Syncing: {data?.devices_by_status.SYNCING ?? '—'}</span>
            <span>• Revoked: {data?.devices_by_status.REVOKED ?? '—'}</span>
          </div>
        </div>
      </section>

      <section className="mt-6 rounded-2xl border border-slate-200 bg-white shadow-xs">
        <div className="border-b border-slate-200 px-5 py-4">
          <h2 className="text-base font-semibold text-slate-900">
            Recent Synchronization Failures
          </h2>
        </div>

        {!data || data.recent_sync_failures.length === 0 ? (
          <div className="px-5 py-10 text-center text-sm text-slate-500">
            {loading
              ? 'Checking synchronization diagnostics...'
              : 'No failed synchronization events recorded.'}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-5 py-3">Started At</th>
                  <th className="px-5 py-3">Store</th>
                  <th className="px-5 py-3">Device</th>
                  <th className="px-5 py-3">Sync Version</th>
                  <th className="px-5 py-3">Error Code</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.recent_sync_failures.map((item) => (
                  <tr key={item.id}>
                    <td className="px-5 py-3 text-slate-500">
                      {formatStoreDateTime(item.started_at)}
                    </td>
                    <td className="px-5 py-3 text-slate-800">{item.store_name}</td>
                    <td className="px-5 py-3 font-medium text-slate-900">
                      {item.device_name} ({item.device_code})
                    </td>
                    <td className="px-5 py-3 text-slate-600">v{item.sync_version}</td>
                    <td className="px-5 py-3">
                      <StatusBadge tone="rose">
                        {item.error_code || 'SYNC_FAILED'}
                      </StatusBadge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </SuperAdminShell>
  );
}

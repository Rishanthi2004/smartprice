'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  Monitor,
  RefreshCw,
  ShieldAlert,
  Store,
  Users,
  Wifi,
} from 'lucide-react';
import type { SuperAdminDashboardSummary } from '@smartprice/shared';
import { SuperAdminShell } from '@/components/super-admin-shell';
import { useAuth } from '@/components/auth-context';
import { StatusBadge } from '@/components/ui/status-badge';
import { ApiClientError, superAdminApi } from '@/lib/api';
import { formatStoreDateTime } from '@/lib/format';

export default function SuperAdminDashboardPage() {
  const { user } = useAuth();
  const [summary, setSummary] = useState<SuperAdminDashboardSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await superAdminApi.getDashboard();
      setSummary(data);
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : 'Unable to load platform summary from backend API.',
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
      title="Platform Dashboard"
      subtitle="Global overview across all registered stores, owners, and connected display devices."
      actions={
        <button
          type="button"
          onClick={() => void load()}
          disabled={loading}
          className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
        >
          <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh</span>
        </button>
      }
    >
      {error && (
        <div className="mb-6 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          {error}
        </div>
      )}

      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium text-slate-500">Registered Stores</span>
            <Store className="h-5 w-5 text-emerald-700" />
          </div>
          <p className="mt-3 text-3xl font-bold text-slate-900">
            {summary ? summary.total_stores : '—'}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {summary ? `${summary.active_stores} active • ${summary.suspended_stores} suspended` : 'Loading...'}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium text-slate-500">Owner Accounts</span>
            <Users className="h-5 w-5 text-emerald-700" />
          </div>
          <p className="mt-3 text-3xl font-bold text-slate-900">
            {summary ? summary.total_owners : '—'}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {summary ? `${summary.total_super_admins} Super Admins` : 'Tenant administrators'}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium text-slate-500">Paired Displays</span>
            <Monitor className="h-5 w-5 text-emerald-700" />
          </div>
          <p className="mt-3 text-3xl font-bold text-slate-900">
            {summary ? summary.total_paired_displays : '—'}
          </p>
          <p className="mt-1 text-xs text-slate-500">Across all active stores</p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium text-slate-500">Display Connectivity</span>
            <Wifi className="h-5 w-5 text-emerald-700" />
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <p className="text-3xl font-bold text-slate-900">
              {summary ? summary.online_displays : '—'}
            </p>
            <span className="text-sm text-slate-500">
              online / {summary ? summary.offline_displays : '—'} offline
            </span>
          </div>
          <p className="mt-1 text-xs text-slate-500">Live platform telemetry</p>
        </div>
      </section>

      <section className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-3">
        <Link
          href="/super-admin/stores"
          className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs transition hover:border-emerald-600"
        >
          <p className="text-sm font-semibold text-slate-900">Manage Stores</p>
          <p className="mt-1 text-xs text-slate-500">
            Create stores, configure bilingual defaults, or suspend/activate tenants.
          </p>
        </Link>
        <Link
          href="/super-admin/stores"
          className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs transition hover:border-emerald-600"
        >
          <p className="text-sm font-semibold text-slate-900">Manage Stores &amp; Owners</p>
          <p className="mt-1 text-xs text-slate-500">
            Create stores, provision owner accounts, and manage store/owner access.
          </p>
        </Link>
        <Link
          href="/super-admin/monitoring"
          className="flex items-start justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-xs transition hover:border-emerald-600"
        >
          <div>
            <p className="text-sm font-semibold text-slate-900">Platform Monitoring</p>
            <p className="mt-1 text-xs text-slate-500">
              Inspect backend/database health and device sync errors.
            </p>
          </div>
          <Activity className="h-5 w-5 text-emerald-700" />
        </Link>
      </section>

      <section className="mt-6 rounded-2xl border border-slate-200 bg-white shadow-xs">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <div className="flex items-center gap-2">
            <ShieldAlert className="h-4 w-4 text-emerald-700" />
            <h2 className="text-base font-semibold text-slate-900">
              Recent Platform Audit Events
            </h2>
          </div>
          <Link
            href="/super-admin/audit-logs"
            className="text-xs font-semibold text-emerald-700 hover:text-emerald-800"
          >
            View full audit log →
          </Link>
        </div>

        {!summary || summary.recent_audit_logs.length === 0 ? (
          <div className="px-5 py-10 text-center text-sm text-slate-500">
            {loading ? 'Loading audit events...' : 'No audit events recorded yet.'}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-5 py-3">Timestamp</th>
                  <th className="px-5 py-3">Action</th>
                  <th className="px-5 py-3">Actor</th>
                  <th className="px-5 py-3">Store</th>
                  <th className="px-5 py-3">Entity</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {summary.recent_audit_logs.map((log) => (
                  <tr key={log.id} className="hover:bg-slate-50/70">
                    <td className="px-5 py-3 text-slate-500">
                      {formatStoreDateTime(log.created_at)}
                    </td>
                    <td className="px-5 py-3 font-medium text-slate-900">{log.action}</td>
                    <td className="px-5 py-3 text-slate-600">
                      {log.actor_email || 'System'}
                    </td>
                    <td className="px-5 py-3 text-slate-600">
                      {log.store_name || 'Platform'}
                    </td>
                    <td className="px-5 py-3">
                      <StatusBadge tone="slate">{log.entity_type}</StatusBadge>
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

'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import {
  ArrowRight,
  Bell,
  FolderTree,
  History,
  Languages,
  Monitor,
  Package,
  RefreshCw,
  Settings,
  Wifi,
} from 'lucide-react';
import { LANGUAGE_MODE_LABELS, type DashboardSummary } from '@smartprice/shared';
import { AppShell } from '@/components/app-shell';
import { useAuth } from '@/components/auth-context';
import { StatusBadge } from '@/components/ui/status-badge';
import { useToast } from '@/components/ui/toast-provider';
import { api, ApiClientError } from '@/lib/api';
import { formatInr, formatStoreDateTime } from '@/lib/format';

export default function DashboardPage() {
  const { user } = useAuth();
  const toast = useToast();
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [loading, setLoading] = useState(true);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    try {
      const data = await api.getDashboard();
      setSummary(data);
    } catch (err) {
      toast.error(
        err instanceof ApiClientError
          ? err.message
          : 'Could not load dashboard summary from backend API.',
      );
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    if (user) {
      void loadDashboard();
    }
  }, [user, loadDashboard]);

  return (
    <AppShell
      title="Store Dashboard"
      subtitle="Overview of active catalogue, paired displays, connectivity, and recent price updates."
      actions={
        <button
          type="button"
          onClick={() => void loadDashboard()}
          disabled={loading}
          className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 shadow-xs transition hover:bg-slate-50 disabled:opacity-60"
        >
          <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh</span>
        </button>
      }
    >
      {/* Stat Cards */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium text-slate-500">Total Products</span>
            <Package className="h-5 w-5 text-emerald-700" />
          </div>
          <p className="mt-3 text-3xl font-bold text-slate-900">
            {summary ? summary.total_products : '—'}
          </p>
          <p className="mt-1 text-xs text-slate-500">Active catalogue items</p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium text-slate-500">Active Categories</span>
            <FolderTree className="h-5 w-5 text-emerald-700" />
          </div>
          <p className="mt-3 text-3xl font-bold text-slate-900">
            {summary ? summary.active_categories : '—'}
          </p>
          <p className="mt-1 text-xs text-slate-500">Enabled product groups</p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium text-slate-500">Paired Displays</span>
            <Monitor className="h-5 w-5 text-emerald-700" />
          </div>
          <p className="mt-3 text-3xl font-bold text-slate-900">
            {summary ? summary.paired_displays : '—'}
          </p>
          <p className="mt-1 text-xs text-slate-500">Authorized store screens</p>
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
          <p className="mt-1 text-xs text-slate-500">Real-time device heartbeat</p>
        </div>
      </section>

      {/* Bilingual Configuration Banner & Quick Actions */}
      <section className="mt-6 grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs lg:col-span-2">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
                <Languages className="h-5 w-5" />
              </div>
              <div>
                <p className="text-sm font-semibold text-slate-900">
                  Bilingual Display Language
                </p>
                <p className="text-xs text-slate-500">
                  {summary
                    ? LANGUAGE_MODE_LABELS[summary.language_mode]
                    : 'Tamil + English (தமிழ் + English)'}
                </p>
              </div>
            </div>
            <StatusBadge tone="emerald">
              {summary?.language_mode || user?.store?.preferred_language || 'EN_TA'}
            </StatusBadge>
          </div>
        </div>

        <div className="flex items-center justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <div>
            <p className="text-sm font-semibold text-slate-900">Quick Store Controls</p>
            <p className="text-xs text-slate-500">Open products, categories, displays, or settings</p>
          </div>
          <Link
            href="/products"
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-800"
          >
            <span>Products</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      </section>

      {/* Quick Navigation */}
      <section className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {[
          { href: '/products', label: 'Products', icon: Package },
          { href: '/categories', label: 'Categories', icon: FolderTree },
          { href: '/history', label: 'Price History', icon: History },
          { href: '/displays', label: 'Display Devices', icon: Monitor },
          { href: '/notifications', label: 'Notifications', icon: Bell },
          { href: '/settings', label: 'Store Settings', icon: Settings },
        ].map((item) => {
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              className="flex items-center gap-2.5 rounded-xl border border-slate-200 bg-white px-3.5 py-3 text-xs font-semibold text-slate-800 shadow-xs transition hover:border-emerald-300 hover:bg-emerald-50/40"
            >
              <Icon className="h-4 w-4 shrink-0 text-emerald-700" />
              <span className="truncate">{item.label}</span>
            </Link>
          );
        })}
      </section>

      {/* Recent Price Changes */}
      <section className="mt-6 rounded-2xl border border-slate-200 bg-white shadow-xs">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Recent Price Changes</h2>
            <p className="text-xs text-slate-500">
              Latest audited price updates recorded for your store
            </p>
          </div>
          <Link
            href="/history"
            className="text-xs font-semibold text-emerald-700 hover:text-emerald-800"
          >
            View all history →
          </Link>
        </div>

        {!summary || summary.recent_price_changes.length === 0 ? (
          <div className="px-5 py-10 text-center text-sm text-slate-500">
            {loading
              ? 'Loading recent price updates...'
              : 'No price changes recorded yet. Seed data or update a product price to view history.'}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-5 py-3">Product</th>
                  <th className="px-5 py-3">Unit</th>
                  <th className="px-5 py-3">Previous</th>
                  <th className="px-5 py-3">New Price</th>
                  <th className="px-5 py-3">Offer</th>
                  <th className="px-5 py-3">Updated By</th>
                  <th className="px-5 py-3">Timestamp</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {summary.recent_price_changes.map((row) => (
                  <tr key={row.id} className="hover:bg-slate-50/70">
                    <td className="px-5 py-3.5 font-medium text-slate-900">
                      {row.product_name}
                    </td>
                    <td className="px-5 py-3.5 text-slate-600">{row.unit}</td>
                    <td className="px-5 py-3.5 text-slate-500">
                      {formatInr(row.old_selling_price)}
                    </td>
                    <td className="px-5 py-3.5 font-semibold text-emerald-800">
                      {formatInr(row.new_selling_price)}
                    </td>
                    <td className="px-5 py-3.5 text-slate-600">
                      {formatInr(row.new_offer_price)}
                    </td>
                    <td className="px-5 py-3.5 text-slate-600">{row.changed_by_name}</td>
                    <td className="px-5 py-3.5 text-slate-500">
                      {formatStoreDateTime(row.changed_at, user?.store?.timezone)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Recent Device Synchronization Status */}
      <section className="mt-6 rounded-2xl border border-slate-200 bg-white shadow-xs">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Recent Device Synchronization
            </h2>
            <p className="text-xs text-slate-500">
              Latest TV price-board dataset sync attempts reported by paired displays
            </p>
          </div>
          <Link
            href="/displays"
            className="text-xs font-semibold text-emerald-700 hover:text-emerald-800"
          >
            Manage displays →
          </Link>
        </div>

        {!summary || summary.recent_device_syncs.length === 0 ? (
          <div className="px-5 py-10 text-center text-sm text-slate-500">
            {loading
              ? 'Loading device sync telemetry...'
              : 'No device synchronization activity recorded yet.'}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-5 py-3">Display</th>
                  <th className="px-5 py-3">Code</th>
                  <th className="px-5 py-3">Device State</th>
                  <th className="px-5 py-3">Sync Status</th>
                  <th className="px-5 py-3">Dataset</th>
                  <th className="px-5 py-3">Timestamp</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {summary.recent_device_syncs.map((sync) => (
                  <tr key={sync.id} className="hover:bg-slate-50/70">
                    <td className="px-5 py-3.5 font-medium text-slate-900">
                      {sync.device_name}
                    </td>
                    <td className="px-5 py-3.5 font-mono text-xs text-slate-600">
                      {sync.device_code}
                    </td>
                    <td className="px-5 py-3.5">
                      <StatusBadge
                        tone={
                          sync.device_status === 'ONLINE'
                            ? 'emerald'
                            : sync.device_status === 'REVOKED'
                              ? 'rose'
                              : 'amber'
                        }
                      >
                        {sync.device_status}
                      </StatusBadge>
                    </td>
                    <td className="px-5 py-3.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <StatusBadge
                          tone={
                            sync.sync_status === 'SUCCESS'
                              ? 'emerald'
                              : sync.sync_status === 'FAILED'
                                ? 'rose'
                                : 'amber'
                          }
                        >
                          {sync.sync_status}
                        </StatusBadge>
                        {sync.error_code && (
                          <span className="font-mono text-xs text-rose-700">
                            {sync.error_code}
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-5 py-3.5 font-mono text-xs text-slate-600">
                      v{sync.sync_version}
                    </td>
                    <td className="px-5 py-3.5 text-slate-500">
                      {formatStoreDateTime(
                        sync.completed_at || sync.started_at,
                        user?.store?.timezone,
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </AppShell>
  );
}

'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Bell,
  BellRing,
  Check,
  CheckCheck,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import type { OwnerNotificationItem } from '@smartprice/shared';
import { AppShell } from '@/components/app-shell';
import { useAuth } from '@/components/auth-context';
import { DeleteByPeriodModal } from '@/components/ui/delete-by-period-modal';
import { StatusBadge } from '@/components/ui/status-badge';
import { useToast } from '@/components/ui/toast-provider';
import { api, ApiClientError } from '@/lib/api';
import { formatStoreDateTime } from '@/lib/format';

const NOTIFICATION_LABELS: Record<
  string,
  { label: string; tone: 'emerald' | 'amber' | 'rose' | 'slate' }
> = {
  PRICE_UPDATED: { label: 'Price Updated', tone: 'emerald' },
  PRODUCT_CREATED: { label: 'Product Added', tone: 'emerald' },
  PRODUCT_UPDATED: { label: 'Product Updated', tone: 'slate' },
  PRODUCT_ACTIVATED: { label: 'Product Activated', tone: 'emerald' },
  PRODUCT_DEACTIVATED: { label: 'Product Deactivated', tone: 'amber' },
  PRODUCT_DELETED: { label: 'Product Deleted', tone: 'rose' },
  PRICE_HISTORY_DELETED: { label: 'History Deleted', tone: 'amber' },
  DEVICE_PAIRED: { label: 'Display Paired', tone: 'emerald' },
  DEVICE_REVOKED: { label: 'Display Revoked', tone: 'rose' },
  DEVICE_SYNC_FAILED: { label: 'Sync Failed', tone: 'rose' },
  STORE_SETTINGS_UPDATED: { label: 'Store Settings', tone: 'slate' },
};

export default function NotificationsPage() {
  const { user } = useAuth();
  const toast = useToast();
  const [items, setItems] = useState<OwnerNotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [filter, setFilter] = useState<'ALL' | 'UNREAD'>('ALL');
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [markingAll, setMarkingAll] = useState(false);
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [deletingPeriod, setDeletingPeriod] = useState(false);

  const loadNotifications = useCallback(async () => {
    setLoading(true);
    try {
      const data = await api.listNotifications(50);
      setItems(data.items);
      setUnreadCount(data.unread_count);
    } catch (err) {
      toast.error(
        err instanceof ApiClientError
          ? err.message
          : 'Unable to load store notifications.',
      );
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    if (user?.role === 'STORE_OWNER') {
      loadNotifications();
    }
  }, [user, loadNotifications]);

  const notifyBadgeRefresh = () => {
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event('smartprice:notifications-updated'));
    }
  };

  const handleMarkRead = async (id: string) => {
    setBusyId(id);
    try {
      const updated = await api.markNotificationRead(id);
      setItems((prev) => prev.map((item) => (item.id === id ? updated : item)));
      setUnreadCount((prev) => Math.max(0, prev - 1));
      notifyBadgeRefresh();
      toast.success('Updated successfully!');
    } catch (err) {
      toast.error(
        err instanceof ApiClientError
          ? err.message
          : 'Failed to mark notification as read.',
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleMarkAllRead = async () => {
    setMarkingAll(true);
    try {
      await api.markAllNotificationsRead();
      const nowIso = new Date().toISOString();
      setItems((prev) =>
        prev.map((item) => (item.read_at ? item : { ...item, read_at: nowIso })),
      );
      setUnreadCount(0);
      notifyBadgeRefresh();
      toast.success('Updated successfully!');
    } catch (err) {
      toast.error(
        err instanceof ApiClientError
          ? err.message
          : 'Failed to mark notifications as read.',
      );
    } finally {
      setMarkingAll(false);
    }
  };

  const handleDeleteByPeriod = async (range: {
    from_date: string;
    to_date: string;
  }) => {
    setDeletingPeriod(true);
    try {
      const result = await api.deleteNotificationsByPeriod(range);
      setDeleteModalOpen(false);
      if (result.deleted_count > 0) {
        toast.success('Deleted successfully!');
      } else {
        toast.error(
          `No notifications found between ${result.from_date} and ${result.to_date}.`,
        );
      }
      notifyBadgeRefresh();
      await loadNotifications();
    } catch (err) {
      toast.error(
        err instanceof ApiClientError
          ? err.message
          : 'Failed to delete notifications for the selected period.',
      );
    } finally {
      setDeletingPeriod(false);
    }
  };

  const visibleItems = useMemo(() => {
    if (filter === 'UNREAD') {
      return items.filter((item) => item.read_at === null);
    }
    return items;
  }, [items, filter]);

  return (
    <AppShell
      title="Notifications"
      subtitle="Price changes, product updates, display pairings, revocations, and sync alerts."
      actions={
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={loadNotifications}
            disabled={loading}
            className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
          <button
            type="button"
            onClick={() => setDeleteModalOpen(true)}
            disabled={loading}
            className="inline-flex items-center gap-2 rounded-xl border border-rose-200 bg-white px-3.5 py-2 text-sm font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-60"
          >
            <Trash2 className="h-4 w-4" />
            <span>Delete by Time Period</span>
          </button>
          <button
            type="button"
            onClick={handleMarkAllRead}
            disabled={loading || markingAll || unreadCount === 0}
            className="inline-flex items-center gap-2 rounded-xl bg-emerald-700 px-3.5 py-2 text-sm font-semibold text-white transition hover:bg-emerald-800 disabled:opacity-50"
          >
            <CheckCheck className="h-4 w-4" />
            <span>{markingAll ? 'Updating...' : 'Mark all read'}</span>
          </button>
        </div>
      }
    >
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-4 py-3 shadow-xs">
        <div className="flex items-center gap-2">
          <BellRing className="h-4 w-4 text-emerald-700" />
          <span className="text-sm font-medium text-slate-800">
            {unreadCount} unread notification{unreadCount === 1 ? '' : 's'}
          </span>
        </div>

        <div className="flex items-center gap-1 rounded-xl bg-slate-100 p-1 text-xs font-medium">
          <button
            type="button"
            onClick={() => setFilter('ALL')}
            className={`rounded-lg px-3 py-1.5 transition ${
              filter === 'ALL'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            All ({items.length})
          </button>
          <button
            type="button"
            onClick={() => setFilter('UNREAD')}
            className={`rounded-lg px-3 py-1.5 transition ${
              filter === 'UNREAD'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Unread ({unreadCount})
          </button>
        </div>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white shadow-xs">
        {loading ? (
          <div className="space-y-3 p-5">
            {[1, 2, 3].map((row) => (
              <div
                key={row}
                className="h-16 animate-pulse rounded-xl bg-slate-100"
              />
            ))}
          </div>
        ) : visibleItems.length === 0 ? (
          <div className="flex flex-col items-center justify-center px-6 py-12 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-full bg-slate-100 text-slate-400">
              <Bell className="h-6 w-6" />
            </div>
            <p className="mt-3 text-sm font-semibold text-slate-900">
              {filter === 'UNREAD'
                ? 'No unread notifications'
                : 'No notifications yet'}
            </p>
            <p className="mt-1 max-w-md text-xs text-slate-500">
              {filter === 'UNREAD'
                ? 'All recent store notifications have been marked as read.'
                : 'Notifications appear here automatically when prices change, products are edited, or display devices pair and synchronize.'}
            </p>
          </div>
        ) : (
          <ul className="divide-y divide-slate-100">
            {visibleItems.map((item) => {
              const unread = item.read_at === null;
              const badge = NOTIFICATION_LABELS[item.type] || {
                label: item.type.replace(/_/g, ' '),
                tone: 'slate' as const,
              };

              return (
                <li
                  key={item.id}
                  className={`flex flex-col gap-3 px-5 py-4 transition sm:flex-row sm:items-center sm:justify-between ${
                    unread ? 'bg-emerald-50/40' : 'hover:bg-slate-50/70'
                  }`}
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      {unread && (
                        <span
                          aria-label="Unread"
                          className="h-2 w-2 rounded-full bg-emerald-600"
                        />
                      )}
                      <StatusBadge tone={badge.tone}>{badge.label}</StatusBadge>
                      <span className="text-xs text-slate-500">
                        {formatStoreDateTime(item.created_at, user?.store?.timezone)}
                      </span>
                    </div>
                    <p
                      className={`text-sm ${
                        unread ? 'font-semibold text-slate-900' : 'text-slate-700'
                      }`}
                    >
                      {item.message}
                    </p>
                  </div>

                  <div className="flex shrink-0 items-center gap-2">
                    {unread ? (
                      <button
                        type="button"
                        disabled={busyId === item.id}
                        onClick={() => handleMarkRead(item.id)}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                      >
                        <Check className="h-3.5 w-3.5 text-emerald-700" />
                        <span>{busyId === item.id ? 'Saving...' : 'Mark read'}</span>
                      </button>
                    ) : (
                      <span className="text-xs font-medium text-slate-400">Read</span>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <DeleteByPeriodModal
        open={deleteModalOpen}
        title="Delete Notifications by Period"
        description="Remove your store notifications within the selected date range (IST)."
        warningText="This action permanently deletes matching notifications for your account and cannot be undone."
        deleting={deletingPeriod}
        onCancel={() => setDeleteModalOpen(false)}
        onConfirm={handleDeleteByPeriod}
      />
    </AppShell>
  );
}

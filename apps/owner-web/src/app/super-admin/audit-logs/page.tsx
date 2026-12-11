'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { RefreshCw, Search, Trash2 } from 'lucide-react';
import type { PlatformAuditLogItem } from '@smartprice/shared';
import { SuperAdminShell } from '@/components/super-admin-shell';
import { useAuth } from '@/components/auth-context';
import { DeleteByPeriodModal } from '@/components/ui/delete-by-period-modal';
import { StatusBadge } from '@/components/ui/status-badge';
import { useToast } from '@/components/ui/toast-provider';
import { ApiClientError, superAdminApi } from '@/lib/api';
import { formatStoreDateTime } from '@/lib/format';

export default function SuperAdminAuditLogsPage() {
  const { user } = useAuth();
  const toast = useToast();
  const [logs, setLogs] = useState<PlatformAuditLogItem[]>([]);
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [deletingPeriod, setDeletingPeriod] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setLogs(await superAdminApi.getAuditLogs(100));
    } catch (err) {
      setError(
        err instanceof ApiClientError ? err.message : 'Unable to load audit logs.',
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

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return logs;
    return logs.filter(
      (l) =>
        l.action.toLowerCase().includes(q) ||
        (l.actor_email?.toLowerCase().includes(q) ?? false) ||
        (l.store_name?.toLowerCase().includes(q) ?? false),
    );
  }, [logs, query]);

  const handleDeleteByPeriod = async (range: {
    from_date: string;
    to_date: string;
  }) => {
    setDeletingPeriod(true);
    setError(null);
    setNotice(null);
    try {
      const result = await superAdminApi.deleteAuditLogsByPeriod(range);
      setDeleteModalOpen(false);
      toast.success('Deleted successfully!');
      setNotice(
        `Deleted ${result.deleted_count} audit log record(s) from ${result.from_date} to ${result.to_date}.`,
      );
      await load();
    } catch (err) {
      const msg =
        err instanceof ApiClientError ? err.message : 'Unable to delete audit logs.';
      setError(msg);
      toast.error(msg);
    } finally {
      setDeletingPeriod(false);
    }
  };

  return (
    <SuperAdminShell
      title="Audit Logs"
      subtitle="Immutable trail of Super Admin, store, owner, and device security actions."
      actions={
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setDeleteModalOpen(true)}
            disabled={loading}
            className="inline-flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-sm font-semibold text-rose-700 hover:bg-rose-100 disabled:opacity-60"
          >
            <Trash2 className="h-4 w-4" />
            <span>Delete by Period</span>
          </button>
          <button
            type="button"
            onClick={() => void load()}
            disabled={loading}
            className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>
      }
    >
      {error && (
        <div className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          {error}
        </div>
      )}
      {notice && (
        <div className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
          {notice}
        </div>
      )}

      <div className="mb-5 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
        <div className="relative max-w-md">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter by action, actor email, or store..."
            className="w-full rounded-xl border border-slate-300 py-2 pr-3 pl-9 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none"
          />
        </div>
      </div>

      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500">
              <tr>
                <th className="px-5 py-3">Timestamp (IST)</th>
                <th className="px-5 py-3">Action</th>
                <th className="px-5 py-3">Actor</th>
                <th className="px-5 py-3">Role</th>
                <th className="px-5 py-3">Scope</th>
                <th className="px-5 py-3">Entity</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map((log) => (
                <tr key={log.id} className="hover:bg-slate-50/70">
                  <td className="px-5 py-3 text-slate-500">
                    {formatStoreDateTime(log.created_at)}
                  </td>
                  <td className="px-5 py-3 font-medium text-slate-900">{log.action}</td>
                  <td className="px-5 py-3 text-slate-700">
                    {log.actor_email || 'System'}
                  </td>
                  <td className="px-5 py-3">
                    <StatusBadge tone={log.actor_role === 'SUPER_ADMIN' ? 'emerald' : 'slate'}>
                      {log.actor_role || 'SYSTEM'}
                    </StatusBadge>
                  </td>
                  <td className="px-5 py-3 text-slate-600">
                    {log.store_name || 'Platform'}
                  </td>
                  <td className="px-5 py-3 text-xs text-slate-500">{log.entity_type}</td>
                </tr>
              ))}
              {!loading && filtered.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-5 py-10 text-center text-slate-500">
                    No audit records found.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      <DeleteByPeriodModal
        open={deleteModalOpen}
        title="Delete Audit Logs by Time Period"
        description="Select a date range (IST) to permanently delete platform audit log records."
        warningText="Audit log records deleted within the selected date range cannot be restored. A single summary log entry will record this cleanup action."
        deleting={deletingPeriod}
        onCancel={() => {
          if (!deletingPeriod) setDeleteModalOpen(false);
        }}
        onConfirm={handleDeleteByPeriod}
      />
    </SuperAdminShell>
  );
}

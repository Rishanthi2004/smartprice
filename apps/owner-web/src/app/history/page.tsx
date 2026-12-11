'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Search,
  Trash2,
} from 'lucide-react';

function formatIstDateInput(daysOffset = 0): string {
  const target = new Date(Date.now() + daysOffset * 24 * 60 * 60 * 1000);
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(target);
}
import type { StorePriceHistoryItem } from '@smartprice/shared';
import { AppShell } from '@/components/app-shell';
import { useAuth } from '@/components/auth-context';
import { StatusBadge } from '@/components/ui/status-badge';
import { useToast } from '@/components/ui/toast-provider';
import { api, ApiClientError } from '@/lib/api';
import { formatInr, formatStoreDateTime } from '@/lib/format';

const PAGE_SIZE = 15;

export default function PriceHistoryPage() {
  const { user } = useAuth();
  const toast = useToast();
  const [items, setItems] = useState<StorePriceHistoryItem[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);

  const [query, setQuery] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');

  const [loading, setLoading] = useState(true);
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [deleteFromDate, setDeleteFromDate] = useState('');
  const [deleteToDate, setDeleteToDate] = useState('');
  const [deleting, setDeleting] = useState(false);

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  const loadHistory = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.listPriceHistory({
        search: query.trim() || undefined,
        from_date: fromDate || undefined,
        to_date: toDate || undefined,
        page,
        limit: PAGE_SIZE,
      });
      setItems(res.items);
      setTotal(res.total);
    } catch (err) {
      toast.error(
        err instanceof ApiClientError
          ? err.message
          : 'Unable to load price history from the server.',
      );
    } finally {
      setLoading(false);
    }
  }, [query, fromDate, toDate, page, toast]);

  useEffect(() => {
    if (user?.role === 'STORE_OWNER') {
      void loadHistory();
    }
  }, [user, loadHistory]);

  const handleSearchChange = (value: string) => {
    setQuery(value);
    setPage(1);
  };

  const handleFromDateChange = (value: string) => {
    setFromDate(value);
    setPage(1);
  };

  const handleToDateChange = (value: string) => {
    setToDate(value);
    setPage(1);
  };

  const clearFilters = () => {
    setQuery('');
    setFromDate('');
    setToDate('');
    setPage(1);
  };

  const openDeleteModal = () => {
    setDeleteFromDate(fromDate || formatIstDateInput(-29));
    setDeleteToDate(toDate || formatIstDateInput(0));
    setDeleteModalOpen(true);
  };

  const applyPresetRange = (from: string, to: string) => {
    setDeleteFromDate(from);
    setDeleteToDate(to);
  };

  const confirmDeleteByPeriod = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!deleteFromDate || !deleteToDate) {
      toast.error('Please select both From Date and To Date.');
      return;
    }
    if (deleteFromDate > deleteToDate) {
      toast.error('From Date cannot be later than To Date.');
      return;
    }

    setDeleting(true);

    try {
      const result = await api.deletePriceHistoryByPeriod({
        from_date: deleteFromDate,
        to_date: deleteToDate,
      });
      setDeleteModalOpen(false);
      if (result.deleted_count > 0) {
        toast.success('Deleted successfully!');
      } else {
        toast.error(
          `No price history records found between ${result.from_date} and ${result.to_date}.`,
        );
      }
      if (page !== 1) {
        setPage(1);
      } else {
        await loadHistory();
      }
    } catch (err) {
      toast.error(
        err instanceof ApiClientError
          ? err.message
          : 'Unable to delete price history for the selected period.',
      );
    } finally {
      setDeleting(false);
    }
  };

  return (
    <AppShell
      title="Price History"
      subtitle={`Price change history with actor details and Asia/Kolkata timestamps (${total} records).`}
      actions={
        <button
          type="button"
          onClick={openDeleteModal}
          className="inline-flex items-center gap-2 rounded-lg border border-red-200 bg-white px-3.5 py-2 text-sm font-semibold text-red-700 shadow-xs transition hover:border-red-300 hover:bg-red-50"
        >
          <Trash2 className="h-4 w-4" />
          Delete by Time Period
        </button>
      }
    >
      <div className="space-y-5">
        {/* Search & Date Filters */}
        <div className="grid grid-cols-1 gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs md:grid-cols-5">
          <div className="relative md:col-span-2">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={query}
              onChange={(e) => handleSearchChange(e.target.value)}
              placeholder="Search product (EN / தமிழ்), SKU, or user..."
              className="w-full rounded-xl border border-slate-300 py-2 pr-3 pl-9 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-700 focus:outline-none"
            />
          </div>

          <div>
            <input
              type="date"
              aria-label="From date"
              value={fromDate}
              onChange={(e) => handleFromDateChange(e.target.value)}
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none"
            />
          </div>

          <div>
            <input
              type="date"
              aria-label="To date"
              value={toDate}
              onChange={(e) => handleToDateChange(e.target.value)}
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none"
            />
          </div>

          <button
            type="button"
            onClick={clearFilters}
            className="rounded-xl border border-slate-200 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Clear Filters
          </button>
        </div>

        {/* Immutable Price History Table */}
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-5 py-3">Date &amp; Time (IST)</th>
                  <th className="px-5 py-3">Product (EN / தமிழ்)</th>
                  <th className="px-5 py-3">Prev. Selling</th>
                  <th className="px-5 py-3">New Selling</th>
                  <th className="px-5 py-3">Prev. Offer</th>
                  <th className="px-5 py-3">New Offer</th>
                  <th className="px-5 py-3">Changed By</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loading && items.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-5 py-10 text-center text-slate-500">
                      Loading price history...
                    </td>
                  </tr>
                ) : items.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-5 py-10 text-center text-slate-500">
                      No price history records match your filters.
                    </td>
                  </tr>
                ) : (
                  items.map((entry) => (
                    <tr key={entry.id} className="hover:bg-slate-50/70">
                      <td className="px-5 py-3.5 whitespace-nowrap text-slate-600">
                        {formatStoreDateTime(
                          entry.changed_at,
                          user?.store?.timezone,
                        )}
                      </td>
                      <td className="px-5 py-3.5 font-medium text-slate-900">
                        {entry.product_name}{' '}
                        <span className="text-xs font-normal text-slate-500">
                          ({entry.unit})
                        </span>
                      </td>
                      <td className="px-5 py-3.5 text-slate-500">
                        {formatInr(entry.old_selling_price)}
                      </td>
                      <td className="px-5 py-3.5 font-semibold text-emerald-800">
                        {formatInr(entry.new_selling_price)}
                      </td>
                      <td className="px-5 py-3.5 text-slate-500">
                        {formatInr(entry.old_offer_price)}
                      </td>
                      <td className="px-5 py-3.5 text-slate-700">
                        {formatInr(entry.new_offer_price)}
                      </td>
                      <td className="px-5 py-3.5">
                        <p className="text-slate-700">{entry.changed_by_name}</p>
                        <StatusBadge tone="slate">{entry.change_source}</StatusBadge>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {/* Pagination */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 bg-slate-50/60 px-5 py-3 text-xs text-slate-600">
            <span>
              Page {page} of {totalPages} ({total} total)
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={page <= 1 || loading}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
                <span>Previous</span>
              </button>
              <button
                type="button"
                disabled={page >= totalPages || loading}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                <span>Next</span>
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </div>
      </div>

      {deleteModalOpen ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-[1px]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-history-title"
        >
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2
                  id="delete-history-title"
                  className="text-lg font-semibold text-slate-900"
                >
                  Delete Price History by Period
                </h2>
                <p className="mt-1 text-sm text-slate-500">
                  Remove historical price change logs within the selected date range (IST). Current product prices will not be affected.
                </p>
              </div>
            </div>

            <form onSubmit={confirmDeleteByPeriod} className="mt-5 space-y-4">
              <div>
                <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Quick Presets
                </p>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      applyPresetRange(
                        formatIstDateInput(-6),
                        formatIstDateInput(0),
                      )
                    }
                    className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
                  >
                    Last 7 Days
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      applyPresetRange(
                        formatIstDateInput(-29),
                        formatIstDateInput(0),
                      )
                    }
                    className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
                  >
                    Last 30 Days
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      applyPresetRange(
                        formatIstDateInput(-89),
                        formatIstDateInput(0),
                      )
                    }
                    className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
                  >
                    Last 90 Days
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      applyPresetRange('2020-01-01', formatIstDateInput(-31))
                    }
                    className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
                  >
                    Older than 30 Days
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    From Date *
                  </label>
                  <input
                    type="date"
                    required
                    value={deleteFromDate}
                    onChange={(e) => setDeleteFromDate(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    To Date *
                  </label>
                  <input
                    type="date"
                    required
                    value={deleteToDate}
                    onChange={(e) => setDeleteToDate(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none"
                  />
                </div>
              </div>

              <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                This action permanently deletes matching price history entries for your store and cannot be undone.
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  disabled={deleting}
                  onClick={() => setDeleteModalOpen(false)}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={deleting}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-4 py-2 text-sm font-semibold text-white shadow-xs transition hover:bg-rose-700 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  <Trash2 className="h-4 w-4" />
                  {deleting ? 'Deleting...' : 'Delete'}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}
    </AppShell>
  );
}

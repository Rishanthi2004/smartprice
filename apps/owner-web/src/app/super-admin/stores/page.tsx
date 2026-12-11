'use client';

import { Fragment, useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Edit2,
  Eye,
  KeyRound,
  Plus,
  Search,
  Trash2,
  UserPlus,
} from 'lucide-react';
import {
  DEFAULT_LANGUAGE_MODE,
  LANGUAGE_MODES,
  LANGUAGE_MODE_LABELS,
  type LanguageMode,
  type PlatformStoreDetail,
  type PlatformStoreItem,
  type StoreOwnerSummary,
  type StoreStatus,
} from '@smartprice/shared';
import { SuperAdminShell } from '@/components/super-admin-shell';
import { useAuth } from '@/components/auth-context';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { StatusBadge } from '@/components/ui/status-badge';
import { useToast } from '@/components/ui/toast-provider';
import {
  CreateStoreModal,
  OwnerFormModal,
  ResetStorePasswordModal,
  ViewStoreModal,
  type ResetPasswordCompletedResult,
} from '@/components/super-admin/store-modals';
import { ApiClientError, superAdminApi } from '@/lib/api';
import { formatStoreDateTime } from '@/lib/format';

export default function SuperAdminStoresPage() {
  const { user } = useAuth();
  const toast = useToast();
  const [stores, setStores] = useState<PlatformStoreItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Search & Filters
  const [query, setQuery] = useState('');
  const [storeStatusFilter, setStoreStatusFilter] = useState<'ALL' | StoreStatus>('ALL');
  const [ownerFilter, setOwnerFilter] = useState<
    'ALL' | 'ACTIVE' | 'DISABLED' | 'RESET_PENDING'
  >('ALL');
  const [expandedStoreIds, setExpandedStoreIds] = useState<Record<string, boolean>>({});

  // Create Store + Owner modal state
  const [createOpen, setCreateOpen] = useState(false);
  const [storeName, setStoreName] = useState('');
  const [address, setAddress] = useState('');
  const [language, setLanguage] = useState<LanguageMode>(DEFAULT_LANGUAGE_MODE);
  const [ownerName, setOwnerName] = useState('');
  const [ownerEmail, setOwnerEmail] = useState('');
  const [ownerPhone, setOwnerPhone] = useState('');
  const [temporaryPassword, setTemporaryPassword] = useState('');
  const [modalError, setModalError] = useState<string | null>(null);

  // Edit Store modal state
  const [editingStore, setEditingStore] = useState<PlatformStoreItem | null>(null);

  // View Store detail modal state
  const [detailStore, setDetailStore] = useState<PlatformStoreDetail | null>(null);

  // Owner Create/Edit modal state
  const [ownerModalMode, setOwnerModalMode] = useState<'create' | 'edit' | null>(null);
  const [editingOwner, setEditingOwner] = useState<StoreOwnerSummary | null>(null);
  const [ownerStoreId, setOwnerStoreId] = useState('');
  const [ownerModalError, setOwnerModalError] = useState<string | null>(null);

  // View Owner modal & Password Reset modal
  const [viewingOwner, setViewingOwner] = useState<{
    storeName: string;
    owner: StoreOwnerSummary;
  } | null>(null);
  const [resetStoreTarget, setResetStoreTarget] = useState<PlatformStoreItem | null>(null);
  const [resetOwnerId, setResetOwnerId] = useState('');
  const [resetTempPassword, setResetTempPassword] = useState('');
  const [resetModalError, setResetModalError] = useState<string | null>(null);
  const [resetCompletedResult, setResetCompletedResult] =
    useState<ResetPasswordCompletedResult | null>(null);
  const [deleteStoreTarget, setDeleteStoreTarget] = useState<PlatformStoreItem | null>(
    null,
  );
  const [deletingStore, setDeletingStore] = useState(false);

  const [saving, setSaving] = useState(false);

  const loadStores = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await superAdminApi.listStores();
      setStores(data);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to load stores.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (user?.role === 'SUPER_ADMIN') {
      void loadStores();
    }
  }, [user, loadStores]);

  const filteredStores = useMemo(() => {
    const q = query.trim().toLowerCase();
    return stores.filter((store) => {
      if (storeStatusFilter !== 'ALL' && store.status !== storeStatusFilter) {
        return false;
      }
      if (ownerFilter !== 'ALL') {
        const matchesOwnerFilter = store.owners.some((o) => {
          if (ownerFilter === 'ACTIVE') return o.status === 'ACTIVE';
          if (ownerFilter === 'DISABLED') return o.status === 'DISABLED';
          return o.password_reset_required;
        });
        if (!matchesOwnerFilter) return false;
      }
      if (!q) return true;
      const matchesStore =
        store.store_name.toLowerCase().includes(q) ||
        (store.address?.toLowerCase().includes(q) ?? false);
      const matchesOwner = store.owners.some(
        (o) =>
          o.full_name.toLowerCase().includes(q) ||
          o.email.toLowerCase().includes(q) ||
          (o.phone?.toLowerCase().includes(q) ?? false),
      );
      return matchesStore || matchesOwner;
    });
  }, [stores, query, storeStatusFilter, ownerFilter]);

  const toggleExpand = (storeId: string) => {
    setExpandedStoreIds((prev) => ({ ...prev, [storeId]: !prev[storeId] }));
  };

  const openCreateStore = () => {
    setStoreName('');
    setAddress('');
    setLanguage(DEFAULT_LANGUAGE_MODE);
    setOwnerName('');
    setOwnerEmail('');
    setOwnerPhone('');
    setTemporaryPassword('');
    setModalError(null);
    setCreateOpen(true);
  };

  const openEditStore = (store: PlatformStoreItem) => {
    setEditingStore(store);
    setStoreName(store.store_name);
    setAddress(store.address || '');
    setLanguage(store.preferred_language);
    setModalError(null);
  };

  const openViewStore = async (storeId: string) => {
    setError(null);
    try {
      const detail = await superAdminApi.getStore(storeId);
      setDetailStore(detail);
    } catch (err) {
      setError(
        err instanceof ApiClientError ? err.message : 'Unable to load store details.',
      );
    }
  };

  const openCreateOwnerForStore = (store: PlatformStoreItem) => {
    setOwnerModalMode('create');
    setEditingOwner(null);
    setOwnerName('');
    setOwnerEmail('');
    setOwnerPhone('');
    setOwnerStoreId(store.id);
    setTemporaryPassword('');
    setOwnerModalError(null);
  };

  const openEditOwner = (store: PlatformStoreItem, owner: StoreOwnerSummary) => {
    setOwnerModalMode('edit');
    setEditingOwner(owner);
    setOwnerName(owner.full_name);
    setOwnerEmail(owner.email);
    setOwnerPhone(owner.phone || '');
    setOwnerStoreId(store.id);
    setTemporaryPassword('');
    setOwnerModalError(null);
  };

  const handleCreateStoreSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setModalError(null);
    setNotice(null);

    if (storeName.trim().length < 2) {
      setModalError('Store name must be at least 2 characters.');
      return;
    }
    if (ownerName.trim().length < 2) {
      setModalError('Owner name must be at least 2 characters.');
      return;
    }
    if (!ownerEmail.trim().includes('@')) {
      setModalError('Please enter a valid owner email address.');
      return;
    }
    if (
      temporaryPassword.length < 8 ||
      !/[A-Za-z]/.test(temporaryPassword) ||
      !/[0-9]/.test(temporaryPassword)
    ) {
      setModalError(
        'Temporary password must be at least 8 characters and include letters and numbers.',
      );
      return;
    }

    setSaving(true);
    try {
      const result = await superAdminApi.createStore({
        store_name: storeName.trim(),
        address: address.trim() || null,
        preferred_language: language,
        owner_name: ownerName.trim(),
        owner_email: ownerEmail.trim().toLowerCase(),
        owner_phone: ownerPhone.trim() || null,
        temporary_password: temporaryPassword,
      });
      setCreateOpen(false);
      setExpandedStoreIds((prev) => ({ ...prev, [result.store.id]: true }));
      setNotice(
        `Store "${result.store.store_name}" created and owner "${result.owner.email}" provisioned.`,
      );
      await loadStores();
    } catch (err) {
      setModalError(
        err instanceof ApiClientError ? err.message : 'Failed to create store and owner.',
      );
    } finally {
      setSaving(false);
    }
  };

  const handleEditStoreSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!editingStore) return;
    setModalError(null);
    setNotice(null);
    setSaving(true);

    try {
      const updated = await superAdminApi.updateStore(editingStore.id, {
        store_name: storeName.trim(),
        address: address.trim() || null,
        preferred_language: language,
      });
      setEditingStore(null);
      setNotice(`Store "${updated.store_name}" updated successfully.`);
      await loadStores();
      if (detailStore?.id === updated.id) {
        await openViewStore(updated.id);
      }
    } catch (err) {
      setModalError(
        err instanceof ApiClientError ? err.message : 'Failed to update store.',
      );
    } finally {
      setSaving(false);
    }
  };

  const handleStoreStatusChange = async (
    store: PlatformStoreItem,
    nextStatus: StoreStatus,
  ) => {
    setError(null);
    setNotice(null);
    try {
      const updated = await superAdminApi.updateStoreStatus(store.id, nextStatus);
      setNotice(`Store "${updated.store_name}" is now ${updated.status}.`);
      await loadStores();
      if (detailStore?.id === store.id) {
        await openViewStore(store.id);
      }
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to update status.');
    }
  };

  const handleConfirmDeleteStore = async () => {
    if (!deleteStoreTarget) return;
    setError(null);
    setNotice(null);
    setDeletingStore(true);
    try {
      await superAdminApi.deleteStore(deleteStoreTarget.id);
      const deletedName = deleteStoreTarget.store_name;
      if (detailStore?.id === deleteStoreTarget.id) {
        setDetailStore(null);
      }
      setDeleteStoreTarget(null);
      toast.success('Deleted successfully!');
      setNotice(`Store "${deletedName}" and its associated data have been deleted.`);
      await loadStores();
    } catch (err) {
      const msg = err instanceof ApiClientError ? err.message : 'Failed to delete store.';
      setError(msg);
      toast.error(msg);
    } finally {
      setDeletingStore(false);
    }
  };

  const handleOwnerModalSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setOwnerModalError(null);
    setNotice(null);
    setSaving(true);

    try {
      if (ownerModalMode === 'create') {
        await superAdminApi.createOwner({
          full_name: ownerName.trim(),
          email: ownerEmail.trim().toLowerCase(),
          phone: ownerPhone.trim() || null,
          store_id: ownerStoreId,
          password: temporaryPassword,
        });
        setNotice(`Store owner "${ownerEmail.trim().toLowerCase()}" added.`);
      } else if (ownerModalMode === 'edit' && editingOwner) {
        await superAdminApi.updateOwner(editingOwner.id, {
          full_name: ownerName.trim(),
          email: ownerEmail.trim().toLowerCase(),
          phone: ownerPhone.trim() || null,
          store_id: ownerStoreId,
        });
        setNotice(`Owner "${ownerName.trim()}" updated.`);
      }
      setOwnerModalMode(null);
      await loadStores();
      if (detailStore) {
        await openViewStore(detailStore.id);
      }
    } catch (err) {
      setOwnerModalError(
        err instanceof ApiClientError ? err.message : 'Failed to save owner details.',
      );
    } finally {
      setSaving(false);
    }
  };

  const handleToggleOwnerStatus = async (owner: StoreOwnerSummary) => {
    setError(null);
    setNotice(null);
    try {
      const nextStatus = owner.status === 'ACTIVE' ? 'DISABLED' : 'ACTIVE';
      await superAdminApi.updateOwnerStatus(owner.id, nextStatus);
      setNotice(`Owner "${owner.full_name}" is now ${nextStatus}.`);
      await loadStores();
      if (detailStore) {
        await openViewStore(detailStore.id);
      }
    } catch (err) {
      setError(
        err instanceof ApiClientError ? err.message : 'Failed to update owner status.',
      );
    }
  };

  const openResetPasswordForStore = (
    store: PlatformStoreItem,
    preferredOwnerId?: string,
  ) => {
    setResetStoreTarget(store);
    setResetOwnerId(preferredOwnerId || store.owners[0]?.id || '');
    setResetTempPassword('');
    setResetModalError(null);
    setResetCompletedResult(null);
  };

  const closeResetPasswordModal = () => {
    setResetStoreTarget(null);
    setResetOwnerId('');
    setResetTempPassword('');
    setResetModalError(null);
    setResetCompletedResult(null);
  };

  const handleResetPasswordSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!resetStoreTarget) return;
    setResetModalError(null);

    const targetOwner =
      resetStoreTarget.owners.find((owner) => owner.id === resetOwnerId) ??
      resetStoreTarget.owners[0];
    if (!targetOwner) {
      setResetModalError('Select a store owner account to reset.');
      return;
    }

    if (
      resetTempPassword.length < 8 ||
      !/[A-Za-z]/.test(resetTempPassword) ||
      !/[0-9]/.test(resetTempPassword)
    ) {
      setResetModalError(
        'Temporary password must be at least 8 characters and include letters and numbers.',
      );
      return;
    }

    setError(null);
    setNotice(null);
    setSaving(true);
    try {
      await superAdminApi.resetOwnerPassword(targetOwner.id, resetTempPassword);
      setResetCompletedResult({
        storeName: resetStoreTarget.store_name,
        ownerName: targetOwner.full_name,
        ownerEmail: targetOwner.email,
        temporaryPassword: resetTempPassword,
      });
      setResetTempPassword('');
      toast.success('Updated successfully!');
      setNotice(
        `Temporary password set for "${targetOwner.email}" and active sessions revoked.`,
      );
      await loadStores();
      if (detailStore) {
        await openViewStore(detailStore.id);
      }
    } catch (err) {
      const msg =
        err instanceof ApiClientError ? err.message : 'Failed to reset owner password.';
      setResetModalError(msg);
      toast.error(msg);
    } finally {
      setSaving(false);
    }
  };

  return (
    <SuperAdminShell
      title="Store Management"
      subtitle="Manage stores and their associated Store Owner accounts in one unified view."
      actions={
        <button
          type="button"
          onClick={openCreateStore}
          className="inline-flex items-center gap-2 rounded-xl bg-emerald-700 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-800"
        >
          <Plus className="h-4 w-4" />
          <span>Create Store</span>
        </button>
      }
    >
      {error && (
        <div className="mb-5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          {error}
        </div>
      )}
      {notice && (
        <div className="mb-5 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {/* Search & Filters */}
      <div className="mb-5 grid grid-cols-1 gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs md:grid-cols-4">
        <div className="relative md:col-span-2">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search store name, owner name, or owner email..."
            className="w-full rounded-xl border border-slate-300 py-2 pr-3 pl-9 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-700 focus:outline-none"
          />
        </div>

        <select
          aria-label="Filter by store status"
          value={storeStatusFilter}
          onChange={(e) => setStoreStatusFilter(e.target.value as 'ALL' | StoreStatus)}
          className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none"
        >
          <option value="ALL">All Store Statuses</option>
          <option value="ACTIVE">Store: Active</option>
          <option value="SUSPENDED">Store: Suspended</option>
          <option value="INACTIVE">Store: Inactive</option>
        </select>

        <select
          aria-label="Filter by owner status"
          value={ownerFilter}
          onChange={(e) =>
            setOwnerFilter(
              e.target.value as 'ALL' | 'ACTIVE' | 'DISABLED' | 'RESET_PENDING',
            )
          }
          className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none"
        >
          <option value="ALL">All Owner States</option>
          <option value="ACTIVE">Owner: Active</option>
          <option value="DISABLED">Owner: Deactivated</option>
          <option value="RESET_PENDING">Password Reset Pending</option>
        </select>
      </div>

      {/* Combined Stores & Owners Table */}
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500">
              <tr>
                <th className="w-10 px-3 py-3" />
                <th className="px-4 py-3">Store &amp; Address</th>
                <th className="px-4 py-3">Store Status</th>
                <th className="px-4 py-3">Associated Owner</th>
                <th className="px-4 py-3">Owner Access</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredStores.map((store) => {
                const isExpanded = Boolean(expandedStoreIds[store.id]);
                const primaryOwner = store.owners[0] || null;
                const extraOwners = Math.max(0, store.owners.length - 1);

                return (
                  <Fragment key={store.id}>
                    <tr className="align-top hover:bg-slate-50/70">
                      <td className="px-3 py-3.5">
                        <button
                          type="button"
                          onClick={() => toggleExpand(store.id)}
                          aria-label={`Toggle owners for ${store.store_name}`}
                          className="rounded-lg p-1 text-slate-500 hover:bg-slate-100"
                        >
                          {isExpanded ? (
                            <ChevronDown className="h-4 w-4" />
                          ) : (
                            <ChevronRight className="h-4 w-4" />
                          )}
                        </button>
                      </td>

                      <td className="px-4 py-3.5">
                        <p className="font-semibold text-slate-900">{store.store_name}</p>
                        <p className="mt-0.5 text-xs text-slate-500">
                          {store.address || 'No address added'}
                        </p>
                        <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                          <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
                            {store.preferred_language}
                          </span>
                          <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
                            {store.owner_count}{' '}
                            {store.owner_count === 1 ? 'owner' : 'owners'}
                          </span>
                        </div>
                      </td>

                      <td className="px-4 py-3.5">
                        <StatusBadge
                          tone={
                            store.status === 'ACTIVE'
                              ? 'emerald'
                              : store.status === 'SUSPENDED'
                                ? 'rose'
                                : 'slate'
                          }
                        >
                          {store.status}
                        </StatusBadge>
                      </td>

                      <td className="px-4 py-3.5">
                        {primaryOwner ? (
                          <div>
                            <p className="font-medium text-slate-900">
                              {primaryOwner.full_name}
                            </p>
                            <p className="text-xs text-slate-600">{primaryOwner.email}</p>
                            {primaryOwner.phone && (
                              <p className="text-xs text-slate-500">
                                {primaryOwner.phone}
                              </p>
                            )}
                            {extraOwners > 0 && (
                              <button
                                type="button"
                                onClick={() => toggleExpand(store.id)}
                                className="mt-1 text-xs font-medium text-emerald-700 hover:underline"
                              >
                                +{extraOwners} more{' '}
                                {extraOwners === 1 ? 'owner' : 'owners'}
                              </button>
                            )}
                          </div>
                        ) : (
                          <span className="text-xs text-slate-400">No owner assigned</span>
                        )}
                      </td>

                      <td className="px-4 py-3.5">
                        {primaryOwner ? (
                          <div className="flex flex-col items-start gap-1.5">
                            <StatusBadge
                              tone={primaryOwner.status === 'ACTIVE' ? 'emerald' : 'rose'}
                            >
                              {primaryOwner.status}
                            </StatusBadge>
                            {primaryOwner.password_reset_required && (
                              <StatusBadge tone="amber">
                                Password Reset Pending
                              </StatusBadge>
                            )}
                          </div>
                        ) : (
                          <span className="text-xs text-slate-400">—</span>
                        )}
                      </td>

                      <td className="px-4 py-3.5 text-right">
                        <div className="inline-flex flex-wrap justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => void openViewStore(store.id)}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                          >
                            <Eye className="h-3.5 w-3.5" />
                            <span>View</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => openEditStore(store)}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                          >
                            <Edit2 className="h-3.5 w-3.5" />
                            <span>Edit</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => openResetPasswordForStore(store)}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                          >
                            <KeyRound className="h-3.5 w-3.5" />
                            <span>Reset Password</span>
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              void handleStoreStatusChange(
                                store,
                                store.status === 'ACTIVE' ? 'SUSPENDED' : 'ACTIVE',
                              )
                            }
                            className={`rounded-lg border px-2.5 py-1 text-xs font-medium ${
                              store.status === 'ACTIVE'
                                ? 'border-amber-200 text-amber-800 hover:bg-amber-50'
                                : 'border-emerald-200 text-emerald-700 hover:bg-emerald-50'
                            }`}
                          >
                            {store.status === 'ACTIVE' ? 'Suspend' : 'Activate'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteStoreTarget(store)}
                            className="inline-flex items-center gap-1 rounded-lg border border-rose-200 px-2.5 py-1 text-xs font-medium text-rose-700 hover:bg-rose-50"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            <span>Delete</span>
                          </button>
                        </div>
                      </td>
                    </tr>

                    {isExpanded && (
                      <tr className="bg-slate-50/80">
                        <td />
                        <td colSpan={5} className="px-4 py-4">
                          <div className="rounded-xl border border-slate-200 bg-white p-4">
                            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                              <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                                Owner Accounts for {store.store_name}
                              </p>
                              <button
                                type="button"
                                onClick={() => openCreateOwnerForStore(store)}
                                className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-800 hover:bg-emerald-100"
                              >
                                <UserPlus className="h-3.5 w-3.5" />
                                <span>Add Owner</span>
                              </button>
                            </div>

                            {store.owners.length === 0 ? (
                              <p className="text-xs text-slate-500">
                                No owners linked to this store yet.
                              </p>
                            ) : (
                              <div className="divide-y divide-slate-100">
                                {store.owners.map((owner) => (
                                  <div
                                    key={owner.id}
                                    className="flex flex-col justify-between gap-2 py-2.5 first:pt-0 last:pb-0 sm:flex-row sm:items-center"
                                  >
                                    <div>
                                      <div className="flex flex-wrap items-center gap-2">
                                        <span className="font-medium text-slate-900">
                                          {owner.full_name}
                                        </span>
                                        <StatusBadge
                                          tone={
                                            owner.status === 'ACTIVE' ? 'emerald' : 'rose'
                                          }
                                        >
                                          {owner.status}
                                        </StatusBadge>
                                        {owner.password_reset_required && (
                                          <StatusBadge tone="amber">
                                            Password Reset Pending
                                          </StatusBadge>
                                        )}
                                      </div>
                                      <p className="text-xs text-slate-600">
                                        {owner.email}
                                        {owner.phone ? ` • ${owner.phone}` : ''} • Last
                                        login: {formatStoreDateTime(owner.last_login_at)}
                                      </p>
                                    </div>

                                    <div className="flex flex-wrap items-center gap-1.5">
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setViewingOwner({
                                            storeName: store.store_name,
                                            owner,
                                          })
                                        }
                                        className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                                      >
                                        View Owner
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => openEditOwner(store, owner)}
                                        className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                                      >
                                        Edit Owner
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => void handleToggleOwnerStatus(owner)}
                                        className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                                      >
                                        {owner.status === 'ACTIVE'
                                          ? 'Deactivate'
                                          : 'Activate'}
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() =>
                                          openResetPasswordForStore(store, owner.id)
                                        }
                                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                                      >
                                        <KeyRound className="h-3 w-3" />
                                        <span>Reset Password</span>
                                      </button>
                                    </div>
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}

              {!loading && filteredStores.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-5 py-10 text-center text-slate-500">
                    No matching stores or owners found.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Create Store + Initial Owner Modal */}
      <CreateStoreModal
        open={createOpen}
        saving={saving}
        error={modalError}
        storeName={storeName}
        address={address}
        language={language}
        ownerName={ownerName}
        ownerEmail={ownerEmail}
        ownerPhone={ownerPhone}
        temporaryPassword={temporaryPassword}
        setStoreName={setStoreName}
        setAddress={setAddress}
        setLanguage={setLanguage}
        setOwnerName={setOwnerName}
        setOwnerEmail={setOwnerEmail}
        setOwnerPhone={setOwnerPhone}
        setTemporaryPassword={setTemporaryPassword}
        onClose={() => setCreateOpen(false)}
        onSubmit={handleCreateStoreSubmit}
      />

      {/* Edit Store Modal */}
      {editingStore && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <form
            onSubmit={handleEditStoreSubmit}
            className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl"
          >
            <h2 className="text-lg font-bold text-slate-900">Edit Store</h2>
            {modalError && (
              <div className="mt-3 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs text-rose-800">
                {modalError}
              </div>
            )}
            <div className="mt-4 space-y-4">
              <div>
                <label className="block text-sm font-medium text-slate-700">
                  Store Name
                </label>
                <input
                  type="text"
                  required
                  value={storeName}
                  onChange={(e) => setStoreName(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700">Address</label>
                <textarea
                  rows={2}
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700">
                  Store Language
                </label>
                <select
                  value={language}
                  onChange={(e) => setLanguage(e.target.value as LanguageMode)}
                  className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none"
                >
                  {LANGUAGE_MODES.map((m) => (
                    <option key={m} value={m}>
                      {LANGUAGE_MODE_LABELS[m]}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="mt-6 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingStore(null)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="rounded-xl bg-emerald-700 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-60"
              >
                {saving ? 'Saving...' : 'Save Changes'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* View Store + Owners Modal */}
      <ViewStoreModal
        detail={detailStore}
        onClose={() => setDetailStore(null)}
        onEditStore={(s) => {
          setDetailStore(null);
          openEditStore(s);
        }}
        onAddOwner={(s) => openCreateOwnerForStore(s)}
        onEditOwner={(s, o) => openEditOwner(s, o)}
        onToggleOwnerStatus={(o) => void handleToggleOwnerStatus(o)}
        onResetOwnerPassword={(o) => {
          if (detailStore) {
            openResetPasswordForStore(detailStore, o.id);
          }
        }}
      />

      {/* Add / Edit Owner Modal */}
      <OwnerFormModal
        mode={ownerModalMode}
        stores={stores}
        saving={saving}
        error={ownerModalError}
        fullName={ownerName}
        email={ownerEmail}
        phone={ownerPhone}
        storeId={ownerStoreId}
        password={temporaryPassword}
        setFullName={setOwnerName}
        setEmail={setOwnerEmail}
        setPhone={setOwnerPhone}
        setStoreId={setOwnerStoreId}
        setPassword={setTemporaryPassword}
        onClose={() => setOwnerModalMode(null)}
        onSubmit={handleOwnerModalSubmit}
      />

      {/* View Owner Details Modal */}
      {viewingOwner && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
            <p className="text-xs font-semibold uppercase tracking-wider text-emerald-700">
              Owner Details
            </p>
            <h2 className="mt-1 text-lg font-bold text-slate-900">
              {viewingOwner.owner.full_name}
            </h2>
            <dl className="mt-4 space-y-2.5 text-sm">
              <div>
                <dt className="text-xs text-slate-500">Assigned Store</dt>
                <dd className="font-medium text-slate-900">{viewingOwner.storeName}</dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Email</dt>
                <dd className="text-slate-800">{viewingOwner.owner.email}</dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Contact Number</dt>
                <dd className="text-slate-800">{viewingOwner.owner.phone || '—'}</dd>
              </div>
              <div className="flex items-center gap-2">
                <StatusBadge
                  tone={viewingOwner.owner.status === 'ACTIVE' ? 'emerald' : 'rose'}
                >
                  {viewingOwner.owner.status}
                </StatusBadge>
                {viewingOwner.owner.password_reset_required && (
                  <StatusBadge tone="amber">Password Reset Pending</StatusBadge>
                )}
              </div>
              <div>
                <dt className="text-xs text-slate-500">Last Login</dt>
                <dd className="text-slate-800">
                  {formatStoreDateTime(viewingOwner.owner.last_login_at)}
                </dd>
              </div>
            </dl>
            <div className="mt-6 flex justify-end">
              <button
                type="button"
                onClick={() => setViewingOwner(null)}
                className="rounded-xl bg-emerald-700 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-800"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Reset Store Owner Password Modal */}
      <ResetStorePasswordModal
        store={resetStoreTarget}
        selectedOwnerId={resetOwnerId}
        setSelectedOwnerId={setResetOwnerId}
        temporaryPassword={resetTempPassword}
        setTemporaryPassword={setResetTempPassword}
        saving={saving}
        error={resetModalError}
        completedResult={resetCompletedResult}
        onClose={closeResetPasswordModal}
        onSubmit={handleResetPasswordSubmit}
        onAddOwner={(store) => openCreateOwnerForStore(store)}
      />

      {/* Delete Store Confirmation Dialog */}
      <ConfirmDialog
        open={Boolean(deleteStoreTarget)}
        title="Delete Store"
        description={
          deleteStoreTarget ? (
            <>
              Permanently delete{' '}
              <span className="font-semibold text-slate-900">
                {deleteStoreTarget.store_name}
              </span>
              ? This will remove the store, its assigned owner accounts, products,
              categories, offers, price history, and paired display devices. This action
              cannot be undone.
            </>
          ) : null
        }
        confirmLabel="Delete"
        cancelLabel="Cancel"
        loading={deletingStore}
        onCancel={() => {
          if (!deletingStore) setDeleteStoreTarget(null);
        }}
        onConfirm={() => void handleConfirmDeleteStore()}
      />
    </SuperAdminShell>
  );
}

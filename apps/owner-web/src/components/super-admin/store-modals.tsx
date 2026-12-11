'use client';

import { useState, type FormEvent } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  Eye,
  EyeOff,
  KeyRound,
  RefreshCw,
  ShieldAlert,
  UserPlus,
} from 'lucide-react';
import {
  LANGUAGE_MODES,
  LANGUAGE_MODE_LABELS,
  type LanguageMode,
  type PlatformStoreDetail,
  type PlatformStoreItem,
  type StoreOwnerSummary,
} from '@smartprice/shared';
import { StatusBadge } from '@/components/ui/status-badge';
import { formatStoreDateTime } from '@/lib/format';

export function CreateStoreModal({
  open,
  saving,
  error,
  storeName,
  address,
  language,
  ownerName,
  ownerEmail,
  ownerPhone,
  temporaryPassword,
  setStoreName,
  setAddress,
  setLanguage,
  setOwnerName,
  setOwnerEmail,
  setOwnerPhone,
  setTemporaryPassword,
  onClose,
  onSubmit,
}: {
  open: boolean;
  saving: boolean;
  error: string | null;
  storeName: string;
  address: string;
  language: LanguageMode;
  ownerName: string;
  ownerEmail: string;
  ownerPhone: string;
  temporaryPassword: string;
  setStoreName: (v: string) => void;
  setAddress: (v: string) => void;
  setLanguage: (v: LanguageMode) => void;
  setOwnerName: (v: string) => void;
  setOwnerEmail: (v: string) => void;
  setOwnerPhone: (v: string) => void;
  setTemporaryPassword: (v: string) => void;
  onClose: () => void;
  onSubmit: (e: FormEvent) => void;
}) {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-slate-900/40 p-4">
      <form
        onSubmit={onSubmit}
        className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-xl"
      >
        <h2 className="text-lg font-bold text-slate-900">Create Store &amp; Store Owner</h2>
        <p className="mt-1 text-xs text-slate-500">
          Creates the store and provisions its initial Store Owner in a single transaction.
          The owner must change their temporary password on first login.
        </p>

        {error && (
          <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800">
            {error}
          </div>
        )}

        <div className="mt-4 grid grid-cols-1 gap-3.5 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <label className="block text-sm font-medium text-slate-700">
              Store Name (Tamil &amp; English supported)
            </label>
            <input
              type="text"
              required
              value={storeName}
              onChange={(e) => setStoreName(e.target.value)}
              placeholder="Sri Lakshmi Super Market / ஸ்ரீ லக்ஷ்மி சூப்பர் மார்க்கெட்"
              className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none"
            />
          </div>

          <div className="sm:col-span-2">
            <label className="block text-sm font-medium text-slate-700">
              Store Address
            </label>
            <textarea
              rows={2}
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder="Street address, city"
              className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none"
            />
          </div>

          <div className="sm:col-span-2">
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

          <div className="sm:col-span-2 border-t border-slate-100 pt-2">
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Initial Store Owner Account
            </p>
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700">Owner Name</label>
            <input
              type="text"
              required
              value={ownerName}
              onChange={(e) => setOwnerName(e.target.value)}
              placeholder="Karthik Raja"
              className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700">
              Owner Contact Number
            </label>
            <input
              type="text"
              value={ownerPhone}
              onChange={(e) => setOwnerPhone(e.target.value)}
              placeholder="+91 9876543210"
              className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700">Owner Email</label>
            <input
              type="email"
              required
              value={ownerEmail}
              onChange={(e) => setOwnerEmail(e.target.value)}
              placeholder="owner@store.com"
              className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700">
              Temporary Password
            </label>
            <input
              type="password"
              required
              minLength={8}
              value={temporaryPassword}
              onChange={(e) => setTemporaryPassword(e.target.value)}
              placeholder="Min 8 chars (letters & numbers)"
              className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none"
            />
          </div>
        </div>

        <div className="mt-6 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            className="rounded-xl bg-emerald-700 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-60"
          >
            {saving ? 'Provisioning...' : 'Create Store & Owner'}
          </button>
        </div>
      </form>
    </div>
  );
}

export function ViewStoreModal({
  detail,
  onClose,
  onEditStore,
  onAddOwner,
  onEditOwner,
  onToggleOwnerStatus,
  onResetOwnerPassword,
}: {
  detail: PlatformStoreDetail | null;
  onClose: () => void;
  onEditStore: (store: PlatformStoreDetail) => void;
  onAddOwner: (store: PlatformStoreDetail) => void;
  onEditOwner: (store: PlatformStoreDetail, owner: StoreOwnerSummary) => void;
  onToggleOwnerStatus: (owner: StoreOwnerSummary) => void;
  onResetOwnerPassword: (owner: StoreOwnerSummary) => void;
}) {
  if (!detail) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-slate-900/40 p-4">
      <div className="w-full max-w-2xl rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-emerald-700">
              Store &amp; Owner Details
            </p>
            <h2 className="mt-1 text-lg font-bold text-slate-900">{detail.store_name}</h2>
          </div>
          <StatusBadge
            tone={
              detail.status === 'ACTIVE'
                ? 'emerald'
                : detail.status === 'SUSPENDED'
                  ? 'rose'
                  : 'slate'
            }
          >
            {detail.status}
          </StatusBadge>
        </div>

        <dl className="mt-4 grid grid-cols-2 gap-3 rounded-xl border border-slate-100 bg-slate-50 p-4 text-sm sm:grid-cols-4">
          <div>
            <dt className="text-xs text-slate-500">Language</dt>
            <dd className="font-semibold text-slate-900">{detail.preferred_language}</dd>
          </div>
          <div>
            <dt className="text-xs text-slate-500">Timezone</dt>
            <dd className="text-slate-800">{detail.timezone}</dd>
          </div>
          <div>
            <dt className="text-xs text-slate-500">Products / Displays</dt>
            <dd className="text-slate-800">
              {detail.product_count} / {detail.display_count}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-slate-500">Created</dt>
            <dd className="text-slate-800">{formatStoreDateTime(detail.created_at)}</dd>
          </div>
          <div className="col-span-2 sm:col-span-4">
            <dt className="text-xs text-slate-500">Address</dt>
            <dd className="text-slate-800">{detail.address || '—'}</dd>
          </div>
        </dl>

        <div className="mt-5">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900">
              Associated Owners ({detail.owners.length})
            </h3>
            <button
              type="button"
              onClick={() => onAddOwner(detail)}
              className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-800 hover:bg-emerald-100"
            >
              <UserPlus className="h-3.5 w-3.5" />
              <span>Add Owner</span>
            </button>
          </div>

          {detail.owners.length === 0 ? (
            <p className="mt-2 text-xs text-slate-500">No owner accounts assigned yet.</p>
          ) : (
            <div className="mt-2.5 space-y-2">
              {detail.owners.map((owner) => (
                <div
                  key={owner.id}
                  className="flex flex-col justify-between gap-3 rounded-xl border border-slate-200 p-3.5 text-sm sm:flex-row sm:items-center"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="font-semibold text-slate-900">{owner.full_name}</p>
                      <StatusBadge tone={owner.status === 'ACTIVE' ? 'emerald' : 'rose'}>
                        {owner.status}
                      </StatusBadge>
                      {owner.password_reset_required && (
                        <StatusBadge tone="amber">Password Reset Pending</StatusBadge>
                      )}
                    </div>
                    <p className="mt-0.5 text-xs text-slate-600">
                      {owner.email}
                      {owner.phone ? ` • ${owner.phone}` : ''}
                    </p>
                    <p className="mt-0.5 text-[11px] text-slate-400">
                      Last login: {formatStoreDateTime(owner.last_login_at)}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => onEditOwner(detail, owner)}
                      className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => onToggleOwnerStatus(owner)}
                      className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                    >
                      {owner.status === 'ACTIVE' ? 'Deactivate' : 'Activate'}
                    </button>
                    <button
                      type="button"
                      onClick={() => onResetOwnerPassword(owner)}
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

        <div className="mt-6 flex justify-end gap-2">
          <button
            type="button"
            onClick={() => onEditStore(detail)}
            className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Edit Store
          </button>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl bg-emerald-700 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-800"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}

export function OwnerFormModal({
  mode,
  stores,
  saving,
  error,
  fullName,
  email,
  phone,
  storeId,
  password,
  setFullName,
  setEmail,
  setPhone,
  setStoreId,
  setPassword,
  onClose,
  onSubmit,
}: {
  mode: 'create' | 'edit' | null;
  stores: PlatformStoreItem[];
  saving: boolean;
  error: string | null;
  fullName: string;
  email: string;
  phone: string;
  storeId: string;
  password: string;
  setFullName: (v: string) => void;
  setEmail: (v: string) => void;
  setPhone: (v: string) => void;
  setStoreId: (v: string) => void;
  setPassword: (v: string) => void;
  onClose: () => void;
  onSubmit: (e: FormEvent) => void;
}) {
  if (!mode) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
      <form
        onSubmit={onSubmit}
        className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl"
      >
        <h2 className="text-lg font-bold text-slate-900">
          {mode === 'create' ? 'Add Store Owner' : 'Edit Owner Details'}
        </h2>
        {error && (
          <div className="mt-3 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs text-rose-800">
            {error}
          </div>
        )}
        <div className="mt-4 space-y-3">
          <div>
            <label className="block text-sm font-medium text-slate-700">Owner Name</label>
            <input
              type="text"
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm text-slate-900"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700">Owner Email</label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm text-slate-900"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700">
              Contact Number
            </label>
            <input
              type="text"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm text-slate-900"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700">
              Assigned Store
            </label>
            <select
              required
              value={storeId}
              onChange={(e) => setStoreId(e.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900"
            >
              {stores.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.store_name}
                </option>
              ))}
            </select>
          </div>
          {mode === 'create' && (
            <div>
              <label className="block text-sm font-medium text-slate-700">
                Temporary Password (min 8 chars)
              </label>
              <input
                type="password"
                minLength={8}
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm text-slate-900"
              />
            </div>
          )}
        </div>
        <div className="mt-6 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            className="rounded-xl bg-emerald-700 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-60"
          >
            {saving ? 'Saving...' : mode === 'create' ? 'Create Owner' : 'Save Owner'}
          </button>
        </div>
      </form>
    </div>
  );
}

function generateSecureTemporaryPassword(length = 12): string {
  const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const lower = 'abcdefghijkmnpqrstuvwxyz';
  const digits = '23456789';
  const all = upper + lower + digits;

  const cryptoObj = typeof window !== 'undefined' ? window.crypto : undefined;
  const pickChar = (charset: string): string => {
    if (cryptoObj?.getRandomValues) {
      const limit = Math.floor(256 / charset.length) * charset.length;
      const buf = new Uint8Array(1);
      while (true) {
        cryptoObj.getRandomValues(buf);
        if (buf[0] < limit) {
          return charset[buf[0] % charset.length];
        }
      }
    }
    return charset[Math.floor(Math.random() * charset.length)];
  };

  // Guarantee at least uppercase, lowercase, and digit so policy validation always passes
  const chars = [pickChar(upper), pickChar(lower), pickChar(digits)];
  while (chars.length < length) {
    chars.push(pickChar(all));
  }

  for (let i = chars.length - 1; i > 0; i--) {
    const buf = cryptoObj?.getRandomValues ? cryptoObj.getRandomValues(new Uint32Array(1)) : null;
    const j = buf ? buf[0] % (i + 1) : Math.floor(Math.random() * (i + 1));
    const tmp = chars[i];
    chars[i] = chars[j];
    chars[j] = tmp;
  }

  return chars.join('');
}

export interface ResetPasswordCompletedResult {
  storeName: string;
  ownerName: string;
  ownerEmail: string;
  temporaryPassword: string;
}

export function ResetStorePasswordModal({
  store,
  selectedOwnerId,
  setSelectedOwnerId,
  temporaryPassword,
  setTemporaryPassword,
  saving,
  error,
  completedResult,
  onClose,
  onSubmit,
  onAddOwner,
}: {
  store: PlatformStoreItem | null;
  selectedOwnerId: string;
  setSelectedOwnerId: (id: string) => void;
  temporaryPassword: string;
  setTemporaryPassword: (value: string) => void;
  saving: boolean;
  error: string | null;
  completedResult: ResetPasswordCompletedResult | null;
  onClose: () => void;
  onSubmit: (e: FormEvent) => void;
  onAddOwner: (store: PlatformStoreItem) => void;
}) {
  const [showPassword, setShowPassword] = useState(false);
  const [copiedType, setCopiedType] = useState<'password' | 'details' | null>(null);

  if (!store && !completedResult) return null;

  const owners = store?.owners ?? [];
  const selectedOwner =
    owners.find((owner) => owner.id === selectedOwnerId) ?? owners[0] ?? null;

  const handleGenerate = () => {
    const generated = generateSecureTemporaryPassword(12);
    setTemporaryPassword(generated);
    setShowPassword(true);
    setCopiedType(null);
  };

  const handleCopy = async (text: string, type: 'password' | 'details') => {
    if (typeof navigator === 'undefined' || !navigator.clipboard) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedType(type);
      window.setTimeout(() => setCopiedType(null), 2500);
    } catch {
      // Clipboard blocked in non-HTTPS contexts; text stays selectable in the UI
    }
  };

  if (completedResult) {
    const loginUrl =
      typeof window !== 'undefined' ? `${window.location.origin}/login` : '/login';
    const shareMessage = [
      `DUROZEN SMARTPRICE - Temporary Password`,
      `Store: ${completedResult.storeName}`,
      `Owner: ${completedResult.ownerName}`,
      `Login Email: ${completedResult.ownerEmail}`,
      `Temporary Password: ${completedResult.temporaryPassword}`,
      `Sign in at ${loginUrl} and set your new permanent password when prompted.`,
    ].join('\n');

    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
        <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700">
              <CheckCircle2 className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-slate-900">
                Temporary Password Set
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Share these sign-in details securely with the shop owner.
              </p>
            </div>
          </div>

          <div className="mt-4 space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                Store
              </p>
              <p className="font-semibold text-slate-900">{completedResult.storeName}</p>
            </div>
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                Store Owner
              </p>
              <p className="font-medium text-slate-900">
                {completedResult.ownerName}{' '}
                <span className="text-xs font-normal text-slate-600">
                  ({completedResult.ownerEmail})
                </span>
              </p>
            </div>
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                Temporary Password
              </p>
              <div className="mt-1 flex items-center justify-between gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2">
                <code className="select-all font-mono text-sm font-semibold text-slate-900">
                  {completedResult.temporaryPassword}
                </code>
                <button
                  type="button"
                  onClick={() =>
                    void handleCopy(completedResult.temporaryPassword, 'password')
                  }
                  className="inline-flex shrink-0 items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
                >
                  {copiedType === 'password' ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-emerald-700" />
                      <span>Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      <span>Copy</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>

          <div className="mt-4 flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
            <span>
              Active owner sessions have been signed out, and the owner will be required to
              create a new permanent password before accessing the dashboard. This
              temporary password will not be shown again once you close this window.
            </span>
          </div>

          <div className="mt-5 flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => void handleCopy(shareMessage, 'details')}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              {copiedType === 'details' ? (
                <>
                  <Check className="h-4 w-4 text-emerald-700" />
                  <span>Details Copied</span>
                </>
              ) : (
                <>
                  <Copy className="h-4 w-4" />
                  <span>Copy Share Details</span>
                </>
              )}
            </button>
            <button
              type="button"
              onClick={() => {
                setShowPassword(false);
                setCopiedType(null);
                onClose();
              }}
              className="rounded-xl bg-emerald-700 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-800"
            >
              Done
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
      <form
        onSubmit={onSubmit}
        className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl"
      >
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
            <KeyRound className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-lg font-bold text-slate-900">Reset Owner Password</h2>
            <p className="mt-0.5 text-xs text-slate-500">{store?.store_name}</p>
          </div>
        </div>

        <p className="mt-3 text-xs text-slate-600">
          Generate or enter a temporary password for the store owner. Existing passwords are
          never shown. Active sessions are revoked and the owner must create a new password
          on next sign-in.
        </p>

        {error && (
          <div className="mt-3 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs text-rose-800">
            {error}
          </div>
        )}

        {owners.length === 0 ? (
          <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900">
            <p className="font-semibold">No store owner account found</p>
            <p className="mt-1">
              Add a Store Owner account for this store before resetting a password.
            </p>
          </div>
        ) : (
          <div className="mt-4 space-y-4">
            {owners.length === 1 && selectedOwner ? (
              <div className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs">
                <p className="font-semibold text-slate-900">{selectedOwner.full_name}</p>
                <p className="mt-0.5 text-slate-600">{selectedOwner.email}</p>
              </div>
            ) : (
              <div>
                <label className="block text-sm font-medium text-slate-700">
                  Store Owner Account
                </label>
                <select
                  value={selectedOwner?.id ?? ''}
                  onChange={(e) => setSelectedOwnerId(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none"
                >
                  {owners.map((owner) => (
                    <option key={owner.id} value={owner.id}>
                      {owner.full_name} ({owner.email})
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div>
              <div className="flex items-center justify-between gap-2">
                <label className="block text-sm font-medium text-slate-700">
                  Temporary Password
                </label>
                <button
                  type="button"
                  disabled={saving}
                  onClick={handleGenerate}
                  className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 disabled:opacity-60"
                >
                  <RefreshCw className="h-3 w-3" />
                  <span>Generate Password</span>
                </button>
              </div>

              <div className="relative mt-1.5">
                <input
                  type={showPassword ? 'text' : 'password'}
                  minLength={8}
                  maxLength={128}
                  required
                  value={temporaryPassword}
                  onChange={(e) => setTemporaryPassword(e.target.value)}
                  placeholder="Enter or click Generate Password"
                  className="w-full rounded-xl border border-slate-300 py-2 pr-10 pl-3.5 font-mono text-sm text-slate-900 focus:border-emerald-700 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded-md p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-700"
                >
                  {showPassword ? (
                    <EyeOff className="h-4 w-4" />
                  ) : (
                    <Eye className="h-4 w-4" />
                  )}
                </button>
              </div>
              <p className="mt-1 text-[11px] text-slate-500">
                Minimum 8 characters with letters and numbers.
              </p>
            </div>
          </div>
        )}

        <div className="mt-6 flex justify-end gap-2">
          <button
            type="button"
            onClick={() => {
              setShowPassword(false);
              setCopiedType(null);
              onClose();
            }}
            className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Cancel
          </button>
          {owners.length === 0 && store ? (
            <button
              type="button"
              onClick={() => {
                setShowPassword(false);
                onClose();
                onAddOwner(store);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-800"
            >
              <UserPlus className="h-4 w-4" />
              <span>Add Owner</span>
            </button>
          ) : (
            <button
              type="submit"
              disabled={saving || !selectedOwner}
              className="rounded-xl bg-emerald-700 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-60"
            >
              {saving ? 'Resetting...' : 'Reset Password'}
            </button>
          )}
        </div>
      </form>
    </div>
  );
}

'use client';

import {
  useCallback,
  useEffect,
  useState,
  type ChangeEvent,
  type FormEvent,
} from 'react';
import {
  ArrowLeft,
  BadgePercent,
  Check,
  Clock,
  Edit2,
  Gift,
  Image as ImageIcon,
  Layers,
  Palette,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  DEFAULT_OFFER_DISPLAY_DURATION_SECONDS,
  DEFAULT_REPEAT_AFTER_SECONDS,
  MAX_OFFER_DISPLAY_DURATION_SECONDS,
  MAX_REPEAT_AFTER_SECONDS,
  MIN_OFFER_DISPLAY_DURATION_SECONDS,
  MIN_REPEAT_AFTER_SECONDS,
  normalizeOfferBackgroundColor,
  OFFER_BACKGROUND_PRESETS,
  resolveOfferDisplayTheme,
  type BogoOfferConfig,
  type ComboOfferConfig,
  type ComboOfferItemConfig,
  type OfferEffectiveStatus,
  type OfferItem,
  type OfferKind,
  type OfferStatus,
  type OffersOverviewSummary,
  type ProductItem,
  type PromotionType,
} from '@smartprice/shared';
import { AppShell } from '@/components/app-shell';
import { useAuth } from '@/components/auth-context';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { StatusBadge } from '@/components/ui/status-badge';
import { useToast } from '@/components/ui/toast-provider';
import { api, ApiClientError } from '@/lib/api';
import { formatInr, formatStoreDateTime } from '@/lib/format';
import { processUploadedImageFile } from '@/lib/image-upload';

function toLocalDateTimeInputValue(isoOrDate: string | Date): string {
  const date = typeof isoOrDate === 'string' ? new Date(isoOrDate) : isoOrDate;
  if (Number.isNaN(date.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function formatDurationLabel(seconds: number): string {
  if (seconds < 60) return `${seconds} sec`;
  const mins = Math.floor(seconds / 60);
  const remSec = seconds % 60;
  return remSec === 0 ? `${mins} min` : `${mins}m ${remSec}s`;
}

function roundMoney(n: number): number {
  return Math.round(n * 100) / 100;
}

const OFFER_KIND_CARDS: Array<{
  kind: OfferKind;
  title: string;
  subtitle: string;
  badge: string;
}> = [
  {
    kind: 'DAILY',
    title: 'Daily Offer',
    subtitle:
      'Single product discount with original price, offer price, and percentage badge.',
    badge: 'Standard Offer',
  },
  {
    kind: 'BOGO',
    title: 'Buy One Get One Offer',
    subtitle:
      'Pick a main product, set Buy & Free quantities, or choose a different free product.',
    badge: 'Buy X Get Y',
  },
  {
    kind: 'COMBO',
    title: 'Combo Offer',
    subtitle:
      'Bundle multiple store products with individual quantities and a special combo price.',
    badge: 'Multi-Product Bundle',
  },
];

function getEffectiveBadgeTone(
  status: OfferEffectiveStatus,
): 'emerald' | 'amber' | 'slate' | 'rose' {
  if (status === 'ACTIVE') return 'emerald';
  if (status === 'SCHEDULED') return 'amber';
  if (status === 'EXPIRED') return 'rose';
  return 'slate';
}

const DURATION_PRESETS = [
  { label: '1 min', seconds: 60 },
  { label: '5 min', seconds: 300 },
  { label: '10 min (Default)', seconds: 600 },
  { label: '15 min', seconds: 900 },
  { label: '30 min', seconds: 1800 },
] as const;

const REPEAT_PRESETS = [
  { label: '5 min', seconds: 300 },
  { label: '10 min', seconds: 600 },
  { label: '15 min', seconds: 900 },
  { label: '30 min', seconds: 1800 },
  { label: '60 min', seconds: 3600 },
] as const;

function PromotionTimingFields({
  durationSeconds,
  onDurationChange,
  repeatAfterSeconds,
  onRepeatChange,
}: {
  durationSeconds: number;
  onDurationChange: (seconds: number) => void;
  repeatAfterSeconds: number;
  onRepeatChange: (seconds: number) => void;
}) {
  return (
    <div className="space-y-4">
      <div>
        <label className="block text-sm font-medium text-slate-700">
          TV Display Duration (Default: 10 minutes)
        </label>
        <div className="mt-1.5 flex flex-wrap items-center gap-2">
          {DURATION_PRESETS.map((preset) => (
            <button
              key={preset.seconds}
              type="button"
              onClick={() => onDurationChange(preset.seconds)}
              className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
                durationSeconds === preset.seconds
                  ? 'border-emerald-700 bg-emerald-50 text-emerald-800'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              {preset.label}
            </button>
          ))}
          <div className="flex items-center gap-1.5">
            <span className="text-xs text-slate-500">Custom (sec):</span>
            <input
              type="number"
              min={MIN_OFFER_DISPLAY_DURATION_SECONDS}
              max={MAX_OFFER_DISPLAY_DURATION_SECONDS}
              value={durationSeconds}
              onChange={(e) => onDurationChange(Number(e.target.value))}
              className="w-24 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs text-slate-900 focus:border-emerald-700 focus:outline-none"
            />
          </div>
        </div>
        <p className="mt-1 text-[11px] text-slate-500">
          Stays visible on TV screen for{' '}
          {formatDurationLabel(Number(durationSeconds) || 0)} each time it appears.
        </p>
      </div>

      <div>
        <label className="block text-sm font-medium text-slate-700">
          Repeat Offer After
        </label>
        <div className="mt-1.5 flex flex-wrap items-center gap-2">
          {REPEAT_PRESETS.map((preset) => (
            <button
              key={preset.seconds}
              type="button"
              onClick={() => onRepeatChange(preset.seconds)}
              className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
                repeatAfterSeconds === preset.seconds
                  ? 'border-emerald-700 bg-emerald-50 text-emerald-800'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              {preset.label}
            </button>
          ))}
          <div className="flex items-center gap-1.5">
            <span className="text-xs text-slate-500">Custom (sec):</span>
            <input
              type="number"
              min={MIN_REPEAT_AFTER_SECONDS}
              max={MAX_REPEAT_AFTER_SECONDS}
              value={repeatAfterSeconds}
              onChange={(e) => onRepeatChange(Number(e.target.value))}
              className="w-24 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs text-slate-900 focus:border-emerald-700 focus:outline-none"
            />
          </div>
        </div>
        <p className="mt-1 text-[11px] text-slate-500">
          Waits {formatDurationLabel(Number(repeatAfterSeconds) || 0)} after finishing before showing again (shows product price list or other promotions meanwhile).
        </p>
      </div>
    </div>
  );
}

function OfferDisplayDesignSection({
  selectedColor,
  onChangeColor,
  title,
  productName,
  imageUrl,
  originalPrice,
  offerPrice,
  discountPct,
}: {
  selectedColor: string | null;
  onChangeColor: (next: string | null) => void;
  title: string;
  productName: string;
  imageUrl: string;
  originalPrice: string;
  offerPrice: string;
  discountPct: string;
}) {
  const [customHexInput, setCustomHexInput] = useState(selectedColor ?? '#065F46');

  useEffect(() => {
    if (selectedColor) {
      setCustomHexInput(selectedColor);
    }
  }, [selectedColor]);

  const normalizedSelected = normalizeOfferBackgroundColor(selectedColor);
  const theme = resolveOfferDisplayTheme(normalizedSelected);
  const pickerHex = normalizedSelected ?? '#065F46';

  const parsedOrig = Number(originalPrice);
  const parsedOffer = Number(offerPrice);
  const previewOrigText =
    Number.isFinite(parsedOrig) && parsedOrig > 0
      ? formatInr(parsedOrig)
      : '₹400.00';
  const previewOfferText =
    Number.isFinite(parsedOffer) && parsedOffer > 0
      ? formatInr(parsedOffer)
      : '₹320.00';
  const previewBadge =
    discountPct.trim() && Number(discountPct) > 0
      ? `${discountPct.trim()}% OFF`
      : Number.isFinite(parsedOrig) &&
          Number.isFinite(parsedOffer) &&
          parsedOrig > parsedOffer &&
          parsedOffer > 0
        ? `SAVE ${formatInr(parsedOrig - parsedOffer)}`
        : 'SPECIAL OFFER';

  const handleHexTextChange = (raw: string) => {
    setCustomHexInput(raw);
    const trimmed = raw.trim();
    if (!trimmed) {
      onChangeColor(null);
      return;
    }
    const normalized = normalizeOfferBackgroundColor(trimmed);
    if (normalized) {
      onChangeColor(normalized);
    }
  };

  return (
    <div className="sm:col-span-2 rounded-2xl border border-slate-200 bg-slate-50/75 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Palette className="h-4 w-4 text-emerald-700" />
          <h3 className="text-sm font-bold text-slate-900">
            Offer Display Design
          </h3>
        </div>
        <div className="flex items-center gap-2">
          <span className="rounded-full border border-slate-200 bg-white px-2.5 py-0.5 text-[11px] font-semibold text-slate-600">
            {normalizedSelected
              ? `${normalizedSelected} • ${theme.isLight ? 'Auto Dark Text' : 'Auto Light Text'}`
              : 'Default SMARTPRICE Theme'}
          </span>
          {normalizedSelected && (
            <button
              type="button"
              onClick={() => onChangeColor(null)}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
            >
              <RotateCcw className="h-3 w-3" />
              <span>Use Default</span>
            </button>
          )}
        </div>
      </div>

      <p className="mt-1 text-xs text-slate-500">
        Choose a ready-made TV background colour or pick any custom colour. Text contrast adjusts automatically on the TV.
      </p>

      {/* Preset Color Swatches */}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => onChangeColor(null)}
          className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
            normalizedSelected === null
              ? 'border-emerald-700 bg-emerald-50 text-emerald-900 ring-2 ring-emerald-600/25'
              : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
          }`}
        >
          <span
            className="h-4 w-4 rounded-full border border-emerald-900/20"
            style={{
              background:
                'linear-gradient(135deg, #022C22 0%, #064E3B 55%, #052E16 100%)',
            }}
          />
          <span>Default</span>
          {normalizedSelected === null && (
            <Check className="h-3.5 w-3.5 text-emerald-700" />
          )}
        </button>

        {OFFER_BACKGROUND_PRESETS.map((preset) => {
          const isSelected = normalizedSelected === preset.hex;
          const isWhite = preset.hex === '#FFFFFF';
          return (
            <button
              key={preset.id}
              type="button"
              onClick={() => onChangeColor(preset.hex)}
              aria-pressed={isSelected}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                isSelected
                  ? 'border-emerald-700 bg-emerald-50 text-emerald-900 ring-2 ring-emerald-600/25'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
              }`}
            >
              <span
                className={`h-4 w-4 rounded-full ${
                  isWhite
                    ? 'border border-slate-300'
                    : 'border border-black/15'
                }`}
                style={{ backgroundColor: preset.hex }}
              />
              <span>{preset.label}</span>
              {isSelected && (
                <Check className="h-3.5 w-3.5 text-emerald-700" />
              )}
            </button>
          );
        })}
      </div>

      {/* Custom Color Picker */}
      <div className="mt-3 flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-white px-3 py-2.5">
        <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-slate-700">
          <span>Custom Colour:</span>
          <input
            type="color"
            aria-label="Custom background colour picker"
            value={pickerHex}
            onChange={(e) => {
              const next = normalizeOfferBackgroundColor(e.target.value);
              if (next) {
                setCustomHexInput(next);
                onChangeColor(next);
              }
            }}
            className="h-8 w-10 cursor-pointer rounded-lg border border-slate-300 bg-white p-0.5"
          />
        </label>
        <input
          type="text"
          aria-label="Custom background hex code"
          value={normalizedSelected === null ? '' : customHexInput}
          onChange={(e) => handleHexTextChange(e.target.value)}
          placeholder="#065F46 (or leave blank for Default)"
          maxLength={7}
          className="w-56 rounded-lg border border-slate-300 px-2.5 py-1.5 font-mono text-xs uppercase text-slate-900 placeholder:normal-case placeholder:text-slate-400 focus:border-emerald-700 focus:outline-none"
        />
      </div>

      {/* Live TV Preview */}
      <div className="mt-3">
        <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
          Live TV Background Preview
        </p>
        <div
          data-offer-design-preview="true"
          style={{
            backgroundImage: theme.backgroundGradient,
            color: theme.textPrimary,
          }}
          className="relative overflow-hidden rounded-xl border border-slate-200 p-3.5 shadow-sm transition-all"
        >
          <div
            aria-hidden="true"
            style={{ backgroundColor: theme.spotlightPrimary }}
            className="pointer-events-none absolute -top-10 -right-10 h-28 w-28 rounded-full blur-2xl"
          />
          <div
            aria-hidden="true"
            style={{ backgroundColor: theme.spotlightSecondary }}
            className="pointer-events-none absolute -bottom-10 -left-10 h-28 w-28 rounded-full blur-2xl"
          />

          <div
            style={{
              backgroundColor: theme.chromeBg,
              borderColor: theme.chromeBorder,
            }}
            className="relative z-10 flex items-center justify-between rounded-lg border px-2.5 py-1 text-[10px] font-bold"
          >
            <span style={{ color: theme.textPrimary }}>STORE TV PREVIEW</span>
            <span
              style={{
                backgroundColor: theme.headerBadgeBg,
                color: theme.headerBadgeText,
              }}
              className="rounded-full px-2 py-0.5 text-[9px] font-extrabold uppercase tracking-wider"
            >
              SPECIAL OFFER • சிறப்பு சலுகை
            </span>
          </div>

          <div className="relative z-10 mt-2.5 flex items-stretch gap-3">
            {imageUrl ? (
              <div className="flex w-24 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-black/15 bg-slate-950/90 p-1">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={imageUrl}
                  alt="Preview product"
                  className="h-20 w-full object-contain"
                />
              </div>
            ) : null}

            <div className="flex min-w-0 flex-1 flex-col justify-center gap-2.5 py-1">
              <div className="min-w-0">
                <span
                  style={{
                    backgroundColor: theme.dealPillBg,
                    color: theme.dealPillText,
                  }}
                  className="inline-block rounded-full px-2 py-0.5 text-[9px] font-black uppercase tracking-wider"
                >
                  {previewBadge}
                </span>
                <p
                  style={{ color: theme.titleColor }}
                  className="mt-1 truncate text-lg font-black uppercase tracking-tight"
                >
                  {title.trim() || 'Mega Festival Offer / சிறப்பு சலுகை'}
                </p>
                <p
                  style={{ color: theme.textPrimary }}
                  className="truncate text-sm font-extrabold"
                >
                  {productName.trim() || 'Ponni Boiled Rice 5 KG / பொன்னி அரிசி'}
                </p>
              </div>

              <div
                aria-hidden="true"
                style={{ backgroundColor: theme.titleColor, opacity: 0.45 }}
                className="h-0.5 w-10 rounded-full"
              />

              <div className="flex flex-wrap items-end justify-between gap-2">
                <div>
                  <p
                    style={{ color: theme.textSecondary }}
                    className="text-[9px] font-extrabold uppercase tracking-wider"
                  >
                    TODAY&apos;S OFFER PRICE
                  </p>
                  <p
                    style={{ color: theme.priceAccentText }}
                    className="text-3xl font-black tabular-nums leading-none tracking-tight"
                  >
                    {previewOfferText}
                  </p>
                </div>
                <p
                  style={{ color: theme.originalPriceText }}
                  className="pb-0.5 text-sm font-extrabold tabular-nums line-through"
                >
                  {previewOrigText}
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function OffersPage() {
  const { user } = useAuth();
  const toast = useToast();

  const [offers, setOffers] = useState<OfferItem[]>([]);
  const [summary, setSummary] = useState<OffersOverviewSummary>({
    total: 0,
    offers_count: 0,
    posters_count: 0,
    active: 0,
    scheduled: 0,
    paused: 0,
    expired: 0,
  });
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  // Filters
  const [query, setQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<'ALL' | PromotionType>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | OfferEffectiveStatus>('ALL');

  // Store products for BOGO & Combo pickers
  const [storeProducts, setStoreProducts] = useState<ProductItem[]>([]);
  const [loadingProducts, setLoadingProducts] = useState(false);

  // Product Offer modal state
  const [offerModalMode, setOfferModalMode] = useState<'create' | 'edit' | null>(null);
  const [selectedOfferKind, setSelectedOfferKind] = useState<OfferKind | null>(null);
  const [editingOffer, setEditingOffer] = useState<OfferItem | null>(null);
  const [formTitle, setFormTitle] = useState('');
  const [formProductName, setFormProductName] = useState('');
  const [formDescription, setFormDescription] = useState('');
  const [formImageUrl, setFormImageUrl] = useState('');
  const [formOriginalPrice, setFormOriginalPrice] = useState('');
  const [formOfferPrice, setFormOfferPrice] = useState('');
  const [formDiscountPct, setFormDiscountPct] = useState('');
  const [formStartsAt, setFormStartsAt] = useState('');
  const [formEndsAt, setFormEndsAt] = useState('');
  const [formDurationSeconds, setFormDurationSeconds] = useState(
    DEFAULT_OFFER_DISPLAY_DURATION_SECONDS,
  );
  const [formRepeatAfterSeconds, setFormRepeatAfterSeconds] = useState(
    DEFAULT_REPEAT_AFTER_SECONDS,
  );
  const [formBackgroundColor, setFormBackgroundColor] = useState<string | null>(
    null,
  );
  const [formStatus, setFormStatus] = useState<OfferStatus>('ACTIVE');

  // BOGO specific fields
  const [bogoMainProductId, setBogoMainProductId] = useState('');
  const [bogoBuyQty, setBogoBuyQty] = useState(1);
  const [bogoFreeQty, setBogoFreeQty] = useState(1);
  const [bogoDifferentFreeProduct, setBogoDifferentFreeProduct] = useState(false);
  const [bogoFreeProductId, setBogoFreeProductId] = useState('');

  // Combo specific fields
  const [comboItems, setComboItems] = useState<ComboOfferItemConfig[]>([]);
  const [comboPickerProductId, setComboPickerProductId] = useState('');
  const [comboSpecialPrice, setComboSpecialPrice] = useState('');

  // Poster modal state (independent Add/Edit Poster form)
  const [posterModalMode, setPosterModalMode] = useState<'create' | 'edit' | null>(null);
  const [editingPoster, setEditingPoster] = useState<OfferItem | null>(null);
  const [posterTitle, setPosterTitle] = useState('');
  const [posterImageUrl, setPosterImageUrl] = useState('');
  const [posterStartsAt, setPosterStartsAt] = useState('');
  const [posterEndsAt, setPosterEndsAt] = useState('');
  const [posterDurationSeconds, setPosterDurationSeconds] = useState(
    DEFAULT_OFFER_DISPLAY_DURATION_SECONDS,
  );
  const [posterRepeatAfterSeconds, setPosterRepeatAfterSeconds] = useState(
    DEFAULT_REPEAT_AFTER_SECONDS,
  );
  const [posterStatus, setPosterStatus] = useState<OfferStatus>('ACTIVE');

  // Delete confirmation modal
  const [deleteTarget, setDeleteTarget] = useState<OfferItem | null>(null);

  const loadOffers = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.listOffers({
        search: query.trim() || undefined,
        status: statusFilter,
        type: typeFilter,
        limit: 100,
      });
      setOffers(res.items);
      setTotal(res.total);
      setSummary(res.summary);
    } catch (err) {
      toast.error(
        err instanceof ApiClientError
          ? err.message
          : 'Unable to load store offers from server.',
      );
    } finally {
      setLoading(false);
    }
  }, [query, statusFilter, typeFilter, toast]);

  const loadStoreProducts = useCallback(async () => {
    setLoadingProducts(true);
    try {
      const res = await api.listProducts({ status: 'ACTIVE', limit: 200 });
      setStoreProducts(res.items.filter((p) => p.is_active && p.selling_price > 0));
    } catch {
      // Non-fatal on initial mount; BOGO/Combo forms prompt if products list is empty
    } finally {
      setLoadingProducts(false);
    }
  }, []);

  useEffect(() => {
    if (user?.role === 'STORE_OWNER') {
      void loadOffers();
      void loadStoreProducts();
    }
  }, [user, loadOffers, loadStoreProducts]);

  const openAddOfferModal = () => {
    const now = new Date();
    const weekLater = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
    setOfferModalMode('create');
    setSelectedOfferKind(null);
    setEditingOffer(null);
    setFormTitle('');
    setFormProductName('');
    setFormDescription('');
    setFormImageUrl('');
    setFormOriginalPrice('');
    setFormOfferPrice('');
    setFormDiscountPct('');
    setFormStartsAt(toLocalDateTimeInputValue(now));
    setFormEndsAt(toLocalDateTimeInputValue(weekLater));
    setFormDurationSeconds(DEFAULT_OFFER_DISPLAY_DURATION_SECONDS);
    setFormRepeatAfterSeconds(DEFAULT_REPEAT_AFTER_SECONDS);
    setFormBackgroundColor(null);
    setFormStatus('ACTIVE');

    const firstId = storeProducts[0]?.id ?? '';
    const secondId = storeProducts[1]?.id ?? firstId;
    setBogoMainProductId(firstId);
    setBogoBuyQty(1);
    setBogoFreeQty(1);
    setBogoDifferentFreeProduct(false);
    setBogoFreeProductId(secondId);

    setComboItems([]);
    setComboPickerProductId(firstId);
    setComboSpecialPrice('');
  };

  const openAddPosterModal = () => {
    setPosterModalMode('create');
    setEditingPoster(null);
    setPosterTitle('');
    setPosterImageUrl('');
    setPosterStartsAt('');
    setPosterEndsAt('');
    setPosterDurationSeconds(DEFAULT_OFFER_DISPLAY_DURATION_SECONDS);
    setPosterRepeatAfterSeconds(DEFAULT_REPEAT_AFTER_SECONDS);
    setPosterStatus('ACTIVE');
  };

  const openEditItem = (item: OfferItem) => {
    if (item.promotion_type === 'POSTER') {
      setPosterModalMode('edit');
      setEditingPoster(item);
      setPosterTitle(item.title);
      setPosterImageUrl(item.image_url || '');
      setPosterStartsAt(item.starts_at ? toLocalDateTimeInputValue(item.starts_at) : '');
      setPosterEndsAt(item.ends_at ? toLocalDateTimeInputValue(item.ends_at) : '');
      setPosterDurationSeconds(item.display_duration_seconds);
      setPosterRepeatAfterSeconds(item.repeat_after_seconds);
      setPosterStatus(item.status);
      return;
    }

    const kind: OfferKind = item.offer_kind || 'DAILY';
    setOfferModalMode('edit');
    setSelectedOfferKind(kind);
    setEditingOffer(item);
    setFormTitle(item.title);
    setFormProductName(item.product_name || '');
    setFormDescription(item.description || '');
    setFormImageUrl(item.image_url || '');
    setFormOriginalPrice(
      item.original_price !== null ? String(item.original_price) : '',
    );
    setFormOfferPrice(item.offer_price !== null ? String(item.offer_price) : '');
    setFormDiscountPct(
      item.discount_percentage !== null ? String(item.discount_percentage) : '',
    );
    setFormStartsAt(item.starts_at ? toLocalDateTimeInputValue(item.starts_at) : '');
    setFormEndsAt(item.ends_at ? toLocalDateTimeInputValue(item.ends_at) : '');
    setFormDurationSeconds(item.display_duration_seconds);
    setFormRepeatAfterSeconds(item.repeat_after_seconds);
    setFormBackgroundColor(item.background_color ?? null);
    setFormStatus(item.status);

    if (kind === 'BOGO' && item.offer_config && 'main_product_id' in item.offer_config) {
      const bogo = item.offer_config as BogoOfferConfig;
      setBogoMainProductId(bogo.main_product_id);
      setBogoBuyQty(bogo.buy_quantity);
      setBogoFreeQty(bogo.free_quantity);
      const isDiff = bogo.free_product_id !== bogo.main_product_id;
      setBogoDifferentFreeProduct(isDiff);
      setBogoFreeProductId(bogo.free_product_id);
    } else {
      const firstId = storeProducts[0]?.id ?? '';
      setBogoMainProductId(firstId);
      setBogoBuyQty(1);
      setBogoFreeQty(1);
      setBogoDifferentFreeProduct(false);
      setBogoFreeProductId(firstId);
    }

    if (kind === 'COMBO' && item.offer_config && 'items' in item.offer_config) {
      const combo = item.offer_config as ComboOfferConfig;
      setComboItems(combo.items.map((ci) => ({ ...ci })));
      setComboSpecialPrice(String(combo.combo_price));
      setComboPickerProductId(storeProducts[0]?.id ?? '');
    } else {
      setComboItems([]);
      setComboSpecialPrice('');
      setComboPickerProductId(storeProducts[0]?.id ?? '');
    }
  };

  const handleOfferImageUpload = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    processUploadedImageFile(file, {
      maxInputBytes: 5 * 1024 * 1024,
      maxDimension: 1200,
      maxDataUriLength: 480000,
      maxSvgLength: 250000,
      preferJpeg: true,
      fieldLabel: 'Offer product image',
      onSuccess: (uri) => setFormImageUrl(uri),
      onError: (msg) => toast.error(msg),
    });
  };

  const handlePosterImageUpload = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const allowedPosterTypes = new Set(['image/jpeg', 'image/jpg', 'image/png', 'image/webp']);
    if (file.type && !allowedPosterTypes.has(file.type.toLowerCase())) {
      toast.error('Poster image must be a JPG, PNG, or WebP file.');
      return;
    }

    processUploadedImageFile(file, {
      maxInputBytes: 5 * 1024 * 1024,
      maxDimension: 1440,
      maxDataUriLength: 480000,
      maxSvgLength: 250000,
      preferJpeg: true,
      fieldLabel: 'Promotional poster image',
      onSuccess: (uri) => setPosterImageUrl(uri),
      onError: (msg) => toast.error(msg),
    });
  };

  const calculateDiscountPercent = () => {
    const orig = Number(formOriginalPrice);
    const offer = Number(formOfferPrice);
    if (
      !Number.isFinite(orig) ||
      !Number.isFinite(offer) ||
      orig <= 0 ||
      offer <= 0 ||
      offer >= orig
    ) {
      toast.error(
        'Enter valid Original Price and lower Offer Price first to calculate discount %.',
      );
      return;
    }
    const pct = ((orig - offer) / orig) * 100;
    setFormDiscountPct(String(Math.round(pct * 100) / 100));
  };

  const handleSelectOfferKind = (kind: OfferKind) => {
    setSelectedOfferKind(kind);
    if (kind === 'BOGO') {
      if (!bogoMainProductId && storeProducts.length > 0) {
        setBogoMainProductId(storeProducts[0].id);
      }
      if (!bogoFreeProductId && storeProducts.length > 0) {
        setBogoFreeProductId((storeProducts[1] ?? storeProducts[0]).id);
      }
    } else if (kind === 'COMBO') {
      if (!comboPickerProductId && storeProducts.length > 0) {
        setComboPickerProductId(storeProducts[0].id);
      }
    }
  };

  const handleAddComboProduct = () => {
    const product = storeProducts.find((p) => p.id === comboPickerProductId);
    if (!product) {
      toast.error('Select a product to add to the combo bundle.');
      return;
    }
    setComboItems((prev) => {
      const existingIdx = prev.findIndex((i) => i.product_id === product.id);
      if (existingIdx >= 0) {
        return prev.map((item, idx) =>
          idx === existingIdx ? { ...item, quantity: item.quantity + 1 } : item,
        );
      }
      return [
        ...prev,
        {
          product_id: product.id,
          product_name: product.product_name,
          product_image_url: product.image_url ?? null,
          unit: product.unit,
          unit_price: product.selling_price,
          quantity: 1,
        },
      ];
    });
  };

  const bogoMainProduct =
    storeProducts.find((p) => p.id === bogoMainProductId) ?? null;
  const bogoFreeProduct = bogoDifferentFreeProduct
    ? (storeProducts.find((p) => p.id === bogoFreeProductId) ?? null)
    : bogoMainProduct;
  const bogoOriginalTotal =
    bogoMainProduct && bogoFreeProduct
      ? roundMoney(
          bogoBuyQty * bogoMainProduct.selling_price +
            bogoFreeQty * bogoFreeProduct.selling_price,
        )
      : 0;
  const bogoPayTotal = bogoMainProduct
    ? roundMoney(bogoBuyQty * bogoMainProduct.selling_price)
    : 0;
  const bogoSavingsTotal =
    bogoOriginalTotal > bogoPayTotal
      ? roundMoney(bogoOriginalTotal - bogoPayTotal)
      : 0;

  const comboCombinedOriginal = roundMoney(
    comboItems.reduce((sum, item) => sum + item.unit_price * item.quantity, 0),
  );
  const comboSpecialNum = Number(comboSpecialPrice);
  const comboSavingsAmount =
    Number.isFinite(comboSpecialNum) &&
    comboSpecialNum > 0 &&
    comboCombinedOriginal > comboSpecialNum
      ? roundMoney(comboCombinedOriginal - comboSpecialNum)
      : 0;

  const handleSubmitOfferForm = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedOfferKind) return;

    const title = formTitle.trim();
    const startDate = new Date(formStartsAt);
    const endDate = new Date(formEndsAt);
    const durationSec = Math.round(Number(formDurationSeconds));
    const repeatSec = Math.round(Number(formRepeatAfterSeconds));

    if (!title) {
      toast.error('Offer title is required.');
      return;
    }
    if (Number.isNaN(startDate.getTime()) || Number.isNaN(endDate.getTime())) {
      toast.error('Start date & time and End date & time are required.');
      return;
    }
    if (endDate.getTime() <= startDate.getTime()) {
      toast.error('Offer end date & time must be after start date & time.');
      return;
    }
    if (
      !Number.isInteger(durationSec) ||
      durationSec < MIN_OFFER_DISPLAY_DURATION_SECONDS ||
      durationSec > MAX_OFFER_DISPLAY_DURATION_SECONDS
    ) {
      toast.error(
        `Display duration must be between ${MIN_OFFER_DISPLAY_DURATION_SECONDS} and ${MAX_OFFER_DISPLAY_DURATION_SECONDS} seconds.`,
      );
      return;
    }
    if (
      !Number.isInteger(repeatSec) ||
      repeatSec < MIN_REPEAT_AFTER_SECONDS ||
      repeatSec > MAX_REPEAT_AFTER_SECONDS
    ) {
      toast.error(
        `Repeat Offer After must be between ${MIN_REPEAT_AFTER_SECONDS} and ${MAX_REPEAT_AFTER_SECONDS} seconds.`,
      );
      return;
    }

    let payload: Parameters<typeof api.createOffer>[0];

    if (selectedOfferKind === 'BOGO') {
      if (!bogoMainProduct) {
        toast.error('Please select a valid main product for the Buy One Get One offer.');
        return;
      }
      if (!Number.isInteger(bogoBuyQty) || bogoBuyQty < 1) {
        toast.error('Buy quantity must be at least 1.');
        return;
      }
      if (!Number.isInteger(bogoFreeQty) || bogoFreeQty < 1) {
        toast.error('Free quantity must be at least 1.');
        return;
      }
      if (bogoDifferentFreeProduct && !bogoFreeProduct) {
        toast.error('Please select a free product or use the same product.');
        return;
      }

      const resolvedFree = bogoFreeProduct ?? bogoMainProduct;
      const bogoConfig: BogoOfferConfig = {
        main_product_id: bogoMainProduct.id,
        main_product_name: bogoMainProduct.product_name,
        main_product_image_url: bogoMainProduct.image_url ?? null,
        main_product_price: bogoMainProduct.selling_price,
        buy_quantity: bogoBuyQty,
        free_quantity: bogoFreeQty,
        free_product_id: resolvedFree.id,
        free_product_name: resolvedFree.product_name,
        free_product_image_url: resolvedFree.image_url ?? null,
        free_product_price: resolvedFree.selling_price,
      };

      payload = {
        promotion_type: 'OFFER',
        offer_kind: 'BOGO',
        offer_config: bogoConfig,
        title,
        description: formDescription.trim() || null,
        image_url:
          formImageUrl.trim() ||
          bogoMainProduct.image_url ||
          resolvedFree.image_url ||
          null,
        starts_at: startDate.toISOString(),
        ends_at: endDate.toISOString(),
        display_duration_seconds: durationSec,
        repeat_after_seconds: repeatSec,
        background_color: formBackgroundColor,
        status: formStatus,
      };
    } else if (selectedOfferKind === 'COMBO') {
      if (comboItems.length < 2) {
        toast.error('Please select at least 2 products for a Combo Offer.');
        return;
      }
      for (const ci of comboItems) {
        if (!Number.isInteger(ci.quantity) || ci.quantity < 1) {
          toast.error(`Quantity for "${ci.product_name}" must be at least 1.`);
          return;
        }
      }
      if (
        !Number.isFinite(comboSpecialNum) ||
        comboSpecialNum <= 0 ||
        comboSpecialNum >= comboCombinedOriginal
      ) {
        toast.error(
          `Special Combo Price must be greater than ₹0.00 and lower than Combined Original Price (${formatInr(comboCombinedOriginal)}).`,
        );
        return;
      }

      const comboConfig: ComboOfferConfig = {
        items: comboItems,
        combined_original_price: comboCombinedOriginal,
        combo_price: roundMoney(comboSpecialNum),
        savings_amount: comboSavingsAmount,
      };

      payload = {
        promotion_type: 'OFFER',
        offer_kind: 'COMBO',
        offer_config: comboConfig,
        title,
        description: formDescription.trim() || null,
        image_url: formImageUrl.trim() || null,
        original_price: comboCombinedOriginal,
        offer_price: roundMoney(comboSpecialNum),
        starts_at: startDate.toISOString(),
        ends_at: endDate.toISOString(),
        display_duration_seconds: durationSec,
        repeat_after_seconds: repeatSec,
        background_color: formBackgroundColor,
        status: formStatus,
      };
    } else {
      const productName = formProductName.trim();
      const origPrice = Number(formOriginalPrice);
      const offerPrice = Number(formOfferPrice);
      const discountPct = formDiscountPct.trim() ? Number(formDiscountPct) : null;

      if (!productName) {
        toast.error('Product name is required.');
        return;
      }
      if (!Number.isFinite(origPrice) || origPrice <= 0) {
        toast.error('Original price must be greater than ₹0.00.');
        return;
      }
      if (!Number.isFinite(offerPrice) || offerPrice <= 0 || offerPrice >= origPrice) {
        toast.error('Offer price must be greater than ₹0.00 and lower than Original price.');
        return;
      }
      if (
        discountPct !== null &&
        (!Number.isFinite(discountPct) || discountPct <= 0 || discountPct >= 100)
      ) {
        toast.error('Optional discount percentage must be between 0.01 and 99.99.');
        return;
      }

      payload = {
        promotion_type: 'OFFER',
        offer_kind: 'DAILY',
        offer_config: null,
        title,
        description: formDescription.trim() || null,
        product_name: productName,
        image_url: formImageUrl.trim() || null,
        original_price: origPrice,
        offer_price: offerPrice,
        discount_percentage: discountPct,
        starts_at: startDate.toISOString(),
        ends_at: endDate.toISOString(),
        display_duration_seconds: durationSec,
        repeat_after_seconds: repeatSec,
        background_color: formBackgroundColor,
        status: formStatus,
      };
    }

    setSaving(true);
    try {
      if (offerModalMode === 'create') {
        await api.createOffer(payload);
        toast.success('Added successfully!');
      } else if (offerModalMode === 'edit' && editingOffer) {
        await api.updateOffer(editingOffer.id, payload);
        toast.success('Updated successfully!');
      }
      setOfferModalMode(null);
      setSelectedOfferKind(null);
      await loadOffers();
    } catch (err) {
      toast.error(
        err instanceof ApiClientError ? err.message : 'Failed to save offer.',
      );
    } finally {
      setSaving(false);
    }
  };

  const handleSubmitPosterForm = async (e: FormEvent) => {
    e.preventDefault();

    const imgUrl = posterImageUrl.trim();
    if (!imgUrl) {
      toast.error('Please upload a promotional poster image (JPG, PNG, or WebP).');
      return;
    }

    const startDate = posterStartsAt.trim() ? new Date(posterStartsAt) : null;
    const endDate = posterEndsAt.trim() ? new Date(posterEndsAt) : null;
    if (startDate && Number.isNaN(startDate.getTime())) {
      toast.error('Start date and time must be valid.');
      return;
    }
    if (endDate && Number.isNaN(endDate.getTime())) {
      toast.error('End date and time must be valid.');
      return;
    }
    if (startDate && endDate && endDate.getTime() <= startDate.getTime()) {
      toast.error('Poster end date & time must be after start date & time.');
      return;
    }

    const durationSec = Math.round(Number(posterDurationSeconds));
    const repeatSec = Math.round(Number(posterRepeatAfterSeconds));
    if (
      !Number.isInteger(durationSec) ||
      durationSec < MIN_OFFER_DISPLAY_DURATION_SECONDS ||
      durationSec > MAX_OFFER_DISPLAY_DURATION_SECONDS
    ) {
      toast.error(
        `Display duration must be between ${MIN_OFFER_DISPLAY_DURATION_SECONDS} and ${MAX_OFFER_DISPLAY_DURATION_SECONDS} seconds.`,
      );
      return;
    }
    if (
      !Number.isInteger(repeatSec) ||
      repeatSec < MIN_REPEAT_AFTER_SECONDS ||
      repeatSec > MAX_REPEAT_AFTER_SECONDS
    ) {
      toast.error(
        `Repeat Offer After must be between ${MIN_REPEAT_AFTER_SECONDS} and ${MAX_REPEAT_AFTER_SECONDS} seconds.`,
      );
      return;
    }

    const payload = {
      promotion_type: 'POSTER' as const,
      title: posterTitle.trim() || 'Promotional Poster',
      image_url: imgUrl,
      starts_at: startDate ? startDate.toISOString() : null,
      ends_at: endDate ? endDate.toISOString() : null,
      display_duration_seconds: durationSec,
      repeat_after_seconds: repeatSec,
      status: posterStatus,
    };

    setSaving(true);
    try {
      if (posterModalMode === 'create') {
        await api.createOffer(payload);
        toast.success('Added successfully!');
      } else if (posterModalMode === 'edit' && editingPoster) {
        await api.updateOffer(editingPoster.id, payload);
        toast.success('Updated successfully!');
      }
      setPosterModalMode(null);
      await loadOffers();
    } catch (err) {
      toast.error(
        err instanceof ApiClientError ? err.message : 'Failed to save poster.',
      );
    } finally {
      setSaving(false);
    }
  };

  const handleToggleStatus = async (item: OfferItem) => {
    const nextStatus: OfferStatus = item.status === 'ACTIVE' ? 'PAUSED' : 'ACTIVE';
    try {
      await api.updateOfferStatus(item.id, nextStatus);
      toast.success('Updated successfully!');
      await loadOffers();
    } catch (err) {
      toast.error(
        err instanceof ApiClientError ? err.message : 'Failed to change promotion status.',
      );
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setSaving(true);
    try {
      await api.deleteOffer(deleteTarget.id);
      toast.success('Deleted successfully!');
      setDeleteTarget(null);
      await loadOffers();
    } catch (err) {
      toast.error(
        err instanceof ApiClientError ? err.message : 'Failed to delete promotion.',
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <AppShell
      title="Offers"
      subtitle={`Manage product offers and ready-made full-screen TV posters (${total} shown).`}
      actions={
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={openAddPosterModal}
            className="inline-flex items-center gap-2 rounded-xl border border-emerald-700 bg-white px-4 py-2 text-sm font-semibold text-emerald-800 hover:bg-emerald-50"
          >
            <ImageIcon className="h-4 w-4" />
            <span>Add Poster</span>
          </button>
          <button
            type="button"
            onClick={openAddOfferModal}
            className="inline-flex items-center gap-2 rounded-xl bg-emerald-700 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-800"
          >
            <Plus className="h-4 w-4" />
            <span>Add Offer</span>
          </button>
        </div>
      }
    >
      <div className="space-y-5">
        {/* Overview KPI Cards */}
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
            <p className="text-xs font-medium text-slate-500">Total Promotions</p>
            <p className="mt-1 text-2xl font-bold text-slate-900">{summary.total}</p>
            <p className="mt-0.5 text-[11px] text-slate-500">
              {summary.offers_count} Offers • {summary.posters_count} Posters
            </p>
          </div>
          <div className="rounded-2xl border border-emerald-200 bg-emerald-50/40 p-4 shadow-xs">
            <p className="text-xs font-medium text-emerald-800">Active on TV</p>
            <p className="mt-1 text-2xl font-bold text-emerald-900">{summary.active}</p>
          </div>
          <div className="rounded-2xl border border-amber-200 bg-amber-50/40 p-4 shadow-xs">
            <p className="text-xs font-medium text-amber-800">Scheduled</p>
            <p className="mt-1 text-2xl font-bold text-amber-900">{summary.scheduled}</p>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
            <p className="text-xs font-medium text-slate-500">Paused / Expired</p>
            <p className="mt-1 text-2xl font-bold text-slate-900">
              {summary.paused + summary.expired}
            </p>
          </div>
        </div>

        {/* Search, Type & Status Filters */}
        <div className="grid grid-cols-1 gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:grid-cols-4">
          <div className="relative sm:col-span-2">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search title, product name (EN / தமிழ்), or type..."
              className="w-full rounded-xl border border-slate-300 py-2 pr-3 pl-9 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-700 focus:outline-none"
            />
          </div>
          <select
            aria-label="Filter by promotion type"
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value as 'ALL' | PromotionType)}
            className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none"
          >
            <option value="ALL">All Types (Offers &amp; Posters)</option>
            <option value="OFFER">Offers Only</option>
            <option value="POSTER">Posters Only</option>
          </select>
          <select
            aria-label="Filter promotions by status"
            value={statusFilter}
            onChange={(e) =>
              setStatusFilter(e.target.value as 'ALL' | OfferEffectiveStatus)
            }
            className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none"
          >
            <option value="ALL">All Statuses</option>
            <option value="ACTIVE">Active Now</option>
            <option value="SCHEDULED">Scheduled</option>
            <option value="PAUSED">Paused</option>
            <option value="EXPIRED">Expired</option>
          </select>
        </div>

        {/* Unified Offers & Posters List */}
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
          {loading ? (
            <div className="px-6 py-12 text-center text-sm text-slate-500">
              Loading store offers and posters...
            </div>
          ) : offers.length === 0 ? (
            <div className="px-6 py-12 text-center">
              <BadgePercent className="mx-auto h-9 w-9 text-slate-300" />
              <p className="mt-3 text-sm font-semibold text-slate-800">
                No offers or posters match the current filter
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Use Add Offer for product discounts or Add Poster to upload a ready-made full-screen promotional image.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-200 text-sm">
                <thead className="bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="px-4 py-3">Promotion</th>
                    <th className="px-4 py-3">Type</th>
                    <th className="px-4 py-3">Details / Pricing</th>
                    <th className="px-4 py-3">Schedule (IST)</th>
                    <th className="px-4 py-3">TV Duration</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 bg-white">
                  {offers.map((item) => {
                    const isPoster = item.promotion_type === 'POSTER';
                    return (
                      <tr key={item.id} className="hover:bg-slate-50/70">
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-3">
                            <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-slate-200 bg-slate-50">
                              {item.image_url ? (
                                // eslint-disable-next-line @next/next/no-img-element
                                <img
                                  src={item.image_url}
                                  alt={item.product_name || item.title}
                                  className="h-full w-full object-cover"
                                />
                              ) : (
                                <ImageIcon className="h-5 w-5 text-slate-400" />
                              )}
                            </div>
                            <div className="min-w-0">
                              <p className="font-semibold text-slate-900">{item.title}</p>
                              {item.product_name && (
                                <p className="text-xs font-medium text-emerald-800">
                                  {item.product_name}
                                </p>
                              )}
                              {item.description && (
                                <p className="mt-0.5 max-w-xs truncate text-xs text-slate-500">
                                  {item.description}
                                </p>
                              )}
                            </div>
                          </div>
                        </td>

                        <td className="whitespace-nowrap px-4 py-3">
                          <span
                            className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-xs font-semibold ${
                              isPoster
                                ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                                : 'border-slate-200 bg-slate-100 text-slate-800'
                            }`}
                          >
                              {isPoster ? (
                                <>
                                  <ImageIcon className="h-3 w-3" />
                                  <span>Poster</span>
                                </>
                              ) : (
                                <>
                                  <BadgePercent className="h-3 w-3" />
                                  <span>
                                    {item.offer_kind === 'BOGO'
                                      ? 'BOGO Offer'
                                      : item.offer_kind === 'COMBO'
                                        ? 'Combo Offer'
                                        : 'Daily Offer'}
                                  </span>
                                  {item.background_color && (
                                    <span
                                      title={`TV background: ${item.background_color}`}
                                      className="ml-0.5 inline-block h-2.5 w-2.5 rounded-full border border-black/20"
                                      style={{ backgroundColor: item.background_color }}
                                    />
                                  )}
                                </>
                              )}
                          </span>
                        </td>

                        <td className="whitespace-nowrap px-4 py-3">
                          {isPoster ? (
                            <span className="text-xs font-medium text-slate-600">
                              Full-screen poster image
                            </span>
                          ) : (
                            <>
                              <div className="flex items-center gap-2">
                                <span className="font-bold text-emerald-800">
                                  {formatInr(item.offer_price)}
                                </span>
                                {item.discount_percentage !== null && (
                                  <span className="rounded-md bg-emerald-100 px-1.5 py-0.5 text-[11px] font-bold text-emerald-800">
                                    {item.discount_percentage}% OFF
                                  </span>
                                )}
                              </div>
                              <p className="text-xs text-slate-400 line-through">
                                {formatInr(item.original_price)}
                              </p>
                            </>
                          )}
                        </td>

                        <td className="px-4 py-3 text-xs text-slate-600">
                          {!item.starts_at && !item.ends_at ? (
                            <span>Always active (no date limit)</span>
                          ) : (
                            <>
                              <p>
                                From:{' '}
                                {item.starts_at
                                  ? formatStoreDateTime(item.starts_at)
                                  : 'Immediately'}
                              </p>
                              <p className="mt-0.5">
                                Until:{' '}
                                {item.ends_at
                                  ? formatStoreDateTime(item.ends_at)
                                  : 'No end date'}
                              </p>
                            </>
                          )}
                        </td>

                        <td className="whitespace-nowrap px-4 py-3">
                          <div className="space-y-1">
                            <span className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-semibold text-slate-700">
                              <Clock className="h-3.5 w-3.5 text-emerald-700" />
                              {formatDurationLabel(item.display_duration_seconds)}
                            </span>
                            <p className="text-[11px] text-slate-500">
                              Repeat after {formatDurationLabel(item.repeat_after_seconds)}
                            </p>
                          </div>
                        </td>

                        <td className="whitespace-nowrap px-4 py-3">
                          <StatusBadge tone={getEffectiveBadgeTone(item.effective_status)}>
                            {item.effective_status}
                          </StatusBadge>
                        </td>

                        <td className="whitespace-nowrap px-4 py-3 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            {item.effective_status !== 'EXPIRED' && (
                              <button
                                type="button"
                                onClick={() => void handleToggleStatus(item)}
                                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                              >
                                {item.status === 'ACTIVE' ? (
                                  <>
                                    <Pause className="h-3.5 w-3.5 text-amber-700" />
                                    <span>Pause</span>
                                  </>
                                ) : (
                                  <>
                                    <Play className="h-3.5 w-3.5 text-emerald-700" />
                                    <span>Activate</span>
                                  </>
                                )}
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => openEditItem(item)}
                              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                            >
                              <Edit2 className="h-3.5 w-3.5" />
                              <span>Edit</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(item)}
                              className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-white px-2.5 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-50"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                              <span>Delete</span>
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* Add / Edit Offer Modal (with initial Offer Type Selection screen) */}
      {offerModalMode && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4">
          {selectedOfferKind === null ? (
            <div
              data-offer-type-selector="true"
              className="max-h-[92vh] w-full max-w-3xl overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-xl"
            >
              <div className="flex items-start justify-between gap-4">
                <div>
                  <h2 className="text-lg font-bold text-slate-900">
                    Choose Offer Type
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-500">
                    Select the type of promotional offer to display full-screen on connected store TVs.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setOfferModalMode(null)}
                  className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50"
                >
                  Cancel
                </button>
              </div>

              <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-3">
                {OFFER_KIND_CARDS.map((card) => {
                  const Icon =
                    card.kind === 'DAILY'
                      ? BadgePercent
                      : card.kind === 'BOGO'
                        ? Gift
                        : Layers;
                  return (
                    <button
                      key={card.kind}
                      type="button"
                      data-select-offer-kind={card.kind}
                      onClick={() => handleSelectOfferKind(card.kind)}
                      className="group flex flex-col items-start rounded-2xl border border-slate-200 bg-slate-50/50 p-5 text-left transition hover:border-emerald-600 hover:bg-emerald-50/40 hover:shadow-md focus:border-emerald-700 focus:outline-none"
                    >
                      <div className="flex w-full items-center justify-between gap-2">
                        <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-100 text-emerald-800 transition group-hover:bg-emerald-700 group-hover:text-white">
                          <Icon className="h-5 w-5" />
                        </div>
                        <span className="rounded-full border border-emerald-200 bg-white px-2.5 py-0.5 text-[11px] font-semibold text-emerald-800">
                          {card.badge}
                        </span>
                      </div>
                      <h3 className="mt-4 text-base font-bold text-slate-900">
                        {card.title}
                      </h3>
                      <p className="mt-1.5 flex-1 text-xs leading-relaxed text-slate-600">
                        {card.subtitle}
                      </p>
                      <span className="mt-4 inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 group-hover:underline">
                        Select {card.title} →
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          ) : (
            <form
              onSubmit={handleSubmitOfferForm}
              className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-xl"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  {offerModalMode === 'create' && (
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedOfferKind(null);
                      }}
                      className="mb-2 inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                    >
                      <ArrowLeft className="h-3.5 w-3.5" />
                      <span>Change Offer Type</span>
                    </button>
                  )}
                  <h2 className="text-lg font-bold text-slate-900">
                    {offerModalMode === 'create' ? 'Add ' : 'Edit '}
                    {selectedOfferKind === 'BOGO'
                      ? 'Buy One Get One Offer'
                      : selectedOfferKind === 'COMBO'
                        ? 'Combo Offer'
                        : 'Daily Offer'}
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-500">
                    {selectedOfferKind === 'BOGO'
                      ? 'Select main product, Buy & Free quantities, optional alternate free product, and TV display design.'
                      : selectedOfferKind === 'COMBO'
                        ? 'Select multiple products with quantities, enter your special combo price, and customize TV design.'
                        : 'Product-based offer with pricing, discount badge, schedule, and TV display duration.'}
                  </p>
                </div>
              </div>

              <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <label className="block text-sm font-medium text-slate-700">
                    Offer Title *
                  </label>
                  <input
                    type="text"
                    required
                    value={formTitle}
                    onChange={(e) => setFormTitle(e.target.value)}
                    placeholder={
                      selectedOfferKind === 'BOGO'
                        ? 'Buy 1 Get 1 Free / 1 வாங்கினால் 1 இலவசம்'
                        : selectedOfferKind === 'COMBO'
                          ? 'Family Grocery Combo / குடும்ப காம்போ சலுகை'
                          : 'Weekend Mega Saver / வார இறுதி சிறப்பு தள்ளுபடி'
                    }
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none"
                  />
                </div>

                {/* DAILY OFFER SPECIFIC PRODUCT + PRICING */}
                {selectedOfferKind === 'DAILY' && (
                  <>
                    <div className="sm:col-span-2">
                      <label className="block text-sm font-medium text-slate-700">
                        Product Name *
                      </label>
                      <input
                        type="text"
                        required
                        value={formProductName}
                        onChange={(e) => setFormProductName(e.target.value)}
                        placeholder="India Gate Basmati Rice 5 KG / பாசுமதி அரிசி"
                        className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none"
                      />
                    </div>
                  </>
                )}

                {/* BUY ONE GET ONE OFFER SPECIFIC SECTION */}
                {selectedOfferKind === 'BOGO' && (
                  <div className="sm:col-span-2 space-y-4 rounded-2xl border border-emerald-200 bg-emerald-50/40 p-4">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-sm font-bold text-slate-900">
                        Buy One Get One Setup
                      </h3>
                      {loadingProducts && (
                        <span className="text-[11px] text-slate-500">
                          Loading store products...
                        </span>
                      )}
                    </div>

                    {storeProducts.length === 0 ? (
                      <div className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-3 text-xs text-amber-900">
                        No active priced products found in this store. Add active products with prices on the Products page first.
                      </div>
                    ) : (
                      <>
                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                          <div className="sm:col-span-3">
                            <label className="block text-xs font-semibold text-slate-700">
                              Main Product *
                            </label>
                            <select
                              value={bogoMainProductId}
                              onChange={(e) => setBogoMainProductId(e.target.value)}
                              className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none"
                            >
                              <option value="">Select main product...</option>
                              {storeProducts.map((p) => (
                                <option key={p.id} value={p.id}>
                                  {p.product_name} ({p.unit}) — {formatInr(p.selling_price)}
                                </option>
                              ))}
                            </select>
                          </div>

                          <div>
                            <label className="block text-xs font-semibold text-slate-700">
                              Buy Quantity *
                            </label>
                            <input
                              type="number"
                              min={1}
                              max={100}
                              required
                              value={bogoBuyQty}
                              onChange={(e) =>
                                setBogoBuyQty(Math.max(1, Number(e.target.value) || 1))
                              }
                              className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none"
                            />
                          </div>

                          <div>
                            <label className="block text-xs font-semibold text-slate-700">
                              Free Quantity *
                            </label>
                            <input
                              type="number"
                              min={1}
                              max={100}
                              required
                              value={bogoFreeQty}
                              onChange={(e) =>
                                setBogoFreeQty(Math.max(1, Number(e.target.value) || 1))
                              }
                              className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none"
                            />
                          </div>

                          <div className="flex items-end pb-1">
                            <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-800">
                              <input
                                type="checkbox"
                                checked={bogoDifferentFreeProduct}
                                onChange={(e) => {
                                  setBogoDifferentFreeProduct(e.target.checked);
                                  if (e.target.checked && !bogoFreeProductId) {
                                    setBogoFreeProductId(
                                      (storeProducts[1] ?? storeProducts[0])?.id ?? '',
                                    );
                                  }
                                }}
                                className="h-4 w-4 rounded border-slate-300 text-emerald-700 focus:ring-emerald-600"
                              />
                              <span>Different free product</span>
                            </label>
                          </div>
                        </div>

                        {bogoDifferentFreeProduct && (
                          <div>
                            <label className="block text-xs font-semibold text-slate-700">
                              Free Product *
                            </label>
                            <select
                              value={bogoFreeProductId}
                              onChange={(e) => setBogoFreeProductId(e.target.value)}
                              className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none"
                            >
                              <option value="">Select free product...</option>
                              {storeProducts.map((p) => (
                                <option key={p.id} value={p.id}>
                                  {p.product_name} ({p.unit}) — {formatInr(p.selling_price)}
                                </option>
                              ))}
                            </select>
                          </div>
                        )}

                        {bogoMainProduct && (
                          <div className="grid grid-cols-1 gap-3 rounded-xl border border-emerald-200 bg-white p-3 sm:grid-cols-2">
                            <div className="flex items-center gap-3">
                              <div className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-slate-200 bg-slate-50">
                                {bogoMainProduct.image_url ? (
                                  // eslint-disable-next-line @next/next/no-img-element
                                  <img
                                    src={bogoMainProduct.image_url}
                                    alt={bogoMainProduct.product_name}
                                    className="h-full w-full object-contain p-0.5"
                                  />
                                ) : (
                                  <ImageIcon className="h-5 w-5 text-slate-300" />
                                )}
                              </div>
                              <div className="min-w-0">
                                <span className="inline-block rounded-md bg-emerald-100 px-1.5 py-0.5 text-[10px] font-bold text-emerald-800">
                                  BUY {bogoBuyQty}
                                </span>
                                <p className="mt-0.5 truncate text-xs font-bold text-slate-900">
                                  {bogoMainProduct.product_name}
                                </p>
                                <p className="text-[11px] text-slate-500">
                                  {formatInr(bogoMainProduct.selling_price)} / {bogoMainProduct.unit}
                                </p>
                              </div>
                            </div>

                            <div className="flex items-center gap-3">
                              <div className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-amber-200 bg-amber-50/40">
                                {bogoFreeProduct?.image_url ? (
                                  // eslint-disable-next-line @next/next/no-img-element
                                  <img
                                    src={bogoFreeProduct.image_url}
                                    alt={bogoFreeProduct.product_name}
                                    className="h-full w-full object-contain p-0.5"
                                  />
                                ) : (
                                  <Gift className="h-5 w-5 text-amber-500" />
                                )}
                              </div>
                              <div className="min-w-0">
                                <span className="inline-block rounded-md bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-900">
                                  FREE {bogoFreeQty}
                                </span>
                                <p className="mt-0.5 truncate text-xs font-bold text-slate-900">
                                  {bogoFreeProduct?.product_name ?? bogoMainProduct.product_name}
                                </p>
                                <p className="text-[11px] font-semibold text-emerald-700">
                                  Free worth {formatInr(bogoSavingsTotal)}
                                </p>
                              </div>
                            </div>

                            <div className="sm:col-span-2 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2 text-xs">
                              <span className="text-slate-600">
                                Total Retail Value:{' '}
                                <strong className="text-slate-900 line-through">
                                  {formatInr(bogoOriginalTotal)}
                                </strong>
                              </span>
                              <span className="font-bold text-emerald-800">
                                Customer Pays: {formatInr(bogoPayTotal)} (Save {formatInr(bogoSavingsTotal)})
                              </span>
                            </div>
                          </div>
                        )}
                      </>
                    )}
                  </div>
                )}

                {/* COMBO OFFER SPECIFIC SECTION */}
                {selectedOfferKind === 'COMBO' && (
                  <div className="sm:col-span-2 space-y-4 rounded-2xl border border-emerald-200 bg-emerald-50/40 p-4">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-sm font-bold text-slate-900">
                        Combo Products &amp; Special Pricing
                      </h3>
                      <span className="text-[11px] font-medium text-slate-500">
                        {comboItems.length} product{comboItems.length === 1 ? '' : 's'} selected
                      </span>
                    </div>

                    {storeProducts.length === 0 ? (
                      <div className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-3 text-xs text-amber-900">
                        No active priced products found in this store. Add active products with prices first.
                      </div>
                    ) : (
                      <>
                        <div className="flex flex-col gap-2 sm:flex-row">
                          <select
                            aria-label="Select product to add to combo"
                            value={comboPickerProductId}
                            onChange={(e) => setComboPickerProductId(e.target.value)}
                            className="flex-1 rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none"
                          >
                            <option value="">Choose a product to add...</option>
                            {storeProducts.map((p) => (
                              <option key={p.id} value={p.id}>
                                {p.product_name} ({p.unit}) — {formatInr(p.selling_price)}
                              </option>
                            ))}
                          </select>
                          <button
                            type="button"
                            onClick={handleAddComboProduct}
                            className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800"
                          >
                            <Plus className="h-4 w-4" />
                            <span>Add Product</span>
                          </button>
                        </div>

                        {comboItems.length === 0 ? (
                          <div className="rounded-xl border border-dashed border-slate-300 bg-white px-4 py-5 text-center text-xs text-slate-500">
                            Select at least 2 products above to build a Combo Offer.
                          </div>
                        ) : (
                          <div className="space-y-2">
                            {comboItems.map((ci) => (
                              <div
                                key={ci.product_id}
                                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-2.5"
                              >
                                <div className="min-w-0 flex-1">
                                  <p className="truncate text-xs font-bold text-slate-900">
                                    {ci.product_name}
                                  </p>
                                  <p className="text-[11px] text-slate-500">
                                    {formatInr(ci.unit_price)} / {ci.unit}
                                  </p>
                                </div>

                                <div className="flex items-center gap-2.5">
                                  <label className="flex items-center gap-1.5 text-xs text-slate-600">
                                    <span>Qty:</span>
                                    <input
                                      type="number"
                                      min={1}
                                      max={100}
                                      value={ci.quantity}
                                      onChange={(e) => {
                                        const nextQty = Math.max(
                                          1,
                                          Math.round(Number(e.target.value) || 1),
                                        );
                                        setComboItems((prev) =>
                                          prev.map((row) =>
                                            row.product_id === ci.product_id
                                              ? { ...row, quantity: nextQty }
                                              : row,
                                          ),
                                        );
                                      }}
                                      className="w-16 rounded-lg border border-slate-300 px-2 py-1 text-xs font-semibold text-slate-900 focus:border-emerald-700 focus:outline-none"
                                    />
                                  </label>
                                  <span className="w-20 text-right text-xs font-bold text-slate-900 tabular-nums">
                                    {formatInr(ci.unit_price * ci.quantity)}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setComboItems((prev) =>
                                        prev.filter(
                                          (row) => row.product_id !== ci.product_id,
                                        ),
                                      )
                                    }
                                    className="rounded-lg border border-rose-200 p-1.5 text-rose-700 hover:bg-rose-50"
                                    title="Remove product"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </button>
                                </div>
                              </div>
                            ))}
                          </div>
                        )}

                        <div className="grid grid-cols-1 gap-3 rounded-xl border border-emerald-200 bg-white p-3 sm:grid-cols-3">
                          <div>
                            <p className="text-[11px] font-medium text-slate-500">
                              Combined Original Price
                            </p>
                            <p className="mt-1 text-base font-bold text-slate-900 tabular-nums">
                              {formatInr(comboCombinedOriginal)}
                            </p>
                          </div>

                          <div>
                            <label className="block text-[11px] font-semibold text-slate-700">
                              Special Combo Price (₹) *
                            </label>
                            <input
                              type="number"
                              step="0.01"
                              min={0.01}
                              required
                              value={comboSpecialPrice}
                              onChange={(e) => setComboSpecialPrice(e.target.value)}
                              placeholder="Enter combo price"
                              className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm font-bold text-slate-900 focus:border-emerald-700 focus:outline-none"
                            />
                          </div>

                          <div>
                            <p className="text-[11px] font-medium text-slate-500">
                              Customer Savings
                            </p>
                            <p className="mt-1 text-base font-extrabold text-emerald-700 tabular-nums">
                              {comboSavingsAmount > 0
                                ? `Save ${formatInr(comboSavingsAmount)}`
                                : '—'}
                            </p>
                          </div>
                        </div>
                      </>
                    )}
                  </div>
                )}

                <div className="sm:col-span-2">
                  <label className="block text-sm font-medium text-slate-700">
                    Short Description (Optional)
                  </label>
                  <textarea
                    rows={2}
                    maxLength={500}
                    value={formDescription}
                    onChange={(e) => setFormDescription(e.target.value)}
                    placeholder="Limited-time counter special on fresh harvest stock."
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-sm font-medium text-slate-700">
                    {selectedOfferKind === 'COMBO'
                      ? 'Upload Combo Image'
                      : selectedOfferKind === 'DAILY'
                        ? 'Product Image (Optional)'
                        : 'Offer Display Image (Optional — defaults to selected product image)'}
                  </label>
                  <div className="mt-1.5 flex flex-col gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 sm:flex-row sm:items-center">
                    <div className="flex h-28 w-28 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-slate-200 bg-white">
                      {formImageUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={formImageUrl}
                          alt="Offer preview"
                          className="h-full w-full object-contain p-1"
                        />
                      ) : (
                        <ImageIcon className="h-7 w-7 text-slate-300" />
                      )}
                    </div>

                    <div className="min-w-0 flex-1 space-y-2">
                      <input
                        type="text"
                        value={formImageUrl}
                        onChange={(e) => setFormImageUrl(e.target.value)}
                        placeholder="Upload an image from your computer or paste HTTPS image URL"
                        className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-emerald-700 focus:outline-none"
                      />
                      <div className="flex flex-wrap items-center gap-2">
                        <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50">
                          <Upload className="h-3.5 w-3.5 text-emerald-700" />
                          <span>
                            {formImageUrl ? 'Replace Image' : 'Upload Image'}
                          </span>
                          <input
                            type="file"
                            accept="image/png,image/jpeg,image/webp,image/svg+xml"
                            onChange={handleOfferImageUpload}
                            className="sr-only"
                          />
                        </label>
                        {formImageUrl && (
                          <button
                            type="button"
                            onClick={() => setFormImageUrl('')}
                            className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-white px-2.5 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-50"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            <span>Remove Image</span>
                          </button>
                        )}
                        <span className="text-[11px] text-slate-500">
                          PNG, JPG, WebP, or SVG up to 5 MB.
                        </span>
                      </div>
                    </div>
                  </div>
                </div>

                {selectedOfferKind === 'DAILY' && (
                  <>
                    <div>
                      <label className="block text-sm font-medium text-slate-700">
                        Original Price (₹) *
                      </label>
                      <input
                        type="number"
                        step="0.01"
                        min={0.01}
                        required
                        value={formOriginalPrice}
                        onChange={(e) => setFormOriginalPrice(e.target.value)}
                        className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none"
                      />
                    </div>

                    <div>
                      <label className="block text-sm font-medium text-slate-700">
                        Offer Price (₹) *
                      </label>
                      <input
                        type="number"
                        step="0.01"
                        min={0.01}
                        required
                        value={formOfferPrice}
                        onChange={(e) => setFormOfferPrice(e.target.value)}
                        className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none"
                      />
                    </div>

                    <div>
                      <div className="flex items-center justify-between">
                        <label className="block text-sm font-medium text-slate-700">
                          Discount % (Optional)
                        </label>
                        <button
                          type="button"
                          onClick={calculateDiscountPercent}
                          className="text-xs font-semibold text-emerald-700 hover:underline"
                        >
                          Auto-calculate %
                        </button>
                      </div>
                      <input
                        type="number"
                        step="0.01"
                        min={0.01}
                        max={99.99}
                        value={formDiscountPct}
                        onChange={(e) => setFormDiscountPct(e.target.value)}
                        placeholder="e.g. 20"
                        className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none"
                      />
                    </div>
                  </>
                )}

                <div className={selectedOfferKind === 'DAILY' ? '' : 'sm:col-span-2'}>
                  <label className="block text-sm font-medium text-slate-700">
                    Offer Status
                  </label>
                  <select
                    value={formStatus}
                    onChange={(e) => setFormStatus(e.target.value as OfferStatus)}
                    className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none"
                  >
                    <option value="ACTIVE">Active (Eligible by schedule)</option>
                    <option value="PAUSED">Paused (Hidden on TV)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-sm font-medium text-slate-700">
                    Start Date &amp; Time *
                  </label>
                  <input
                    type="datetime-local"
                    required
                    value={formStartsAt}
                    onChange={(e) => setFormStartsAt(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-slate-700">
                    End Date &amp; Time *
                  </label>
                  <input
                    type="datetime-local"
                    required
                    value={formEndsAt}
                    onChange={(e) => setFormEndsAt(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none"
                  />
                </div>

                <div className="sm:col-span-2">
                  <PromotionTimingFields
                    durationSeconds={formDurationSeconds}
                    onDurationChange={setFormDurationSeconds}
                    repeatAfterSeconds={formRepeatAfterSeconds}
                    onRepeatChange={setFormRepeatAfterSeconds}
                  />
                </div>

                <OfferDisplayDesignSection
                  selectedColor={formBackgroundColor}
                  onChangeColor={setFormBackgroundColor}
                  title={formTitle}
                  productName={
                    selectedOfferKind === 'BOGO'
                      ? bogoMainProduct
                        ? `Buy ${bogoBuyQty} ${bogoMainProduct.product_name} + Get ${bogoFreeQty} ${(bogoFreeProduct ?? bogoMainProduct).product_name} Free`
                        : 'Buy 1 Get 1 Free'
                      : selectedOfferKind === 'COMBO'
                        ? comboItems.length > 0
                          ? comboItems.map((i) => `${i.product_name} × ${i.quantity}`).join(' + ')
                          : 'Multi-Product Combo Pack'
                        : formProductName
                  }
                  imageUrl={
                    selectedOfferKind === 'BOGO'
                      ? formImageUrl.trim() ||
                        bogoMainProduct?.image_url ||
                        bogoFreeProduct?.image_url ||
                        ''
                      : formImageUrl.trim()
                  }
                  originalPrice={
                    selectedOfferKind === 'BOGO'
                      ? String(bogoOriginalTotal || '')
                      : selectedOfferKind === 'COMBO'
                        ? String(comboCombinedOriginal || '')
                        : formOriginalPrice
                  }
                  offerPrice={
                    selectedOfferKind === 'BOGO'
                      ? String(bogoPayTotal || '')
                      : selectedOfferKind === 'COMBO'
                        ? comboSpecialPrice
                        : formOfferPrice
                  }
                  discountPct={
                    selectedOfferKind === 'BOGO' && bogoOriginalTotal > bogoPayTotal
                      ? String(
                          Math.round(
                            ((bogoOriginalTotal - bogoPayTotal) /
                              bogoOriginalTotal) *
                              100,
                          ),
                        )
                      : selectedOfferKind === 'COMBO' && comboSavingsAmount > 0
                        ? String(
                            Math.round(
                              (comboSavingsAmount / comboCombinedOriginal) * 100,
                            ),
                          )
                        : formDiscountPct
                  }
                />
              </div>

              <div className="mt-6 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setOfferModalMode(null);
                    setSelectedOfferKind(null);
                  }}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-xl bg-emerald-700 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-60"
                >
                  {saving
                    ? 'Saving...'
                    : offerModalMode === 'create'
                      ? 'Save & Publish Offer'
                      : 'Save Offer Changes'}
                </button>
              </div>
            </form>
          )}
        </div>
      )}

      {/* Add / Edit Poster Modal */}
      {posterModalMode && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4">
          <form
            onSubmit={handleSubmitPosterForm}
            className="max-h-[92vh] w-full max-w-xl overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-xl"
          >
            <h2 className="text-lg font-bold text-slate-900">
              {posterModalMode === 'create'
                ? 'Add Promotional Poster'
                : 'Edit Promotional Poster'}
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Upload a ready-made poster (JPG, PNG, or WebP) to display full-screen on connected store TVs.
            </p>

            <div className="mt-5 space-y-4">
              <div>
                <label className="block text-sm font-medium text-slate-700">
                  Poster Image (JPG, PNG, WebP) *
                </label>
                <div className="mt-1.5 rounded-xl border border-slate-200 bg-slate-50/70 p-4">
                  <div className="flex h-48 w-full items-center justify-center overflow-hidden rounded-xl border border-slate-200 bg-white">
                    {posterImageUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={posterImageUrl}
                        alt="Promotional poster preview"
                        className="h-full w-full object-contain"
                      />
                    ) : (
                      <div className="text-center text-xs text-slate-400">
                        <ImageIcon className="mx-auto mb-1.5 h-8 w-8 text-slate-300" />
                        <span>No poster selected</span>
                      </div>
                    )}
                  </div>

                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50">
                      <Upload className="h-3.5 w-3.5 text-emerald-700" />
                      <span>
                        {posterImageUrl ? 'Replace Poster' : 'Upload Poster'}
                      </span>
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        onChange={handlePosterImageUpload}
                        className="sr-only"
                      />
                    </label>
                    {posterImageUrl && (
                      <button
                        type="button"
                        onClick={() => setPosterImageUrl('')}
                        className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-white px-2.5 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        <span>Remove</span>
                      </button>
                    )}
                    <span className="text-[11px] text-slate-500">
                      JPG, PNG, or WebP up to 5 MB.
                    </span>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-sm font-medium text-slate-700">
                    Poster Label / Title (Optional)
                  </label>
                  <input
                    type="text"
                    value={posterTitle}
                    onChange={(e) => setPosterTitle(e.target.value)}
                    placeholder="e.g. Festival Mega Sale Banner"
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-slate-700">
                    Poster Status
                  </label>
                  <select
                    value={posterStatus}
                    onChange={(e) => setPosterStatus(e.target.value as OfferStatus)}
                    className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none"
                  >
                    <option value="ACTIVE">Active (Eligible by schedule)</option>
                    <option value="PAUSED">Paused (Hidden on TV)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-sm font-medium text-slate-700">
                    Start Date &amp; Time (Optional)
                  </label>
                  <input
                    type="datetime-local"
                    value={posterStartsAt}
                    onChange={(e) => setPosterStartsAt(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-slate-700">
                    End Date &amp; Time (Optional)
                  </label>
                  <input
                    type="datetime-local"
                    value={posterEndsAt}
                    onChange={(e) => setPosterEndsAt(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none"
                  />
                </div>
              </div>

              <PromotionTimingFields
                durationSeconds={posterDurationSeconds}
                onDurationChange={setPosterDurationSeconds}
                repeatAfterSeconds={posterRepeatAfterSeconds}
                onRepeatChange={setPosterRepeatAfterSeconds}
              />
            </div>

            <div className="mt-6 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPosterModalMode(null)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="rounded-xl bg-emerald-700 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-60"
              >
                {saving
                  ? 'Saving...'
                  : posterModalMode === 'create'
                    ? 'Save & Publish Poster'
                    : 'Save Poster Changes'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title={
          deleteTarget
            ? `Delete ${deleteTarget.promotion_type === 'POSTER' ? 'Poster' : 'Offer'}`
            : 'Delete Offer'
        }
        description={
          deleteTarget ? (
            <>
              Delete{' '}
              <span className="font-semibold text-slate-900">
                {deleteTarget.title}
              </span>
              ? Paired store TVs will immediately stop displaying it.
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

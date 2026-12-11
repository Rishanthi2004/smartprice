'use client';

import {
  useCallback,
  useEffect,
  useState,
  type ChangeEvent,
  type FormEvent,
} from 'react';
import { useRouter } from 'next/navigation';
import {
  ArrowDown,
  ArrowUp,
  Check,
  Eye,
  EyeOff,
  Image as ImageIcon,
  LogOut,
  Palette,
  Plus,
  Save,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  DEFAULT_DISPLAY_IMAGE_DURATION_SECONDS,
  DEFAULT_DISPLAY_THEME,
  DEFAULT_IMAGE_TRANSITION_MS,
  DEFAULT_LANGUAGE_MODE,
  DEFAULT_PAGE_DURATION_SECONDS,
  DISPLAY_THEME_HEX_REGEX,
  DISPLAY_THEME_IDS,
  DISPLAY_THEMES,
  LANGUAGE_MODES,
  LANGUAGE_MODE_LABELS,
  MAX_DISPLAY_IMAGE_DURATION_SECONDS,
  MAX_DISPLAY_IMAGES,
  MAX_PAGE_DURATION_SECONDS,
  MIN_DISPLAY_IMAGE_DURATION_SECONDS,
  MIN_PAGE_DURATION_SECONDS,
  resolveDisplayThemePalette,
  type DisplayImageItem,
  type DisplayThemeId,
  type LanguageMode,
  type StoreProfileData,
} from '@smartprice/shared';
import { AppShell } from '@/components/app-shell';
import { useAuth } from '@/components/auth-context';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { useToast } from '@/components/ui/toast-provider';
import { api, ApiClientError } from '@/lib/api';
import { processUploadedImageFile } from '@/lib/image-upload';

interface DraftDisplayImage extends DisplayImageItem {
  duration_minutes_input: string;
}

function secondsToMinutes(seconds: number): number {
  return Math.round((seconds / 60) * 100) / 100;
}

function minutesToClampedSeconds(
  minutesInput: string | number,
  fallbackSeconds: number,
  minSeconds: number,
  maxSeconds: number,
): number {
  const mins = Number(minutesInput);
  if (!Number.isFinite(mins) || mins <= 0) {
    return fallbackSeconds;
  }
  return Math.min(Math.max(Math.round(mins * 60), minSeconds), maxSeconds);
}

export default function SettingsPage() {
  const { user, logout, refreshUser } = useAuth();
  const toast = useToast();
  const router = useRouter();

  const [storeName, setStoreName] = useState('');
  const [address, setAddress] = useState('');
  const [logoUrl, setLogoUrl] = useState('');
  const [preferredLanguage, setPreferredLanguage] =
    useState<LanguageMode>(DEFAULT_LANGUAGE_MODE);
  const [displayLanguage, setDisplayLanguage] =
    useState<LanguageMode>(DEFAULT_LANGUAGE_MODE);
  const [pageDurationMins, setPageDurationMins] = useState(
    String(secondsToMinutes(DEFAULT_PAGE_DURATION_SECONDS)),
  );
  const [scrollSpeed, setScrollSpeed] = useState(1);
  const [rowsPerPage, setRowsPerPage] = useState(10);
  const [footerText, setFooterText] = useState('');
  const [displayImages, setDisplayImages] = useState<DraftDisplayImage[]>([]);
  const [imageDisplayDurationMins, setImageDisplayDurationMins] = useState(
    String(secondsToMinutes(DEFAULT_DISPLAY_IMAGE_DURATION_SECONDS)),
  );
  const [imageTransitionMs, setImageTransitionMs] = useState(
    DEFAULT_IMAGE_TRANSITION_MS,
  );
  const [displayTheme, setDisplayTheme] = useState<DisplayThemeId>(
    DEFAULT_DISPLAY_THEME,
  );
  const [savedDisplayTheme, setSavedDisplayTheme] = useState<DisplayThemeId>(
    DEFAULT_DISPLAY_THEME,
  );
  const [customHexInput, setCustomHexInput] = useState<string>(
    DISPLAY_THEMES[DEFAULT_DISPLAY_THEME].swatchHex,
  );
  const [newImageUrlInput, setNewImageUrlInput] = useState('');

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [deleteImageId, setDeleteImageId] = useState<string | null>(null);

  const hydrate = useCallback((data: StoreProfileData) => {
    setStoreName(data.store_name);
    setAddress(data.address || '');
    setLogoUrl(data.logo_url || '');
    setPreferredLanguage(data.preferred_language);
    setDisplayLanguage(data.display_settings.language_mode);
    setPageDurationMins(
      String(secondsToMinutes(data.display_settings.page_duration_seconds)),
    );
    setScrollSpeed(data.display_settings.scroll_speed ?? 1);
    setRowsPerPage(data.display_settings.rows_per_page);
    setFooterText(data.display_settings.footer_text || '');
    const defaultImgDur =
      data.display_settings.image_display_duration_seconds ??
      DEFAULT_DISPLAY_IMAGE_DURATION_SECONDS;
    setImageDisplayDurationMins(String(secondsToMinutes(defaultImgDur)));
    setImageTransitionMs(
      data.display_settings.image_transition_ms ?? DEFAULT_IMAGE_TRANSITION_MS,
    );
    const resolvedTheme = (data.display_settings.display_theme ||
      DEFAULT_DISPLAY_THEME) as DisplayThemeId;
    setDisplayTheme(resolvedTheme);
    setSavedDisplayTheme(resolvedTheme);
    setCustomHexInput(resolveDisplayThemePalette(resolvedTheme).swatchHex);
    if (Array.isArray(data.display_settings.promo_images)) {
      setDisplayImages(
        [...data.display_settings.promo_images]
          .sort((a, b) => a.sort_order - b.sort_order)
          .map((img) => ({
            ...img,
            duration_minutes_input: String(secondsToMinutes(img.duration_seconds)),
          })),
      );
    } else if (data.display_settings.promo_image_url) {
      setDisplayImages([
        {
          id: 'legacy-primary',
          image_url: data.display_settings.promo_image_url,
          duration_seconds: defaultImgDur,
          duration_minutes_input: String(secondsToMinutes(defaultImgDur)),
          enabled: true,
          sort_order: 0,
        },
      ]);
    } else {
      setDisplayImages([]);
    }
  }, []);

  useEffect(() => {
    if (!user) return;
    setLoading(true);
    api
      .getStore()
      .then(hydrate)
      .catch((err) => {
        toast.error(
          err instanceof ApiClientError ? err.message : 'Unable to load store settings.',
        );
      })
      .finally(() => setLoading(false));
  }, [user, hydrate, toast]);

  const handleLogoFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    processUploadedImageFile(file, {
      maxInputBytes: 2 * 1024 * 1024,
      maxDimension: 160,
      maxDataUriLength: 31000,
      maxSvgLength: 30000,
      preferJpeg: false,
      fieldLabel: 'Logo image',
      onSuccess: (uri) => {
        setLogoUrl(uri);
        toast.success('Updated successfully!');
      },
      onError: (msg) => toast.error(msg),
    });
  };

  const createDisplayImageId = () =>
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `img-${Date.now()}-${Math.floor(Math.random() * 10000)}`;

  const validatePromoImageFile = (file: File): boolean => {
    const allowed = new Set(['image/jpeg', 'image/jpg', 'image/png', 'image/webp']);
    if (file.type && !allowed.has(file.type.toLowerCase())) {
      toast.error('Display images must be JPG, PNG, or WebP files.');
      return false;
    }
    return true;
  };

  const handleUploadMultipleDisplayImages = (e: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    e.target.value = '';
    if (files.length === 0) return;

    const remainingSlots = MAX_DISPLAY_IMAGES - displayImages.length;
    if (remainingSlots <= 0) {
      toast.error(`Maximum of ${MAX_DISPLAY_IMAGES} display images reached.`);
      return;
    }

    const batch = files.slice(0, remainingSlots);
    const defaultDur = minutesToClampedSeconds(
      imageDisplayDurationMins,
      DEFAULT_DISPLAY_IMAGE_DURATION_SECONDS,
      MIN_DISPLAY_IMAGE_DURATION_SECONDS,
      MAX_DISPLAY_IMAGE_DURATION_SECONDS,
    );

    for (const file of batch) {
      if (!validatePromoImageFile(file)) continue;
      processUploadedImageFile(file, {
        maxInputBytes: 5 * 1024 * 1024,
        maxDimension: 1080,
        maxDataUriLength: 480000,
        maxSvgLength: 250000,
        preferJpeg: true,
        fieldLabel: 'Display image',
        onSuccess: (uri) => {
          setDisplayImages((prev) => {
            if (prev.length >= MAX_DISPLAY_IMAGES) return prev;
            return [
              ...prev,
              {
                id: createDisplayImageId(),
                image_url: uri,
                duration_seconds: defaultDur,
                duration_minutes_input: String(secondsToMinutes(defaultDur)),
                enabled: true,
                sort_order: prev.length,
              },
            ];
          });
          toast.success('Added successfully!');
        },
        onError: (msg) => toast.error(msg),
      });
    }
  };

  const handleReplaceDisplayImage = (
    imageId: string,
    e: ChangeEvent<HTMLInputElement>,
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!validatePromoImageFile(file)) return;
    processUploadedImageFile(file, {
      maxInputBytes: 5 * 1024 * 1024,
      maxDimension: 1080,
      maxDataUriLength: 480000,
      maxSvgLength: 250000,
      preferJpeg: true,
      fieldLabel: 'Display image',
      onSuccess: (uri) => {
        setDisplayImages((prev) =>
          prev.map((img) => (img.id === imageId ? { ...img, image_url: uri } : img)),
        );
        toast.success('Updated successfully!');
      },
      onError: (msg) => toast.error(msg),
    });
  };

  const handleAddImageUrl = () => {
    const url = newImageUrlInput.trim();
    if (!url) return;
    if (displayImages.length >= MAX_DISPLAY_IMAGES) {
      toast.error(`Maximum of ${MAX_DISPLAY_IMAGES} display images reached.`);
      return;
    }
    const defaultDur = minutesToClampedSeconds(
      imageDisplayDurationMins,
      DEFAULT_DISPLAY_IMAGE_DURATION_SECONDS,
      MIN_DISPLAY_IMAGE_DURATION_SECONDS,
      MAX_DISPLAY_IMAGE_DURATION_SECONDS,
    );
    setDisplayImages((prev) => [
      ...prev,
      {
        id: createDisplayImageId(),
        image_url: url,
        duration_seconds: defaultDur,
        duration_minutes_input: String(secondsToMinutes(defaultDur)),
        enabled: true,
        sort_order: prev.length,
      },
    ]);
    setNewImageUrlInput('');
    toast.success('Added successfully!');
  };

  const handleMoveDisplayImage = (index: number, direction: -1 | 1) => {
    const targetIdx = index + direction;
    setDisplayImages((prev) => {
      if (targetIdx < 0 || targetIdx >= prev.length) return prev;
      const next = [...prev];
      const [moved] = next.splice(index, 1);
      next.splice(targetIdx, 0, moved);
      return next.map((item, idx) => ({ ...item, sort_order: idx }));
    });
  };

  const handleConfirmDeleteDisplayImage = () => {
    if (!deleteImageId) return;
    setDisplayImages((prev) =>
      prev
        .filter((img) => img.id !== deleteImageId)
        .map((img, idx) => ({ ...img, sort_order: idx })),
    );
    setDeleteImageId(null);
    toast.success('Deleted successfully!');
  };

  const saveStoreSettings = async () => {
    const parsedPageMins = Number(pageDurationMins);
    const pageDurationSeconds = Math.round(parsedPageMins * 60);
    if (
      !Number.isFinite(parsedPageMins) ||
      pageDurationSeconds < MIN_PAGE_DURATION_SECONDS ||
      pageDurationSeconds > MAX_PAGE_DURATION_SECONDS
    ) {
      toast.error(
        `Product Page Display Duration must be between ${secondsToMinutes(MIN_PAGE_DURATION_SECONDS)} and ${secondsToMinutes(MAX_PAGE_DURATION_SECONDS)} minutes.`,
      );
      return;
    }

    setSaving(true);

    const normalizedImages: DisplayImageItem[] = displayImages.map((img, idx) => ({
      id: img.id,
      image_url: img.image_url.trim(),
      duration_seconds: minutesToClampedSeconds(
        img.duration_minutes_input,
        DEFAULT_DISPLAY_IMAGE_DURATION_SECONDS,
        MIN_DISPLAY_IMAGE_DURATION_SECONDS,
        MAX_DISPLAY_IMAGE_DURATION_SECONDS,
      ),
      enabled: img.enabled,
      sort_order: idx,
    }));

    const safeDefaultImageDuration = minutesToClampedSeconds(
      imageDisplayDurationMins,
      DEFAULT_DISPLAY_IMAGE_DURATION_SECONDS,
      MIN_DISPLAY_IMAGE_DURATION_SECONDS,
      MAX_DISPLAY_IMAGE_DURATION_SECONDS,
    );
    const safeTransitionMs =
      Number(imageTransitionMs) || DEFAULT_IMAGE_TRANSITION_MS;

    try {
      const updated = await api.updateStore({
        store_name: storeName.trim(),
        address: address.trim() || null,
        logo_url: logoUrl.trim() || null,
        preferred_language: preferredLanguage,
        display_settings: {
          language_mode: displayLanguage,
          page_duration_seconds: pageDurationSeconds,
          scroll_speed: Number(scrollSpeed),
          rows_per_page: Number(rowsPerPage),
          footer_text: footerText.trim() || null,
          promo_image_url:
            normalizedImages.find((img) => img.enabled)?.image_url ?? null,
          promo_images: normalizedImages,
          image_display_duration_seconds: safeDefaultImageDuration,
          image_transition_ms: safeTransitionMs,
          display_theme: displayTheme,
        },
      });
      hydrate(updated);
      await refreshUser();
      toast.success('Saved successfully!');
    } catch (err) {
      toast.error(err instanceof ApiClientError ? err.message : 'Failed to save settings.');
    } finally {
      setSaving(false);
    }
  };

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    await saveStoreSettings();
  };

  const activeThemePreview = resolveDisplayThemePalette(displayTheme);
  const themeHasUnsavedChanges = displayTheme !== savedDisplayTheme;

  const handleLogout = async () => {
    await logout();
    router.replace('/login');
  };

  return (
    <AppShell
      title="Store & Display Settings"
      subtitle="Manage store identity, Tamil + English bilingual configuration, and TV display timing."
    >
      <form onSubmit={handleSubmit} className="space-y-6">
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
          <h2 className="text-base font-semibold text-slate-900">Store Profile</h2>
          <p className="mt-1 text-xs text-slate-500">
            Supports Tamil and English Unicode text (e.g., ஸ்ரீ முருகன் ஸ்டோர்).
          </p>

          <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label className="block text-sm font-medium text-slate-700">
                Store Name
              </label>
              <input
                type="text"
                required
                disabled={loading}
                value={storeName}
                onChange={(e) => setStoreName(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-sm font-medium text-slate-700">
                Store Logo (Optional)
              </label>
              <div className="mt-1.5 flex flex-col gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 sm:flex-row sm:items-center">
                <div className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-slate-200 bg-white">
                  {logoUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={logoUrl}
                      alt="Store logo preview"
                      className="h-full w-full object-contain p-1"
                    />
                  ) : (
                    <ImageIcon className="h-6 w-6 text-slate-400" />
                  )}
                </div>

                <div className="min-w-0 flex-1 space-y-2">
                  <input
                    type="text"
                    disabled={loading}
                    value={logoUrl}
                    onChange={(e) => setLogoUrl(e.target.value)}
                    placeholder="https://example.com/store-logo.png or upload image"
                    className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none"
                  />
                  <div className="flex flex-wrap items-center gap-2">
                    <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50">
                      <Upload className="h-3.5 w-3.5 text-emerald-700" />
                      <span>Upload Logo Image</span>
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp,image/svg+xml"
                        disabled={loading}
                        onChange={handleLogoFileChange}
                        className="sr-only"
                      />
                    </label>
                    {logoUrl && (
                      <button
                        type="button"
                        onClick={() => setLogoUrl('')}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        <span>Remove Logo</span>
                      </button>
                    )}
                    <span className="text-[11px] text-slate-500">
                      Displayed in the TV board header (auto-resized for crisp kiosk sync).
                    </span>
                  </div>
                </div>
              </div>
            </div>

            <div className="sm:col-span-2">
              <label className="block text-sm font-medium text-slate-700">
                Store Address (Optional)
              </label>
              <textarea
                rows={2}
                disabled={loading}
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700">
                Preferred Store Language
              </label>
              <select
                disabled={loading}
                value={preferredLanguage}
                onChange={(e) => setPreferredLanguage(e.target.value as LanguageMode)}
                className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none"
              >
                {LANGUAGE_MODES.map((mode) => (
                  <option key={mode} value={mode}>
                    {LANGUAGE_MODE_LABELS[mode]}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700">Timezone</label>
              <input
                type="text"
                readOnly
                value="Asia/Kolkata (IST)"
                className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm text-slate-500"
              />
            </div>
          </div>
        </div>

        {/* Display Theme / Colour Settings (TV Display Only) */}
        <div
          data-display-theme-section="true"
          className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs"
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
                <Palette className="h-4 w-4" />
              </div>
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  Display Theme / Colour Settings
                </h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  Choose a colour theme for your store&apos;s TV price list page. Owner Portal colours remain unchanged.
                </p>
              </div>
            </div>
            <span className="rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-xs font-semibold text-slate-700">
              Selected: {activeThemePreview.label}
              {displayTheme === DEFAULT_DISPLAY_THEME ? ' (Default)' : ''}
            </span>
          </div>

          {/* 18 Curated Colour Theme Swatches */}
          <div className="mt-5 grid grid-cols-3 gap-2.5 sm:grid-cols-6 lg:grid-cols-9">
            {DISPLAY_THEME_IDS.map((themeId) => {
              const option = DISPLAY_THEMES[themeId];
              const isSelected = displayTheme === themeId;
              return (
                <button
                  key={themeId}
                  type="button"
                  disabled={loading}
                  aria-pressed={isSelected}
                  onClick={() => {
                    setDisplayTheme(themeId);
                    setCustomHexInput(option.swatchHex);
                  }}
                  className={`flex flex-col items-center gap-1.5 rounded-xl border px-2 py-2.5 text-xs font-semibold transition ${
                    isSelected
                      ? 'border-slate-900 bg-slate-50 text-slate-900 ring-2 ring-slate-900/15'
                      : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50'
                  }`}
                >
                  <span
                    className="flex h-7 w-7 items-center justify-center rounded-full border border-black/15 text-white shadow-xs"
                    style={{ backgroundColor: option.swatchHex }}
                  >
                    {isSelected && <Check className="h-3.5 w-3.5" />}
                  </span>
                  <span className="truncate">{option.label}</span>
                </button>
              );
            })}
          </div>

          {/* Custom Colour Picker (Unlimited Hex Colours) */}
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/70 px-4 py-3">
            <div>
              <p className="text-xs font-semibold text-slate-800">
                Custom Brand Colour
              </p>
              <p className="text-[11px] text-slate-500">
                Pick any colour from the spectrum or enter a 6-digit hex code (e.g. #0F766E).
              </p>
            </div>
            <div className="flex items-center gap-2.5">
              <label className="sr-only" htmlFor="custom-display-theme-picker">
                Choose custom display colour
              </label>
              <input
                id="custom-display-theme-picker"
                type="color"
                disabled={loading}
                value={activeThemePreview.swatchHex}
                onChange={(e) => {
                  const hex = e.target.value.toUpperCase() as DisplayThemeId;
                  setDisplayTheme(hex);
                  setCustomHexInput(hex);
                }}
                className="h-9 w-12 cursor-pointer rounded-lg border border-slate-300 bg-white p-0.5 disabled:opacity-60"
              />
              <input
                type="text"
                aria-label="Custom display colour hex code"
                maxLength={7}
                disabled={loading}
                value={customHexInput}
                onChange={(e) => {
                  const val = e.target.value.toUpperCase();
                  setCustomHexInput(val);
                  if (DISPLAY_THEME_HEX_REGEX.test(val)) {
                    setDisplayTheme(val as DisplayThemeId);
                  }
                }}
                placeholder="#15803D"
                className="w-28 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs font-semibold text-slate-900 focus:border-emerald-700 focus:outline-none"
              />
              {DISPLAY_THEME_HEX_REGEX.test(displayTheme) && (
                <span className="rounded-md bg-slate-900 px-2 py-1 text-[11px] font-semibold text-white">
                  Custom Active
                </span>
              )}
            </div>
          </div>

          {/* Live Display Page Preview */}
          <div className="mt-5">
            <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-500">
              Live TV Display Preview
            </p>
            <div
              data-display-theme-preview={activeThemePreview.id}
              className="overflow-hidden rounded-2xl border p-3 transition-colors"
              style={{
                backgroundImage: activeThemePreview.pageBgGradient,
                borderColor: activeThemePreview.borderHex,
              }}
            >
              {/* Preview Header */}
              <div
                className="flex items-center justify-between gap-3 rounded-xl border bg-white px-3.5 py-2.5 shadow-2xs"
                style={{ borderColor: activeThemePreview.borderHex }}
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <div
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-sm font-extrabold text-white"
                    style={{ backgroundImage: activeThemePreview.logoGradient }}
                  >
                    ₹
                  </div>
                  <div className="min-w-0">
                    <p
                      className="truncate text-[10px] font-bold uppercase tracking-widest"
                      style={{ color: activeThemePreview.accentTextHex }}
                    >
                      {storeName.trim() || 'YOUR STORE NAME'}
                    </p>
                    <p className="truncate text-xs font-extrabold text-slate-950">
                      TODAY&apos;S PRODUCT PRICE LIST{' '}
                      <span
                        className="font-bold"
                        style={{ color: activeThemePreview.accentDarkTextHex }}
                      >
                        • இன்றைய விலைப்பட்டியல்
                      </span>
                    </p>
                  </div>
                </div>
                <div
                  className="shrink-0 rounded-lg border px-2 py-0.5 text-right text-[10px] font-bold"
                  style={{
                    backgroundColor: activeThemePreview.softBgHex,
                    borderColor: activeThemePreview.softBorderHex,
                    color: activeThemePreview.accentDarkTextHex,
                  }}
                >
                  Page 1 / 2
                </div>
              </div>

              {/* Preview Table */}
              <div
                className="mt-2.5 overflow-hidden rounded-xl border bg-white shadow-2xs"
                style={{ borderColor: activeThemePreview.borderHex }}
              >
                <div
                  className="grid grid-cols-12 px-3 py-2 text-[11px] font-extrabold uppercase tracking-wide text-white"
                  style={{
                    backgroundImage: activeThemePreview.tableHeaderGradient,
                    borderBottom: `2px solid ${activeThemePreview.tableHeaderBorderHex}`,
                  }}
                >
                  <span className="col-span-6">Product Name</span>
                  <span className="col-span-3">Unit</span>
                  <span className="col-span-3 text-right">Price</span>
                </div>

                {/* Row 1 (White + Left Accent + Offer Highlight) */}
                <div
                  className="grid grid-cols-12 items-center bg-white px-3 py-2 text-xs"
                  style={{
                    borderLeft: `4px solid ${activeThemePreview.primaryAccentHex}`,
                  }}
                >
                  <div className="col-span-6 min-w-0 pr-2">
                    <p className="truncate font-bold text-slate-950">
                      Basmati Rice / பாஸ்மதி அரிசி
                    </p>
                  </div>
                  <div className="col-span-3">
                    <span
                      className="inline-block rounded-md border px-2 py-0.5 text-[10px] font-bold"
                      style={{
                        backgroundColor: activeThemePreview.softBgHex,
                        borderColor: activeThemePreview.softBorderHex,
                        color: activeThemePreview.accentDarkTextHex,
                      }}
                    >
                      1 KG
                    </span>
                  </div>
                  <div className="col-span-3 flex items-center justify-end gap-1.5 text-right">
                    <span
                      className="rounded px-1.5 py-0.5 text-[9px] font-extrabold uppercase"
                      style={{
                        backgroundColor: activeThemePreview.offerBadgeBgHex,
                        color: activeThemePreview.offerBadgeTextHex,
                      }}
                    >
                      OFFER
                    </span>
                    <span
                      className="font-extrabold tabular-nums"
                      style={{ color: activeThemePreview.priceHighlightHex }}
                    >
                      ₹110.00
                    </span>
                  </div>
                </div>

                {/* Row 2 (Themed alternating tint + Regular Selling Price) */}
                <div
                  className="grid grid-cols-12 items-center border-t border-slate-100 px-3 py-2 text-xs"
                  style={{
                    backgroundColor: activeThemePreview.rowOddBgHex,
                    borderLeft: '4px solid transparent',
                  }}
                >
                  <div className="col-span-6 min-w-0 pr-2">
                    <p className="truncate font-bold text-slate-950">
                      Coconut Oil / தேங்காய் எண்ணெய்
                    </p>
                  </div>
                  <div className="col-span-3">
                    <span
                      className="inline-block rounded-md border px-2 py-0.5 text-[10px] font-bold"
                      style={{
                        backgroundColor: activeThemePreview.softBgHex,
                        borderColor: activeThemePreview.softBorderHex,
                        color: activeThemePreview.accentDarkTextHex,
                      }}
                    >
                      1 Ltr
                    </span>
                  </div>
                  <div className="col-span-3 text-right font-extrabold tabular-nums text-slate-950">
                    ₹200.00
                  </div>
                </div>
              </div>

              {/* Preview Footer */}
              <div
                className="mt-2.5 flex items-center justify-between gap-3 rounded-xl border bg-white px-3.5 py-2 text-[10px]"
                style={{
                  borderColor: activeThemePreview.borderHex,
                  borderBottom: `4px solid ${activeThemePreview.primaryAccentHex}`,
                }}
              >
                <span
                  className="truncate font-semibold"
                  style={{ color: activeThemePreview.accentDarkTextHex }}
                >
                  {footerText.trim() || 'Prices inclusive of applicable taxes'}
                </span>
                <span
                  className="shrink-0 rounded-md border px-2 py-0.5 font-semibold"
                  style={{
                    backgroundColor: activeThemePreview.buttonBgHex,
                    borderColor: activeThemePreview.buttonBorderHex,
                    color: activeThemePreview.buttonTextHex,
                  }}
                >
                  Fullscreen
                </span>
              </div>
            </div>
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-end gap-2 border-t border-slate-100 pt-4">
            <button
              type="button"
              disabled={loading || saving || !themeHasUnsavedChanges}
              onClick={() => {
                setDisplayTheme(savedDisplayTheme);
                setCustomHexInput(
                  resolveDisplayThemePalette(savedDisplayTheme).swatchHex,
                );
              }}
              className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={loading || saving}
              onClick={() => void saveStoreSettings()}
              className="inline-flex items-center gap-2 rounded-xl bg-emerald-700 px-4 py-2 text-sm font-semibold text-white transition hover:bg-emerald-800 disabled:opacity-60"
            >
              <Save className="h-4 w-4" />
              <span>{saving ? 'Saving...' : 'Save Changes'}</span>
            </button>
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
          <h2 className="text-base font-semibold text-slate-900">
            Display Screen Preferences
          </h2>
          <p className="mt-1 text-xs text-slate-500">
            Default language mode is bilingual Tamil + English (EN_TA).
          </p>

          <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-sm font-medium text-slate-700">
                Display Language Mode
              </label>
              <select
                disabled={loading}
                value={displayLanguage}
                onChange={(e) => setDisplayLanguage(e.target.value as LanguageMode)}
                className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none"
              >
                {LANGUAGE_MODES.map((mode) => (
                  <option key={mode} value={mode}>
                    {LANGUAGE_MODE_LABELS[mode]}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700">
                Product Page Display Duration (minutes)
              </label>
              <input
                type="number"
                step="any"
                min={0.05}
                max={secondsToMinutes(MAX_PAGE_DURATION_SECONDS)}
                disabled={loading}
                value={pageDurationMins}
                onChange={(e) => setPageDurationMins(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none"
              />
              <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                {[
                  { label: '1m', minutes: 1 },
                  { label: '2m', minutes: 2 },
                  { label: '3m (Default)', minutes: 3 },
                  { label: '5m', minutes: 5 },
                  { label: '10m', minutes: 10 },
                ].map((preset) => (
                  <button
                    key={preset.minutes}
                    type="button"
                    disabled={loading}
                    onClick={() => setPageDurationMins(String(preset.minutes))}
                    className={`rounded-md border px-2.5 py-1 text-xs font-medium transition ${
                      Number(pageDurationMins) === preset.minutes
                        ? 'border-emerald-700 bg-emerald-50 text-emerald-800'
                        : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
              <p className="mt-1 text-[11px] text-slate-500">
                {(() => {
                  const sec = Math.round((Number(pageDurationMins) || 0) * 60);
                  if (sec <= 0) return 'Enter minutes per product page';
                  return sec >= 60
                    ? `${Math.floor(sec / 60)} min${sec % 60 ? ` ${sec % 60} sec` : ''}`
                    : `${sec} sec`;
                })()}{' '}
                per product page before sliding smoothly upward from the bottom. Applies only to product page rotation.
              </p>
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700">
                Page Slide Animation Speed
              </label>
              <input
                type="number"
                min={1}
                max={10}
                disabled={loading}
                value={scrollSpeed}
                onChange={(e) => setScrollSpeed(Number(e.target.value))}
                className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none"
              />
              <p className="mt-1 text-[11px] text-slate-500">1 (calm) to 10 (fast) upward slide.</p>
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700">
                Rows Per Page
              </label>
              <input
                type="number"
                min={4}
                max={25}
                disabled={loading}
                value={rowsPerPage}
                onChange={(e) => setRowsPerPage(Number(e.target.value))}
                className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none"
              />
            </div>

            <div className="sm:col-span-2 lg:col-span-4">
              <label className="block text-sm font-medium text-slate-700">
                Display Footer Message (Optional)
              </label>
              <input
                type="text"
                disabled={loading}
                value={footerText}
                onChange={(e) => setFooterText(e.target.value)}
                placeholder="Prices inclusive of taxes | அனைத்து விலைகளும் வரி உட்பட்டவை"
                className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none"
              />
            </div>

          </div>
        </div>

        {/* Display Images & Image Rotation Settings */}
        <div
          data-display-images-section="true"
          className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs"
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-slate-900">Display Images</h2>
              <p className="mt-1 text-xs text-slate-500">
                Upload one or more promotional images (JPG, PNG, WebP) to show on the right side of the TV while product pages rotate independently on the left.
              </p>
            </div>
            <span className="rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-800">
              {displayImages.filter((i) => i.enabled).length} enabled / {displayImages.length} total
            </span>
          </div>

          {/* Image Rotation Settings */}
          <div className="mt-5 grid grid-cols-1 gap-4 rounded-xl border border-slate-200 bg-slate-50/70 p-4">
            <div>
              <label className="block text-sm font-medium text-slate-700">
                Image Display Duration (Default for new images, minutes)
              </label>
              <input
                type="number"
                step="any"
                min={0.1}
                max={secondsToMinutes(MAX_DISPLAY_IMAGE_DURATION_SECONDS)}
                disabled={loading}
                value={imageDisplayDurationMins}
                onChange={(e) => setImageDisplayDurationMins(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none"
              />
              <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                {[
                  { label: '1m', minutes: 1 },
                  { label: '2m (Default)', minutes: 2 },
                  { label: '3m', minutes: 3 },
                  { label: '5m', minutes: 5 },
                ].map((preset) => (
                  <button
                    key={preset.minutes}
                    type="button"
                    disabled={loading}
                    onClick={() => setImageDisplayDurationMins(String(preset.minutes))}
                    className={`rounded-md border px-2 py-0.5 text-[11px] font-medium transition ${
                      Number(imageDisplayDurationMins) === preset.minutes
                        ? 'border-emerald-700 bg-emerald-50 text-emerald-800'
                        : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
              <p className="mt-1 text-[11px] text-slate-500">
                How long each image stays visible in minutes (you can customize each image&apos;s duration below).
              </p>
            </div>
          </div>

          {/* Multi-file Upload + Optional URL Add */}
          <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center">
            <label className="inline-flex cursor-pointer items-center justify-center gap-2 rounded-xl bg-emerald-700 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-emerald-800">
              <Upload className="h-4 w-4" />
              <span>Upload Display Images (JPG, PNG, WebP)</span>
              <input
                type="file"
                multiple
                accept="image/jpeg,image/png,image/webp"
                disabled={loading}
                onChange={handleUploadMultipleDisplayImages}
                className="sr-only"
              />
            </label>

            <div className="flex min-w-0 flex-1 items-center gap-2">
              <input
                type="url"
                disabled={loading}
                value={newImageUrlInput}
                onChange={(e) => setNewImageUrlInput(e.target.value)}
                placeholder="Or paste HTTPS image URL (JPG, PNG, WebP)"
                className="min-w-0 flex-1 rounded-xl border border-slate-300 px-3.5 py-2 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none"
              />
              <button
                type="button"
                disabled={loading || !newImageUrlInput.trim()}
                onClick={handleAddImageUrl}
                className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                <Plus className="h-4 w-4 text-emerald-700" />
                <span>Add URL</span>
              </button>
            </div>
          </div>

          {/* Display Images Queue */}
          <div className="mt-4 space-y-3">
            {displayImages.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50/50 px-4 py-8 text-center">
                <ImageIcon className="mx-auto h-8 w-8 text-slate-300" />
                <p className="mt-2 text-sm font-medium text-slate-700">
                  No display images uploaded
                </p>
                <p className="mt-0.5 text-xs text-slate-500">
                  TVs will show the product price list across the full screen until you upload and enable display images.
                </p>
              </div>
            ) : (
              displayImages.map((img, idx) => (
                <div
                  key={img.id}
                  data-display-image-row={img.id}
                  className={`flex flex-col gap-4 rounded-xl border p-3.5 sm:flex-row sm:items-center ${
                    img.enabled
                      ? 'border-slate-200 bg-white'
                      : 'border-slate-200 bg-slate-50/70 opacity-75'
                  }`}
                >
                  <div className="flex h-24 w-28 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-slate-200 bg-slate-50">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={img.image_url}
                      alt={`Display slide ${idx + 1}`}
                      className="h-full w-full object-contain p-1"
                    />
                  </div>

                  <div className="min-w-0 flex-1 space-y-2.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-md bg-slate-100 px-2 py-0.5 text-xs font-bold text-slate-700">
                        Slide #{idx + 1}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setDisplayImages((prev) =>
                            prev.map((row) =>
                              row.id === img.id ? { ...row, enabled: !row.enabled } : row,
                            ),
                          )
                        }
                        className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-semibold transition ${
                          img.enabled
                            ? 'border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                            : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-100'
                        }`}
                      >
                        {img.enabled ? (
                          <>
                            <Eye className="h-3.5 w-3.5" />
                            <span>Enabled</span>
                          </>
                        ) : (
                          <>
                            <EyeOff className="h-3.5 w-3.5" />
                            <span>Disabled</span>
                          </>
                        )}
                      </button>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <label className="text-xs font-medium text-slate-700">
                        Display Duration (min):
                      </label>
                      <input
                        type="number"
                        step="any"
                        min={0.1}
                        max={secondsToMinutes(MAX_DISPLAY_IMAGE_DURATION_SECONDS)}
                        value={img.duration_minutes_input}
                        onChange={(e) => {
                          const raw = e.target.value;
                          const nextSecs = Math.round((Number(raw) || 0) * 60);
                          setDisplayImages((prev) =>
                            prev.map((row) =>
                              row.id === img.id
                                ? {
                                    ...row,
                                    duration_minutes_input: raw,
                                    duration_seconds: nextSecs,
                                  }
                                : row,
                            ),
                          );
                        }}
                        className="w-24 rounded-lg border border-slate-300 px-2.5 py-1 text-xs font-semibold text-slate-900 focus:border-emerald-700 focus:outline-none"
                      />
                      {[
                        { label: '1m', minutes: 1 },
                        { label: '2m', minutes: 2 },
                        { label: '5m', minutes: 5 },
                      ].map((preset) => (
                        <button
                          key={preset.minutes}
                          type="button"
                          onClick={() =>
                            setDisplayImages((prev) =>
                              prev.map((row) =>
                                row.id === img.id
                                  ? {
                                      ...row,
                                      duration_minutes_input: String(preset.minutes),
                                      duration_seconds: preset.minutes * 60,
                                    }
                                  : row,
                              ),
                            )
                          }
                          className={`rounded-md border px-2 py-0.5 text-[11px] font-medium ${
                            Number(img.duration_minutes_input) === preset.minutes
                              ? 'border-emerald-700 bg-emerald-50 text-emerald-800'
                              : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                          }`}
                        >
                          {preset.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                    <label className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50">
                      <Upload className="h-3.5 w-3.5 text-emerald-700" />
                      <span>Replace</span>
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        disabled={loading}
                        onChange={(e) => handleReplaceDisplayImage(img.id, e)}
                        className="sr-only"
                      />
                    </label>
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => handleMoveDisplayImage(idx, -1)}
                      title="Move Up"
                      className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-700 hover:bg-slate-50 disabled:opacity-40"
                    >
                      <ArrowUp className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === displayImages.length - 1}
                      onClick={() => handleMoveDisplayImage(idx, 1)}
                      title="Move Down"
                      className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-700 hover:bg-slate-50 disabled:opacity-40"
                    >
                      <ArrowDown className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteImageId(img.id)}
                      title="Delete Image"
                      className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-white px-2.5 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-50"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      <span>Delete</span>
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>

          <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-5">
            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              <LogOut className="h-4 w-4" />
              <span>Sign out</span>
            </button>

            <button
              type="submit"
              disabled={loading || saving}
              className="inline-flex items-center gap-2 rounded-xl bg-emerald-700 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-emerald-800 disabled:opacity-60"
            >
              <Save className="h-4 w-4" />
              <span>{saving ? 'Saving...' : 'Save Settings'}</span>
            </button>
          </div>
        </div>
      </form>

      <ConfirmDialog
        open={Boolean(deleteImageId)}
        title="Delete Display Image"
        description="Remove this promotional image from the store display rotation? Click Save Settings afterward to sync the updated list to connected TVs."
        onCancel={() => setDeleteImageId(null)}
        onConfirm={handleConfirmDeleteDisplayImage}
      />
    </AppShell>
  );
}

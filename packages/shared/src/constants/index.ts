export const API_PREFIX = '/api/v1';

export const DEFAULT_TIMEZONE = 'Asia/Kolkata';
export const DEFAULT_CURRENCY_CODE = 'INR';
export const DEFAULT_LANGUAGE_MODE = 'EN_TA' as const;
export const DEFAULT_PAGE_DURATION_SECONDS = 180;
export const MIN_PAGE_DURATION_SECONDS = 3;
export const MAX_PAGE_DURATION_SECONDS = 1800;

export const DEFAULT_DISPLAY_IMAGE_DURATION_SECONDS = 120;
export const MIN_DISPLAY_IMAGE_DURATION_SECONDS = 5;
export const MAX_DISPLAY_IMAGE_DURATION_SECONDS = 3600;
export const DEFAULT_IMAGE_TRANSITION_MS = 600;
export const MIN_IMAGE_TRANSITION_MS = 150;
export const MAX_IMAGE_TRANSITION_MS = 3000;
export const MAX_DISPLAY_IMAGES = 12;

export const LANGUAGE_MODES = ['EN', 'TA', 'EN_TA'] as const;
export type LanguageMode = (typeof LANGUAGE_MODES)[number];

export const LANGUAGE_MODE_LABELS: Record<LanguageMode, string> = {
  EN_TA: 'Tamil + English (தமிழ் + English)',
  TA: 'Tamil Only (தமிழ் மட்டும்)',
  EN: 'English Only',
};

export const PRODUCT_UNITS = ['KG', 'G', 'L', 'ML', 'Piece', 'Pack', 'Box'] as const;
export type ProductUnit = (typeof PRODUCT_UNITS)[number];

export const USER_ROLES = ['SUPER_ADMIN', 'STORE_OWNER'] as const;
export type UserRole = (typeof USER_ROLES)[number];

export const STORE_STATUSES = ['ACTIVE', 'SUSPENDED', 'INACTIVE'] as const;
export type StoreStatus = (typeof STORE_STATUSES)[number];

export const USER_STATUSES = ['ACTIVE', 'DISABLED'] as const;
export type UserStatus = (typeof USER_STATUSES)[number];

export const DEVICE_STATUSES = ['PAIRED', 'ONLINE', 'OFFLINE', 'SYNCING', 'REVOKED'] as const;
export type DeviceStatus = (typeof DEVICE_STATUSES)[number];

export const DISPLAY_LAYOUT_TYPES = ['FULL_PRICE_LIST'] as const;
export type DisplayLayoutType = (typeof DISPLAY_LAYOUT_TYPES)[number];

export const PROMOTION_TYPES = ['OFFER', 'POSTER'] as const;
export type PromotionType = (typeof PROMOTION_TYPES)[number];

export const OFFER_KINDS = ['DAILY', 'BOGO', 'COMBO'] as const;
export type OfferKind = (typeof OFFER_KINDS)[number];

export const OFFER_STATUSES = ['ACTIVE', 'PAUSED'] as const;
export type OfferStatus = (typeof OFFER_STATUSES)[number];

export const OFFER_EFFECTIVE_STATUSES = ['ACTIVE', 'SCHEDULED', 'PAUSED', 'EXPIRED'] as const;
export type OfferEffectiveStatus = (typeof OFFER_EFFECTIVE_STATUSES)[number];

export const DEFAULT_OFFER_DISPLAY_DURATION_SECONDS = 600;
export const MIN_OFFER_DISPLAY_DURATION_SECONDS = 5;
export const MAX_OFFER_DISPLAY_DURATION_SECONDS = 3600;

export const DEFAULT_REPEAT_AFTER_SECONDS = 300;
export const MIN_REPEAT_AFTER_SECONDS = 5;
export const MAX_REPEAT_AFTER_SECONDS = 86400;

export interface OfferBackgroundPreset {
  id: string;
  label: string;
  hex: string;
}

export const OFFER_BACKGROUND_PRESETS: readonly OfferBackgroundPreset[] = [
  { id: 'green', label: 'Green', hex: '#065F46' },
  { id: 'blue', label: 'Blue', hex: '#1D4ED8' },
  { id: 'black', label: 'Black', hex: '#0F172A' },
  { id: 'yellow', label: 'Yellow', hex: '#FACC15' },
  { id: 'red', label: 'Red', hex: '#DC2626' },
  { id: 'white', label: 'White', hex: '#FFFFFF' },
  { id: 'purple', label: 'Purple', hex: '#7C3AED' },
  { id: 'orange', label: 'Orange', hex: '#F97316' },
] as const;

export interface OfferDisplayTheme {
  isCustom: boolean;
  normalizedHex: string | null;
  isLight: boolean;
  backgroundGradient: string;
  spotlightPrimary: string;
  spotlightSecondary: string;
  chromeBg: string;
  chromeBorder: string;
  textPrimary: string;
  textSecondary: string;
  textMuted: string;
  titleColor: string;
  headerBadgeBg: string;
  headerBadgeText: string;
  dealPillBg: string;
  dealPillText: string;
  priceCardBg: string;
  priceCardBorder: string;
  priceCardAccentBorder: string;
  priceAccentText: string;
  originalPriceText: string;
}

/**
 * Normalizes an optional #RGB or #RRGGBB hex color into uppercase #RRGGBB.
 * Returns null for empty values or invalid strings.
 */
export function normalizeOfferBackgroundColor(
  value: string | null | undefined,
): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  const six = /^#([0-9a-fA-F]{6})$/.exec(trimmed);
  if (six) return `#${six[1].toUpperCase()}`;
  const three = /^#([0-9a-fA-F]{3})$/.exec(trimmed);
  if (three) {
    const [r, g, b] = three[1].toUpperCase().split('');
    return `#${r}${r}${g}${g}${b}${b}`;
  }
  return null;
}

function parseHexRgb(hex: string): { r: number; g: number; b: number } {
  const clean = hex.replace('#', '');
  return {
    r: Number.parseInt(clean.slice(0, 2), 16),
    g: Number.parseInt(clean.slice(2, 4), 16),
    b: Number.parseInt(clean.slice(4, 6), 16),
  };
}

function toHexRgb(r: number, g: number, b: number): string {
  const clamp = (v: number) =>
    Math.max(0, Math.min(255, Math.round(v)))
      .toString(16)
      .padStart(2, '0')
      .toUpperCase();
  return `#${clamp(r)}${clamp(g)}${clamp(b)}`;
}

function mixHex(
  hex: string,
  target: { r: number; g: number; b: number },
  ratio: number,
): string {
  const src = parseHexRgb(hex);
  return toHexRgb(
    src.r + (target.r - src.r) * ratio,
    src.g + (target.g - src.g) * ratio,
    src.b + (target.b - src.b) * ratio,
  );
}

function relativeLuminance(hex: string): number {
  const { r, g, b } = parseHexRgb(hex);
  const channel = (v: number) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

/**
 * Resolves a supermarket offer display palette with automatic WCAG-aware text contrast
 * and subtle gradients. When backgroundColor is null/empty, returns the default SMARTPRICE theme.
 */
export function resolveOfferDisplayTheme(
  backgroundColor: string | null | undefined,
): OfferDisplayTheme {
  const normalized = normalizeOfferBackgroundColor(backgroundColor);
  if (!normalized) {
    return {
      isCustom: false,
      normalizedHex: null,
      isLight: false,
      backgroundGradient:
        'linear-gradient(135deg, #022C22 0%, #064E3B 50%, #052E16 100%)',
      spotlightPrimary: 'rgba(251, 191, 36, 0.16)',
      spotlightSecondary: 'rgba(52, 211, 153, 0.16)',
      chromeBg: 'rgba(0, 0, 0, 0.22)',
      chromeBorder: 'rgba(255, 255, 255, 0.15)',
      textPrimary: '#FFFFFF',
      textSecondary: '#D1FAE5',
      textMuted: '#A7F3D0',
      titleColor: '#FCD34D',
      headerBadgeBg: 'rgba(16, 185, 129, 0.30)',
      headerBadgeText: '#FCD34D',
      dealPillBg: '#E11D48',
      dealPillText: '#FFFFFF',
      priceCardBg: '#FFFFFF',
      priceCardBorder: 'rgba(15, 23, 42, 0.08)',
      priceCardAccentBorder: '#FBBF24',
      priceAccentText: '#FFFFFF',
      originalPriceText: 'rgba(255, 255, 255, 0.78)',
    };
  }

  const rgb = parseHexRgb(normalized);
  const isWarmBg = rgb.r > 175 && rgb.g < 130 && rgb.b < 110;
  const luminance = relativeLuminance(normalized);
  // Luminance > 0.22 ensures dark text (#0F172A) maintains stronger contrast than white
  // across White, Yellow, light custom tones, and bright Orange.
  const isLight = luminance > 0.22;
  const isVeryLight = luminance > 0.72;

  const topStop = isLight
    ? mixHex(normalized, { r: 255, g: 255, b: 255 }, isVeryLight ? 0.0 : 0.22)
    : mixHex(normalized, { r: 255, g: 255, b: 255 }, 0.12);
  const bottomStop = isLight
    ? mixHex(normalized, { r: 15, g: 23, b: 42 }, isVeryLight ? 0.08 : 0.12)
    : mixHex(normalized, { r: 2, g: 6, b: 23 }, 0.38);

  if (isLight) {
    return {
      isCustom: true,
      normalizedHex: normalized,
      isLight: true,
      backgroundGradient: `linear-gradient(135deg, ${topStop} 0%, ${normalized} 48%, ${bottomStop} 100%)`,
      spotlightPrimary: isVeryLight
        ? 'rgba(16, 185, 129, 0.10)'
        : 'rgba(255, 255, 255, 0.32)',
      spotlightSecondary: 'rgba(15, 23, 42, 0.07)',
      chromeBg: isVeryLight
        ? 'rgba(15, 23, 42, 0.05)'
        : 'rgba(255, 255, 255, 0.42)',
      chromeBorder: 'rgba(15, 23, 42, 0.14)',
      textPrimary: '#0F172A',
      textSecondary: '#1E293B',
      textMuted: '#334155',
      titleColor: isVeryLight ? '#065F46' : '#0F172A',
      headerBadgeBg: '#0F172A',
      headerBadgeText: '#FDE047',
      dealPillBg: isWarmBg ? '#0F172A' : '#DC2626',
      dealPillText: isWarmBg ? '#FDE047' : '#FFFFFF',
      priceCardBg: '#FFFFFF',
      priceCardBorder: 'rgba(15, 23, 42, 0.16)',
      priceCardAccentBorder: isVeryLight ? '#059669' : '#0F172A',
      priceAccentText: isVeryLight ? '#047857' : '#0F172A',
      originalPriceText: '#475569',
    };
  }

  return {
    isCustom: true,
    normalizedHex: normalized,
    isLight: false,
    backgroundGradient: `linear-gradient(135deg, ${topStop} 0%, ${normalized} 50%, ${bottomStop} 100%)`,
    spotlightPrimary: 'rgba(255, 255, 255, 0.14)',
    spotlightSecondary: 'rgba(250, 204, 21, 0.14)',
    chromeBg: 'rgba(0, 0, 0, 0.28)',
    chromeBorder: 'rgba(255, 255, 255, 0.18)',
    textPrimary: '#FFFFFF',
    textSecondary: 'rgba(255, 255, 255, 0.88)',
    textMuted: 'rgba(255, 255, 255, 0.78)',
    titleColor: '#FDE047',
    headerBadgeBg: 'rgba(0, 0, 0, 0.36)',
    headerBadgeText: '#FDE047',
    dealPillBg: isWarmBg ? '#0F172A' : '#E11D48',
    dealPillText: isWarmBg ? '#FDE047' : '#FFFFFF',
    priceCardBg: '#FFFFFF',
    priceCardBorder: 'rgba(15, 23, 42, 0.08)',
    priceCardAccentBorder: '#FBBF24',
    priceAccentText: '#FFFFFF',
    originalPriceText: 'rgba(255, 255, 255, 0.78)',
  };
}

/**
 * Store-scoped real-time WebSocket events (SRS Section 10.1).
 * Events serve as invalidation/notification signals; the API dataset remains authoritative.
 */
export const REALTIME_EVENTS = {
  PRODUCT_CREATED: 'product.created',
  PRODUCT_UPDATED: 'product.updated',
  PRODUCT_PRICE_UPDATED: 'product.price.updated',
  PRODUCT_DISABLED: 'product.disabled',
  DISPLAY_SETTINGS_UPDATED: 'display.settings.updated',
  OFFER_CREATED: 'offer.created',
  OFFER_UPDATED: 'offer.updated',
  OFFER_DELETED: 'offer.deleted',
  DEVICE_REVOKED: 'device.revoked',
} as const;

export type RealtimeEventType = (typeof REALTIME_EVENTS)[keyof typeof REALTIME_EVENTS];

export const DISPLAY_THEME_IDS = [
  'green',
  'emerald',
  'teal',
  'cyan',
  'sky',
  'blue',
  'navy',
  'indigo',
  'purple',
  'magenta',
  'pink',
  'rose',
  'red',
  'maroon',
  'orange',
  'amber',
  'brown',
  'black',
] as const;

export const DEFAULT_DISPLAY_THEME = 'green' as const;

export const DISPLAY_THEME_HEX_REGEX = /^#[0-9A-Fa-f]{6}$/;

export interface DisplayThemePaletteDefinition {
  id: (typeof DISPLAY_THEME_IDS)[number] | `#${string}`;
  label: string;
  swatchHex: string;
  pageBgGradient: string;
  borderHex: string;
  logoGradient: string;
  accentTextHex: string;
  accentDarkTextHex: string;
  softBgHex: string;
  softBorderHex: string;
  tableHeaderGradient: string;
  tableHeaderBorderHex: string;
  rowOddBgHex: string;
  primaryAccentHex: string;
  offerBadgeBgHex: string;
  offerBadgeTextHex: string;
  priceHighlightHex: string;
  buttonBgHex: string;
  buttonHoverBgHex: string;
  buttonBorderHex: string;
  buttonTextHex: string;
}

export const DISPLAY_THEMES: Record<
  (typeof DISPLAY_THEME_IDS)[number],
  DisplayThemePaletteDefinition & { id: (typeof DISPLAY_THEME_IDS)[number] }
> = {
  green: {
    id: 'green',
    label: 'Green',
    swatchHex: '#15803D',
    pageBgGradient: 'linear-gradient(135deg, #D1FAE5 0%, #F1F5F9 52%, #DCFCE7 100%)',
    borderHex: '#A7F3D0',
    logoGradient: 'linear-gradient(135deg, #059669 0%, #15803D 100%)',
    accentTextHex: '#047857',
    accentDarkTextHex: '#065F46',
    softBgHex: '#ECFDF5',
    softBorderHex: '#A7F3D0',
    tableHeaderGradient: 'linear-gradient(90deg, #059669 0%, #16A34A 50%, #059669 100%)',
    tableHeaderBorderHex: '#047857',
    rowOddBgHex: '#F2FBF6',
    primaryAccentHex: '#059669',
    offerBadgeBgHex: '#D1FAE5',
    offerBadgeTextHex: '#065F46',
    priceHighlightHex: '#047857',
    buttonBgHex: '#ECFDF5',
    buttonHoverBgHex: '#D1FAE5',
    buttonBorderHex: '#A7F3D0',
    buttonTextHex: '#065F46',
  },
  emerald: {
    id: 'emerald',
    label: 'Emerald',
    swatchHex: '#10B981',
    pageBgGradient: 'linear-gradient(135deg, #D1FAE5 0%, #F8FAFC 52%, #CCFBF1 100%)',
    borderHex: '#6EE7B7',
    logoGradient: 'linear-gradient(135deg, #059669 0%, #047857 100%)',
    accentTextHex: '#047857',
    accentDarkTextHex: '#064E3B',
    softBgHex: '#ECFDF5',
    softBorderHex: '#A7F3D0',
    tableHeaderGradient: 'linear-gradient(90deg, #047857 0%, #059669 50%, #047857 100%)',
    tableHeaderBorderHex: '#065F46',
    rowOddBgHex: '#F0FDF9',
    primaryAccentHex: '#10B981',
    offerBadgeBgHex: '#D1FAE5',
    offerBadgeTextHex: '#065F46',
    priceHighlightHex: '#047857',
    buttonBgHex: '#ECFDF5',
    buttonHoverBgHex: '#D1FAE5',
    buttonBorderHex: '#6EE7B7',
    buttonTextHex: '#065F46',
  },
  teal: {
    id: 'teal',
    label: 'Teal',
    swatchHex: '#0F766E',
    pageBgGradient: 'linear-gradient(135deg, #CCFBF1 0%, #F1F5F9 52%, #E0F2FE 100%)',
    borderHex: '#99F6E4',
    logoGradient: 'linear-gradient(135deg, #0D9488 0%, #115E59 100%)',
    accentTextHex: '#0F766E',
    accentDarkTextHex: '#134E4A',
    softBgHex: '#F0FDFA',
    softBorderHex: '#99F6E4',
    tableHeaderGradient: 'linear-gradient(90deg, #0D9488 0%, #0F766E 50%, #0D9488 100%)',
    tableHeaderBorderHex: '#115E59',
    rowOddBgHex: '#F3FEFC',
    primaryAccentHex: '#0D9488',
    offerBadgeBgHex: '#CCFBF1',
    offerBadgeTextHex: '#115E59',
    priceHighlightHex: '#0F766E',
    buttonBgHex: '#F0FDFA',
    buttonHoverBgHex: '#CCFBF1',
    buttonBorderHex: '#99F6E4',
    buttonTextHex: '#115E59',
  },
  cyan: {
    id: 'cyan',
    label: 'Cyan',
    swatchHex: '#0891B2',
    pageBgGradient: 'linear-gradient(135deg, #CFFAFE 0%, #F8FAFC 52%, #E0F2FE 100%)',
    borderHex: '#A5F3FC',
    logoGradient: 'linear-gradient(135deg, #0891B2 0%, #155E75 100%)',
    accentTextHex: '#0E7490',
    accentDarkTextHex: '#164E63',
    softBgHex: '#ECFEFF',
    softBorderHex: '#A5F3FC',
    tableHeaderGradient: 'linear-gradient(90deg, #0891B2 0%, #0E7490 50%, #0891B2 100%)',
    tableHeaderBorderHex: '#155E75',
    rowOddBgHex: '#F2FCFE',
    primaryAccentHex: '#0891B2',
    offerBadgeBgHex: '#CFFAFE',
    offerBadgeTextHex: '#155E75',
    priceHighlightHex: '#0E7490',
    buttonBgHex: '#ECFEFF',
    buttonHoverBgHex: '#CFFAFE',
    buttonBorderHex: '#A5F3FC',
    buttonTextHex: '#155E75',
  },
  sky: {
    id: 'sky',
    label: 'Sky Blue',
    swatchHex: '#0284C7',
    pageBgGradient: 'linear-gradient(135deg, #E0F2FE 0%, #F8FAFC 52%, #DBEAFE 100%)',
    borderHex: '#BAE6FD',
    logoGradient: 'linear-gradient(135deg, #0284C7 0%, #075985 100%)',
    accentTextHex: '#0369A1',
    accentDarkTextHex: '#0C4A6E',
    softBgHex: '#F0F9FF',
    softBorderHex: '#BAE6FD',
    tableHeaderGradient: 'linear-gradient(90deg, #0284C7 0%, #0369A1 50%, #0284C7 100%)',
    tableHeaderBorderHex: '#075985',
    rowOddBgHex: '#F5FAFF',
    primaryAccentHex: '#0284C7',
    offerBadgeBgHex: '#E0F2FE',
    offerBadgeTextHex: '#075985',
    priceHighlightHex: '#0369A1',
    buttonBgHex: '#F0F9FF',
    buttonHoverBgHex: '#E0F2FE',
    buttonBorderHex: '#BAE6FD',
    buttonTextHex: '#075985',
  },
  blue: {
    id: 'blue',
    label: 'Blue',
    swatchHex: '#1D4ED8',
    pageBgGradient: 'linear-gradient(135deg, #DBEAFE 0%, #F1F5F9 52%, #E0E7FF 100%)',
    borderHex: '#BFDBFE',
    logoGradient: 'linear-gradient(135deg, #2563EB 0%, #1E40AF 100%)',
    accentTextHex: '#1D4ED8',
    accentDarkTextHex: '#1E3A8A',
    softBgHex: '#EFF6FF',
    softBorderHex: '#BFDBFE',
    tableHeaderGradient: 'linear-gradient(90deg, #2563EB 0%, #1D4ED8 50%, #2563EB 100%)',
    tableHeaderBorderHex: '#1E40AF',
    rowOddBgHex: '#F4F8FF',
    primaryAccentHex: '#2563EB',
    offerBadgeBgHex: '#DBEAFE',
    offerBadgeTextHex: '#1E3A8A',
    priceHighlightHex: '#1D4ED8',
    buttonBgHex: '#EFF6FF',
    buttonHoverBgHex: '#DBEAFE',
    buttonBorderHex: '#BFDBFE',
    buttonTextHex: '#1E40AF',
  },
  navy: {
    id: 'navy',
    label: 'Navy',
    swatchHex: '#1E3A8A',
    pageBgGradient: 'linear-gradient(135deg, #DBEAFE 0%, #F1F5F9 52%, #E2E8F0 100%)',
    borderHex: '#93C5FD',
    logoGradient: 'linear-gradient(135deg, #1E3A8A 0%, #172554 100%)',
    accentTextHex: '#1E3A8A',
    accentDarkTextHex: '#172554',
    softBgHex: '#EFF6FF',
    softBorderHex: '#BFDBFE',
    tableHeaderGradient: 'linear-gradient(90deg, #1E3A8A 0%, #1E40AF 50%, #1E3A8A 100%)',
    tableHeaderBorderHex: '#172554',
    rowOddBgHex: '#F3F6FD',
    primaryAccentHex: '#1E3A8A',
    offerBadgeBgHex: '#DBEAFE',
    offerBadgeTextHex: '#172554',
    priceHighlightHex: '#1E3A8A',
    buttonBgHex: '#EFF6FF',
    buttonHoverBgHex: '#DBEAFE',
    buttonBorderHex: '#93C5FD',
    buttonTextHex: '#172554',
  },
  indigo: {
    id: 'indigo',
    label: 'Indigo',
    swatchHex: '#4338CA',
    pageBgGradient: 'linear-gradient(135deg, #E0E7FF 0%, #F8FAFC 52%, #EDE9FE 100%)',
    borderHex: '#C7D2FE',
    logoGradient: 'linear-gradient(135deg, #4F46E5 0%, #3730A3 100%)',
    accentTextHex: '#4338CA',
    accentDarkTextHex: '#312E81',
    softBgHex: '#EEF2FF',
    softBorderHex: '#C7D2FE',
    tableHeaderGradient: 'linear-gradient(90deg, #4F46E5 0%, #4338CA 50%, #4F46E5 100%)',
    tableHeaderBorderHex: '#3730A3',
    rowOddBgHex: '#F5F7FF',
    primaryAccentHex: '#4F46E5',
    offerBadgeBgHex: '#E0E7FF',
    offerBadgeTextHex: '#312E81',
    priceHighlightHex: '#4338CA',
    buttonBgHex: '#EEF2FF',
    buttonHoverBgHex: '#E0E7FF',
    buttonBorderHex: '#C7D2FE',
    buttonTextHex: '#3730A3',
  },
  purple: {
    id: 'purple',
    label: 'Purple',
    swatchHex: '#7E22CE',
    pageBgGradient: 'linear-gradient(135deg, #EDE9FE 0%, #F1F5F9 52%, #F3E8FF 100%)',
    borderHex: '#DDD6FE',
    logoGradient: 'linear-gradient(135deg, #7C3AED 0%, #6B21A8 100%)',
    accentTextHex: '#6D28D9',
    accentDarkTextHex: '#581C87',
    softBgHex: '#F5F3FF',
    softBorderHex: '#DDD6FE',
    tableHeaderGradient: 'linear-gradient(90deg, #7C3AED 0%, #6D28D9 50%, #7C3AED 100%)',
    tableHeaderBorderHex: '#5B21B6',
    rowOddBgHex: '#F8F5FF',
    primaryAccentHex: '#7C3AED',
    offerBadgeBgHex: '#EDE9FE',
    offerBadgeTextHex: '#5B21B6',
    priceHighlightHex: '#6D28D9',
    buttonBgHex: '#F5F3FF',
    buttonHoverBgHex: '#EDE9FE',
    buttonBorderHex: '#DDD6FE',
    buttonTextHex: '#5B21B6',
  },
  magenta: {
    id: 'magenta',
    label: 'Magenta',
    swatchHex: '#C026D3',
    pageBgGradient: 'linear-gradient(135deg, #FAE8FF 0%, #F8FAFC 52%, #FCE7F3 100%)',
    borderHex: '#F5D0FE',
    logoGradient: 'linear-gradient(135deg, #C026D3 0%, #86198F 100%)',
    accentTextHex: '#A21CAF',
    accentDarkTextHex: '#701A75',
    softBgHex: '#FDF4FF',
    softBorderHex: '#F5D0FE',
    tableHeaderGradient: 'linear-gradient(90deg, #C026D3 0%, #A21CAF 50%, #C026D3 100%)',
    tableHeaderBorderHex: '#86198F',
    rowOddBgHex: '#FEF7FF',
    primaryAccentHex: '#C026D3',
    offerBadgeBgHex: '#FAE8FF',
    offerBadgeTextHex: '#701A75',
    priceHighlightHex: '#A21CAF',
    buttonBgHex: '#FDF4FF',
    buttonHoverBgHex: '#FAE8FF',
    buttonBorderHex: '#F5D0FE',
    buttonTextHex: '#86198F',
  },
  pink: {
    id: 'pink',
    label: 'Pink',
    swatchHex: '#DB2777',
    pageBgGradient: 'linear-gradient(135deg, #FCE7F3 0%, #F8FAFC 52%, #FFE4E6 100%)',
    borderHex: '#FBCFE8',
    logoGradient: 'linear-gradient(135deg, #DB2777 0%, #9D174D 100%)',
    accentTextHex: '#BE185D',
    accentDarkTextHex: '#831843',
    softBgHex: '#FDF2F8',
    softBorderHex: '#FBCFE8',
    tableHeaderGradient: 'linear-gradient(90deg, #DB2777 0%, #BE185D 50%, #DB2777 100%)',
    tableHeaderBorderHex: '#9D174D',
    rowOddBgHex: '#FFF5FA',
    primaryAccentHex: '#DB2777',
    offerBadgeBgHex: '#FCE7F3',
    offerBadgeTextHex: '#9D174D',
    priceHighlightHex: '#BE185D',
    buttonBgHex: '#FDF2F8',
    buttonHoverBgHex: '#FCE7F3',
    buttonBorderHex: '#FBCFE8',
    buttonTextHex: '#9D174D',
  },
  rose: {
    id: 'rose',
    label: 'Rose',
    swatchHex: '#E11D48',
    pageBgGradient: 'linear-gradient(135deg, #FFE4E6 0%, #F8FAFC 52%, #FCE7F3 100%)',
    borderHex: '#FECDD3',
    logoGradient: 'linear-gradient(135deg, #E11D48 0%, #9F1239 100%)',
    accentTextHex: '#BE123C',
    accentDarkTextHex: '#881337',
    softBgHex: '#FFF1F2',
    softBorderHex: '#FECDD3',
    tableHeaderGradient: 'linear-gradient(90deg, #E11D48 0%, #BE123C 50%, #E11D48 100%)',
    tableHeaderBorderHex: '#9F1239',
    rowOddBgHex: '#FFF5F6',
    primaryAccentHex: '#E11D48',
    offerBadgeBgHex: '#FFE4E6',
    offerBadgeTextHex: '#881337',
    priceHighlightHex: '#BE123C',
    buttonBgHex: '#FFF1F2',
    buttonHoverBgHex: '#FFE4E6',
    buttonBorderHex: '#FECDD3',
    buttonTextHex: '#9F1239',
  },
  red: {
    id: 'red',
    label: 'Red',
    swatchHex: '#DC2626',
    pageBgGradient: 'linear-gradient(135deg, #FEE2E2 0%, #F8FAFC 52%, #FFE4E6 100%)',
    borderHex: '#FECACA',
    logoGradient: 'linear-gradient(135deg, #DC2626 0%, #991B1B 100%)',
    accentTextHex: '#B91C1C',
    accentDarkTextHex: '#7F1D1D',
    softBgHex: '#FEF2F2',
    softBorderHex: '#FECACA',
    tableHeaderGradient: 'linear-gradient(90deg, #DC2626 0%, #B91C1C 50%, #DC2626 100%)',
    tableHeaderBorderHex: '#991B1B',
    rowOddBgHex: '#FFF5F5',
    primaryAccentHex: '#DC2626',
    offerBadgeBgHex: '#FEE2E2',
    offerBadgeTextHex: '#991B1B',
    priceHighlightHex: '#B91C1C',
    buttonBgHex: '#FEF2F2',
    buttonHoverBgHex: '#FEE2E2',
    buttonBorderHex: '#FECACA',
    buttonTextHex: '#991B1B',
  },
  maroon: {
    id: 'maroon',
    label: 'Maroon',
    swatchHex: '#881337',
    pageBgGradient: 'linear-gradient(135deg, #FFE4E6 0%, #FAF5F6 52%, #FEE2E2 100%)',
    borderHex: '#FDA4AF',
    logoGradient: 'linear-gradient(135deg, #9F1239 0%, #4C0519 100%)',
    accentTextHex: '#881337',
    accentDarkTextHex: '#4C0519',
    softBgHex: '#FFF1F2',
    softBorderHex: '#FECDD3',
    tableHeaderGradient: 'linear-gradient(90deg, #881337 0%, #9F1239 50%, #881337 100%)',
    tableHeaderBorderHex: '#4C0519',
    rowOddBgHex: '#FFF5F6',
    primaryAccentHex: '#881337',
    offerBadgeBgHex: '#FFE4E6',
    offerBadgeTextHex: '#881337',
    priceHighlightHex: '#881337',
    buttonBgHex: '#FFF1F2',
    buttonHoverBgHex: '#FFE4E6',
    buttonBorderHex: '#FECDD3',
    buttonTextHex: '#4C0519',
  },
  orange: {
    id: 'orange',
    label: 'Orange',
    swatchHex: '#EA580C',
    pageBgGradient: 'linear-gradient(135deg, #FFEDD5 0%, #F8FAFC 52%, #FEF3C7 100%)',
    borderHex: '#FED7AA',
    logoGradient: 'linear-gradient(135deg, #EA580C 0%, #C2410C 100%)',
    accentTextHex: '#C2410C',
    accentDarkTextHex: '#9A3412',
    softBgHex: '#FFF7ED',
    softBorderHex: '#FED7AA',
    tableHeaderGradient: 'linear-gradient(90deg, #EA580C 0%, #D97706 50%, #EA580C 100%)',
    tableHeaderBorderHex: '#C2410C',
    rowOddBgHex: '#FFF9F2',
    primaryAccentHex: '#EA580C',
    offerBadgeBgHex: '#FFEDD5',
    offerBadgeTextHex: '#9A3412',
    priceHighlightHex: '#C2410C',
    buttonBgHex: '#FFF7ED',
    buttonHoverBgHex: '#FFEDD5',
    buttonBorderHex: '#FED7AA',
    buttonTextHex: '#9A3412',
  },
  amber: {
    id: 'amber',
    label: 'Gold',
    swatchHex: '#B45309',
    pageBgGradient: 'linear-gradient(135deg, #FEF3C7 0%, #FFFBEB 52%, #FDE68A 100%)',
    borderHex: '#FCD34D',
    logoGradient: 'linear-gradient(135deg, #D97706 0%, #92400E 100%)',
    accentTextHex: '#B45309',
    accentDarkTextHex: '#78350F',
    softBgHex: '#FFFBEB',
    softBorderHex: '#FDE68A',
    tableHeaderGradient: 'linear-gradient(90deg, #B45309 0%, #D97706 50%, #B45309 100%)',
    tableHeaderBorderHex: '#78350F',
    rowOddBgHex: '#FFFDF5',
    primaryAccentHex: '#B45309',
    offerBadgeBgHex: '#FEF3C7',
    offerBadgeTextHex: '#78350F',
    priceHighlightHex: '#B45309',
    buttonBgHex: '#FFFBEB',
    buttonHoverBgHex: '#FEF3C7',
    buttonBorderHex: '#FDE68A',
    buttonTextHex: '#78350F',
  },
  brown: {
    id: 'brown',
    label: 'Brown',
    swatchHex: '#78350F',
    pageBgGradient: 'linear-gradient(135deg, #FDE68A 0%, #FAF5F0 52%, #F5E6D3 100%)',
    borderHex: '#D6B89C',
    logoGradient: 'linear-gradient(135deg, #92400E 0%, #451A03 100%)',
    accentTextHex: '#78350F',
    accentDarkTextHex: '#451A03',
    softBgHex: '#FAF3EB',
    softBorderHex: '#D6B89C',
    tableHeaderGradient: 'linear-gradient(90deg, #78350F 0%, #92400E 50%, #78350F 100%)',
    tableHeaderBorderHex: '#451A03',
    rowOddBgHex: '#FCF7F1',
    primaryAccentHex: '#78350F',
    offerBadgeBgHex: '#FEF3C7',
    offerBadgeTextHex: '#78350F',
    priceHighlightHex: '#78350F',
    buttonBgHex: '#FAF3EB',
    buttonHoverBgHex: '#F3E5D5',
    buttonBorderHex: '#D6B89C',
    buttonTextHex: '#451A03',
  },
  black: {
    id: 'black',
    label: 'Black',
    swatchHex: '#0F172A',
    pageBgGradient: 'linear-gradient(135deg, #E2E8F0 0%, #F8FAFC 52%, #CBD5E1 100%)',
    borderHex: '#CBD5E1',
    logoGradient: 'linear-gradient(135deg, #1E293B 0%, #020617 100%)',
    accentTextHex: '#0F172A',
    accentDarkTextHex: '#020617',
    softBgHex: '#F1F5F9',
    softBorderHex: '#CBD5E1',
    tableHeaderGradient: 'linear-gradient(90deg, #0F172A 0%, #1E293B 50%, #0F172A 100%)',
    tableHeaderBorderHex: '#020617',
    rowOddBgHex: '#F4F7FA',
    primaryAccentHex: '#0F172A',
    offerBadgeBgHex: '#E2E8F0',
    offerBadgeTextHex: '#0F172A',
    priceHighlightHex: '#0F172A',
    buttonBgHex: '#F1F5F9',
    buttonHoverBgHex: '#E2E8F0',
    buttonBorderHex: '#CBD5E1',
    buttonTextHex: '#0F172A',
  },
};

const SLATE_DARK_RGB = { r: 15, g: 23, b: 42 };
const WHITE_RGB = { r: 255, g: 255, b: 255 };

function ensureDarkReadableHex(hex: string, maxLuminance: number): string {
  let current = hex.toUpperCase();
  for (let i = 0; i < 8 && relativeLuminance(current) > maxLuminance; i++) {
    current = mixHex(current, SLATE_DARK_RGB, 0.22);
  }
  return current;
}

export function normalizeDisplayThemeValue(value?: string | null): string {
  if (!value || typeof value !== 'string') return DEFAULT_DISPLAY_THEME;
  const trimmed = value.trim();
  const lower = trimmed.toLowerCase();
  if (Object.prototype.hasOwnProperty.call(DISPLAY_THEMES, lower)) {
    return lower;
  }
  if (DISPLAY_THEME_HEX_REGEX.test(trimmed)) {
    return trimmed.toUpperCase();
  }
  return DEFAULT_DISPLAY_THEME;
}

export function isValidDisplayThemeValue(
  value: unknown,
): value is `#${string}` | (typeof DISPLAY_THEME_IDS)[number] {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  return (
    Object.prototype.hasOwnProperty.call(DISPLAY_THEMES, trimmed.toLowerCase()) ||
    DISPLAY_THEME_HEX_REGEX.test(trimmed)
  );
}

export function buildCustomDisplayThemePalette(rawHex: string): DisplayThemePaletteDefinition {
  const normalizedHex = rawHex.trim().toUpperCase() as `#${string}`;
  // Ensure white text on gradients/headers and dark text on white surfaces remain high-contrast
  const headerStart = ensureDarkReadableHex(normalizedHex, 0.24);
  const headerMid = ensureDarkReadableHex(mixHex(headerStart, SLATE_DARK_RGB, 0.14), 0.2);
  const textAccent = ensureDarkReadableHex(normalizedHex, 0.16);
  const textDark = ensureDarkReadableHex(textAccent, 0.09);

  const tintStrong = mixHex(normalizedHex, WHITE_RGB, 0.84);
  const tintMid = mixHex(normalizedHex, WHITE_RGB, 0.88);
  const borderSoft = mixHex(normalizedHex, WHITE_RGB, 0.68);
  const softBg = mixHex(normalizedHex, WHITE_RGB, 0.93);
  const rowOdd = mixHex(normalizedHex, WHITE_RGB, 0.95);

  return {
    id: normalizedHex,
    label: `Custom (${normalizedHex})`,
    swatchHex: normalizedHex,
    pageBgGradient: `linear-gradient(135deg, ${tintStrong} 0%, #F8FAFC 52%, ${tintMid} 100%)`,
    borderHex: borderSoft,
    logoGradient: `linear-gradient(135deg, ${headerStart} 0%, ${headerMid} 100%)`,
    accentTextHex: textAccent,
    accentDarkTextHex: textDark,
    softBgHex: softBg,
    softBorderHex: borderSoft,
    tableHeaderGradient: `linear-gradient(90deg, ${headerStart} 0%, ${headerMid} 50%, ${headerStart} 100%)`,
    tableHeaderBorderHex: textDark,
    rowOddBgHex: rowOdd,
    primaryAccentHex: headerStart,
    offerBadgeBgHex: tintStrong,
    offerBadgeTextHex: textDark,
    priceHighlightHex: textAccent,
    buttonBgHex: softBg,
    buttonHoverBgHex: tintStrong,
    buttonBorderHex: borderSoft,
    buttonTextHex: textDark,
  };
}

export function resolveDisplayThemePalette(themeId?: string | null) {
  if (themeId && typeof themeId === 'string') {
    const trimmed = themeId.trim();
    const lower = trimmed.toLowerCase();
    if (Object.prototype.hasOwnProperty.call(DISPLAY_THEMES, lower)) {
      return DISPLAY_THEMES[lower as (typeof DISPLAY_THEME_IDS)[number]];
    }
    if (DISPLAY_THEME_HEX_REGEX.test(trimmed)) {
      return buildCustomDisplayThemePalette(trimmed);
    }
  }
  return DISPLAY_THEMES[DEFAULT_DISPLAY_THEME];
}

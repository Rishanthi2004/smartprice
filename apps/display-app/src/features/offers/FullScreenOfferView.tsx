import { useEffect, useState } from 'react';
import {
  resolveOfferDisplayTheme,
  type BogoOfferConfig,
  type ComboOfferConfig,
  type DisplayOfferItem,
} from '@smartprice/shared';

interface FullScreenOfferViewProps {
  offer: DisplayOfferItem;
  storeName: string;
  storeLogoUrl: string | null;
  deviceCode: string;
  isOnline: boolean;
  isSyncing: boolean;
  lastSyncAt: string | null;
  offerPositionLabel?: string;
  initialViewport?: { width: number; height: number };
}

function formatInr(amount: number): string {
  const hasPaise = Math.abs(amount - Math.round(amount)) >= 0.005;
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: hasPaise ? 2 : 0,
    maximumFractionDigits: 2,
  }).format(amount);
}

function formatSavingsInr(amount: number): string {
  const rounded = Math.round(amount * 100) / 100;
  const hasPaise = Math.abs(rounded - Math.round(rounded)) >= 0.005;
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: hasPaise ? 2 : 0,
    maximumFractionDigits: 2,
  }).format(rounded);
}

function formatIst(iso: string | null): string {
  if (!iso) return 'Not synced yet';
  try {
    return new Intl.DateTimeFormat('en-IN', {
      dateStyle: 'medium',
      timeStyle: 'short',
      timeZone: 'Asia/Kolkata',
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

function containsTamil(text: string | null | undefined): boolean {
  return Boolean(text && /[\u0B80-\u0BFF]/.test(text));
}

export function FullScreenOfferView({
  offer,
  storeName,
  storeLogoUrl,
  deviceCode,
  isOnline,
  isSyncing,
  lastSyncAt,
  offerPositionLabel,
  initialViewport,
}: FullScreenOfferViewProps) {
  const [imageFailed, setImageFailed] = useState(false);
  const [logoFailed, setLogoFailed] = useState(false);
  const [viewport, setViewport] = useState(() =>
    initialViewport ??
    (typeof window !== 'undefined'
      ? { width: window.innerWidth, height: window.innerHeight }
      : { width: 1920, height: 1080 }),
  );

  useEffect(() => {
    setImageFailed(false);
  }, [offer.id, offer.image_url]);

  useEffect(() => {
    setLogoFailed(false);
  }, [storeLogoUrl]);

  useEffect(() => {
    const onResize = () => {
      setViewport({ width: window.innerWidth, height: window.innerHeight });
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const scale = Math.min(
    Math.max(Math.min(viewport.width / 1920, viewport.height / 1080), 0.56),
    2.25,
  );
  const isPoster = offer.promotion_type === 'POSTER';
  const offerKind = isPoster ? 'DAILY' : (offer.offer_kind ?? 'DAILY');
  const bogoConfig =
    offerKind === 'BOGO' &&
    offer.offer_config &&
    'main_product_id' in offer.offer_config
      ? (offer.offer_config as BogoOfferConfig)
      : null;
  const comboConfig =
    offerKind === 'COMBO' &&
    offer.offer_config &&
    'items' in offer.offer_config
      ? (offer.offer_config as ComboOfferConfig)
      : null;

  const hasImage = Boolean(offer.image_url?.trim() && !imageFailed);
  const hasLeftShowcase = hasImage || Boolean(bogoConfig);
  const originalPrice = offer.original_price ?? 0;
  const offerPrice = offer.offer_price ?? 0;
  const savingsAmount = Math.max(0, originalPrice - offerPrice);

  const syncBadge = isSyncing
    ? { label: 'SYNCING', classes: 'border-amber-300 bg-amber-50 text-amber-800', dot: 'bg-amber-500' }
    : isOnline
      ? { label: 'ONLINE', classes: 'border-emerald-300 bg-emerald-50 text-emerald-800', dot: 'bg-emerald-600' }
      : { label: 'OFFLINE • CACHED', classes: 'border-amber-300 bg-amber-50 text-amber-900', dot: 'bg-amber-600' };

  if (isPoster && offer.image_url) {
    return (
      <section
        data-fullscreen-offer="true"
        data-fullscreen-poster="true"
        data-offer-id={offer.id}
        className="animate-offer-enter relative h-full w-full overflow-hidden bg-slate-950 select-none"
      >
        <img
          src={offer.image_url}
          alt=""
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 block h-full w-full scale-110 object-cover object-center blur-2xl brightness-75"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-slate-950/20"
        />
        <img
          src={offer.image_url}
          alt={offer.title}
          onError={() => setImageFailed(true)}
          className="absolute inset-0 z-10 block h-full w-full object-contain object-center"
        />

        {/* Minimal corner overlay pills so the poster occupies 100% of the TV screen */}
        <div
          style={{ padding: `${Math.round(18 * scale)}px` }}
          className="pointer-events-none absolute inset-x-0 bottom-0 z-20 flex items-center justify-between gap-4"
        >
          <span
            style={{
              fontSize: `${Math.round(13 * scale)}px`,
              paddingLeft: `${Math.round(14 * scale)}px`,
              paddingRight: `${Math.round(14 * scale)}px`,
              paddingTop: `${Math.round(6 * scale)}px`,
              paddingBottom: `${Math.round(6 * scale)}px`,
            }}
            className="rounded-full border border-white/25 bg-slate-950/65 font-semibold text-white backdrop-blur-sm"
          >
            {storeName}
            {offerPositionLabel ? ` • ${offerPositionLabel}` : ''}
          </span>
          <span
            style={{
              fontSize: `${Math.round(12 * scale)}px`,
              paddingLeft: `${Math.round(12 * scale)}px`,
              paddingRight: `${Math.round(12 * scale)}px`,
              paddingTop: `${Math.round(5 * scale)}px`,
              paddingBottom: `${Math.round(5 * scale)}px`,
            }}
            className={`inline-flex items-center gap-2 rounded-full border font-bold shadow-xs ${syncBadge.classes}`}
          >
            <span className={`h-2 w-2 rounded-full ${syncBadge.dot}`} />
            <span>{syncBadge.label}</span>
          </span>
        </div>
      </section>
    );
  }

  // Adaptive display sizing so short/long English & Tamil text and 4-to-9 digit INR prices fill the canvas cleanly without clipping
  const offerTitleText = offer.title.trim();
  const titleBasePx =
    offerTitleText.length > 42
      ? 54
      : offerTitleText.length > 28
        ? 68
        : offerTitleText.length > 18
          ? 82
          : 96;
  const offerTitlePx = Math.round(
    titleBasePx * scale * (hasLeftShowcase ? 1 : 1.08),
  );

  const productText = (offer.product_name || offer.title).trim();
  const productBasePx =
    productText.length > 48
      ? 38
      : productText.length > 30
        ? 48
        : productText.length > 18
          ? 56
          : 68;
  const productNamePx = Math.round(
    productBasePx * scale * (hasLeftShowcase ? 1 : 1.06),
  );

  const formattedOfferPrice = formatInr(offerPrice);
  const formattedOriginalPrice = formatInr(originalPrice);
  const formattedSavings = formatSavingsInr(savingsAmount);

  const priceBasePx =
    formattedOfferPrice.length >= 10
      ? 108
      : formattedOfferPrice.length >= 8
        ? 140
        : formattedOfferPrice.length >= 6
          ? 176
          : 224;
  const offerPricePx = Math.round(
    priceBasePx * scale * (hasLeftShowcase ? 1 : 1.1) * (comboConfig ? 0.88 : 1),
  );
  const originalPricePx = Math.round(
    (formattedOriginalPrice.length >= 10 ? 38 : 52) * scale,
  );

  const primaryBadgeText = bogoConfig
    ? `BUY ${bogoConfig.buy_quantity} GET ${bogoConfig.free_quantity} FREE`
    : comboConfig
      ? `COMBO • ${comboConfig.items.length} ITEMS`
      : offer.discount_percentage !== null
        ? `${offer.discount_percentage}% OFF`
        : savingsAmount > 0
          ? `SAVE ${formattedSavings}`
          : 'SPECIAL OFFER';

  const secondaryBadgeText =
    offer.discount_percentage !== null && savingsAmount > 0
      ? `SAVE ${formattedSavings}`
      : null;

  const headerModeBadgeText = bogoConfig
    ? `BUY ${bogoConfig.buy_quantity} GET ${bogoConfig.free_quantity} FREE • சிறப்பு சலுகை`
    : comboConfig
      ? 'COMBO OFFER • காம்போ சலுகை'
      : 'SPECIAL OFFER • சிறப்பு சலுகை';

  const theme = resolveOfferDisplayTheme(offer.background_color);

  return (
    <section
      data-fullscreen-offer="true"
      data-offer-id={offer.id}
      data-offer-kind={offerKind}
      data-offer-bg-color={theme.normalizedHex ?? 'default'}
      data-offer-contrast={theme.isLight ? 'dark-text' : 'light-text'}
      style={{
        paddingLeft: `${Math.round(20 * scale)}px`,
        paddingRight: `${Math.round(20 * scale)}px`,
        paddingTop: `${Math.round(12 * scale)}px`,
        paddingBottom: `${Math.round(12 * scale)}px`,
        gap: `${Math.round(12 * scale)}px`,
        backgroundImage: theme.backgroundGradient,
        color: theme.textPrimary,
      }}
      className="animate-offer-enter relative flex h-full w-full flex-col justify-between overflow-hidden select-none"
    >
      {/* Decorative Supermarket Spotlight Shapes */}
      <div
        aria-hidden="true"
        style={{ backgroundColor: theme.spotlightPrimary }}
        className="pointer-events-none absolute -top-24 -right-24 h-[52%] w-[46%] rounded-full blur-3xl"
      />
      <div
        aria-hidden="true"
        style={{ backgroundColor: theme.spotlightSecondary }}
        className="pointer-events-none absolute -bottom-24 -left-24 h-[50%] w-[42%] rounded-full blur-3xl"
      />

      {/* Compact Store Branding Header */}
      <header
        style={{
          paddingLeft: `${Math.round(18 * scale)}px`,
          paddingRight: `${Math.round(18 * scale)}px`,
          paddingTop: `${Math.round(8 * scale)}px`,
          paddingBottom: `${Math.round(8 * scale)}px`,
          backgroundColor: theme.chromeBg,
          borderColor: theme.chromeBorder,
        }}
        className="relative z-10 flex shrink-0 items-center justify-between gap-4 rounded-xl border backdrop-blur-sm"
      >
        <div className="flex min-w-0 items-center gap-3">
          {storeLogoUrl && !logoFailed ? (
            <div
              style={{
                width: `${Math.round(38 * scale)}px`,
                height: `${Math.round(38 * scale)}px`,
              }}
              className="flex shrink-0 items-center justify-center overflow-hidden rounded-lg bg-white p-0.5 shadow-xs"
            >
              <img
                src={storeLogoUrl}
                alt={storeName}
                onError={() => setLogoFailed(true)}
                className="h-full w-full object-contain"
              />
            </div>
          ) : (
            <div
              style={{
                width: `${Math.round(38 * scale)}px`,
                height: `${Math.round(38 * scale)}px`,
                fontSize: `${Math.round(20 * scale)}px`,
              }}
              className="flex shrink-0 items-center justify-center rounded-lg bg-amber-400 font-black text-slate-950"
            >
              ₹
            </div>
          )}
          <p
            style={{
              fontSize: `${Math.round(18 * scale)}px`,
              color: theme.textPrimary,
            }}
            className="truncate font-extrabold uppercase tracking-wider"
          >
            {storeName}
          </p>
        </div>

        <div className="flex shrink-0 items-center gap-2.5">
          {offerPositionLabel && (
            <span
              style={{
                fontSize: `${Math.round(13 * scale)}px`,
                paddingLeft: `${Math.round(12 * scale)}px`,
                paddingRight: `${Math.round(12 * scale)}px`,
                paddingTop: `${Math.round(4 * scale)}px`,
                paddingBottom: `${Math.round(4 * scale)}px`,
                backgroundColor: theme.chromeBg,
                borderColor: theme.chromeBorder,
                color: theme.textPrimary,
              }}
              className="rounded-full border font-bold"
            >
              {offerPositionLabel}
            </span>
          )}
          <span
            style={{
              fontSize: `${Math.round(13 * scale)}px`,
              paddingLeft: `${Math.round(14 * scale)}px`,
              paddingRight: `${Math.round(14 * scale)}px`,
              paddingTop: `${Math.round(4 * scale)}px`,
              paddingBottom: `${Math.round(4 * scale)}px`,
              backgroundColor: theme.headerBadgeBg,
              color: theme.headerBadgeText,
            }}
            className="rounded-full font-extrabold uppercase tracking-widest"
          >
            {headerModeBadgeText}
          </span>
        </div>
      </header>

      {/* Main Supermarket Promotional Stage */}
      <div
        style={{ gap: `${Math.round(26 * scale)}px` }}
        className={`relative z-10 flex min-h-0 flex-1 overflow-hidden ${
          hasLeftShowcase
            ? 'flex-row items-stretch'
            : 'flex-col items-center justify-center'
        }`}
      >
        {/* Left Hero Showcase (~45% width): Custom image, BOGO split showcase, or Combo grid */}
        {hasLeftShowcase && (
          <div
            data-offer-image-panel="true"
            className="animate-offer-image relative min-h-0 w-[45%] shrink-0 self-stretch overflow-hidden rounded-2xl border border-white/15 bg-slate-950 shadow-2xl"
          >
            {bogoConfig && bogoConfig.free_product_id !== bogoConfig.main_product_id ? (
              <div
                style={{ padding: `${Math.round(18 * scale)}px`, gap: `${Math.round(14 * scale)}px` }}
                className="flex h-full w-full flex-col justify-between bg-gradient-to-br from-slate-950 via-slate-900 to-emerald-950"
              >
                {/* Main BUY item */}
                <div className="relative flex min-h-0 flex-1 items-center gap-4 overflow-hidden rounded-2xl border border-white/15 bg-white/10 p-3 backdrop-blur-xs">
                  <div className="flex h-full w-[46%] shrink-0 items-center justify-center overflow-hidden rounded-xl bg-white/95 p-2">
                    {bogoConfig.main_product_image_url ? (
                      <img
                        src={bogoConfig.main_product_image_url}
                        alt={bogoConfig.main_product_name}
                        className="h-full w-full object-contain"
                      />
                    ) : (
                      <span
                        style={{ fontSize: `${Math.round(36 * scale)}px` }}
                        className="font-black text-emerald-700"
                      >
                        BUY {bogoConfig.buy_quantity}
                      </span>
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <span
                      style={{ fontSize: `${Math.round(15 * scale)}px` }}
                      className="inline-block rounded-lg bg-emerald-400 px-2.5 py-0.5 font-black uppercase text-slate-950"
                    >
                      BUY {bogoConfig.buy_quantity}
                    </span>
                    <p
                      lang={containsTamil(bogoConfig.main_product_name) ? 'ta' : 'en'}
                      style={{ fontSize: `${Math.round(26 * scale)}px` }}
                      className="mt-1.5 line-clamp-2 font-extrabold leading-tight text-white"
                    >
                      {bogoConfig.main_product_name}
                    </p>
                    <p
                      style={{ fontSize: `${Math.round(20 * scale)}px` }}
                      className="mt-1 font-bold text-emerald-300"
                    >
                      {formatInr(bogoConfig.main_product_price)} each
                    </p>
                  </div>
                </div>

                {/* Free Bonus item */}
                <div className="relative flex min-h-0 flex-1 items-center gap-4 overflow-hidden rounded-2xl border-2 border-amber-400/70 bg-amber-400/15 p-3 backdrop-blur-xs">
                  <div className="flex h-full w-[46%] shrink-0 items-center justify-center overflow-hidden rounded-xl bg-white/95 p-2">
                    {bogoConfig.free_product_image_url ? (
                      <img
                        src={bogoConfig.free_product_image_url}
                        alt={bogoConfig.free_product_name}
                        className="h-full w-full object-contain"
                      />
                    ) : (
                      <span
                        style={{ fontSize: `${Math.round(34 * scale)}px` }}
                        className="font-black text-amber-600"
                      >
                        FREE {bogoConfig.free_quantity}
                      </span>
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <span
                      style={{ fontSize: `${Math.round(15 * scale)}px` }}
                      className="inline-block rounded-lg bg-amber-400 px-2.5 py-0.5 font-black uppercase text-slate-950"
                    >
                      GET {bogoConfig.free_quantity} FREE
                    </span>
                    <p
                      lang={containsTamil(bogoConfig.free_product_name) ? 'ta' : 'en'}
                      style={{ fontSize: `${Math.round(26 * scale)}px` }}
                      className="mt-1.5 line-clamp-2 font-extrabold leading-tight text-white"
                    >
                      {bogoConfig.free_product_name}
                    </p>
                    <p
                      style={{ fontSize: `${Math.round(20 * scale)}px` }}
                      className="mt-1 font-bold text-amber-300"
                    >
                      Worth {formatInr(bogoConfig.free_product_price * bogoConfig.free_quantity)} FREE
                    </p>
                  </div>
                </div>
              </div>
            ) : hasImage && offer.image_url ? (
              <>
                <img
                  src={offer.image_url}
                  alt=""
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 block h-full w-full scale-110 object-cover object-center blur-2xl brightness-75 opacity-85"
                />
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 bg-gradient-to-t from-slate-950/35 via-transparent to-slate-950/20"
                />
                <img
                  src={offer.image_url}
                  alt={productText}
                  onError={() => setImageFailed(true)}
                  style={{ padding: `${Math.round(12 * scale)}px` }}
                  className="absolute inset-0 z-10 block h-full w-full object-contain object-center drop-shadow-2xl"
                />

                {/* High-Impact Corner Discount / Savings Badge */}
                <div
                  style={{
                    top: `${Math.round(18 * scale)}px`,
                    left: `${Math.round(18 * scale)}px`,
                  }}
                  className="pointer-events-none absolute z-20"
                >
                  <span
                    style={{
                      fontSize: `${Math.round(26 * scale)}px`,
                      paddingLeft: `${Math.round(20 * scale)}px`,
                      paddingRight: `${Math.round(20 * scale)}px`,
                      paddingTop: `${Math.round(9 * scale)}px`,
                      paddingBottom: `${Math.round(9 * scale)}px`,
                    }}
                    className="inline-block rounded-xl bg-gradient-to-r from-amber-400 via-yellow-300 to-amber-400 font-black tracking-wide text-slate-950 shadow-xl"
                  >
                    {primaryBadgeText}
                  </span>
                </div>
              </>
            ) : bogoConfig ? (
              <div className="flex h-full w-full flex-col items-center justify-center gap-4 bg-gradient-to-br from-slate-950 to-emerald-950 p-6 text-center">
                <span
                  style={{ fontSize: `${Math.round(48 * scale)}px` }}
                  className="rounded-2xl bg-amber-400 px-6 py-3 font-black uppercase text-slate-950 shadow-xl"
                >
                  BUY {bogoConfig.buy_quantity} GET {bogoConfig.free_quantity} FREE
                </span>
                <p
                  style={{ fontSize: `${Math.round(26 * scale)}px` }}
                  className="font-bold text-white"
                >
                  {bogoConfig.main_product_name}
                </p>
              </div>
            ) : null}
          </div>
        )}

        {/* Right Promotional Typography & Direct Giant Price Stage (No White Box Card) */}
        <div
          style={{
            paddingTop: `${Math.round(14 * scale)}px`,
            paddingBottom: `${Math.round(14 * scale)}px`,
            paddingRight: hasLeftShowcase ? `${Math.round(18 * scale)}px` : `${Math.round(32 * scale)}px`,
            paddingLeft: hasLeftShowcase ? `${Math.round(8 * scale)}px` : `${Math.round(32 * scale)}px`,
            gap: `${Math.round(24 * scale)}px`,
          }}
          className={`flex min-h-0 min-w-0 flex-1 flex-col justify-center ${
            hasLeftShowcase ? 'text-left' : 'max-w-6xl items-center text-center'
          }`}
        >
          {/* Top Typography Stack: Huge Offer Title + Large Product Name + Bundle / Description */}
          <div className="animate-offer-title min-w-0 space-y-3">
            <div
              className={`flex flex-wrap items-center gap-3 ${
                hasLeftShowcase ? '' : 'justify-center'
              }`}
            >
              <span
                style={{
                  fontSize: `${Math.round(18 * scale)}px`,
                  paddingLeft: `${Math.round(16 * scale)}px`,
                  paddingRight: `${Math.round(16 * scale)}px`,
                  paddingTop: `${Math.round(5 * scale)}px`,
                  paddingBottom: `${Math.round(5 * scale)}px`,
                  backgroundColor: theme.dealPillBg,
                  color: theme.dealPillText,
                }}
                className="inline-flex items-center rounded-full font-black uppercase tracking-widest shadow-md"
              >
                {bogoConfig
                  ? `BUY ${bogoConfig.buy_quantity} GET ${bogoConfig.free_quantity} FREE`
                  : comboConfig
                    ? `COMBO BUNDLE • ${comboConfig.items.length} PRODUCTS`
                    : 'LIMITED TIME SUPER DEAL'}
              </span>
              {(!hasLeftShowcase || secondaryBadgeText) && (
                <span
                  style={{
                    fontSize: `${Math.round(20 * scale)}px`,
                    paddingLeft: `${Math.round(18 * scale)}px`,
                    paddingRight: `${Math.round(18 * scale)}px`,
                    paddingTop: `${Math.round(5 * scale)}px`,
                    paddingBottom: `${Math.round(5 * scale)}px`,
                  }}
                  className="inline-flex items-center rounded-full bg-amber-400 font-black text-slate-950 shadow-md"
                >
                  {hasLeftShowcase ? secondaryBadgeText : primaryBadgeText}
                </span>
              )}
            </div>

            <h2
              lang={containsTamil(offerTitleText) ? 'ta' : 'en'}
              style={{
                fontSize: `${offerTitlePx}px`,
                lineHeight: containsTamil(offerTitleText) ? 1.15 : 1.02,
                color: theme.titleColor,
                textShadow: theme.isLight
                  ? 'none'
                  : '0 4px 18px rgba(0, 0, 0, 0.28)',
              }}
              className="font-black uppercase tracking-tight"
            >
              {offerTitleText}
            </h2>

            {bogoConfig ? (
              <div className="space-y-1.5">
                <p
                  lang={containsTamil(bogoConfig.main_product_name) ? 'ta' : 'en'}
                  style={{
                    fontSize: `${Math.round(productNamePx * 0.85)}px`,
                    lineHeight: 1.2,
                    color: theme.textPrimary,
                  }}
                  className="font-extrabold tracking-tight"
                >
                  Buy {bogoConfig.buy_quantity} × {bogoConfig.main_product_name}
                </p>
                <p
                  lang={containsTamil(bogoConfig.free_product_name) ? 'ta' : 'en'}
                  style={{
                    fontSize: `${Math.round(productNamePx * 0.78)}px`,
                    lineHeight: 1.2,
                    color: theme.titleColor,
                  }}
                  className="font-extrabold tracking-tight"
                >
                  + Get {bogoConfig.free_quantity} × {bogoConfig.free_product_name} FREE
                </p>
              </div>
            ) : comboConfig ? (
              <div
                style={{ gap: `${Math.round(8 * scale)}px` }}
                className="flex flex-wrap"
              >
                {comboConfig.items.map((ci) => (
                  <span
                    key={ci.product_id}
                    lang={containsTamil(ci.product_name) ? 'ta' : 'en'}
                    style={{
                      fontSize: `${Math.round(20 * scale)}px`,
                      paddingLeft: `${Math.round(14 * scale)}px`,
                      paddingRight: `${Math.round(14 * scale)}px`,
                      paddingTop: `${Math.round(5 * scale)}px`,
                      paddingBottom: `${Math.round(5 * scale)}px`,
                      backgroundColor: theme.chromeBg,
                      borderColor: theme.chromeBorder,
                      color: theme.textPrimary,
                    }}
                    className="inline-flex items-center gap-1.5 rounded-xl border font-bold"
                  >
                    <span>{ci.product_name}</span>
                    <span style={{ color: theme.titleColor }}>×{ci.quantity}</span>
                  </span>
                ))}
              </div>
            ) : (
              offer.product_name && (
                <p
                  lang={containsTamil(offer.product_name) ? 'ta' : 'en'}
                  style={{
                    fontSize: `${productNamePx}px`,
                    lineHeight: containsTamil(offer.product_name) ? 1.24 : 1.1,
                    color: theme.textPrimary,
                  }}
                  className="font-extrabold tracking-tight"
                >
                  {offer.product_name}
                </p>
              )
            )}

            {offer.description && (
              <p
                lang={containsTamil(offer.description) ? 'ta' : 'en'}
                style={{
                  fontSize: `${Math.round(26 * scale)}px`,
                  lineHeight: 1.3,
                  color: theme.textSecondary,
                }}
                className="font-medium"
              >
                {offer.description}
              </p>
            )}
          </div>

          {/* Subtle Visual Separator */}
          <div
            aria-hidden="true"
            style={{
              height: `${Math.max(3, Math.round(4 * scale))}px`,
              width: `${Math.round(120 * scale)}px`,
              backgroundColor: theme.titleColor,
              opacity: 0.45,
            }}
            className={`rounded-full ${hasLeftShowcase ? '' : 'mx-auto'}`}
          />

          {/* Giant Direct-on-Canvas Price Hero (No White Box) */}
          <div
            data-offer-price-box="true"
            style={{ gap: `${Math.round(32 * scale)}px` }}
            className={`animate-offer-price flex w-full flex-wrap items-end ${
              hasLeftShowcase ? 'justify-between' : 'justify-center'
            }`}
          >
            <div className="min-w-0">
              <p
                style={{
                  fontSize: `${Math.round(20 * scale)}px`,
                  color: theme.textSecondary,
                }}
                className="font-extrabold uppercase tracking-widest"
              >
                {bogoConfig
                  ? `PAY ONLY FOR ${bogoConfig.buy_quantity} • சலுகை விலை`
                  : comboConfig
                    ? 'SPECIAL COMBO PRICE • காம்போ விலை'
                    : "TODAY'S OFFER PRICE • சலுகை விலை"}
              </p>
              <p
                style={{
                  fontSize: `${offerPricePx}px`,
                  lineHeight: 0.94,
                  color: theme.priceAccentText,
                  textShadow: theme.isLight
                    ? 'none'
                    : '0 8px 28px rgba(0, 0, 0, 0.35)',
                }}
                className="mt-1 whitespace-nowrap font-black tabular-nums tracking-tight"
              >
                {formattedOfferPrice}
              </p>
            </div>

            <div
              className={`flex flex-col pb-2 ${
                hasLeftShowcase ? 'items-end text-right' : 'items-center text-center'
              }`}
              style={{ gap: `${Math.round(12 * scale)}px` }}
            >
              {originalPrice > 0 && (
                <div>
                  <p
                    style={{
                      fontSize: `${Math.round(16 * scale)}px`,
                      color: theme.textMuted,
                    }}
                    className="font-bold uppercase tracking-wider"
                  >
                    {comboConfig
                      ? 'Combined Value'
                      : bogoConfig
                        ? 'Total Value'
                        : 'Original Price'}
                  </p>
                  <p
                    style={{
                      fontSize: `${originalPricePx}px`,
                      lineHeight: 1.08,
                      color: theme.originalPriceText,
                    }}
                    className="whitespace-nowrap font-extrabold tabular-nums line-through"
                  >
                    {formattedOriginalPrice}
                  </p>
                </div>
              )}

              {(secondaryBadgeText || savingsAmount > 0) && (
                <span
                  style={{
                    fontSize: `${Math.round(24 * scale)}px`,
                    paddingLeft: `${Math.round(20 * scale)}px`,
                    paddingRight: `${Math.round(20 * scale)}px`,
                    paddingTop: `${Math.round(8 * scale)}px`,
                    paddingBottom: `${Math.round(8 * scale)}px`,
                    backgroundColor: theme.dealPillBg,
                    color: theme.dealPillText,
                  }}
                  className="inline-flex items-center rounded-2xl font-black tracking-wide shadow-lg"
                >
                  {bogoConfig
                    ? `FREE WORTH ${formattedSavings}`
                    : comboConfig
                      ? `SAVE ${formattedSavings}${offer.discount_percentage !== null ? ` (${offer.discount_percentage}% OFF)` : ''}`
                      : offer.discount_percentage !== null
                        ? `${offer.discount_percentage}% OFF • SAVE ${formattedSavings}`
                        : `SAVE ${formattedSavings}`}
                </span>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Compact Validity & Connectivity Footer */}
      <footer
        style={{
          paddingLeft: `${Math.round(18 * scale)}px`,
          paddingRight: `${Math.round(18 * scale)}px`,
          paddingTop: `${Math.round(7 * scale)}px`,
          paddingBottom: `${Math.round(7 * scale)}px`,
          backgroundColor: theme.chromeBg,
          borderColor: theme.chromeBorder,
        }}
        className="relative z-10 flex shrink-0 items-center justify-between gap-4 rounded-xl border backdrop-blur-sm"
      >
        <p
          style={{
            fontSize: `${Math.round(13 * scale)}px`,
            color: theme.textSecondary,
          }}
          className="truncate font-medium"
        >
          DUROZEN SMARTPRICE • {deviceCode}
          {offer.ends_at ? ` • Offer valid until ${formatIst(offer.ends_at)}` : ''}
        </p>
        <div className="flex shrink-0 items-center gap-3">
          <span
            style={{
              fontSize: `${Math.round(12 * scale)}px`,
              color: theme.textMuted,
            }}
            className="font-medium"
          >
            Last Updated: {formatIst(lastSyncAt)}
          </span>
          <span
            style={{
              fontSize: `${Math.round(12 * scale)}px`,
              paddingLeft: `${Math.round(10 * scale)}px`,
              paddingRight: `${Math.round(10 * scale)}px`,
              paddingTop: `${Math.round(3 * scale)}px`,
              paddingBottom: `${Math.round(3 * scale)}px`,
            }}
            className={`inline-flex items-center gap-2 rounded-full border font-bold ${syncBadge.classes}`}
          >
            <span className={`h-2 w-2 rounded-full ${syncBadge.dot}`} />
            <span>{syncBadge.label}</span>
          </span>
        </div>
      </footer>
    </section>
  );
}

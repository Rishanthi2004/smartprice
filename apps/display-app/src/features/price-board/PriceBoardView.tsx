import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import {
  resolveDisplayThemePalette,
  type DisplayDataset,
  type DisplayDatasetProduct,
  type DisplayThemePalette,
  type LanguageMode,
} from '@smartprice/shared';
import { computeBoardLayout, type BoardLayoutMetrics } from './layout';
import {
  canRunPaginationTimer,
  getNextPageIndex,
  getTotalPages,
  resolvePageDurationMs,
  resolvePageTransitionMs,
  sliceProductsForPage,
} from './pagination';
import {
  canRotateDisplayImages,
  getEnabledDisplayImages,
  getNextImageIndex,
  resolveImageDurationMs,
  resolveImageTransitionMs,
} from './display-images';

interface PriceBoardViewProps {
  dataset: DisplayDataset | null;
  fallbackStoreName: string;
  deviceCode: string;
  isOnline: boolean;
  isSyncing: boolean;
  lastSyncAt: string | null;
  initialViewport?: { width: number; height: number };
}

function formatInr(amount: number): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount);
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

function splitBilingual(raw: string): { primary: string; secondary: string | null } {
  const parts = raw.split(' / ');
  if (parts.length >= 2) {
    return {
      primary: parts[0].trim(),
      secondary: parts.slice(1).join(' / ').trim(),
    };
  }
  return { primary: raw, secondary: null };
}

function formatFooterContent(
  customFooter: string | null | undefined,
  mode: LanguageMode,
): { storeMessage: string | null; disclaimer: string } {
  const defaultDisclaimer =
    mode === 'TA'
      ? 'அனைத்து விலைகளும் வரி உட்பட்டவை'
      : mode === 'EN'
        ? 'Prices inclusive of applicable taxes'
        : 'Prices inclusive of applicable taxes | அனைத்து விலைகளும் வரி உட்பட்டவை';

  const trimmed = customFooter?.trim() || null;
  if (!trimmed) {
    return { storeMessage: null, disclaimer: defaultDisclaimer };
  }

  const alreadyHasDisclaimer = /tax|வரி|inclusive/i.test(trimmed);
  return {
    storeMessage: trimmed,
    disclaimer: alreadyHasDisclaimer
      ? ''
      : mode === 'TA'
        ? 'அனைத்து விலைகளும் வரி உட்பட்டவை'
        : 'Prices inclusive of applicable taxes',
  };
}

function getHeaderTitle(mode: LanguageMode): { en: string; ta: string } {
  if (mode === 'TA') {
    return { en: 'இன்றைய பொருட்கள் விலைப்பட்டியல்', ta: '' };
  }
  if (mode === 'EN') {
    return { en: "TODAY'S PRODUCT PRICE LIST", ta: '' };
  }
  return {
    en: "TODAY'S PRODUCT PRICE LIST",
    ta: 'இன்றைய பொருட்கள் விலைப்பட்டியல்',
  };
}

function getTableColumnHeaders(mode: LanguageMode): {
  name: string;
  unit: string;
  price: string;
} {
  if (mode === 'TA') {
    return {
      name: 'பொருளின் பெயர்',
      unit: 'அளவு',
      price: 'விலை (₹)',
    };
  }
  if (mode === 'EN') {
    return {
      name: 'Product Name',
      unit: 'Unit',
      price: 'Price (₹)',
    };
  }
  return {
    name: 'Product Name / பொருளின் பெயர்',
    unit: 'Unit / அளவு',
    price: 'Price / விலை (₹)',
  };
}

function requestRootFullscreen() {
  const docEl = document.documentElement as HTMLElement & {
    webkitRequestFullscreen?: () => Promise<void> | void;
  };
  const doc = document as Document & {
    webkitFullscreenElement?: Element | null;
    webkitExitFullscreen?: () => Promise<void> | void;
  };

  if (!doc.fullscreenElement && !doc.webkitFullscreenElement) {
    if (docEl.requestFullscreen) {
      docEl.requestFullscreen().catch(() => {});
    } else if (docEl.webkitRequestFullscreen) {
      Promise.resolve(docEl.webkitRequestFullscreen()).catch(() => {});
    }
  } else if (doc.exitFullscreen) {
    doc.exitFullscreen().catch(() => {});
  } else if (doc.webkitExitFullscreen) {
    Promise.resolve(doc.webkitExitFullscreen()).catch(() => {});
  }
}

function renderProductRow(
  item: DisplayDatasetProduct,
  idx: number,
  pageRows: DisplayDatasetProduct[],
  languageMode: LanguageMode,
  metrics: BoardLayoutMetrics,
  revealStaggerMs: number,
  failedImageUrls: string[],
  onProductImageError: (url: string) => void,
  theme: DisplayThemePalette,
) {
  const fallbackParts = splitBilingual(item.name);
  const enLabel = item.name_en || fallbackParts.primary;
  const taLabel = item.name_ta || fallbackParts.secondary;
  const prevCategory = idx > 0 ? pageRows[idx - 1].category_name : null;
  const startsNewCategory =
    Boolean(item.category_name) && item.category_name !== prevCategory;
  const hasOffer =
    item.offer_price !== null &&
    item.offer_price > 0 &&
    item.offer_price < item.selling_price;
  const savingsAmount = hasOffer
    ? Math.round((item.selling_price - item.offer_price!) * 100) / 100
    : 0;

  const displayPrice = hasOffer
    ? formatInr(item.offer_price!)
    : formatInr(item.selling_price);
  const priceFontSize =
    displayPrice.length >= 11
      ? Math.round(metrics.pricePx * 0.84)
      : metrics.pricePx;

  const primaryIsTamil = languageMode === 'TA' && Boolean(taLabel);
  const rawProductImageUrl = item.image_url?.trim() || null;
  const productImageUrl =
    rawProductImageUrl && !failedImageUrls.includes(rawProductImageUrl)
      ? rawProductImageUrl
      : null;
  const thumbSizePx = Math.round(
    Math.min(Math.max(metrics.rowHeightPx * 0.72, 28), 88),
  );

  return (
    <div
      key={item.id}
      className={`${revealStaggerMs > 0 ? 'animate-board-row ' : ''}grid min-h-0 shrink-0 items-center`}
      style={{
        gridTemplateColumns: metrics.gridTemplateColumns,
        minHeight: `${metrics.rowHeightPx}px`,
        flex: '1 1 0%',
        maxHeight: `${Math.round(metrics.rowHeightPx * 1.25)}px`,
        backgroundColor: idx % 2 === 0 ? '#FFFFFF' : theme.rowOddBgHex,
        borderLeft: `4px solid ${startsNewCategory ? theme.primaryAccentHex : 'transparent'}`,
        borderColor: undefined,
        ...(revealStaggerMs > 0 ? { animationDelay: `${idx * revealStaggerMs}ms` } : {}),
      }}
    >
      {/* Product Image (first when uploaded) + Product Name (EN + TA) */}
      <div
        className="flex min-w-0 items-center"
        style={{
          gap: `${Math.round(14 * metrics.scale)}px`,
          paddingLeft: `${Math.max(8, metrics.cellPadXPx - 4)}px`,
          paddingRight: `${metrics.cellPadXPx}px`,
        }}
      >
        {productImageUrl && (
          <div
            data-product-thumb="true"
            className="flex shrink-0 items-center justify-center overflow-hidden rounded-lg border bg-white shadow-2xs"
            style={{
              width: `${thumbSizePx}px`,
              height: `${thumbSizePx}px`,
              borderColor: theme.softBorderHex,
            }}
          >
            <img
              src={productImageUrl}
              alt={primaryIsTamil ? taLabel || enLabel : enLabel}
              onError={() => onProductImageError(productImageUrl)}
              className="h-full w-full object-contain p-0.5"
            />
          </div>
        )}
        <div className="flex min-w-0 flex-1 flex-col justify-center">
          <p
            lang={primaryIsTamil ? 'ta' : 'en'}
            className="min-w-0 truncate font-bold text-slate-950"
            style={{
              fontSize: `${metrics.productEnPx}px`,
              lineHeight: primaryIsTamil ? 1.36 : 1.28,
              paddingTop: '1px',
              paddingBottom: '2px',
            }}
          >
            {primaryIsTamil ? taLabel : enLabel}
          </p>
          {taLabel && languageMode === 'EN_TA' && taLabel !== enLabel && (
            <p
              lang="ta"
              className="truncate font-semibold text-slate-700"
              style={{
                fontSize: `${metrics.productTaPx}px`,
                lineHeight: 1.36,
                paddingTop: '1px',
                paddingBottom: '2px',
              }}
            >
              {taLabel}
            </p>
          )}
        </div>
      </div>

      {/* Unit */}
      <div
        className="flex min-w-0 items-center"
        style={{
          paddingLeft: `${Math.round(metrics.cellPadXPx * 0.65)}px`,
          paddingRight: `${Math.round(metrics.cellPadXPx * 0.65)}px`,
        }}
      >
        <span
          className="inline-block max-w-full truncate rounded-lg border font-bold"
          style={{
            fontSize: `${metrics.unitPx}px`,
            lineHeight: 1.25,
            backgroundColor: theme.softBgHex,
            borderColor: theme.softBorderHex,
            color: theme.accentDarkTextHex,
            paddingLeft: `${Math.round(12 * metrics.scale)}px`,
            paddingRight: `${Math.round(12 * metrics.scale)}px`,
            paddingTop: `${Math.round(4 * metrics.scale)}px`,
            paddingBottom: `${Math.round(4 * metrics.scale)}px`,
          }}
        >
          {item.unit}
        </span>
      </div>

      {/* Price */}
      <div
        className="flex min-w-0 flex-col items-end justify-center text-right"
        style={{
          paddingLeft: `${metrics.cellPadXPx}px`,
          paddingRight: `${metrics.cellPadXPx}px`,
        }}
      >
        {hasOffer ? (
          <>
            <div className="flex max-w-full items-baseline justify-end gap-2">
              {!metrics.compactMeta && (
                <span
                  className="shrink-0 rounded-md font-extrabold uppercase tracking-wider"
                  style={{
                    fontSize: `${metrics.offerBadgePx}px`,
                    backgroundColor: theme.offerBadgeBgHex,
                    color: theme.offerBadgeTextHex,
                    paddingLeft: `${Math.round(7 * metrics.scale)}px`,
                    paddingRight: `${Math.round(7 * metrics.scale)}px`,
                    paddingTop: `${Math.round(2 * metrics.scale)}px`,
                    paddingBottom: `${Math.round(2 * metrics.scale)}px`,
                  }}
                >
                  OFFER
                </span>
              )}
              <span
                className="whitespace-nowrap font-extrabold tabular-nums"
                style={{
                  fontSize: `${priceFontSize}px`,
                  lineHeight: 1.15,
                  color: theme.priceHighlightHex,
                }}
              >
                {displayPrice}
              </span>
            </div>
            <div className="flex max-w-full items-baseline justify-end gap-2">
              {!metrics.compactMeta && savingsAmount > 0 && (
                <span
                  className="shrink-0 font-bold"
                  style={{
                    fontSize: `${Math.max(10, Math.round(metrics.strikePricePx * 0.85))}px`,
                    lineHeight: 1.2,
                    color: theme.priceHighlightHex,
                  }}
                >
                  Save {formatInr(savingsAmount)}
                </span>
              )}
              <span
                className="whitespace-nowrap font-semibold tabular-nums text-slate-500 line-through"
                style={{ fontSize: `${metrics.strikePricePx}px`, lineHeight: 1.2 }}
              >
                {formatInr(item.selling_price)}
              </span>
            </div>
          </>
        ) : (
          <span
            className="whitespace-nowrap font-extrabold tabular-nums text-slate-950"
            style={{ fontSize: `${priceFontSize}px`, lineHeight: 1.15 }}
          >
            {displayPrice}
          </span>
        )}
      </div>
    </div>
  );
}

export function PriceBoardView({
  dataset,
  fallbackStoreName,
  deviceCode,
  isOnline,
  isSyncing,
  lastSyncAt,
  initialViewport,
}: PriceBoardViewProps) {
  const [pagination, setPagination] = useState<{
    pageIndex: number;
    previousPageIndex: number | null;
  }>({ pageIndex: 0, previousPageIndex: null });
  const [logoLoadFailed, setLogoLoadFailed] = useState(false);
  const [failedImageUrls, setFailedImageUrls] = useState<string[]>([]);
  const [imageRotation, setImageRotation] = useState<{
    imageIndex: number;
    previousImageIndex: number | null;
  }>({ imageIndex: 0, previousImageIndex: null });
  const [headerCompact, setHeaderCompact] = useState(false);
  const [footerCompact, setFooterCompact] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(() =>
    typeof document !== 'undefined' ? Boolean(document.fullscreenElement) : false,
  );
  const [isDocumentVisible, setIsDocumentVisible] = useState(() =>
    typeof document !== 'undefined' ? document.visibilityState !== 'hidden' : true,
  );
  const [viewport, setViewport] = useState(() =>
    initialViewport ??
    (typeof window !== 'undefined'
      ? { width: window.innerWidth, height: window.innerHeight }
      : { width: 1920, height: 1080 }),
  );
  const [measuredTableHeight, setMeasuredTableHeight] = useState(0);
  const tableContainerRef = useRef<HTMLDivElement | null>(null);

  const [clockText, setClockText] = useState(() =>
    new Intl.DateTimeFormat('en-IN', {
      timeStyle: 'short',
      dateStyle: 'medium',
      timeZone: 'Asia/Kolkata',
    }).format(new Date()),
  );

  const products = useMemo(() => dataset?.products ?? [], [dataset?.products]);
  const languageMode: LanguageMode = dataset?.store.language_mode ?? 'EN_TA';
  const theme = resolveDisplayThemePalette(dataset?.settings.display_theme);
  const configuredDisplayImages = useMemo(
    () => getEnabledDisplayImages(dataset?.settings),
    [dataset?.settings],
  );
  const promoSignature = useMemo(
    () =>
      configuredDisplayImages
        .map((img) => `${img.id}:${img.image_url}:${img.duration_seconds}`)
        .join('|'),
    [configuredDisplayImages],
  );
  const activeDisplayImages = useMemo(
    () =>
      configuredDisplayImages.filter(
        (img) => !failedImageUrls.includes(img.image_url),
      ),
    [configuredDisplayImages, failedImageUrls],
  );
  const showPromoPanel = activeDisplayImages.length > 0;
  const safeImageIndex =
    activeDisplayImages.length > 0
      ? imageRotation.imageIndex % activeDisplayImages.length
      : 0;
  const previousImageIndex = imageRotation.previousImageIndex;
  const activePromoImage = activeDisplayImages[safeImageIndex] ?? null;
  const previousPromoImage =
    previousImageIndex !== null &&
    previousImageIndex !== safeImageIndex &&
    activeDisplayImages[previousImageIndex]
      ? activeDisplayImages[previousImageIndex]
      : null;
  const imageTransitionMs = resolveImageTransitionMs(
    dataset?.settings.image_transition_ms,
  );
  const activeImageDurationMs = resolveImageDurationMs(
    activePromoImage,
    dataset?.settings.image_display_duration_seconds,
  );

  useEffect(() => {
    setLogoLoadFailed(false);
  }, [dataset?.store.logo_url]);

  useEffect(() => {
    setFailedImageUrls([]);
    setImageRotation({ imageIndex: 0, previousImageIndex: null });
  }, [promoSignature]);

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.lang = languageMode === 'TA' ? 'ta' : 'en';
    }
  }, [languageMode]);

  // Special automatic hide-and-show: reveal header & footer prominently on boot/update, then compact cleanly
  useEffect(() => {
    setHeaderCompact(false);
    setFooterCompact(false);

    const headerTimer = window.setTimeout(() => {
      setHeaderCompact(true);
    }, 4500);
    const footerTimer = window.setTimeout(() => {
      setFooterCompact(true);
    }, 5200);

    return () => {
      window.clearTimeout(headerTimer);
      window.clearTimeout(footerTimer);
    };
  }, [dataset?.dataset_version]);

  useEffect(() => {
    const updateViewport = () => {
      setViewport({
        width: window.innerWidth,
        height: window.innerHeight,
      });
      setIsFullscreen(Boolean(document.fullscreenElement));
    };

    updateViewport();
    window.addEventListener('resize', updateViewport);
    document.addEventListener('fullscreenchange', updateViewport);
    return () => {
      window.removeEventListener('resize', updateViewport);
      document.removeEventListener('fullscreenchange', updateViewport);
    };
  }, []);

  useEffect(() => {
    const el = tableContainerRef.current;
    if (!el) return;

    const measure = () => {
      setMeasuredTableHeight(el.clientHeight);
    };

    measure();
    if (typeof ResizeObserver === 'undefined') {
      return;
    }

    const observer = new ResizeObserver((entries) => {
      for (const entry of entries) {
        if (entry.target === el) {
          setMeasuredTableHeight(Math.round(entry.contentRect.height));
        }
      }
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const metrics = useMemo(
    () =>
      computeBoardLayout({
        viewportWidth: viewport.width,
        viewportHeight: viewport.height,
        measuredTableHeight,
        configuredRowsPerPage: dataset?.settings.rows_per_page ?? 10,
        hasBilingualSubline: languageMode === 'EN_TA',
        hasPromoPanel: showPromoPanel,
      }),
    [
      viewport.width,
      viewport.height,
      measuredTableHeight,
      dataset?.settings.rows_per_page,
      languageMode,
      showPromoPanel,
    ],
  );

  const pageDurationMs = resolvePageDurationMs(dataset?.settings.page_duration_seconds);
  const scrollSpeed = Math.min(Math.max(dataset?.settings.scroll_speed ?? 1, 1), 10);
  const transitionMs = resolvePageTransitionMs(scrollSpeed);
  const rowRevealStaggerMs = Math.max(16, Math.round(46 - scrollSpeed * 3));

  const totalPages = getTotalPages(products.length, metrics.rowsPerPage);
  const safePageIndex = pagination.pageIndex % totalPages;
  const previousPageIndex = pagination.previousPageIndex;
  const hasDataset = dataset !== null;
  const datasetVersion = dataset?.dataset_version ?? 0;
  const isLayoutReady = measuredTableHeight > metrics.tableHeaderHeightPx;

  useEffect(() => {
    const handleVisibilityChange = () => {
      setIsDocumentVisible(document.visibilityState !== 'hidden');
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => document.removeEventListener('visibilitychange', handleVisibilityChange);
  }, []);

  useEffect(() => {
    setPagination({ pageIndex: 0, previousPageIndex: null });
  }, [datasetVersion, metrics.rowsPerPage, products.length]);

  useEffect(() => {
    if (
      !canRunPaginationTimer({
        hasDataset,
        totalProducts: products.length,
        totalPages,
        isLayoutReady,
        isDocumentVisible,
      })
    ) {
      return;
    }

    const timer = window.setInterval(() => {
      const reducedMotion =
        typeof window !== 'undefined' &&
        typeof window.matchMedia === 'function' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches;

      setPagination((prev) => {
        const currentSafe = prev.pageIndex % totalPages;
        const nextPage = getNextPageIndex(currentSafe, totalPages);
        if (nextPage === currentSafe) {
          return prev;
        }
        return {
          pageIndex: nextPage,
          previousPageIndex: reducedMotion ? null : currentSafe,
        };
      });
    }, pageDurationMs);

    return () => window.clearInterval(timer);
  }, [
    hasDataset,
    datasetVersion,
    products.length,
    totalPages,
    isLayoutReady,
    isDocumentVisible,
    pageDurationMs,
  ]);

  // Independent right-side Display Image rotation timer (never resets product page timer)
  useEffect(() => {
    if (!canRotateDisplayImages(activeDisplayImages.length, isDocumentVisible)) {
      return;
    }

    const totalImages = activeDisplayImages.length;
    const timer = window.setTimeout(() => {
      const reducedMotion =
        typeof window !== 'undefined' &&
        typeof window.matchMedia === 'function' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches;

      setImageRotation((prev) => {
        const currentSafe = prev.imageIndex % totalImages;
        const nextIdx = getNextImageIndex(currentSafe, totalImages);
        if (nextIdx === currentSafe) return prev;
        return {
          imageIndex: nextIdx,
          previousImageIndex: reducedMotion ? null : currentSafe,
        };
      });
    }, activeImageDurationMs);

    return () => window.clearTimeout(timer);
  }, [
    activeDisplayImages.length,
    safeImageIndex,
    activeImageDurationMs,
    isDocumentVisible,
  ]);

  useEffect(() => {
    if (previousImageIndex === null) return;
    const clearTimer = window.setTimeout(() => {
      setImageRotation((prev) =>
        prev.previousImageIndex === null ? prev : { ...prev, previousImageIndex: null },
      );
    }, imageTransitionMs + 60);
    return () => window.clearTimeout(clearTimer);
  }, [previousImageIndex, safeImageIndex, imageTransitionMs]);

  useEffect(() => {
    if (previousPageIndex === null) return;
    const clearTimer = window.setTimeout(() => {
      setPagination((prev) =>
        prev.previousPageIndex === null ? prev : { ...prev, previousPageIndex: null },
      );
    }, transitionMs + 60);
    return () => window.clearTimeout(clearTimer);
  }, [previousPageIndex, safePageIndex, transitionMs]);

  useEffect(() => {
    const clockTimer = window.setInterval(() => {
      setClockText(
        new Intl.DateTimeFormat('en-IN', {
          timeStyle: 'short',
          dateStyle: 'medium',
          timeZone: 'Asia/Kolkata',
        }).format(new Date()),
      );
    }, 30000);
    return () => window.clearInterval(clockTimer);
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() === 'f') {
        requestRootFullscreen();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const visibleRows = useMemo(
    () => sliceProductsForPage(products, safePageIndex, metrics.rowsPerPage),
    [products, safePageIndex, metrics.rowsPerPage],
  );

  const previousRows = useMemo(() => {
    if (previousPageIndex === null || previousPageIndex === safePageIndex) {
      return null;
    }
    return sliceProductsForPage(products, previousPageIndex, metrics.rowsPerPage);
  }, [products, previousPageIndex, safePageIndex, metrics.rowsPerPage]);

  const title = getHeaderTitle(languageMode);
  const colHeaders = getTableColumnHeaders(languageMode);
  const storeName = dataset?.store.name || fallbackStoreName;
  const storeLogoUrl = !logoLoadFailed ? dataset?.store.logo_url : null;
  const footerContent = formatFooterContent(dataset?.settings.footer_text, languageMode);

  const syncBadge = isSyncing
    ? {
        label: 'SYNCING',
        style: {
          backgroundColor: '#FFFBEB',
          borderColor: '#FCD34D',
          color: '#92400E',
        },
        dotColor: '#F59E0B',
      }
    : isOnline
      ? {
          label: 'ONLINE',
          style: {
            backgroundColor: theme.softBgHex,
            borderColor: theme.softBorderHex,
            color: theme.accentDarkTextHex,
          },
          dotColor: theme.primaryAccentHex,
        }
      : {
          label: 'OFFLINE • CACHED',
          style: {
            backgroundColor: '#FFFBEB',
            borderColor: '#FCD34D',
            color: '#78350F',
          },
          dotColor: '#D97706',
        };

  const activeHeaderPadY = headerCompact
    ? metrics.headerCompactPadYPx
    : metrics.headerPadYPx;
  const activeLogoSize = headerCompact
    ? metrics.logoCompactBoxSizePx
    : metrics.logoBoxSizePx;
  const activeFooterPadY = footerCompact
    ? metrics.footerCompactPadYPx
    : metrics.footerPadYPx;

  const boardCssVars = {
    '--board-transition-ms': `${transitionMs}ms`,
    '--promo-transition-ms': `${imageTransitionMs}ms`,
  } as CSSProperties;

  return (
    <section
      data-display-theme={theme.id}
      style={{
        ...boardCssVars,
        backgroundImage: theme.pageBgGradient,
        paddingLeft: `${metrics.outerPadXPx}px`,
        paddingRight: `${metrics.outerPadXPx}px`,
        paddingTop: `${metrics.outerPadYPx}px`,
        paddingBottom: `${metrics.outerPadYPx}px`,
        gap: `${metrics.sectionGapPx}px`,
      }}
      className="flex h-full w-full flex-col justify-between overflow-hidden text-slate-900 select-none"
    >
      {/* Header: Crisp light board header with store theme branding & smooth compact mode */}
      <header
        data-header-compact={headerCompact ? 'true' : 'false'}
        className="animate-board-header flex shrink-0 items-center justify-between gap-4 rounded-xl border bg-white shadow-xs transition-all duration-700 ease-out"
        style={{
          borderColor: theme.borderHex,
          paddingLeft: `${metrics.headerPadXPx}px`,
          paddingRight: `${metrics.headerPadXPx}px`,
          paddingTop: `${activeHeaderPadY}px`,
          paddingBottom: `${activeHeaderPadY}px`,
        }}
      >
        <div className="flex min-w-0 items-center gap-3.5 sm:gap-5">
          {storeLogoUrl ? (
            <div
              className="flex shrink-0 items-center justify-center overflow-hidden rounded-xl border bg-white p-1 transition-all duration-700 ease-out"
              style={{
                width: `${activeLogoSize}px`,
                height: `${activeLogoSize}px`,
                borderColor: theme.borderHex,
              }}
            >
              <img
                src={storeLogoUrl}
                alt={storeName}
                onError={() => setLogoLoadFailed(true)}
                className="h-full w-full object-contain"
              />
            </div>
          ) : (
            <div
              className="flex shrink-0 items-center justify-center rounded-xl font-extrabold text-white shadow-xs transition-all duration-700 ease-out"
              style={{
                width: `${activeLogoSize}px`,
                height: `${activeLogoSize}px`,
                backgroundImage: theme.logoGradient,
                fontSize: `${Math.round(metrics.logoIconPx * (headerCompact ? 0.86 : 1))}px`,
              }}
            >
              ₹
            </div>
          )}

          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2.5">
              <p
                className="truncate font-bold uppercase tracking-widest"
                style={{
                  fontSize: `${metrics.storeNamePx}px`,
                  lineHeight: 1.25,
                  color: theme.accentTextHex,
                }}
              >
                {storeName}
              </p>
            </div>

            <div className="mt-0.5 flex flex-wrap items-baseline gap-x-4 gap-y-0.5">
              <h1
                lang={languageMode === 'TA' ? 'ta' : 'en'}
                className="font-extrabold tracking-tight text-slate-950 transition-all duration-700 ease-out"
                style={{
                  fontSize: `${Math.round(metrics.titleEnPx * (headerCompact ? 0.9 : 1))}px`,
                  lineHeight: languageMode === 'TA' ? 1.32 : 1.2,
                }}
              >
                {title.en}
              </h1>
              {title.ta && !metrics.compactMeta && (
                <span
                  lang="ta"
                  className={`font-bold transition-opacity duration-700 ${
                    headerCompact ? 'opacity-85' : 'opacity-100'
                  }`}
                  style={{
                    fontSize: `${Math.round(metrics.titleTaPx * (headerCompact ? 0.9 : 1))}px`,
                    lineHeight: 1.34,
                    color: theme.accentDarkTextHex,
                  }}
                >
                  {title.ta}
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-3 sm:gap-4">
          {totalPages > 1 && (
            <div
              className="rounded-xl border text-right"
              style={{
                backgroundColor: theme.softBgHex,
                borderColor: theme.softBorderHex,
                paddingLeft: `${Math.round(14 * metrics.scale)}px`,
                paddingRight: `${Math.round(14 * metrics.scale)}px`,
                paddingTop: `${Math.round(5 * metrics.scale)}px`,
                paddingBottom: `${Math.round(5 * metrics.scale)}px`,
              }}
            >
              <p
                className="font-semibold uppercase tracking-wider"
                style={{
                  fontSize: `${Math.max(10, Math.round(metrics.metaTextPx * 0.76))}px`,
                  color: theme.accentTextHex,
                }}
              >
                Page
              </p>
              <p
                className="font-bold tabular-nums text-slate-900"
                style={{ fontSize: `${Math.round(metrics.metaTextPx * 1.2)}px`, lineHeight: 1.2 }}
              >
                {safePageIndex + 1} / {totalPages}
              </p>
            </div>
          )}
          <div className="text-right">
            <p
              className="font-semibold tabular-nums"
              style={{
                fontSize: `${metrics.metaTextPx}px`,
                lineHeight: 1.3,
                color: theme.accentDarkTextHex,
              }}
            >
              {clockText}
            </p>
            <p
              className={`text-slate-500 transition-opacity duration-700 ${
                headerCompact ? 'opacity-70' : 'opacity-100'
              }`}
              style={{ fontSize: `${Math.max(10, Math.round(metrics.metaTextPx * 0.82))}px` }}
            >
              DUROZEN SMARTPRICE • {deviceCode}
            </p>
          </div>
        </div>
      </header>

      {/* Main Price Board: Full width when no image is uploaded, seamless 65/35 split-screen when promo image is set */}
      <div className="flex min-h-0 flex-1 overflow-hidden">
        {/* Main Price Table: Crisp green header bar + light alternating white/mint high-contrast rows */}
        <div
          ref={tableContainerRef}
          className={`${
            showPromoPanel ? 'w-[65%] min-w-0 rounded-l-xl border-r-0' : 'w-full flex-1 rounded-xl'
          } flex min-h-0 flex-col overflow-hidden border bg-white shadow-sm`}
          style={{ borderColor: theme.borderHex }}
        >
          {dataset === null ? (
            <div className="flex h-full flex-col items-center justify-center px-6 text-center">
              <p
                className="font-bold text-slate-800"
                style={{ fontSize: `${metrics.titleEnPx}px` }}
              >
                {isSyncing
                  ? 'Synchronizing store price list...'
                  : isOnline
                    ? 'Waiting for initial store data...'
                    : 'Offline — waiting for initial store sync'}
              </p>
              <p
                className="mt-2 font-medium text-slate-500"
                style={{ fontSize: `${metrics.metaTextPx}px` }}
              >
                {isOnline
                  ? 'Fetching published prices from your store.'
                  : 'Cached prices will appear automatically after the first sync.'}
              </p>
            </div>
          ) : products.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center px-6 text-center">
              <p
                className="font-bold text-slate-800"
                style={{ fontSize: `${metrics.titleEnPx}px` }}
              >
                No products published yet
              </p>
              {languageMode !== 'EN' && (
                <p
                  lang="ta"
                  className="mt-2 font-semibold"
                  style={{ fontSize: `${metrics.titleTaPx}px`, color: theme.accentTextHex }}
                >
                  இதுவரை பொருட்கள் வெளியிடப்படவில்லை
                </p>
              )}
            </div>
          ) : (
            <>
              {/* Signature Vibrant Themed Column Header Bar */}
              <div
                className="grid shrink-0 items-center font-extrabold tracking-wide text-white"
                style={{
                  gridTemplateColumns: metrics.gridTemplateColumns,
                  height: `${metrics.tableHeaderHeightPx}px`,
                  fontSize: `${metrics.tableHeaderPx}px`,
                  backgroundImage: theme.tableHeaderGradient,
                  borderBottom: `2px solid ${theme.tableHeaderBorderHex}`,
                }}
              >
                <div
                  className="min-w-0 truncate"
                  style={{
                    paddingLeft: `${metrics.cellPadXPx}px`,
                    paddingRight: `${metrics.cellPadXPx}px`,
                  }}
                >
                  {colHeaders.name}
                </div>
                <div
                  className="min-w-0 truncate"
                  style={{
                    paddingLeft: `${Math.round(metrics.cellPadXPx * 0.65)}px`,
                    paddingRight: `${Math.round(metrics.cellPadXPx * 0.65)}px`,
                  }}
                >
                  {colHeaders.unit}
                </div>
                <div
                  className="min-w-0 truncate text-right"
                  style={{
                    paddingLeft: `${metrics.cellPadXPx}px`,
                    paddingRight: `${metrics.cellPadXPx}px`,
                  }}
                >
                  {colHeaders.price}
                </div>
              </div>

              {/* Paginated Product Rows with Upward Slide Transition */}
              <div className="relative min-h-0 flex-1 overflow-hidden bg-white">
                {previousRows && (
                  <div
                    key={`out-${previousPageIndex}-${safePageIndex}-${dataset?.dataset_version ?? 0}`}
                    aria-hidden="true"
                    className="animate-board-slide-out pointer-events-none absolute inset-0 z-10 flex flex-col divide-y divide-slate-200/70 overflow-hidden bg-white"
                  >
                    {previousRows.map((item, idx) =>
                      renderProductRow(
                        item,
                        idx,
                        previousRows,
                        languageMode,
                        metrics,
                        0,
                        failedImageUrls,
                        (url) =>
                          setFailedImageUrls((prev) =>
                            prev.includes(url) ? prev : [...prev, url],
                          ),
                        theme,
                      ),
                    )}
                  </div>
                )}

                <div
                  key={`page-${safePageIndex}-${dataset?.dataset_version ?? 0}`}
                  data-page-index={safePageIndex}
                  className={`${
                    previousRows ? 'animate-board-slide-in relative z-20' : ''
                  } flex h-full w-full flex-col divide-y divide-slate-200/70 overflow-hidden bg-white`}
                >
                  {visibleRows.map((item, idx) =>
                    renderProductRow(
                      item,
                      idx,
                      visibleRows,
                      languageMode,
                      metrics,
                      previousRows ? 0 : rowRevealStaggerMs,
                      failedImageUrls,
                      (url) =>
                        setFailedImageUrls((prev) =>
                          prev.includes(url) ? prev : [...prev, url],
                        ),
                      theme,
                    ),
                  )}
                </div>
              </div>
            </>
          )}
        </div>

        {/* Optional Promotional Display Image: independent multi-image carousel with configurable duration & transition */}
        {showPromoPanel && activePromoImage && (
          <aside
            aria-label="Store promotional display"
            data-promo-panel="true"
            data-promo-slide-count={activeDisplayImages.length}
            data-promo-active-index={safeImageIndex}
            data-promo-rotating={activeDisplayImages.length > 1 ? 'true' : 'false'}
            className="relative min-h-0 w-[35%] shrink-0 self-stretch overflow-hidden rounded-r-xl"
          >
            {previousPromoImage && activeDisplayImages.length > 1 && (
              <div
                key={`promo-out-${previousPromoImage.id}-${safeImageIndex}`}
                aria-hidden="true"
                className="animate-promo-image-out pointer-events-none absolute inset-0 z-10 overflow-hidden"
              >
                <img
                  src={previousPromoImage.image_url}
                  alt=""
                  className="pointer-events-none absolute inset-0 block h-full w-full scale-110 object-cover object-center blur-xl brightness-90"
                />
                <div className="pointer-events-none absolute inset-0 bg-slate-950/15" />
                <img
                  src={previousPromoImage.image_url}
                  alt=""
                  className="absolute inset-0 z-10 block h-full w-full object-contain object-center"
                />
              </div>
            )}

            <div
              key={`promo-in-${activePromoImage.id}-${safeImageIndex}`}
              className={`${
                previousPromoImage && activeDisplayImages.length > 1
                  ? 'animate-promo-image-in relative z-20'
                  : 'relative z-20'
              } h-full w-full overflow-hidden`}
            >
              <img
                src={activePromoImage.image_url}
                alt=""
                aria-hidden="true"
                data-promo-backdrop="true"
                className="pointer-events-none absolute inset-0 block h-full w-full scale-110 object-cover object-center blur-xl brightness-90"
              />
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 bg-slate-950/15"
              />
              <img
                src={activePromoImage.image_url}
                alt={`${storeName} Display Image ${safeImageIndex + 1}`}
                data-promo-main="true"
                onError={() =>
                  setFailedImageUrls((prev) =>
                    prev.includes(activePromoImage.image_url)
                      ? prev
                      : [...prev, activePromoImage.image_url],
                  )
                }
                className="absolute inset-0 z-10 block h-full w-full object-contain object-center"
              />
            </div>
          </aside>
        )}
      </div>

      {/* Light Footer with signature bottom theme bar accent */}
      <footer
        data-footer-compact={footerCompact ? 'true' : 'false'}
        className="animate-board-footer flex shrink-0 items-center justify-between gap-4 rounded-xl border bg-white shadow-xs transition-all duration-700 ease-out"
        style={{
          borderColor: theme.borderHex,
          borderBottom: `4px solid ${theme.primaryAccentHex}`,
          paddingLeft: `${metrics.footerPadXPx}px`,
          paddingRight: `${metrics.footerPadXPx}px`,
          paddingTop: `${activeFooterPadY}px`,
          paddingBottom: `${activeFooterPadY}px`,
        }}
      >
        <p
          className={`min-w-0 truncate font-medium text-slate-600 transition-opacity duration-700 ${
            footerCompact ? 'opacity-85' : 'opacity-100'
          }`}
          style={{ fontSize: `${metrics.footerTextPx}px`, lineHeight: 1.35 }}
        >
          {footerContent.storeMessage ? (
            <>
              <span
                className="font-semibold"
                style={{ color: theme.accentDarkTextHex }}
              >
                {footerContent.storeMessage}
              </span>
              {footerContent.disclaimer && (
                <span className="text-slate-500"> • {footerContent.disclaimer}</span>
              )}
            </>
          ) : (
            footerContent.disclaimer
          )}
        </p>

        <div className="flex shrink-0 items-center gap-3 sm:gap-4">
          {!metrics.compactMeta && (
            <span
              className={`whitespace-nowrap font-medium text-slate-500 transition-opacity duration-700 ${
                footerCompact ? 'opacity-75' : 'opacity-100'
              }`}
              style={{ fontSize: `${metrics.badgeTextPx}px` }}
            >
              Last Updated: {formatIst(lastSyncAt)}
              {dataset ? ` • v${dataset.dataset_version}` : ''}
            </span>
          )}

          <span
            aria-label={
              isOnline
                ? 'Display connected online'
                : 'Offline mode displaying cached store prices'
            }
            className="inline-flex shrink-0 items-center gap-2 whitespace-nowrap rounded-full border font-bold"
            style={{
              ...syncBadge.style,
              fontSize: `${metrics.badgeTextPx}px`,
              paddingLeft: `${Math.round(12 * metrics.scale)}px`,
              paddingRight: `${Math.round(12 * metrics.scale)}px`,
              paddingTop: `${Math.round(4 * metrics.scale)}px`,
              paddingBottom: `${Math.round(4 * metrics.scale)}px`,
            }}
          >
            <span
              className="h-2 w-2 rounded-full"
              style={{ backgroundColor: syncBadge.dotColor }}
            />
            <span>{syncBadge.label}</span>
          </span>

          <button
            type="button"
            onClick={requestRootFullscreen}
            title="Toggle Fullscreen (F)"
            className={`shrink-0 whitespace-nowrap rounded-lg border font-medium transition-opacity duration-700 hover:opacity-100 ${
              footerCompact ? 'opacity-70' : 'opacity-100'
            }`}
            style={{
              backgroundColor: theme.buttonBgHex,
              borderColor: theme.buttonBorderHex,
              color: theme.buttonTextHex,
              fontSize: `${metrics.badgeTextPx}px`,
              paddingLeft: `${Math.round(10 * metrics.scale)}px`,
              paddingRight: `${Math.round(10 * metrics.scale)}px`,
              paddingTop: `${Math.round(4 * metrics.scale)}px`,
              paddingBottom: `${Math.round(4 * metrics.scale)}px`,
            }}
          >
            {isFullscreen ? 'Exit Fullscreen' : 'Fullscreen'}
          </button>
        </div>
      </footer>
    </section>
  );
}

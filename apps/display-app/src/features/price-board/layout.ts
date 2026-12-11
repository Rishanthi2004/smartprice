export interface BoardLayoutMetrics {
  scale: number;
  compactMeta: boolean;
  rowsPerPage: number;
  rowHeightPx: number;
  tableHeaderHeightPx: number;
  outerPadXPx: number;
  outerPadYPx: number;
  sectionGapPx: number;
  headerPadXPx: number;
  headerPadYPx: number;
  headerCompactPadYPx: number;
  footerPadXPx: number;
  footerPadYPx: number;
  footerCompactPadYPx: number;
  logoBoxSizePx: number;
  logoCompactBoxSizePx: number;
  logoIconPx: number;
  storeNamePx: number;
  titleEnPx: number;
  titleTaPx: number;
  metaTextPx: number;
  tableHeaderPx: number;
  productEnPx: number;
  productTaPx: number;
  categoryPillPx: number;
  unitPx: number;
  pricePx: number;
  strikePricePx: number;
  offerBadgePx: number;
  footerTextPx: number;
  badgeTextPx: number;
  cellPadXPx: number;
  gridTemplateColumns: string;
}

export interface ComputeBoardLayoutInput {
  viewportWidth: number;
  viewportHeight: number;
  measuredTableHeight?: number;
  configuredRowsPerPage: number;
  hasBilingualSubline: boolean;
  hasPromoPanel?: boolean;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

/**
 * Computes viewport-aware dimensions and safe dynamic rows-per-page across
 * 1280x720 (HD), 1366x768, 1920x1080 (FHD), 2560x1440 (QHD), and 3840x2160 (4K)
 * using the SRS 3-column layout (Product Name | Unit | Price).
 */
export function computeBoardLayout({
  viewportWidth,
  viewportHeight,
  measuredTableHeight = 0,
  configuredRowsPerPage,
  hasBilingualSubline,
  hasPromoPanel = false,
}: ComputeBoardLayoutInput): BoardLayoutMetrics {
  const safeW = Math.max(320, viewportWidth || 1280);
  const safeH = Math.max(320, viewportHeight || 720);

  const scale = clamp(Math.min(safeW / 1920, safeH / 1080), 0.56, 2.25);
  const compactMeta = hasPromoPanel ? safeW < 1280 : safeW < 1080;

  // Keep minimal TV edge clearance so the price board fills the full landscape width
  const outerPadXPx = Math.round(clamp(10 * scale, 6, 20));
  const outerPadYPx = Math.round(clamp(14 * scale, 8, 28));
  const sectionGapPx = Math.round(clamp(12 * scale, 7, 24));

  const headerPadXPx = Math.round(clamp(24 * scale, 12, 48));
  const headerPadYPx = Math.round(clamp(14 * scale, 8, 30));
  const headerCompactPadYPx = Math.round(clamp(9 * scale, 5, 20));

  const footerPadXPx = Math.round(clamp(22 * scale, 12, 44));
  const footerPadYPx = Math.round(clamp(11 * scale, 6, 22));
  const footerCompactPadYPx = Math.round(clamp(7 * scale, 5, 16));

  const logoBoxSizePx = Math.round(clamp(52 * scale, 32, 104));
  const logoCompactBoxSizePx = Math.round(clamp(42 * scale, 28, 84));
  const logoIconPx = Math.round(clamp(26 * scale, 16, 52));

  const storeNamePx = Math.round(clamp(14 * scale, 11, 28));
  const titleEnPx = Math.round(clamp(25 * scale, 15, 52));
  const titleTaPx = Math.round(clamp(18 * scale, 12, 38));
  const metaTextPx = Math.round(clamp(14 * scale, 10, 28));

  const tableHeaderPx = Math.round(clamp(17 * scale, 12, 34));
  const tableHeaderHeightPx = Math.round(clamp(48 * scale, 32, 96));
  const cellPadXPx = Math.round(
    clamp((hasPromoPanel ? 19 : 24) * scale, 10, 44),
  );

  const splitTextFactor = hasPromoPanel ? 0.92 : 1;
  const productEnPx = Math.round(clamp(23 * scale * splitTextFactor, 15, 46));
  const productTaPx = Math.round(clamp(17 * scale * splitTextFactor, 12, 34));
  const categoryPillPx = Math.round(clamp(13 * scale, 10, 26));
  const unitPx = Math.round(clamp(17 * scale * splitTextFactor, 12, 34));
  const pricePx = Math.round(clamp(29 * scale * splitTextFactor, 19, 56));
  const strikePricePx = Math.round(clamp(16 * scale * splitTextFactor, 11, 30));
  const offerBadgePx = Math.round(clamp(12 * scale, 9, 24));

  const footerTextPx = Math.round(clamp(14 * scale, 11, 28));
  const badgeTextPx = Math.round(clamp(13 * scale, 10, 26));

  // Size rows conservatively using expanded header/footer heights so compact-mode transition never clips rows
  const estExpandedHeaderHeight =
    headerPadYPx * 2 +
    Math.max(logoBoxSizePx, Math.ceil(storeNamePx * 1.3 + titleEnPx * 1.35)) +
    4;
  const estExpandedFooterHeight = footerPadYPx * 2 + Math.ceil(badgeTextPx * 2.1) + 4;
  const conservativeTableHeight = Math.max(
    180,
    safeH - outerPadYPx * 2 - sectionGapPx * 2 - estExpandedHeaderHeight - estExpandedFooterHeight,
  );

  // Use the smaller of conservative estimate and measured height when measured height is smaller,
  // or measured height once stable so rows never jump upward/clip during header compacting
  const effectiveTableHeight =
    measuredTableHeight > tableHeaderHeightPx + 40
      ? Math.min(measuredTableHeight, conservativeTableHeight + 24)
      : conservativeTableHeight;
  const tableBodyHeight = Math.max(120, effectiveTableHeight - tableHeaderHeightPx);

  const leftTextHeight =
    Math.ceil(productEnPx * 1.32) +
    (hasBilingualSubline ? Math.ceil(productTaPx * 1.38) + Math.round(4 * scale) : 0);
  const priceStackHeight = Math.ceil(pricePx * 1.18) + Math.ceil(strikePricePx * 1.25);
  const minCellVerticalPadding = Math.round(clamp(14 * scale, 8, 28));
  const minRequiredRowHeight = Math.max(
    leftTextHeight + minCellVerticalPadding,
    priceStackHeight + minCellVerticalPadding,
    Math.round((hasBilingualSubline ? 76 : 60) * scale),
  );

  const rawMaxFit = Math.floor(tableBodyHeight / minRequiredRowHeight);
  const desiredRows = clamp(Math.round(configuredRowsPerPage || 10), 4, 25);
  const rowsPerPage =
    rawMaxFit >= 4 ? Math.min(desiredRows, rawMaxFit) : Math.max(1, rawMaxFit);

  const rowHeightPx = Math.max(
    minRequiredRowHeight,
    Math.floor(tableBodyHeight / rowsPerPage),
  );

  // SRS 6.2 three-column retail layout: Product Name | Unit | Price
  const gridTemplateColumns = hasPromoPanel
    ? 'minmax(0, 50%) minmax(0, 16%) minmax(0, 34%)'
    : compactMeta
      ? 'minmax(0, 52%) minmax(0, 16%) minmax(0, 32%)'
      : 'minmax(0, 54%) minmax(0, 16%) minmax(0, 30%)';

  return {
    scale,
    compactMeta,
    rowsPerPage,
    rowHeightPx,
    tableHeaderHeightPx,
    outerPadXPx,
    outerPadYPx,
    sectionGapPx,
    headerPadXPx,
    headerPadYPx,
    headerCompactPadYPx,
    footerPadXPx,
    footerPadYPx,
    footerCompactPadYPx,
    logoBoxSizePx,
    logoCompactBoxSizePx,
    logoIconPx,
    storeNamePx,
    titleEnPx,
    titleTaPx,
    metaTextPx,
    tableHeaderPx,
    productEnPx,
    productTaPx,
    categoryPillPx,
    unitPx,
    pricePx,
    strikePricePx,
    offerBadgePx,
    footerTextPx,
    badgeTextPx,
    cellPadXPx,
    gridTemplateColumns,
  };
}

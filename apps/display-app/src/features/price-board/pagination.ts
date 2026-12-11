import {
  DEFAULT_PAGE_DURATION_SECONDS,
  MAX_PAGE_DURATION_SECONDS,
  MIN_PAGE_DURATION_SECONDS,
} from '@smartprice/shared';

export interface PaginationTimerConditionInput {
  hasDataset: boolean;
  totalProducts: number;
  totalPages: number;
  isLayoutReady: boolean;
  isDocumentVisible: boolean;
}

/**
 * Computes total pages for the current TV viewport capacity.
 */
export function getTotalPages(totalProducts: number, rowsPerPage: number): number {
  const safeRows = Math.max(1, Math.floor(rowsPerPage || 1));
  if (totalProducts <= 0) return 1;
  return Math.max(1, Math.ceil(totalProducts / safeRows));
}

/**
 * Returns the continuous next page index, wrapping from last page back to 0.
 */
export function getNextPageIndex(currentPageIndex: number, totalPages: number): number {
  if (totalPages <= 1) return 0;
  const safeCurrent = ((currentPageIndex % totalPages) + totalPages) % totalPages;
  return (safeCurrent + 1) % totalPages;
}

/**
 * Slices products for the active page safely within bounds.
 */
export function sliceProductsForPage<T>(
  items: readonly T[],
  pageIndex: number,
  rowsPerPage: number,
): T[] {
  if (items.length === 0) return [];
  const totalPages = getTotalPages(items.length, rowsPerPage);
  const safePage = ((pageIndex % totalPages) + totalPages) % totalPages;
  const safeRows = Math.max(1, Math.floor(rowsPerPage || 1));
  const start = safePage * safeRows;
  return items.slice(start, start + safeRows);
}

/**
 * Resolves configured page interval in ms, defaulting to 3 minutes (180 seconds).
 */
export function resolvePageDurationMs(pageDurationSeconds?: number | null): number {
  const raw =
    typeof pageDurationSeconds === 'number' && Number.isFinite(pageDurationSeconds)
      ? Math.round(pageDurationSeconds)
      : DEFAULT_PAGE_DURATION_SECONDS;
  const clamped = Math.min(
    Math.max(raw, MIN_PAGE_DURATION_SECONDS),
    MAX_PAGE_DURATION_SECONDS,
  );
  return clamped * 1000;
}

/**
 * Resolves smooth upward page-slide duration in ms based on owner scroll_speed (1..10).
 */
export function resolvePageTransitionMs(scrollSpeed?: number | null): number {
  const raw =
    typeof scrollSpeed === 'number' && Number.isFinite(scrollSpeed) ? scrollSpeed : 1;
  const clamped = Math.min(Math.max(Math.round(raw), 1), 10);
  // 880ms at default speed 1 down to 430ms at speed 10 for calm, crisp TV movement
  return Math.round(880 - (clamped - 1) * 50);
}

/**
 * Pauses auto-pagination when the display has no products, fits on one page,
 * has not finished measuring layout space, or when the host window is hidden.
 */
export function canRunPaginationTimer(input: PaginationTimerConditionInput): boolean {
  return (
    input.hasDataset &&
    input.totalProducts > 0 &&
    input.totalPages > 1 &&
    input.isLayoutReady &&
    input.isDocumentVisible
  );
}

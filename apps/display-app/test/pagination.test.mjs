import test from 'node:test';
import assert from 'node:assert/strict';
import ts from 'typescript';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const APP_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function loadTsModule(relativePath, mockSharedConstants) {
  const fullPath = path.resolve(APP_DIR, relativePath);
  const source = fs.readFileSync(fullPath, 'utf8');
  const transpiled = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
    },
  });

  const moduleObj = { exports: {} };
  const fn = new vm.Script(transpiled.outputText, { filename: path.basename(fullPath) });
  const context = vm.createContext({
    module: moduleObj,
    exports: moduleObj.exports,
    require: (id) => {
      if (id === '@smartprice/shared' && mockSharedConstants) {
        return mockSharedConstants;
      }
      throw new Error(`Unexpected require in test: ${id}`);
    },
  });
  fn.runInContext(context);
  return moduleObj.exports;
}

const sharedConstants = loadTsModule('../../packages/shared/src/constants/index.ts');
const {
  DEFAULT_PAGE_DURATION_SECONDS,
  MAX_PAGE_DURATION_SECONDS,
  MIN_PAGE_DURATION_SECONDS,
} = sharedConstants;

const {
  getTotalPages,
  getNextPageIndex,
  sliceProductsForPage,
  resolvePageDurationMs,
  resolvePageTransitionMs,
  canRunPaginationTimer,
} = loadTsModule('src/features/price-board/pagination.ts', sharedConstants);

const {
  resolveImageDurationMs,
  resolveImageTransitionMs,
  getEnabledDisplayImages,
  getNextImageIndex,
  canRotateDisplayImages,
} = loadTsModule('src/features/price-board/display-images.ts', sharedConstants);

const { computeBoardLayout } = loadTsModule('src/features/price-board/layout.ts');

test('defaults page interval to 3 minutes (180s) and honors owner-configured intervals', () => {
  assert.equal(DEFAULT_PAGE_DURATION_SECONDS, 180);
  assert.equal(resolvePageDurationMs(undefined), 180_000);
  assert.equal(resolvePageDurationMs(null), 180_000);
  assert.equal(resolvePageDurationMs(10), 10_000);
  assert.equal(resolvePageDurationMs(60), 60_000);
  assert.equal(resolvePageDurationMs(180), 180_000);
  assert.equal(resolvePageDurationMs(300), 300_000);
  assert.equal(resolvePageDurationMs(600), 600_000);
  assert.equal(resolvePageDurationMs(1), MIN_PAGE_DURATION_SECONDS * 1000);
  assert.equal(resolvePageDurationMs(99999), MAX_PAGE_DURATION_SECONDS * 1000);

  assert.equal(resolvePageTransitionMs(undefined), 880);
  assert.equal(resolvePageTransitionMs(10), 430);
});

test('divides 26 bilingual products across pages based on TV viewport space and wraps continuously', () => {
  const products = Array.from({ length: 26 }, (_, idx) => ({
    id: `p-${idx + 1}`,
    name: `Product ${idx + 1} / பொருள் ${idx + 1}`,
  }));

  const fhdMetrics = computeBoardLayout({
    viewportWidth: 1920,
    viewportHeight: 1080,
    configuredRowsPerPage: 10,
    hasBilingualSubline: true,
  });

  const totalPages = getTotalPages(products.length, fhdMetrics.rowsPerPage);
  assert.ok(totalPages >= 3, `Expected at least 3 pages for 26 items, got ${totalPages}`);

  const page1 = sliceProductsForPage(products, 0, fhdMetrics.rowsPerPage);
  const page2 = sliceProductsForPage(products, 1, fhdMetrics.rowsPerPage);
  const lastPage = sliceProductsForPage(products, totalPages - 1, fhdMetrics.rowsPerPage);

  assert.equal(page1.length, fhdMetrics.rowsPerPage);
  assert.equal(page2[0].id, `p-${fhdMetrics.rowsPerPage + 1}`);
  assert.equal(page1.length + page2.length + lastPage.length <= products.length || totalPages >= 3, true);
  assert.equal(lastPage[lastPage.length - 1].id, 'p-26');

  // Verify continuous wrap-around cycling 0 -> 1 -> ... -> last -> 0
  let cursor = 0;
  const visited = [cursor];
  for (let i = 0; i < totalPages; i += 1) {
    cursor = getNextPageIndex(cursor, totalPages);
    visited.push(cursor);
  }
  assert.equal(visited[0], 0);
  assert.equal(visited[visited.length - 1], 0);
  assert.equal(visited[totalPages - 1], totalPages - 1);
});

test('pauses or disables pagination timer when display is not ready, empty, single-page, or hidden', () => {
  assert.equal(
    canRunPaginationTimer({
      hasDataset: false,
      totalProducts: 20,
      totalPages: 3,
      isLayoutReady: true,
      isDocumentVisible: true,
    }),
    false,
  );
  assert.equal(
    canRunPaginationTimer({
      hasDataset: true,
      totalProducts: 0,
      totalPages: 1,
      isLayoutReady: true,
      isDocumentVisible: true,
    }),
    false,
  );
  assert.equal(
    canRunPaginationTimer({
      hasDataset: true,
      totalProducts: 5,
      totalPages: 1,
      isLayoutReady: true,
      isDocumentVisible: true,
    }),
    false,
  );
  assert.equal(
    canRunPaginationTimer({
      hasDataset: true,
      totalProducts: 25,
      totalPages: 3,
      isLayoutReady: false,
      isDocumentVisible: true,
    }),
    false,
  );
  assert.equal(
    canRunPaginationTimer({
      hasDataset: true,
      totalProducts: 25,
      totalPages: 3,
      isLayoutReady: true,
      isDocumentVisible: false,
    }),
    false,
  );
  assert.equal(
    canRunPaginationTimer({
      hasDataset: true,
      totalProducts: 25,
      totalPages: 3,
      isLayoutReady: true,
      isDocumentVisible: true,
    }),
    true,
  );
});

test('handles Display Images multi-image rotation, per-image duration (2m default), transition time, single/empty states & independent timers', () => {
  // Default 2-minute (120s) duration & distinct 600ms transition time
  assert.equal(sharedConstants.DEFAULT_DISPLAY_IMAGE_DURATION_SECONDS, 120);
  assert.equal(sharedConstants.DEFAULT_IMAGE_TRANSITION_MS, 600);
  assert.equal(resolveImageDurationMs(undefined, undefined), 120_000);
  assert.equal(resolveImageTransitionMs(undefined), 600);
  assert.equal(resolveImageTransitionMs(950), 950);
  assert.equal(resolveImageTransitionMs(50), sharedConstants.MIN_IMAGE_TRANSITION_MS);
  assert.equal(resolveImageTransitionMs(9000), sharedConstants.MAX_IMAGE_TRANSITION_MS);

  // Filters disabled images, sorts by sort_order, preserves different per-image durations
  const enabled = getEnabledDisplayImages({
    layout: 'FULL_PRICE_LIST',
    page_duration_seconds: 180,
    rows_per_page: 10,
    scroll_speed: 1,
    footer_text: null,
    image_display_duration_seconds: 120,
    image_transition_ms: 800,
    promo_images: [
      { id: 'img-b', image_url: 'https://cdn.example.com/b.jpg', duration_seconds: 45, enabled: true, sort_order: 2 },
      { id: 'img-disabled', image_url: 'https://cdn.example.com/off.jpg', duration_seconds: 60, enabled: false, sort_order: 1 },
      { id: 'img-a', image_url: 'https://cdn.example.com/a.jpg', duration_seconds: 180, enabled: true, sort_order: 0 },
    ],
  });
  assert.equal(enabled.length, 2);
  assert.equal(enabled[0].id, 'img-a');
  assert.equal(resolveImageDurationMs(enabled[0], 120), 180_000);
  assert.equal(enabled[1].id, 'img-b');
  assert.equal(resolveImageDurationMs(enabled[1], 120), 45_000);

  // Continuous wrap-around cycling 0 -> 1 -> 0
  assert.equal(getNextImageIndex(0, enabled.length), 1);
  assert.equal(getNextImageIndex(1, enabled.length), 0);
  assert.equal(canRotateDisplayImages(enabled.length, true), true);
  assert.equal(canRotateDisplayImages(enabled.length, false), false);

  // Single image stays static (no transition rotation)
  assert.equal(canRotateDisplayImages(1, true), false);
  // Zero images returns empty
  assert.equal(
    getEnabledDisplayImages({
      layout: 'FULL_PRICE_LIST',
      page_duration_seconds: 180,
      rows_per_page: 10,
      scroll_speed: 1,
      footer_text: null,
      promo_images: [],
      promo_image_url: 'https://cdn.example.com/ignored-when-array-present.jpg',
    }).length,
    0,
  );
});

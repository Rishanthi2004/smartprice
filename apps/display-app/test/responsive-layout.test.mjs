import test from 'node:test';
import assert from 'node:assert/strict';
import ts from 'typescript';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const APP_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function loadComputeBoardLayout() {
  const layoutPath = path.resolve(
    APP_DIR,
    'src/features/price-board/layout.ts',
  );
  const source = fs.readFileSync(layoutPath, 'utf8');
  const transpiled = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
    },
  });

  const moduleObj = { exports: {} };
  const fn = new vm.Script(transpiled.outputText, { filename: 'layout.js' });
  const context = vm.createContext({
    module: moduleObj,
    exports: moduleObj.exports,
  });
  fn.runInContext(context);
  return moduleObj.exports.computeBoardLayout;
}

const computeBoardLayout = loadComputeBoardLayout();

const RESOLUTIONS = [
  { name: 'HD 720p (32"-40" TV)', width: 1280, height: 720 },
  { name: 'WXGA 768p (32" TV)', width: 1366, height: 768 },
  { name: 'Full HD 1080p (43"-55" TV)', width: 1920, height: 1080 },
  { name: 'QHD 1440p (55"-65" TV)', width: 2560, height: 1440 },
  { name: '4K UHD 2160p (65"-75"+ TV)', width: 3840, height: 2160 },
];

test('computeBoardLayout adapts dynamically across HD, 768p, FHD, QHD, and 4K without vertical clipping', () => {
  const results = RESOLUTIONS.map((res) => {
    const metrics = computeBoardLayout({
      viewportWidth: res.width,
      viewportHeight: res.height,
      configuredRowsPerPage: 12,
      hasBilingualSubline: true,
    });

    // Total chrome + table height must fit inside viewportHeight without clipping
    const chromeHeight =
      metrics.outerPadYPx * 2 +
      metrics.sectionGapPx * 2 +
      metrics.headerPadYPx * 2 +
      Math.max(metrics.logoBoxSizePx, metrics.storeNamePx * 1.3 + metrics.titleEnPx * 1.35) +
      metrics.footerPadYPx * 2 +
      metrics.badgeTextPx * 2 +
      metrics.tableHeaderHeightPx;

    const totalUsedHeight = chromeHeight + metrics.rowsPerPage * metrics.rowHeightPx;
    assert.ok(
      totalUsedHeight <= res.height + 4,
      `${res.name}: used height ${totalUsedHeight}px exceeds viewport ${res.height}px`,
    );
    assert.ok(metrics.rowsPerPage >= 4, `${res.name}: expected at least 4 rows/page`);
    assert.ok(metrics.outerPadXPx <= 20, `${res.name}: unexpected wide left/right border spacing`);
    assert.ok(metrics.gridTemplateColumns.includes('54%'), `${res.name}: expected SRS 3-column layout`);
    assert.ok(metrics.pricePx >= 19, `${res.name}: price font too small`);

    return { res, metrics };
  });

  // Font & row sizing must scale proportionally upward from 720p -> 1080p -> 4K
  const hd = results[0].metrics;
  const fhd = results[2].metrics;
  const uhd = results[4].metrics;

  assert.ok(hd.pricePx < fhd.pricePx && fhd.pricePx < uhd.pricePx);
  assert.ok(hd.productEnPx < fhd.productEnPx && fhd.productEnPx < uhd.productEnPx);
  assert.ok(hd.rowHeightPx < fhd.rowHeightPx && fhd.rowHeightPx < uhd.rowHeightPx);
});

test('computeBoardLayout handles narrow split-screen and measured table heights safely', () => {
  const narrow = computeBoardLayout({
    viewportWidth: 800,
    viewportHeight: 600,
    configuredRowsPerPage: 10,
    hasBilingualSubline: true,
  });
  assert.equal(narrow.compactMeta, true);
  assert.ok(narrow.gridTemplateColumns.includes('32%'));

  const tightContainer = computeBoardLayout({
    viewportWidth: 1280,
    viewportHeight: 720,
    measuredTableHeight: 420,
    configuredRowsPerPage: 20,
    hasBilingualSubline: true,
  });
  const bodySpace = 420 - tightContainer.tableHeaderHeightPx;
  assert.ok(tightContainer.rowsPerPage * tightContainer.rowHeightPx <= bodySpace);
  assert.ok(tightContainer.rowsPerPage < 20);
});

test('computeBoardLayout supports split-screen promotional image panel across all 5 TV resolutions', () => {
  for (const res of RESOLUTIONS) {
    const splitMetrics = computeBoardLayout({
      viewportWidth: res.width,
      viewportHeight: res.height,
      configuredRowsPerPage: 10,
      hasBilingualSubline: true,
      hasPromoPanel: true,
    });
    assert.ok(splitMetrics.rowsPerPage >= 4, `${res.name}: split-screen rows/page too small`);
    assert.ok(splitMetrics.gridTemplateColumns.includes('50%'));
    assert.ok(splitMetrics.pricePx >= 19, `${res.name}: split pricePx too small`);
  }
});

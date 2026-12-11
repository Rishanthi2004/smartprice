import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import vm from 'node:vm';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import * as esbuild from 'esbuild';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const APP_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function loadPriceBoardView() {
  const entry = path.resolve(APP_DIR, 'src/features/price-board/PriceBoardView.tsx');
  const result = esbuild.buildSync({
    entryPoints: [entry],
    bundle: true,
    write: false,
    platform: 'node',
    format: 'cjs',
    jsx: 'automatic',
    external: ['react', 'react-dom', 'react/jsx-runtime'],
  });

  const code = result.outputFiles[0].text;
  const moduleObj = { exports: {} };
  const script = new vm.Script(code, { filename: 'PriceBoardView.cjs' });
  const ctx = vm.createContext({
    module: moduleObj,
    exports: moduleObj.exports,
    require: (id) => {
      if (id === 'react' || id === 'react-dom' || id === 'react/jsx-runtime') {
        return require(id);
      }
      throw new Error(`Unexpected external import in test: ${id}`);
    },
    Intl,
    Math,
    Date,
    Number,
    Array,
    Set,
    Boolean,
    Promise,
  });
  script.runInContext(ctx);
  return moduleObj.exports.PriceBoardView;
}

const PriceBoardView = loadPriceBoardView();

function makeSampleProducts(count = 24) {
  return Array.from({ length: count }, (_, i) => {
    const idx = i + 1;
    const isOffer = idx % 3 === 0;
    return {
      id: `prod-${idx}`,
      name: `Extra Long Organic Ponni Boiled Rice Grade A Pack ${idx} / ஆர்கானிக் பொன்னி புழுங்கல் அரிசி ${idx}`,
      name_en: `Extra Long Organic Ponni Boiled Rice Grade A Pack ${idx}`,
      name_ta: `ஆர்கானிக் பொன்னி புழுங்கல் அரிசி ${idx}`,
      unit: idx % 2 === 0 ? '1 KG' : '500 ML',
      selling_price: 120 + idx * 5,
      offer_price: isOffer ? 105 + idx * 5 : null,
      display_enabled: true,
      display_order: idx,
      category_name: idx <= 12 ? 'Rice & Grains / அரிசி' : 'Oils / எண்ணெய்',
    };
  });
}

function makeDataset(overrides = {}) {
  return {
    dataset_version: 7,
    generated_at: '2026-12-09T07:00:00.000Z',
    store: {
      name: 'Sri Murugan Mart',
      logo_url: null,
      language_mode: 'EN_TA',
      ...(overrides.store || {}),
    },
    settings: {
      layout: 'FULL_PRICE_LIST',
      page_duration_seconds: 180,
      rows_per_page: 10,
      scroll_speed: 1,
      footer_text: 'Fresh daily prices',
      ...(overrides.settings || {}),
    },
    products: overrides.products ?? makeSampleProducts(24),
  };
}

test('renders bilingual TV board across all 5 SRS target resolutions with pagination and offers', () => {
  const resolutions = [
    { width: 1280, height: 720 },
    { width: 1366, height: 768 },
    { width: 1920, height: 1080 },
    { width: 2560, height: 1440 },
    { width: 3840, height: 2160 },
  ];

  const dataset = makeDataset();

  for (const vp of resolutions) {
    const html = renderToStaticMarkup(
      React.createElement(PriceBoardView, {
        dataset,
        fallbackStoreName: 'Sri Murugan Mart',
        deviceCode: 'TV-01',
        isOnline: true,
        isSyncing: false,
        lastSyncAt: '2026-12-09T07:05:00.000Z',
        initialViewport: vp,
      }),
    );

    assert.match(html, /TODAY&#x27;S PRODUCT PRICE LIST|TODAY'S PRODUCT PRICE LIST/);
    assert.match(html, /இன்றைய பொருட்கள் விலைப்பட்டியல்/);
    assert.match(html, /Sri Murugan Mart/);
    assert.match(html, /ஆர்கானிக் பொன்னி புழுங்கல் அரிசி 1/);
    assert.match(html, /₹/);
    assert.match(html, /OFFER/);
    assert.match(html, /1 \/ \d+/); // multi-page pagination indicator
    assert.match(html, /overflow-hidden/);
    assert.match(html, /minmax\(0, 54%\)/);
    assert.doesNotMatch(html, /data-promo-panel="true"/);

    // Split-screen mode when promotional Display Image is uploaded
    const splitDataset = makeDataset({
      settings: {
        promo_image_url: 'https://cdn.example.com/store-offer-poster.jpg',
      },
    });
    const splitHtml = renderToStaticMarkup(
      React.createElement(PriceBoardView, {
        dataset: splitDataset,
        fallbackStoreName: 'Sri Murugan Mart',
        deviceCode: 'TV-01',
        isOnline: true,
        isSyncing: false,
        lastSyncAt: '2026-12-09T07:05:00.000Z',
        initialViewport: vp,
      }),
    );
    assert.match(splitHtml, /data-promo-panel="true"/);
    assert.match(splitHtml, /src="https:\/\/cdn\.example\.com\/store-offer-poster\.jpg"/);
    assert.match(splitHtml, /w-\[65%\]/);
    assert.match(splitHtml, /w-\[35%\]/);
    assert.match(
      splitHtml,
      /data-promo-backdrop="true"[^>]*scale-110 object-cover object-center blur-xl/,
    );
    assert.match(
      splitHtml,
      /data-promo-main="true"[^>]*absolute inset-0 z-10 block h-full w-full object-contain object-center/,
    );
    assert.match(splitHtml, /minmax\(0, 50%\)/);
    assert.match(splitHtml, /1 \/ \d+/);
    assert.match(splitHtml, /ஆர்கானிக் பொன்னி புழுங்கல் அரிசி 1/);
  }
});

test('supports portrait, landscape, and square uploaded images without cropping or white card wrappers', () => {
  const aspectSamples = [
    {
      label: 'portrait',
      src: `data:image/svg+xml;base64,${Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="600" height="1000"></svg>').toString('base64')}`,
    },
    {
      label: 'landscape',
      src: `data:image/svg+xml;base64,${Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="600"></svg>').toString('base64')}`,
    },
    {
      label: 'square',
      src: `data:image/svg+xml;base64,${Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="800" height="800"></svg>').toString('base64')}`,
    },
  ];

  for (const sample of aspectSamples) {
    const html = renderToStaticMarkup(
      React.createElement(PriceBoardView, {
        dataset: makeDataset({
          settings: { promo_image_url: sample.src },
        }),
        fallbackStoreName: 'Sri Murugan Mart',
        deviceCode: 'TV-01',
        isOnline: true,
        isSyncing: false,
        lastSyncAt: '2026-12-09T07:05:00.000Z',
        initialViewport: { width: 1920, height: 1080 },
      }),
    );

    assert.ok(html.includes(sample.src), `${sample.label}: missing uploaded image src`);
    assert.match(html, /data-promo-backdrop="true"/, `${sample.label}: missing blurred backdrop`);
    assert.match(html, /data-promo-main="true"[^>]*object-contain/, `${sample.label}: main image must use object-contain`);
    assert.doesNotMatch(html, /<aside[^>]*bg-white/, `${sample.label}: aside must not use white card background`);
    assert.doesNotMatch(html, /<aside[^>]*p-/, `${sample.label}: aside must not have padding`);
  }
});

test('renders EN, TA, and EN_TA language configurations accurately', () => {
  const enHtml = renderToStaticMarkup(
    React.createElement(PriceBoardView, {
      dataset: makeDataset({ store: { language_mode: 'EN' }, products: makeSampleProducts(4) }),
      fallbackStoreName: 'Sri Murugan Mart',
      deviceCode: 'TV-EN',
      isOnline: true,
      isSyncing: false,
      lastSyncAt: '2026-12-09T07:05:00.000Z',
      initialViewport: { width: 1920, height: 1080 },
    }),
  );
  assert.match(enHtml, />Product Name</);
  assert.match(enHtml, />Unit</);
  assert.match(enHtml, />Price \(₹\)</);
  assert.doesNotMatch(enHtml, /பொருளின் பெயர்/);

  const taHtml = renderToStaticMarkup(
    React.createElement(PriceBoardView, {
      dataset: makeDataset({ store: { language_mode: 'TA' }, products: makeSampleProducts(4) }),
      fallbackStoreName: 'Sri Murugan Mart',
      deviceCode: 'TV-TA',
      isOnline: true,
      isSyncing: false,
      lastSyncAt: '2026-12-09T07:05:00.000Z',
      initialViewport: { width: 1920, height: 1080 },
    }),
  );
  assert.match(taHtml, />பொருளின் பெயர்</);
  assert.match(taHtml, />அளவு</);
  assert.match(taHtml, />விலை \(₹\)</);
  assert.match(taHtml, /lang="ta"/);
  assert.match(taHtml, /ஆர்கானிக் பொன்னி புழுங்கல் அரிசி 1/);

  const bilingualHtml = renderToStaticMarkup(
    React.createElement(PriceBoardView, {
      dataset: makeDataset({ store: { language_mode: 'EN_TA' }, products: makeSampleProducts(4) }),
      fallbackStoreName: 'Sri Murugan Mart',
      deviceCode: 'TV-BI',
      isOnline: true,
      isSyncing: false,
      lastSyncAt: '2026-12-09T07:05:00.000Z',
      initialViewport: { width: 1920, height: 1080 },
    }),
  );
  assert.match(bilingualHtml, /Product Name \/ பொருளின் பெயர்/);
  assert.match(bilingualHtml, /Extra Long Organic Ponni Boiled Rice Grade A Pack 1/);
  assert.match(bilingualHtml, /ஆர்கானிக் பொன்னி புழுங்கல் அரிசி 1/);
});

test('renders empty, loading, online, syncing, and offline cached states cleanly', () => {
  const loadingHtml = renderToStaticMarkup(
    React.createElement(PriceBoardView, {
      dataset: null,
      fallbackStoreName: 'Sri Murugan Mart',
      deviceCode: 'TV-01',
      isOnline: true,
      isSyncing: true,
      lastSyncAt: null,
      initialViewport: { width: 1920, height: 1080 },
    }),
  );
  assert.match(loadingHtml, /Synchronizing store price list/);
  assert.match(loadingHtml, /SYNCING/);

  const emptyHtml = renderToStaticMarkup(
    React.createElement(PriceBoardView, {
      dataset: makeDataset({ products: [] }),
      fallbackStoreName: 'Sri Murugan Mart',
      deviceCode: 'TV-01',
      isOnline: true,
      isSyncing: false,
      lastSyncAt: '2026-12-09T07:05:00.000Z',
      initialViewport: { width: 1920, height: 1080 },
    }),
  );
  assert.match(emptyHtml, /No products published yet/);
  assert.match(emptyHtml, /இதுவரை பொருட்கள் வெளியிடப்படவில்லை/);
  assert.match(emptyHtml, /ONLINE/);

  const offlineHtml = renderToStaticMarkup(
    React.createElement(PriceBoardView, {
      dataset: makeDataset({ products: makeSampleProducts(6) }),
      fallbackStoreName: 'Sri Murugan Mart',
      deviceCode: 'TV-01',
      isOnline: false,
      isSyncing: false,
      lastSyncAt: '2026-12-09T07:05:00.000Z',
      initialViewport: { width: 1920, height: 1080 },
    }),
  );
  assert.match(offlineHtml, /OFFLINE • CACHED/);
  assert.match(offlineHtml, /Last Updated:/);
  assert.match(offlineHtml, /Extra Long Organic Ponni Boiled Rice Grade A Pack 1/);
});

test('renders single static Display Image, rotating multiple Display Images, and full-width price list when zero enabled images exist', () => {
  const oneImageHtml = renderToStaticMarkup(
    React.createElement(PriceBoardView, {
      dataset: makeDataset({
        products: makeSampleProducts(8),
        settings: {
          promo_images: [
            {
              id: 'img-1',
              image_url: 'https://cdn.example.com/slide1.jpg',
              duration_seconds: 120,
              enabled: true,
              sort_order: 0,
            },
            {
              id: 'img-off',
              image_url: 'https://cdn.example.com/disabled.jpg',
              duration_seconds: 120,
              enabled: false,
              sort_order: 1,
            },
          ],
          image_display_duration_seconds: 120,
          image_transition_ms: 600,
        },
      }),
      fallbackStoreName: 'Sri Murugan Mart',
      deviceCode: 'TV-01',
      isOnline: true,
      isSyncing: false,
      lastSyncAt: '2026-12-09T07:05:00.000Z',
      initialViewport: { width: 1920, height: 1080 },
    }),
  );
  assert.ok(oneImageHtml.includes('data-promo-slide-count="1"'));
  assert.ok(oneImageHtml.includes('data-promo-rotating="false"'));
  assert.ok(oneImageHtml.includes('https://cdn.example.com/slide1.jpg'));
  assert.ok(!oneImageHtml.includes('https://cdn.example.com/disabled.jpg'));

  const multiImageHtml = renderToStaticMarkup(
    React.createElement(PriceBoardView, {
      dataset: makeDataset({
        products: makeSampleProducts(8),
        settings: {
          promo_images: [
            {
              id: 'img-1',
              image_url: 'https://cdn.example.com/slide1.jpg',
              duration_seconds: 60,
              enabled: true,
              sort_order: 0,
            },
            {
              id: 'img-2',
              image_url: 'https://cdn.example.com/slide2.webp',
              duration_seconds: 180,
              enabled: true,
              sort_order: 1,
            },
          ],
          image_transition_ms: 900,
        },
      }),
      fallbackStoreName: 'Sri Murugan Mart',
      deviceCode: 'TV-01',
      isOnline: true,
      isSyncing: false,
      lastSyncAt: '2026-12-09T07:05:00.000Z',
      initialViewport: { width: 1920, height: 1080 },
    }),
  );
  assert.ok(multiImageHtml.includes('data-promo-slide-count="2"'));
  assert.ok(multiImageHtml.includes('data-promo-rotating="true"'));
  assert.ok(multiImageHtml.includes('--promo-transition-ms:900ms'));

  const noImageHtml = renderToStaticMarkup(
    React.createElement(PriceBoardView, {
      dataset: makeDataset({
        products: makeSampleProducts(8),
        settings: { promo_images: [] },
      }),
      fallbackStoreName: 'Sri Murugan Mart',
      deviceCode: 'TV-01',
      isOnline: true,
      isSyncing: false,
      lastSyncAt: '2026-12-09T07:05:00.000Z',
      initialViewport: { width: 1920, height: 1080 },
    }),
  );
  assert.ok(!noImageHtml.includes('data-promo-panel="true"'));
});

test('renders product offer price with strikethrough selling price & auto savings, or only selling price when no offer exists', () => {
  const withOfferHtml = renderToStaticMarkup(
    React.createElement(PriceBoardView, {
      dataset: makeDataset({
        products: [
          {
            id: 'prod-with-offer',
            name: 'Basmati Rice / பாசுமதி அரிசி',
            name_en: 'Basmati Rice',
            name_ta: 'பாசுமதி அரிசி',
            unit: '1 KG',
            selling_price: 120,
            offer_price: 95,
            display_enabled: true,
            display_order: 1,
            category_name: 'Rice',
          },
        ],
      }),
      fallbackStoreName: 'Sri Murugan Mart',
      deviceCode: 'TV-01',
      isOnline: true,
      isSyncing: false,
      lastSyncAt: '2026-12-10T05:00:00.000Z',
      initialViewport: { width: 1920, height: 1080 },
    }),
  );

  assert.ok(withOfferHtml.includes('OFFER'));
  assert.ok(withOfferHtml.includes('₹95.00'));
  assert.ok(withOfferHtml.includes('₹120.00'));
  assert.ok(withOfferHtml.includes('line-through'));
  assert.ok(withOfferHtml.includes('Save ₹25.00'));

  const noOfferHtml = renderToStaticMarkup(
    React.createElement(PriceBoardView, {
      dataset: makeDataset({
        products: [
          {
            id: 'prod-no-offer',
            name: 'Toor Dal / துவரம் பருப்பு',
            name_en: 'Toor Dal',
            name_ta: 'துவரம் பருப்பு',
            unit: '1 KG',
            selling_price: 160,
            offer_price: null,
            display_enabled: true,
            display_order: 1,
            category_name: 'Pulses',
          },
        ],
      }),
      fallbackStoreName: 'Sri Murugan Mart',
      deviceCode: 'TV-01',
      isOnline: true,
      isSyncing: false,
      lastSyncAt: '2026-12-10T05:00:00.000Z',
      initialViewport: { width: 1920, height: 1080 },
    }),
  );

  assert.ok(noOfferHtml.includes('₹160.00'));
  assert.ok(!noOfferHtml.includes('Save ₹'));
  assert.ok(!noOfferHtml.includes('line-through'));
});

test('renders uploaded product image before product name on TV rows and omits thumbnail when missing', () => {
  const withImageHtml = renderToStaticMarkup(
    React.createElement(PriceBoardView, {
      dataset: makeDataset({
        products: [
          {
            id: 'prod-img',
            name: 'Coconut Oil / தேங்காய் எண்ணெய்',
            name_en: 'Coconut Oil',
            name_ta: 'தேங்காய் எண்ணெய்',
            unit: '1 Ltr',
            selling_price: 200,
            offer_price: null,
            image_url: 'https://cdn.example.com/coconut-oil.jpg',
            display_enabled: true,
            display_order: 1,
            category_name: 'Oils',
          },
          {
            id: 'prod-plain',
            name: 'White Sugar / சர்க்கரை',
            name_en: 'White Sugar',
            name_ta: 'சர்க்கரை',
            unit: '1 KG',
            selling_price: 50,
            offer_price: null,
            image_url: null,
            display_enabled: true,
            display_order: 2,
            category_name: 'Groceries',
          },
        ],
      }),
      fallbackStoreName: 'Sri Murugan Mart',
      deviceCode: 'TV-01',
      isOnline: true,
      isSyncing: false,
      lastSyncAt: '2026-12-10T05:00:00.000Z',
      initialViewport: { width: 1920, height: 1080 },
    }),
  );

  const thumbIndex = withImageHtml.indexOf('data-product-thumb="true"');
  const imgIndex = withImageHtml.indexOf('https://cdn.example.com/coconut-oil.jpg');
  const nameIndex = withImageHtml.indexOf('Coconut Oil');
  assert.ok(thumbIndex !== -1 && imgIndex !== -1 && nameIndex !== -1);
  assert.ok(imgIndex < nameIndex, 'Product image should appear before product name');
  assert.equal(withImageHtml.match(/data-product-thumb="true"/g)?.length, 1);
});

test('applies selected display_theme across header, table heading, borders, price highlights, and buttons with green default', () => {
  const defaultHtml = renderToStaticMarkup(
    React.createElement(PriceBoardView, {
      dataset: makeDataset(),
      fallbackStoreName: 'Sri Murugan Mart',
      deviceCode: 'TV-01',
      isOnline: true,
      isSyncing: false,
      lastSyncAt: '2026-12-10T05:00:00.000Z',
      initialViewport: { width: 1920, height: 1080 },
    }),
  );
  assert.ok(defaultHtml.includes('data-display-theme="green"'));

  const expectedPaletteSnippets = [
    { id: 'green', headerHex: '#059669', highlightHex: '#047857' },
    { id: 'blue', headerHex: '#2563EB', highlightHex: '#1D4ED8' },
    { id: 'purple', headerHex: '#7C3AED', highlightHex: '#6D28D9' },
    { id: 'orange', headerHex: '#EA580C', highlightHex: '#C2410C' },
    { id: 'red', headerHex: '#DC2626', highlightHex: '#B91C1C' },
    { id: 'teal', headerHex: '#0D9488', highlightHex: '#0F766E' },
    { id: 'pink', headerHex: '#DB2777', highlightHex: '#BE185D' },
    { id: 'brown', headerHex: '#78350F', highlightHex: '#78350F' },
    { id: 'black', headerHex: '#0F172A', highlightHex: '#0F172A' },
  ];

  for (const theme of expectedPaletteSnippets) {
    const html = renderToStaticMarkup(
      React.createElement(PriceBoardView, {
        dataset: makeDataset({
          settings: {
            layout: 'FULL_PRICE_LIST',
            page_duration_seconds: 180,
            rows_per_page: 10,
            scroll_speed: 1,
            footer_text: 'Store Footer Message',
            display_theme: theme.id,
          },
        }),
        fallbackStoreName: 'Sri Murugan Mart',
        deviceCode: 'TV-01',
        isOnline: true,
        isSyncing: false,
        lastSyncAt: '2026-12-10T05:00:00.000Z',
        initialViewport: { width: 1920, height: 1080 },
      }),
    );

    assert.ok(html.includes(`data-display-theme="${theme.id}"`));
    assert.ok(html.includes(theme.headerHex));
    assert.ok(html.includes(theme.highlightHex));
  }
});

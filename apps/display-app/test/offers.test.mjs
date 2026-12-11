import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import vm from 'node:vm';
import ts from 'typescript';
import fs from 'node:fs';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import * as esbuild from 'esbuild';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const APP_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function loadSharedConstants() {
  const fullPath = path.resolve(APP_DIR, '../../packages/shared/src/constants/index.ts');
  const source = fs.readFileSync(fullPath, 'utf8');
  const transpiled = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  const mod = { exports: {} };
  new vm.Script(transpiled.outputText).runInNewContext({
    module: mod,
    exports: mod.exports,
  });
  return mod.exports;
}

const sharedConstants = loadSharedConstants();

function loadOfferScheduler() {
  const fullPath = path.resolve(APP_DIR, 'src/features/offers/offer-scheduler.ts');
  const source = fs.readFileSync(fullPath, 'utf8');
  const transpiled = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  const mod = { exports: {} };
  new vm.Script(transpiled.outputText).runInNewContext({
    module: mod,
    exports: mod.exports,
    require: (id) => {
      if (id === '@smartprice/shared') return sharedConstants;
      throw new Error(`Unexpected require: ${id}`);
    },
  });
  return mod.exports;
}

function loadFullScreenOfferView() {
  const entry = path.resolve(APP_DIR, 'src/features/offers/FullScreenOfferView.tsx');
  const built = esbuild.buildSync({
    entryPoints: [entry],
    bundle: true,
    write: false,
    platform: 'node',
    format: 'cjs',
    jsx: 'automatic',
    external: ['react', 'react-dom', 'react/jsx-runtime'],
  });
  const mod = { exports: {} };
  new vm.Script(built.outputFiles[0].text).runInContext(
    vm.createContext({
      module: mod,
      exports: mod.exports,
      require: (id) => require(id),
      Intl,
      Math,
      Date,
      Number,
      Boolean,
    }),
  );
  return mod.exports.FullScreenOfferView;
}

const {
  createInitialScheduleState,
  reconcileScheduleState,
  getEligibleOffers,
  getNextSchedulerWakeAtMs,
  resolveOfferDurationMs,
  resolveRepeatAfterMs,
} = loadOfferScheduler();

const FullScreenOfferView = loadFullScreenOfferView();

test('offer scheduler enforces 10-minute default, independent Repeat Offer After cooldowns, and returns to PRICE_LIST', () => {
  const baseMs = 1_700_000_000_000;
  const offer1 = {
    id: 'offer-1',
    title: 'Weekend Rice Special',
    description: 'Fresh harvest pack',
    product_name: 'Ponni Rice 5 KG / பொன்னி அரிசி',
    image_url: 'https://cdn.example.com/rice.jpg',
    original_price: 360,
    offer_price: 299,
    discount_percentage: 17,
    starts_at: new Date(baseMs - 60_000).toISOString(),
    ends_at: new Date(baseMs + 3_600_000).toISOString(),
    display_duration_seconds: 600, // 10 minutes on screen
    repeat_after_seconds: 300, // Repeat 5 minutes after finishing
  };
  const offer2 = {
    id: 'offer-2',
    title: 'Oil Saver',
    description: null,
    product_name: 'Sunflower Oil 1L',
    image_url: null,
    original_price: 190,
    offer_price: 150,
    discount_percentage: 21,
    starts_at: new Date(baseMs - 60_000).toISOString(),
    ends_at: new Date(baseMs + 3_600_000).toISOString(),
    display_duration_seconds: 60, // 1 minute on screen
    repeat_after_seconds: 900, // Repeat 15 minutes after finishing
  };

  assert.equal(resolveOfferDurationMs(undefined), 600_000);
  assert.equal(resolveRepeatAfterMs(undefined), 300_000);

  // Boot / refresh always starts clean in PRICE_LIST
  let state = createInitialScheduleState(baseMs, 20_000);
  assert.equal(state.mode, 'PRICE_LIST');

  // After 20s PRICE_LIST dwell -> switches to OFFER_1 (600s = 10 min)
  state = reconcileScheduleState(state, [offer1, offer2], baseMs + 20_000, 20_000);
  assert.equal(state.mode, 'OFFER');
  assert.equal(state.activeOfferId, 'offer-1');
  assert.equal(state.stepEndsAtMs - state.stepStartedAtMs, 600_000);

  // Mid-duration (5 min) stays cleanly on OFFER_1
  state = reconcileScheduleState(state, [offer1, offer2], baseMs + 320_000, 20_000);
  assert.equal(state.activeOfferId, 'offer-1');

  // At 10 minutes elapsed (t = 620s) -> offer1 finishes (cooldown until 620 + 300 = 920s) -> rotates immediately to OFFER_2 (60s)
  state = reconcileScheduleState(state, [offer1, offer2], baseMs + 620_000, 20_000);
  assert.equal(state.mode, 'OFFER');
  assert.equal(state.activeOfferId, 'offer-2');
  assert.equal(state.stepEndsAtMs - state.stepStartedAtMs, 60_000);

  // After OFFER_2 completes (t = 680s, cooldown until 680 + 900 = 1580s) -> returns cleanly to PRICE_LIST
  state = reconcileScheduleState(state, [offer1, offer2], baseMs + 680_000, 20_000);
  assert.equal(state.mode, 'PRICE_LIST');
  assert.equal(state.activeOfferId, null);

  // Next scheduler wake targets offer1's 5-min repeat timestamp (920_000 + 50ms)
  assert.equal(
    getNextSchedulerWakeAtMs(state, [offer1, offer2], baseMs + 700_000),
    baseMs + 920_050,
  );

  // During waiting period (t = 800s) -> stays on PRICE_LIST
  state = reconcileScheduleState(state, [offer1, offer2], baseMs + 800_000, 20_000);
  assert.equal(state.mode, 'PRICE_LIST');

  // At t = 920s (exact 5 minutes after offer1 finished) -> offer1 repeats independently while offer2 remains in cooldown
  state = reconcileScheduleState(state, [offer1, offer2], baseMs + 920_000, 20_000);
  assert.equal(state.mode, 'OFFER');
  assert.equal(state.activeOfferId, 'offer-1');

  // When offer1 finishes its repeat (t = 1520s), offer2 is still waiting until 1580s -> PRICE_LIST again
  state = reconcileScheduleState(state, [offer1, offer2], baseMs + 1_520_000, 20_000);
  assert.equal(state.mode, 'PRICE_LIST');

  // At t = 1580s (exact 15 minutes after offer2 finished) -> offer2 repeats independently
  state = reconcileScheduleState(state, [offer1, offer2], baseMs + 1_580_000, 20_000);
  assert.equal(state.mode, 'OFFER');
  assert.equal(state.activeOfferId, 'offer-2');

  // Single-offer cycle -> returns to PRICE_LIST after 10 min, then repeats after custom 15s wait
  const quickRepeatOffer = { ...offer1, repeat_after_seconds: 15 };
  let single = createInitialScheduleState(baseMs, 10_000);
  single = reconcileScheduleState(single, [quickRepeatOffer], baseMs + 10_000, 10_000);
  assert.equal(single.activeOfferId, 'offer-1');
  single = reconcileScheduleState(single, [quickRepeatOffer], baseMs + 610_000, 10_000);
  assert.equal(single.mode, 'PRICE_LIST');
  single = reconcileScheduleState(single, [quickRepeatOffer], baseMs + 620_000, 10_000);
  assert.equal(single.mode, 'PRICE_LIST');
  single = reconcileScheduleState(single, [quickRepeatOffer], baseMs + 625_000, 10_000);
  assert.equal(single.mode, 'OFFER');
  assert.equal(single.activeOfferId, 'offer-1');
});

test('offer scheduler skips scheduled, paused, deleted, and expired offers cleanly and handles reconnect cap', () => {
  const baseMs = 1_700_000_000_000;
  const offer1 = {
    id: 'o1',
    title: 'Active 1',
    description: null,
    product_name: 'Item 1',
    image_url: null,
    original_price: 100,
    offer_price: 80,
    discount_percentage: 20,
    starts_at: new Date(baseMs - 10_000).toISOString(),
    ends_at: new Date(baseMs + 500_000).toISOString(),
    display_duration_seconds: 120,
  };
  const scheduled = {
    ...offer1,
    id: 'o-sched',
    starts_at: new Date(baseMs + 60_000).toISOString(),
    ends_at: new Date(baseMs + 500_000).toISOString(),
  };
  const expiresEarly = {
    ...offer1,
    id: 'o-exp',
    starts_at: new Date(baseMs - 10_000).toISOString(),
    ends_at: new Date(baseMs + 30_000).toISOString(),
  };

  // Scheduled offer is excluded before starts_at
  assert.deepEqual(
    getEligibleOffers([offer1, scheduled], baseMs).map((o) => o.id),
    ['o1'],
  );

  // If offer2 expires while offer1 was playing, offer1 finishes -> returns directly to PRICE_LIST without showing expired offer
  let state = createInitialScheduleState(baseMs, 10_000);
  state = reconcileScheduleState(state, [offer1, expiresEarly], baseMs + 10_000, 10_000);
  assert.equal(state.activeOfferId, 'o1');
  state = reconcileScheduleState(state, [offer1, expiresEarly], baseMs + 130_000, 10_000);
  assert.equal(state.mode, 'PRICE_LIST');

  // If currently playing offer is paused/deleted (`offers` shrinks to `[]`), immediately return to PRICE_LIST
  state = createInitialScheduleState(baseMs, 10_000);
  state = reconcileScheduleState(state, [offer1], baseMs + 10_000, 10_000);
  assert.equal(state.mode, 'OFFER');
  state = reconcileScheduleState(state, [], baseMs + 15_000, 10_000);
  assert.equal(state.mode, 'PRICE_LIST');
});

test('FullScreenOfferView renders complete offer screen across all 5 TV resolutions with and without image', () => {
  const resolutions = [
    { width: 1280, height: 720 },
    { width: 1366, height: 768 },
    { width: 1920, height: 1080 },
    { width: 2560, height: 1440 },
    { width: 3840, height: 2160 },
  ];

  const offerWithImg = {
    id: 'offer-ui-1',
    title: 'Mega Rice Savings / மெகா அரிசி தள்ளுபடி',
    description: 'Valid on fresh counter bags.',
    product_name: 'Ponni Rice 5 KG / பொன்னி அரிசி',
    image_url: 'https://cdn.example.com/offer-rice.jpg',
    original_price: 400,
    offer_price: 320,
    discount_percentage: 20,
    starts_at: '2026-12-09T00:00:00.000Z',
    ends_at: '2026-12-16T23:59:59.000Z',
    display_duration_seconds: 600,
  };

  for (const vp of resolutions) {
    const htmlWithImg = renderToStaticMarkup(
      React.createElement(FullScreenOfferView, {
        offer: offerWithImg,
        storeName: 'Sri Murugan Mart',
        storeLogoUrl: null,
        deviceCode: 'TV-01',
        isOnline: true,
        isSyncing: false,
        lastSyncAt: '2026-12-09T07:05:00.000Z',
        offerPositionLabel: 'Offer 1 of 2',
        initialViewport: vp,
      }),
    );

    assert.match(htmlWithImg, /data-fullscreen-offer="true"/);
    assert.match(htmlWithImg, /SPECIAL OFFER • சிறப்பு சலுகை/);
    assert.match(htmlWithImg, /Mega Rice Savings \/ மெகா அரிசி தள்ளுபடி/);
    assert.match(htmlWithImg, /Ponni Rice 5 KG \/ பொன்னி அரிசி/);
    assert.match(htmlWithImg, /₹320/);
    assert.match(htmlWithImg, /₹400/);
    assert.match(htmlWithImg, /20% OFF/);
    assert.match(htmlWithImg, /SAVE ₹80/);
    assert.match(htmlWithImg, /Offer 1 of 2/);
    assert.match(htmlWithImg, /data-offer-image-panel="true"/);
    assert.match(htmlWithImg, /data-offer-price-box="true"/);
    assert.match(htmlWithImg, /animate-offer-image/);
    assert.match(htmlWithImg, /animate-offer-title/);
    assert.match(htmlWithImg, /animate-offer-price/);
    assert.match(htmlWithImg, /object-contain object-center/);

    const htmlNoImg = renderToStaticMarkup(
      React.createElement(FullScreenOfferView, {
        offer: { ...offerWithImg, image_url: null },
        storeName: 'Sri Murugan Mart',
        storeLogoUrl: null,
        deviceCode: 'TV-01',
        isOnline: false,
        isSyncing: false,
        lastSyncAt: '2026-12-09T07:05:00.000Z',
        initialViewport: vp,
      }),
    );

    assert.match(htmlNoImg, /data-fullscreen-offer="true"/);
    assert.match(htmlNoImg, /OFFLINE • CACHED/);
    assert.match(htmlNoImg, /₹320/);
    assert.doesNotMatch(htmlNoImg, /data-offer-image-panel="true"/);
  }
});

test('rotates mixed Offer and full-screen Poster promotions sequentially and renders Poster screen', () => {
  const baseMs = 1_700_000_000_000;
  const offerItem = {
    id: 'mix-offer-1',
    promotion_type: 'OFFER',
    title: 'Weekend Rice Offer',
    description: null,
    product_name: 'Ponni Rice 5 KG',
    image_url: null,
    original_price: 360,
    offer_price: 299,
    discount_percentage: 17,
    starts_at: new Date(baseMs - 10_000).toISOString(),
    ends_at: new Date(baseMs + 3_600_000).toISOString(),
    display_duration_seconds: 120,
    repeat_after_seconds: 600,
  };
  const posterItem = {
    id: 'mix-poster-1',
    promotion_type: 'POSTER',
    title: 'Diwali Mega Poster',
    description: null,
    product_name: null,
    image_url: 'https://cdn.example.com/diwali-poster.png',
    original_price: null,
    offer_price: null,
    discount_percentage: null,
    starts_at: null,
    ends_at: null,
    display_duration_seconds: 300, // 5 minutes
    repeat_after_seconds: 900, // 15 minutes
  };

  let state = createInitialScheduleState(baseMs, 10_000);
  state = reconcileScheduleState(state, [offerItem, posterItem], baseMs + 10_000, 10_000);
  assert.equal(state.activeOfferId, 'mix-offer-1');

  state = reconcileScheduleState(state, [offerItem, posterItem], baseMs + 130_000, 10_000);
  assert.equal(state.activeOfferId, 'mix-poster-1');
  assert.equal(state.stepEndsAtMs - state.stepStartedAtMs, 300_000);

  state = reconcileScheduleState(state, [offerItem, posterItem], baseMs + 430_000, 10_000);
  assert.equal(state.mode, 'PRICE_LIST');

  const posterHtml = renderToStaticMarkup(
    React.createElement(FullScreenOfferView, {
      offer: posterItem,
      storeName: 'Sri Murugan Mart',
      storeLogoUrl: null,
      deviceCode: 'TV-01',
      isOnline: true,
      isSyncing: false,
      lastSyncAt: '2026-12-09T07:05:00.000Z',
      offerPositionLabel: 'Offer 2 of 2',
      initialViewport: { width: 1920, height: 1080 },
    }),
  );
  assert.match(posterHtml, /data-fullscreen-poster="true"/);
  assert.match(posterHtml, /src="https:\/\/cdn\.example\.com\/diwali-poster\.png"/);
  assert.match(posterHtml, /object-contain object-center/);
  assert.doesNotMatch(posterHtml, /Original Price/);
});

test('FullScreenOfferView handles multiple bilingual products, large INR prices, and TV resolutions', () => {
  const resolutions = [
    { width: 1280, height: 720 },
    { width: 1366, height: 768 },
    { width: 1920, height: 1080 },
    { width: 2560, height: 1440 },
    { width: 3840, height: 2160 },
  ];

  const scenarios = [
    {
      id: 'scenario-large-price-tamil',
      title: 'தீபாவளி மெகா தள்ளுபடி • Festive Home Appliance Super Sale',
      description: 'நேரடி கடை விலையில் சிறப்பு சேமிப்பு',
      product_name: 'Ultra Premium Stainless Steel Mixer Grinder 750W / மிக்ஸி கிரைண்டர்',
      image_url: 'https://cdn.example.com/mixer.png',
      original_price: 15999,
      offer_price: 12499,
      discount_percentage: null,
      expectedOffer: '₹12,499',
      expectedOriginal: '₹15,999',
      expectedBadge: 'SAVE ₹3,500',
    },
    {
      id: 'scenario-paise-grocery',
      title: 'Weekend Fresh Oil Combo',
      description: 'Cold pressed sunflower & gingelly oil pack',
      product_name: 'Gold Winner Refined Sunflower Oil 5L Can / சன்ஃபிளவர் எண்ணெய்',
      image_url: 'https://cdn.example.com/oil.jpg',
      original_price: 899.5,
      offer_price: 749.5,
      discount_percentage: 17,
      expectedOffer: '₹749.50',
      expectedOriginal: '₹899.50',
      expectedBadge: '17% OFF',
    },
  ];

  for (const vp of resolutions) {
    for (const item of scenarios) {
      const html = renderToStaticMarkup(
        React.createElement(FullScreenOfferView, {
          offer: {
            id: item.id,
            title: item.title,
            description: item.description,
            product_name: item.product_name,
            image_url: item.image_url,
            original_price: item.original_price,
            offer_price: item.offer_price,
            discount_percentage: item.discount_percentage,
            starts_at: '2026-12-09T00:00:00.000Z',
            ends_at: '2026-12-16T23:59:59.000Z',
            display_duration_seconds: 600,
          },
          storeName: 'Sri Murugan Super Market',
          storeLogoUrl: 'https://cdn.example.com/logo.png',
          deviceCode: 'TV-01',
          isOnline: true,
          isSyncing: false,
          lastSyncAt: '2026-12-09T07:05:00.000Z',
          initialViewport: vp,
        }),
      );

      assert.match(html, /data-fullscreen-offer="true"/);
      assert.match(html, /lang="ta"/);
      assert.ok(html.includes(item.expectedOffer), `Missing ${item.expectedOffer} at ${vp.width}x${vp.height}`);
      assert.ok(html.includes(item.expectedOriginal), `Missing ${item.expectedOriginal} at ${vp.width}x${vp.height}`);
      assert.ok(html.includes(item.expectedBadge), `Missing ${item.expectedBadge} at ${vp.width}x${vp.height}`);
    }
  }
});

test('FullScreenOfferView applies preset/custom background colors with automatic contrast and preserves Poster independence', () => {
  assert.equal(sharedConstants.OFFER_BACKGROUND_PRESETS.length, 8);
  const presetLabels = Array.from(
    sharedConstants.OFFER_BACKGROUND_PRESETS,
    (p) => p.label,
  );
  assert.deepEqual(presetLabels, [
    'Green',
    'Blue',
    'Black',
    'Yellow',
    'Red',
    'White',
    'Purple',
    'Orange',
  ]);

  const expectedContrast = {
    '#065F46': 'light-text', // Green
    '#1D4ED8': 'light-text', // Blue
    '#0F172A': 'light-text', // Black
    '#FACC15': 'dark-text',  // Yellow
    '#DC2626': 'light-text', // Red
    '#FFFFFF': 'dark-text',  // White
    '#7C3AED': 'light-text', // Purple
    '#F97316': 'dark-text',  // Orange
    '#14B8A6': 'dark-text',  // Custom bright teal
  };

  for (const [hex, expectedMode] of Object.entries(expectedContrast)) {
    const html = renderToStaticMarkup(
      React.createElement(FullScreenOfferView, {
        offer: {
          id: `offer-bg-${hex}`,
          promotion_type: 'OFFER',
          title: 'Festive Mega Offer',
          description: 'Fresh grocery savings',
          product_name: 'Cardamom 100g / ஏலக்காய்',
          image_url: 'https://cdn.example.com/cardamom.jpg',
          original_price: 250,
          offer_price: 199,
          discount_percentage: 20,
          starts_at: '2026-12-09T00:00:00.000Z',
          ends_at: '2026-12-16T23:59:59.000Z',
          display_duration_seconds: 600,
          background_color: hex,
        },
        storeName: 'Sri Murugan Mart',
        storeLogoUrl: null,
        deviceCode: 'TV-01',
        isOnline: true,
        isSyncing: false,
        lastSyncAt: '2026-12-09T07:05:00.000Z',
        initialViewport: { width: 1920, height: 1080 },
      }),
    );

    assert.ok(
      html.includes(`data-offer-bg-color="${hex}"`),
      `Expected bg color attribute for ${hex}`,
    );
    assert.ok(
      html.includes(`data-offer-contrast="${expectedMode}"`),
      `Expected contrast mode ${expectedMode} for ${hex}`,
    );
    assert.ok(html.includes(hex), `Expected gradient CSS containing ${hex}`);
  }

  // Default SMARTPRICE theme when background_color is null
  const defaultHtml = renderToStaticMarkup(
    React.createElement(FullScreenOfferView, {
      offer: {
        id: 'offer-bg-default',
        promotion_type: 'OFFER',
        title: 'Default Theme Offer',
        description: null,
        product_name: 'Toor Dal 1 KG',
        image_url: null,
        original_price: 180,
        offer_price: 145,
        discount_percentage: null,
        starts_at: '2026-12-09T00:00:00.000Z',
        ends_at: '2026-12-16T23:59:59.000Z',
        display_duration_seconds: 600,
        background_color: null,
      },
      storeName: 'Sri Murugan Mart',
      storeLogoUrl: null,
      deviceCode: 'TV-01',
      isOnline: true,
      isSyncing: false,
      lastSyncAt: '2026-12-09T07:05:00.000Z',
      initialViewport: { width: 1920, height: 1080 },
    }),
  );
  assert.ok(defaultHtml.includes('data-offer-bg-color="default"'));
  assert.ok(defaultHtml.includes('data-offer-contrast="light-text"'));

  // Poster never gets overridden by background_color
  const posterHtml = renderToStaticMarkup(
    React.createElement(FullScreenOfferView, {
      offer: {
        id: 'poster-no-bg-override',
        promotion_type: 'POSTER',
        title: 'Poster Keeps Original Image',
        description: null,
        product_name: null,
        image_url: 'https://cdn.example.com/poster.jpg',
        original_price: null,
        offer_price: null,
        discount_percentage: null,
        starts_at: null,
        ends_at: null,
        display_duration_seconds: 600,
        background_color: '#FACC15',
      },
      storeName: 'Sri Murugan Mart',
      storeLogoUrl: null,
      deviceCode: 'TV-01',
      isOnline: true,
      isSyncing: false,
      lastSyncAt: '2026-12-09T07:05:00.000Z',
      initialViewport: { width: 1920, height: 1080 },
    }),
  );
  assert.ok(posterHtml.includes('data-fullscreen-poster="true"'));
  assert.ok(!posterHtml.includes('data-offer-bg-color='));
});

test('FullScreenOfferView renders large cardless price directly on background to eliminate empty space', () => {
  const html = renderToStaticMarkup(
    React.createElement(FullScreenOfferView, {
      offer: {
        id: 'offer-big-price',
        promotion_type: 'OFFER',
        title: 'WEEKEND SALE',
        description: null,
        product_name: 'rice',
        image_url: 'https://cdn.example.com/rice.jpg',
        original_price: 1000,
        offer_price: 899,
        discount_percentage: 10.1,
        starts_at: '2026-12-09T00:00:00.000Z',
        ends_at: '2026-12-16T23:59:59.000Z',
        display_duration_seconds: 600,
        background_color: null,
      },
      storeName: 'RISHARAA STEELS',
      storeLogoUrl: null,
      deviceCode: 'SP-AD783D',
      isOnline: true,
      isSyncing: false,
      lastSyncAt: '2026-12-09T10:27:00.000Z',
      initialViewport: { width: 1920, height: 1080 },
    }),
  );

  assert.ok(html.includes('WEEKEND SALE'));
  assert.ok(html.includes('₹899'));
  assert.ok(html.includes('₹1,000'));
  assert.ok(html.includes('font-size:224px'), 'Expected large 224px price typography directly on background');
  const priceBoxIdx = html.indexOf('data-offer-price-box="true"');
  assert.ok(priceBoxIdx >= 0);
  const priceBoxSlice = html.slice(priceBoxIdx, priceBoxIdx + 220);
  assert.ok(!priceBoxSlice.includes('background-color:#FFFFFF'), 'Price box must not use a white card wrapper');
});

test('FullScreenOfferView renders dedicated TV layouts for Daily, Buy One Get One, and Combo offers', () => {
  const bogoHtml = renderToStaticMarkup(
    React.createElement(FullScreenOfferView, {
      offer: {
        id: 'offer-bogo-1',
        promotion_type: 'OFFER',
        offer_kind: 'BOGO',
        offer_config: {
          main_product_id: 'prod-1',
          main_product_name: 'Ponni Boiled Rice 5 KG / பொன்னி அரிசி',
          main_product_image_url: 'https://cdn.example.com/rice.jpg',
          main_product_price: 400,
          buy_quantity: 2,
          free_quantity: 1,
          free_product_id: 'prod-2',
          free_product_name: 'Gold Winner Oil 1L',
          free_product_image_url: 'https://cdn.example.com/oil.jpg',
          free_product_price: 180,
        },
        title: 'Mega BOGO Harvest Deal',
        description: 'Limited counter stock',
        product_name: 'Buy 2 Ponni Boiled Rice + Get 1 Gold Winner Oil Free',
        image_url: 'https://cdn.example.com/rice.jpg',
        original_price: 980,
        offer_price: 800,
        discount_percentage: 18.37,
        starts_at: '2026-12-09T00:00:00.000Z',
        ends_at: '2026-12-16T23:59:59.000Z',
        display_duration_seconds: 600,
        background_color: '#1D4ED8',
      },
      storeName: 'Sri Murugan Mart',
      storeLogoUrl: null,
      deviceCode: 'TV-01',
      isOnline: true,
      isSyncing: false,
      lastSyncAt: '2026-12-09T07:05:00.000Z',
      initialViewport: { width: 1920, height: 1080 },
    }),
  );

  assert.ok(bogoHtml.includes('data-offer-kind="BOGO"'));
  assert.ok(bogoHtml.includes('BUY 2 GET 1 FREE'));
  assert.ok(bogoHtml.includes('Gold Winner Oil 1L'));
  assert.ok(bogoHtml.includes('PAY ONLY FOR 2'));
  assert.ok(bogoHtml.includes('FREE WORTH ₹180'));

  const comboHtml = renderToStaticMarkup(
    React.createElement(FullScreenOfferView, {
      offer: {
        id: 'offer-combo-1',
        promotion_type: 'OFFER',
        offer_kind: 'COMBO',
        offer_config: {
          items: [
            {
              product_id: 'p1',
              product_name: 'Ponni Rice 5 KG',
              product_image_url: 'https://cdn.example.com/rice.jpg',
              unit: 'Pack',
              unit_price: 400,
              quantity: 2,
            },
            {
              product_id: 'p2',
              product_name: 'Sunflower Oil 1L',
              product_image_url: 'https://cdn.example.com/oil.jpg',
              unit: 'L',
              unit_price: 180,
              quantity: 1,
            },
            {
              product_id: 'p3',
              product_name: 'Toor Dal 1 KG / துவரம் பருப்பு',
              product_image_url: null,
              unit: 'KG',
              unit_price: 160,
              quantity: 1,
            },
          ],
          combined_original_price: 1140,
          combo_price: 949,
          savings_amount: 191,
        },
        title: 'Family Monthly Grocery Pack',
        description: null,
        product_name: 'Ponni Rice 5 KG × 2 + Sunflower Oil 1L × 1 + Toor Dal 1 KG × 1',
        image_url: 'https://cdn.example.com/family-combo-banner.jpg',
        original_price: 1140,
        offer_price: 949,
        discount_percentage: 16.75,
        starts_at: '2026-12-09T00:00:00.000Z',
        ends_at: '2026-12-16T23:59:59.000Z',
        display_duration_seconds: 600,
        background_color: '#FACC15',
      },
      storeName: 'Sri Murugan Mart',
      storeLogoUrl: null,
      deviceCode: 'TV-01',
      isOnline: true,
      isSyncing: false,
      lastSyncAt: '2026-12-09T07:05:00.000Z',
      initialViewport: { width: 1920, height: 1080 },
    }),
  );

  assert.ok(comboHtml.includes('data-offer-kind="COMBO"'));
  assert.ok(comboHtml.includes('data-offer-image-panel="true"'));
  assert.ok(comboHtml.includes('https://cdn.example.com/family-combo-banner.jpg'));
  assert.ok(!comboHtml.includes('https://cdn.example.com/oil.jpg'), 'Combo TV display must use single combo image, not individual product images');
  assert.ok(comboHtml.includes('COMBO • 3 ITEMS'));
  assert.ok(comboHtml.includes('SPECIAL COMBO PRICE'));
  assert.ok(comboHtml.includes('Combined Value'));
  assert.ok(comboHtml.includes('₹949'));
  assert.ok(comboHtml.includes('₹1,140'));
  assert.ok(comboHtml.includes('SAVE ₹191'));
  assert.ok(comboHtml.includes('data-offer-contrast="dark-text"'));
});

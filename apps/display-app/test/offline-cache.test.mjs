import test from 'node:test';
import assert from 'node:assert/strict';

const storeMap = new Map();
globalThis.localStorage = {
  getItem: (k) => (storeMap.has(k) ? storeMap.get(k) : null),
  setItem: (k, v) => {
    storeMap.set(k, String(v));
  },
  removeItem: (k) => {
    storeMap.delete(k);
  },
  clear: () => {
    storeMap.clear();
  },
};

const {
  clearCachedDataset,
  isValidDisplayDataset,
  loadCachedDataset,
  loadLastSyncAt,
  saveCachedDataset,
  saveLastSyncAt,
} = await import('../src/services/storage.ts');

test('Display App offline cache: atomic validation, restart persistence, and device/store isolation', () => {
  storeMap.clear();

  const validDataset = {
    dataset_version: 5,
    generated_at: '2026-12-09T04:00:00.000Z',
    store: {
      name: 'Sri Murugan Store / ஸ்ரீ முருகன் ஸ்டோர்',
      logo_url: null,
      language_mode: 'EN_TA',
    },
    settings: {
      layout: 'FULL_PRICE_LIST',
      page_duration_seconds: 12,
      rows_per_page: 10,
      scroll_speed: 1,
      footer_text: 'Taxes included',
      promo_image_url: 'data:image/jpeg;base64,/9j/4AAQSkZJRg==',
      display_theme: 'purple',
    },
    products: [
      {
        id: 'prod-1',
        name: 'Ponni Rice / பொன்னி அரிசி',
        name_en: 'Ponni Rice',
        name_ta: 'பொன்னி அரிசி',
        unit: '1 KG',
        selling_price: 68,
        offer_price: 62,
        display_enabled: true,
        display_order: 1,
        category_id: 'cat-1',
        category_name: 'Rice / அரிசி',
      },
    ],
    offers: [
      {
        id: 'offer-cache-1',
        promotion_type: 'OFFER',
        title: 'Cached Weekend Deal',
        description: 'Fresh harvest special',
        product_name: 'Ponni Rice 5 KG',
        image_url: null,
        original_price: 360,
        offer_price: 299,
        discount_percentage: 16.94,
        starts_at: '2026-12-09T00:00:00.000Z',
        ends_at: '2026-12-16T23:59:59.000Z',
        display_duration_seconds: 600,
        repeat_after_seconds: 1800,
      },
      {
        id: 'poster-cache-1',
        promotion_type: 'POSTER',
        title: 'Cached Poster Banner',
        description: null,
        product_name: null,
        image_url: 'data:image/png;base64,iVBORw0KGgo=',
        original_price: null,
        offer_price: null,
        discount_percentage: null,
        starts_at: null,
        ends_at: null,
        display_duration_seconds: 300,
        repeat_after_seconds: 600,
      },
    ],
  };

  // 1. Save valid dataset for Device A in Store A
  assert.equal(isValidDisplayDataset(validDataset), true);
  assert.equal(saveCachedDataset('store-a', 'device-a', validDataset), true);
  saveLastSyncAt('store-a', 'device-a', '2026-12-09T04:00:05.000Z');

  // 2. Corrupt/incomplete payloads are rejected and NEVER overwrite existing valid cache
  assert.equal(saveCachedDataset('store-a', 'device-a', null), false);
  assert.equal(
    saveCachedDataset('store-a', 'device-a', {
      ...validDataset,
      products: [{ id: 'bad', name: 'Broken', unit: 'KG', selling_price: -5 }],
    }),
    false,
  );

  // 3. Simulate app restart while offline: Device A loads its preserved dataset & sync time
  const reloadedA = loadCachedDataset('store-a', 'device-a');
  assert.ok(reloadedA);
  assert.equal(reloadedA.dataset_version, 5);
  assert.equal(reloadedA.products[0].name_ta, 'பொன்னி அரிசி');
  assert.equal(reloadedA.offers?.[0]?.id, 'offer-cache-1');
  assert.equal(reloadedA.offers?.[0]?.display_duration_seconds, 600);
  assert.equal(reloadedA.offers?.[0]?.repeat_after_seconds, 1800);
  assert.equal(reloadedA.offers?.[1]?.repeat_after_seconds, 600);
  assert.equal(
    reloadedA.settings.promo_image_url,
    'data:image/jpeg;base64,/9j/4AAQSkZJRg==',
  );
  assert.equal(loadLastSyncAt('store-a', 'device-a'), '2026-12-09T04:00:05.000Z');

  // 4. Device/Store isolation: Device B or Store B cannot read Device A's cache
  assert.equal(loadCachedDataset('store-b', 'device-b'), null);
  assert.equal(loadCachedDataset('store-a', 'device-b'), null);
  assert.equal(loadLastSyncAt('store-b', 'device-b'), null);

  // 5. Clearing Device A cache removes only Device A's cache
  clearCachedDataset('store-a', 'device-a');
  assert.equal(loadCachedDataset('store-a', 'device-a'), null);
  assert.equal(loadLastSyncAt('store-a', 'device-a'), null);
});

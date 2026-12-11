import type {
  PreviewCategory,
  PreviewDisplayDevice,
  PreviewProduct,
  RecentPriceChangeItem,
} from '@smartprice/shared';

/**
 * Isolated UI preview datasets used strictly on screens whose CRUD endpoints
 * are scheduled for the next development phase (Categories, Products, Displays, Price History).
 */
export const PREVIEW_CATEGORIES: PreviewCategory[] = [
  {
    id: 'cat-1',
    category_name: 'Rice & Grains / அரிசி & தானியங்கள்',
    sort_order: 1,
    is_active: true,
    product_count: 14,
  },
  {
    id: 'cat-2',
    category_name: 'Groceries / மளிகை பொருட்கள்',
    sort_order: 2,
    is_active: true,
    product_count: 26,
  },
  {
    id: 'cat-3',
    category_name: 'Oils & Spices / எண்ணெய் & மசாலா',
    sort_order: 3,
    is_active: true,
    product_count: 18,
  },
  {
    id: 'cat-4',
    category_name: 'Seasonal Specials / பருவகால சிறப்பு',
    sort_order: 4,
    is_active: false,
    product_count: 4,
  },
];

export const PREVIEW_PRODUCTS: PreviewProduct[] = [
  {
    id: 'prod-1',
    sku: 'RICE-001',
    product_name: 'Ponni Boiled Rice / பொன்னி புழுங்கல் அரிசி',
    category_name: 'Rice & Grains / அரிசி & தானியங்கள்',
    unit: '1 KG',
    selling_price: 64.0,
    offer_price: 59.0,
    is_active: true,
    display_enabled: true,
  },
  {
    id: 'prod-2',
    sku: 'DAL-001',
    product_name: 'Toor Dal / துவரம் பருப்பு',
    category_name: 'Rice & Grains / அரிசி & தானியங்கள்',
    unit: '1 KG',
    selling_price: 168.0,
    offer_price: null,
    is_active: true,
    display_enabled: true,
  },
  {
    id: 'prod-3',
    sku: 'SUG-001',
    product_name: 'White Sugar / சர்க்கரை',
    category_name: 'Groceries / மளிகை பொருட்கள்',
    unit: '1 KG',
    selling_price: 48.0,
    offer_price: 45.0,
    is_active: true,
    display_enabled: true,
  },
  {
    id: 'prod-4',
    sku: 'OIL-001',
    product_name: 'Gingelly Oil / நல்லெண்ணெய்',
    category_name: 'Oils & Spices / எண்ணெய் & மசாலா',
    unit: '1 L',
    selling_price: 360.0,
    offer_price: 345.0,
    is_active: true,
    display_enabled: true,
  },
  {
    id: 'prod-5',
    sku: 'SALT-001',
    product_name: 'Crystal Salt / கல் உப்பு',
    category_name: 'Groceries / மளிகை பொருட்கள்',
    unit: '1 KG',
    selling_price: 24.0,
    offer_price: null,
    is_active: false,
    display_enabled: false,
  },
];

export const PREVIEW_DISPLAYS: PreviewDisplayDevice[] = [
  {
    id: 'disp-1',
    device_name: 'Main Billing Counter 43" TV',
    device_code: 'SP-TV-01',
    status: 'ONLINE',
    last_sync_at: '2026-12-08T09:15:00Z',
    app_version: '1.0.0',
  },
  {
    id: 'disp-2',
    device_name: 'Grocery Aisle Display',
    device_code: 'SP-TV-02',
    status: 'OFFLINE',
    last_sync_at: '2026-12-08T08:40:00Z',
    app_version: '1.0.0',
  },
];

export const PREVIEW_PRICE_HISTORY: Array<RecentPriceChangeItem & { change_source: string }> = [
  {
    id: 'hist-1',
    product_id: 'prod-3',
    product_name: 'White Sugar / சர்க்கரை',
    unit: '1 KG',
    old_selling_price: 45.0,
    new_selling_price: 48.0,
    old_offer_price: null,
    new_offer_price: 45.0,
    changed_by_name: 'Store Owner',
    changed_at: '2026-12-08T09:10:00Z',
    change_source: 'OWNER_WEB',
  },
  {
    id: 'hist-2',
    product_id: 'prod-1',
    product_name: 'Ponni Boiled Rice / பொன்னி புழுங்கல் அரிசி',
    unit: '1 KG',
    old_selling_price: 62.0,
    new_selling_price: 64.0,
    old_offer_price: 58.0,
    new_offer_price: 59.0,
    changed_by_name: 'Store Owner',
    changed_at: '2026-12-08T08:25:00Z',
    change_source: 'OWNER_WEB',
  },
  {
    id: 'hist-3',
    product_id: 'prod-4',
    product_name: 'Gingelly Oil / நல்லெண்ணெய்',
    unit: '1 L',
    old_selling_price: 350.0,
    new_selling_price: 360.0,
    old_offer_price: null,
    new_offer_price: 345.0,
    changed_by_name: 'Store Owner',
    changed_at: '2026-12-07T14:00:00Z',
    change_source: 'OWNER_WEB',
  },
];

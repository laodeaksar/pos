import type {
  BundleRecord,
  CartDraftItem,
  ProductRecord,
  StoreSettingsRecord,
} from '@/lib/db/schema';
import type { CompletedTransactionDetail } from '@/lib/db/transactions.repo';

export type DesignSystemGroupId =
  | 'fondasi'
  | 'aksi-status'
  | 'formulir'
  | 'navigasi-data'
  | 'overlay-umpan-balik'
  | 'komponen-pos';

export interface DesignSystemSectionMeta {
  id: string;
  title: string;
  group: DesignSystemGroupId;
  groupLabel: string;
  summary: string;
  keywords: string[];
}

export const DESIGN_SYSTEM_GROUPS: Array<{ id: DesignSystemGroupId; label: string }> = [
  { id: 'fondasi', label: 'Fondasi' },
  { id: 'aksi-status', label: 'Aksi & Status' },
  { id: 'formulir', label: 'Formulir & Input' },
  { id: 'navigasi-data', label: 'Navigasi & Data' },
  { id: 'overlay-umpan-balik', label: 'Overlay & Umpan Balik' },
  { id: 'komponen-pos', label: 'Komponen POS' },
];

export const DESIGN_SYSTEM_SECTIONS: DesignSystemSectionMeta[] = [
  {
    id: 'warna',
    title: 'Token Warna',
    group: 'fondasi',
    groupLabel: 'Fondasi',
    summary: 'Token warna semantik StyleX adaptif light-dark(oklch) untuk permukaan, aksen, dan status.',
    keywords: ['color', 'warna', 'token', 'theme', 'dark', 'light', 'primary', 'surface', 'oklch'],
  },
  {
    id: 'tipografi',
    title: 'Tipografi & Radius',
    group: 'fondasi',
    groupLabel: 'Fondasi',
    summary: 'Skala huruf Geist, angka tabular Geist Mono, serta token radius sudut dan border 1px.',
    keywords: ['typography', 'tipografi', 'font', 'geist', 'mono', 'tabular', 'radius', 'border'],
  },
  {
    id: 'tombol',
    title: 'Button, IconButton, ActionMenu & GuideButton',
    group: 'aksi-status',
    groupLabel: 'Aksi & Status',
    summary: 'Seluruh varian tombol, tombol ikon, menu aksi mengambang, dan tombol panduan modal.',
    keywords: ['button', 'tombol', 'iconbutton', 'actionmenu', 'guidebutton', 'panduan', 'menu', 'aksi', 'cta', 'primary', 'outline', 'ghost'],
  },
  {
    id: 'status-badge',
    title: 'Badge, Stok & Sinkronisasi',
    group: 'aksi-status',
    groupLabel: 'Aksi & Status',
    summary: 'Label status semantik, indikator ketersediaan stok, dan status koneksi offline-first.',
    keywords: ['badge', 'stockbadge', 'stok', 'sync', 'sinkronisasi', 'offline', 'online', 'status'],
  },
  {
    id: 'alert-card',
    title: 'Alert, Card, StatCard & PageHeader',
    group: 'aksi-status',
    groupLabel: 'Aksi & Status',
    summary: 'Notifikasi inline, kartu ringkasan KPI terpadu, wadah konten, dan struktur kepala halaman.',
    keywords: ['alert', 'card', 'statcard', 'kpi', 'ringkasan', 'pageheader', 'peringatan', 'kartu', 'header'],
  },
  {
    id: 'input-teks',
    title: 'Input Teks, Angka, Telepon & Sandi',
    group: 'formulir',
    groupLabel: 'Formulir & Input',
    summary: 'TextInput, NumberInput Rupiah, PhoneInput Indonesia, serta PasswordInput (termasuk meter kekuatan sandi & mode PIN).',
    keywords: ['textinput', 'numberinput', 'phoneinput', 'telepon', 'passwordinput', 'strength', 'meter', 'popover', 'pin', 'input', 'formulir', 'rupiah'],
  },
  {
    id: 'input-seleksi',
    title: 'Pencarian, Select, Kalender & Saklar',
    group: 'formulir',
    groupLabel: 'Formulir & Input',
    summary: 'SearchInput dengan saran, Select dropdown, Calendar popover, Checkbox, Toggle, dan ToggleField.',
    keywords: ['searchinput', 'select', 'calendar', 'kalender', 'checkbox', 'toggle', 'switch', 'filter'],
  },
  {
    id: 'tabs-datatable',
    title: 'Tabs, MoneyText & DataTable',
    group: 'navigasi-data',
    groupLabel: 'Navigasi & Data',
    summary: 'Kontrol tab tersegmentasi, pemformat nominal Rupiah tabular, tabel sortir/paginasi, dan kondisi kosong/muat.',
    keywords: ['tabs', 'moneytext', 'datatable', 'tabel', 'sorting', 'pagination', 'emptystate', 'loading'],
  },
  {
    id: 'overlay-feedback',
    title: 'Modal, FormModal, Toast & Konfirmasi',
    group: 'overlay-umpan-balik',
    groupLabel: 'Overlay & Umpan Balik',
    summary: 'Demo langsung dialog standar, modal formulir, notifikasi toast, dan dialog konfirmasi.',
    keywords: ['modal', 'formmodal', 'toast', 'confirm', 'konfirmasi', 'dialog', 'overlay'],
  },
  {
    id: 'pos-katalog-keranjang',
    title: 'ProductCard, BundleCard & CartItemRow',
    group: 'komponen-pos',
    groupLabel: 'Komponen POS',
    summary: 'Sandbox interaktif kartu produk tanpa pergeseran judul, kartu paket promo, dan baris keranjang.',
    keywords: ['productcard', 'bundlecard', 'cartitemrow', 'kasir', 'pos', 'keranjang', 'paket'],
  },
  {
    id: 'pos-struk',
    title: 'Pratinjau Struk Termal (58 mm)',
    group: 'komponen-pos',
    groupLabel: 'Komponen POS',
    summary: 'Komponen ReceiptPreview siap cetak dengan lebar kertas standar 58 mm.',
    keywords: ['receipt', 'receiptpreview', 'struk', 'thermal', '58mm', 'cetak'],
  },
];

const FIXTURE_NOW = '2026-12-24T08:30:00.000Z';

export const SAMPLE_CATEGORY_MAP = new Map<string, string>([
  ['ds-cat-minuman', 'Minuman'],
  ['ds-cat-sembako', 'Sembako'],
  ['ds-cat-roti', 'Roti & Kudapan'],
]);

export const SAMPLE_PRODUCTS: ProductRecord[] = [
  {
    id: 'ds-prod-1',
    sku: 'KOP-250',
    barcode: '8990001001',
    name: 'Kopi Susu Gula Aren Botol 250 ml',
    category_id: 'ds-cat-minuman',
    price: 15000,
    pack_size: 12,
    pack_price: 170000,
    wholesale_price: 156000,
    wholesale_min_qty: 3,
    last_purchase_cost: 9200,
    stock_on_hand: 28,
    low_stock_threshold: 5,
    is_active: true,
    version: 1,
    created_at: FIXTURE_NOW,
    updated_at: FIXTURE_NOW,
    deleted_at: null,
  },
  {
    id: 'ds-prod-2',
    sku: 'BRS-005',
    barcode: '8990001002',
    name: 'Beras Pulen Premium 5 kg',
    category_id: 'ds-cat-sembako',
    base_unit: 'kg',
    price: 15000,
    pack_size: 5,
    pack_price: 74500,
    wholesale_price: 71000,
    wholesale_min_qty: 2,
    last_purchase_cost: 13000,
    stock_on_hand: 4,
    low_stock_threshold: 5,
    is_active: true,
    version: 1,
    created_at: FIXTURE_NOW,
    updated_at: FIXTURE_NOW,
    deleted_at: null,
  },
  {
    id: 'ds-prod-3',
    sku: 'ROT-012',
    barcode: '8990001003',
    name: 'Roti Tawar Gandum Utuh',
    category_id: 'ds-cat-roti',
    price: 18500,
    wholesale_price: null,
    wholesale_min_qty: null,
    last_purchase_cost: 12500,
    stock_on_hand: 0,
    low_stock_threshold: 5,
    is_active: true,
    version: 1,
    created_at: FIXTURE_NOW,
    updated_at: FIXTURE_NOW,
    deleted_at: null,
  },
  {
    id: 'ds-prod-4',
    sku: 'MYK-002',
    barcode: '8990001004',
    name: 'Minyak Goreng Pouch 2 Liter',
    category_id: 'ds-cat-sembako',
    price: 36000,
    pack_size: 6,
    pack_price: 212000,
    wholesale_price: 204000,
    wholesale_min_qty: 2,
    last_purchase_cost: 31500,
    stock_on_hand: 19,
    low_stock_threshold: 5,
    is_active: true,
    version: 1,
    created_at: FIXTURE_NOW,
    updated_at: FIXTURE_NOW,
    deleted_at: null,
  },
];

export const SAMPLE_PRODUCT_MAP = new Map<string, ProductRecord>(
  SAMPLE_PRODUCTS.map((product) => [product.id, product]),
);

export const SAMPLE_BUNDLES: BundleRecord[] = [
  {
    id: 'ds-bun-1',
    name: 'Paket Sarapan Pagi Hemat',
    items: [
      { product_id: 'ds-prod-1', quantity: 1 },
      { product_id: 'ds-prod-3', quantity: 1 },
    ],
    package_price: 29500,
    is_active: true,
    version: 1,
    created_at: FIXTURE_NOW,
    updated_at: FIXTURE_NOW,
    deleted_at: null,
  },
  {
    id: 'ds-bun-2',
    name: 'Paket Sembako Keluarga',
    items: [
      { product_id: 'ds-prod-2', quantity: 1 },
      { product_id: 'ds-prod-4', quantity: 1 },
    ],
    package_price: 105000,
    is_active: true,
    version: 1,
    created_at: FIXTURE_NOW,
    updated_at: FIXTURE_NOW,
    deleted_at: null,
  },
];

export const INITIAL_SAMPLE_CART: CartDraftItem[] = [
  {
    product_id: 'ds-prod-1',
    quantity: 2,
    discount_type: 'none',
    discount_value: 0,
    price_type: 'retail',
  },
  {
    product_id: 'ds-prod-4',
    quantity: 1,
    discount_type: 'nominal',
    discount_value: 2000,
    discount_reason: 'Promo contoh',
    price_type: 'retail',
  },
];

export interface SampleCatalogRow {
  id: string;
  sku: string;
  name: string;
  category: string;
  price: number;
  stock: number;
  lowStockThreshold: number;
  syncStatus: 'synced' | 'pending';
}

export const SAMPLE_TABLE_ROWS: SampleCatalogRow[] = [
  {
    id: 'row-1',
    sku: 'KOP-250',
    name: 'Kopi Susu Gula Aren Botol 250 ml',
    category: 'Minuman',
    price: 15000,
    stock: 28,
    lowStockThreshold: 5,
    syncStatus: 'synced',
  },
  {
    id: 'row-2',
    sku: 'BRS-005',
    name: 'Beras Pulen Premium 5 kg',
    category: 'Sembako',
    price: 74500,
    stock: 4,
    lowStockThreshold: 5,
    syncStatus: 'pending',
  },
  {
    id: 'row-3',
    sku: 'ROT-012',
    name: 'Roti Tawar Gandum Utuh',
    category: 'Roti & Kudapan',
    price: 18500,
    stock: 0,
    lowStockThreshold: 5,
    syncStatus: 'synced',
  },
  {
    id: 'row-4',
    sku: 'MYK-002',
    name: 'Minyak Goreng Pouch 2 Liter',
    category: 'Sembako',
    price: 36000,
    stock: 19,
    lowStockThreshold: 5,
    syncStatus: 'synced',
  },
  {
    id: 'row-5',
    sku: 'GUL-001',
    name: 'Gula Pasir Kristal Putih 1 kg',
    category: 'Sembako',
    price: 17500,
    stock: 3,
    lowStockThreshold: 5,
    syncStatus: 'pending',
  },
  {
    id: 'row-6',
    sku: 'TEH-350',
    name: 'Teh Melati Botol Dingin 350 ml',
    category: 'Minuman',
    price: 6000,
    stock: 42,
    lowStockThreshold: 10,
    syncStatus: 'synced',
  },
];

export const SAMPLE_RECEIPT_SETTINGS: StoreSettingsRecord = {
  id: 'default',
  store_name: 'Toko Sembako Berkah',
  store_address: 'Jl. Pasar Baru No. 18, Kel. Mekar Jaya',
  store_phone: '0812-3456-7890',
  receipt_footer: 'Terima kasih sudah berbelanja. Simpan struk sebagai bukti pembayaran.',
  tax_enabled: false,
  tax_rate_percent: 0,
  receipt_width_mm: 58,
  default_low_stock_threshold: 5,
  feature_flags: {},
  version: 1,
  updated_at: FIXTURE_NOW,
};

export const SAMPLE_RECEIPT_DETAIL: CompletedTransactionDetail = {
  transaction: {
    id: 'ds-tx-1',
    receipt_number: 'INV-20261224-0018',
    cashier_id: 'ds-cashier-1',
    device_id: 'ds-device-1',
    status: 'completed',
    subtotal: 66000,
    discount_total: 4000,
    tax_total: 0,
    grand_total: 62000,
    payment_method: 'cash',
    amount_received: 100000,
    change_amount: 38000,
    payment_reference: null,
    member_id: 'ds-member-1',
    member_name_snapshot: 'Ibu Sari',
    points_earned: 6,
    points_redeemed: 0,
    points_discount_amount: 0,
    credit_customer_id: null,
    credit_customer_name_snapshot: null,
    sync_status: 'synced',
    created_at: FIXTURE_NOW,
    synced_at: FIXTURE_NOW,
  },
  items: [
    {
      id: 'ds-tx-item-1',
      transaction_id: 'ds-tx-1',
      product_id: 'ds-prod-1',
      product_name_snapshot: 'Kopi Susu Gula Aren Botol 250 ml',
      sku_snapshot: 'KOP-250',
      unit_price_snapshot: 15000,
      price_type: 'retail',
      quantity: 2,
      discount_amount: 0,
      line_total: 30000,
    },
    {
      id: 'ds-tx-item-2',
      transaction_id: 'ds-tx-1',
      product_id: 'ds-prod-4',
      product_name_snapshot: 'Minyak Goreng Pouch 2 Liter',
      sku_snapshot: 'MYK-002',
      unit_price_snapshot: 36000,
      price_type: 'retail',
      quantity: 1,
      discount_amount: 2000,
      line_total: 34000,
    },
  ],
  movements: [],
};

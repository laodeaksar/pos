/**
 * Registri fitur masa depan POS.
 *
 * Setiap fitur masa depan wajib terdaftar di sini sebelum kodenya dibuat.
 * Fitur selalu mati secara bawaan dan hanya menyala bila Admin
 * mengaktifkannya di Pengaturan > Fitur. Fitur berstatus `planned`
 * belum punya kode: saklarnya ditampilkan nonaktif ("Belum tersedia")
 * dan tidak boleh menyala.
 */

export type FeatureStatus = 'planned' | 'beta' | 'stable';

export interface FeatureDefinition {
  key: string;
  label: string;
  description: string;
  status: FeatureStatus;
  requiresOnline: boolean;
}

export const FEATURE_REGISTRY: readonly FeatureDefinition[] = [
  {
    key: 'camera_barcode',
    label: 'Barcode Kamera',
    description: 'Pindai barcode produk memakai kamera HP/tablet, selain scanner fisik.',
    status: 'planned',
    requiresOnline: false,
  },
  {
    key: 'receipt_80mm',
    label: 'Struk 80 mm',
    description: 'Pilihan lebar struk 80 mm untuk printer yang lebih besar dari 58 mm.',
    status: 'planned',
    requiresOnline: false,
  },
  {
    key: 'price_labels',
    label: 'Label Harga Produk',
    description: 'Cetak label nama, harga, dan barcode produk dari halaman Produk.',
    status: 'planned',
    requiresOnline: false,
  },
  {
    key: 'wholesale_price',
    label: 'Harga Grosir',
    description: 'Harga kedua per produk untuk pembelian dalam jumlah tertentu.',
    status: 'planned',
    requiresOnline: false,
  },
  {
    key: 'bundle_promo',
    label: 'Promo Bundle',
    description: 'Paket hemat beberapa produk dengan satu harga paket.',
    status: 'planned',
    requiresOnline: false,
  },
  {
    key: 'loyalty',
    label: 'Member & Poin',
    description: 'Daftar member, poin per transaksi, dan penukaran poin.',
    status: 'planned',
    requiresOnline: false,
  },
  {
    key: 'customer_credit',
    label: 'Utang Pelanggan',
    description: 'Catat utang pelanggan dan pembayaran cicilannya.',
    status: 'planned',
    requiresOnline: false,
  },
  {
    key: 'supplier_purchases',
    label: 'Pembelian Supplier',
    description: 'Barang masuk dari supplier dan catatan utang supplier.',
    status: 'planned',
    requiresOnline: false,
  },
  {
    key: 'cashier_shift',
    label: 'Shift Kasir',
    description: 'Buka/tutup shift, modal awal, dan selisih kas per kasir.',
    status: 'planned',
    requiresOnline: false,
  },
  {
    key: 'advanced_reports',
    label: 'Laporan Lanjutan',
    description: 'Produk terlaris, margin, penjualan per jam/kasir, dan prediksi stok.',
    status: 'planned',
    requiresOnline: false,
  },
] as const;

export type FeatureKey = (typeof FEATURE_REGISTRY)[number]['key'];

export type FeatureFlags = Record<string, boolean>;

const FEATURE_BY_KEY = new Map(FEATURE_REGISTRY.map((feature) => [feature.key, feature]));

export function getFeatureDefinition(key: string): FeatureDefinition | undefined {
  return FEATURE_BY_KEY.get(key);
}

/**
 * Membersihkan nilai saklar dari sumber mana pun (Dexie lama, server,
 * cadangan): hanya kunci terdaftar yang dipertahankan, hanya `true`
 * yang berarti menyala, dan fitur `planned` tidak pernah menyala.
 */
export function normalizeFeatureFlags(input: unknown): FeatureFlags {
  const result: FeatureFlags = {};
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return result;
  }
  for (const [key, value] of Object.entries(input as Record<string, unknown>)) {
    const definition = FEATURE_BY_KEY.get(key);
    if (!definition || definition.status === 'planned') continue;
    if (value === true) {
      result[key] = true;
    }
  }
  return result;
}

export function isFeatureEnabled(
  settings: { feature_flags?: FeatureFlags | null } | null | undefined,
  key: FeatureKey,
): boolean {
  const definition = FEATURE_BY_KEY.get(key);
  if (!definition || definition.status === 'planned') return false;
  return settings?.feature_flags?.[key] === true;
}

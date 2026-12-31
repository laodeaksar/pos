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
    description:
      'Pindai barcode produk memakai kamera HP/tablet/laptop secara offline dengan bingkai bidik, flash, mode beruntun, dan input manual.',
    status: 'stable',
    requiresOnline: false,
  },
  {
    key: 'price_labels',
    label: 'Label Harga Produk',
    description: 'Cetak label nama, harga, dan barcode produk dari halaman Produk.',
    status: 'stable',
    requiresOnline: false,
  },
  {
    key: 'wholesale_price',
    label: 'Harga Grosir',
    description:
      'Harga grosir otomatis per kemasan (karung/pack) saat jumlah kemasan mencapai batas minimum produk.',
    status: 'stable',
    requiresOnline: false,
  },
  {
    key: 'bundle_promo',
    label: 'Promo Bundle',
    description: 'Paket hemat beberapa produk dengan satu harga paket.',
    status: 'stable',
    requiresOnline: false,
  },
  {
    key: 'loyalty',
    label: 'Member & Poin',
    description:
      'Daftar member dan poin loyalitas: 1 poin per Rp10.000 total bersih, 1 poin dapat ditukar potongan Rp100.',
    status: 'stable',
    requiresOnline: false,
  },
  {
    key: 'customer_credit',
    label: 'Utang Pelanggan',
    description:
      'Catat utang pelanggan dan pembayaran cicilannya; transaksi dapat dibayar sebagian dan sisanya menjadi utang.',
    status: 'stable',
    requiresOnline: false,
  },
  {
    key: 'supplier_purchases',
    label: 'Pembelian Supplier',
    description:
      'Barang masuk dari supplier (stok bertambah, harga beli tercatat) dan catatan utang supplier beserta pembayarannya. Khusus Admin.',
    status: 'stable',
    requiresOnline: false,
  },
  {
    key: 'cashier_shift',
    label: 'Shift Kasir',
    description:
      'Buka/tutup shift per kasir dengan modal awal, ringkasan penjualan, dan selisih kas terhitung.',
    status: 'stable',
    requiresOnline: false,
  },
  {
    key: 'advanced_reports',
    label: 'Laporan Lanjutan',
    description:
      'Produk terlaris dan margin, penjualan per jam/kasir, dan prediksi stok menipis dari data lokal di halaman Laporan.',
    status: 'stable',
    requiresOnline: false,
  },

  {
    key: 'full_accounting',
    label: 'Akuntansi Lengkap',
    description:
      'Jurnal manual dan otomatis, buku besar, neraca saldo, laba rugi, dan neraca sederhana di halaman Akuntansi.',
    status: 'stable',
    requiresOnline: false,
  },
  {
    key: 'product_csv_import_export',
    label: 'Impor & Ekspor Produk CSV',
    description:
      'Unduh template/katalog produk ke CSV dan impor atau perbarui harga produk secara massal dengan pratinjau validasi. Khusus Admin.',
    status: 'stable',
    requiresOnline: false,
  },
  {
    key: 'stock_opname',
    label: 'Stock Opname Massal',
    description:
      'Hitung stok fisik banyak produk sekaligus, lihat selisih otomatis, simpan draf offline, dan terapkan penyesuaian stok tercatat. Khusus Admin.',
    status: 'stable',
    requiresOnline: false,
  },
  {
    key: 'cash_drawer_movements',
    label: 'Kas Masuk & Keluar Laci',
    description:
      'Catat kas masuk (tambahan kembalian) dan kas keluar laci selama shift kasir sehingga perhitungan kas seharusnya tetap akurat.',
    status: 'stable',
    requiresOnline: false,
  },
  {
    key: 'split_payment',
    label: 'Pembayaran Campuran (Split)',
    description:
      'Terima satu transaksi dengan kombinasi tunai, transfer manual, dan QRIS manual sekaligus lengkap pada struk dan laporan.',
    status: 'stable',
    requiresOnline: false,
  },
  {
    key: 'flexible_reports_expenses',
    label: 'Laporan Rentang Tanggal & Pengeluaran',
    description:
      'Filter laporan penjualan untuk rentang tanggal bebas dan catat pengeluaran operasional harian ringan dengan laba bersih sederhana.',
    status: 'stable',
    requiresOnline: false,
  },
  {
    key: 'cash_rounding_notes',
    label: 'Pembulatan Tunai & Catatan Pesanan',
    description:
      'Bulatkan total pembayaran tunai tunggal ke kelipatan Rp100 terdekat dan tambahkan catatan pesanan pada struk serta riwayat transaksi.',
    status: 'beta',
    requiresOnline: false,
  },
  {
    key: 'expiry_tracking',
    label: 'Pelacakan Tanggal Kedaluwarsa',
    description:
      'Simpan tanggal kedaluwarsa opsional per produk dan tampilkan peringatan 30 hari sebelum kedaluwarsa di katalog produk dan layar kasir tanpa memblokir transaksi.',
    status: 'beta',
    requiresOnline: false,
  },
  {
    key: 'supplier_returns',
    label: 'Retur Barang ke Supplier',
    description:
      'Catat retur barang dari pembelian supplier dengan pengurangan stok tercatat dan pemotongan sisa utang otomatis. Khusus Admin.',
    status: 'beta',
    requiresOnline: false,
  },

  {
    key: 'qris_connected',
    label: 'QRIS Terhubung Penyedia',
    description: 'Pembayaran QRIS dinamis terkonfirmasi otomatis lewat penyedia pembayaran.',
    status: 'planned',
    requiresOnline: true,
  },
  {
    key: 'multi_branch',
    label: 'Banyak Cabang',
    description: 'Stok dan laporan per cabang, termasuk perpindahan stok antar-cabang.',
    status: 'planned',
    requiresOnline: false,
  },
  {
    key: 'online_store',
    label: 'Toko Online / Aplikasi Pelanggan',
    description: 'Katalog dan pemesanan online untuk pelanggan toko.',
    status: 'planned',
    requiresOnline: true,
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

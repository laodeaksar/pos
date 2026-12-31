import type { DiscountType } from '@/lib/money';

export type SyncStatus = 'pending' | 'synced' | 'failed';
export type OutboxStatus = 'pending' | 'sending' | 'failed' | 'done';
export type PaymentMethod = 'cash' | 'bank_transfer_manual' | 'qris_manual';
export type TransactionStatus = 'completed' | 'refunded' | 'partially_refunded';
export type StockMovementReason =
  | 'initial'
  | 'sale'
  | 'refund'
  | 'adjustment'
  | 'override_sale'
  | 'purchase'
  | 'supplier_return';
export type UserRole = 'admin' | 'cashier';
export type SaleUnit = 'pcs' | 'pack';
/** Satuan dasar produk; stok/transaksi tercatat dalam satuan ini. */
export type BaseUnit = 'pcs' | 'kg' | 'butir' | 'liter';
/** Mode penjualan produk di kasir; absen pada data lama = 'both' (unit dan satuan). */
export type ProductSaleMode = 'both' | 'unit_only' | 'pack_only';

export interface CategoryRecord {
  id: string;
  name: string;
  is_active: boolean;
  version: number;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
  /** Indeks turunan lokal IndexedDB (*search_terms); tidak dikirim ke server/cadangan. */
  search_terms?: string[];
}

export interface ProductRecord {
  id: string;
  sku: string;
  barcode: string | null;
  name: string;
  category_id: string | null;
  price: number;
  /** Harga grosir per kemasan (Karung/Pack/Rak/Jerigen), opsional; null = tidak ada. */
  wholesale_price?: number | null;
  /** Batas minimum jumlah kemasan untuk harga grosir otomatis (>= 1); null = tidak diatur. */
  wholesale_min_qty?: number | null;
  /** Satuan dasar (pcs/kg/butir/liter); absen pada data lama = pcs. */
  base_unit?: BaseUnit;
  /** Isi satuan dasar per pack; null/1 = dijual per satuan saja. Stok selalu satuan dasar. */
  pack_size?: number | null;
  /** Harga khusus per pack opsional (integer Rupiah); null = harga satuan × pack_size. */
  pack_price?: number | null;
  /** Mode jual di kasir: both (unit & satuan), unit_only (satuan dasar saja), pack_only (kemasan saja). */
  sale_mode?: ProductSaleMode;
  /** Diskon tetap produk dalam persen 0-100; otomatis di keranjang. */
  discount_percent?: number | null;
  /**
   * Harga beli terakhir per satuan (fitur supplier_purchases, status stabil);
   * null = belum pernah dibeli dari supplier. Hanya berubah lewat
   * pembelian supplier tercatat (atau pemulihan cadangan awal), bukan
   * edit produk biasa, agar kelak dapat dipakai menghitung margin.
   * Satu pengecualian: Admin dapat mengisi nilai yang masih kosong dari
   * daftar Kelengkapan HPP Akuntansi Lengkap (`fillMissingPurchaseCost`);
   * nilai yang sudah tercatat tidak dapat diubah lewat jalan itu.
   * Riwayat harga beli per pembelian tetap ada di item pembelian.
   */
  last_purchase_cost?: number | null;
  stock_on_hand: number;
  low_stock_threshold: number;
  /** Tanggal kedaluwarsa opsional `YYYY-MM-DD` (fitur expiry_tracking). */
  expiry_date?: string | null;
  is_active: boolean;
  version: number;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
  /** Indeks turunan lokal IndexedDB (*search_terms); tidak dikirim ke server/cadangan. */
  search_terms?: string[];
}

export interface BundleItemRecord {
  product_id: string;
  quantity: number;
}

export interface BundleRecord {
  id: string;
  name: string;
  items: BundleItemRecord[];
  package_price: number;
  is_active: boolean;
  version: number;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
  /** Indeks turunan lokal IndexedDB (*search_terms); tidak dikirim ke server/cadangan. */
  search_terms?: string[];
}

export interface MemberRecord {
  id: string;
  name: string;
  phone: string | null;
  /**
   * Saldo poin. Dapat negatif hanya bila refund mengurangi poin hasil
   * transaksi yang saldonya sudah terpakai; penukaran tetap mensyaratkan
   * saldo cukup.
   */
  points: number;
  is_active: boolean;
  version: number;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
  /** Indeks turunan lokal IndexedDB (*search_terms); tidak dikirim ke server/cadangan. */
  search_terms?: string[];
}

export type PointLedgerReason =
  | 'earn'
  | 'redeem'
  | 'refund_earn_reversal'
  | 'refund_redeem_return'
  | 'manual_adjustment';

/** Riwayat poin append-only; saldo member adalah jumlah delta riwayatnya. */
export interface PointLedgerRecord {
  id: string;
  member_id: string;
  delta: number;
  balance_after: number;
  reason: PointLedgerReason;
  transaction_id: string | null;
  refund_id: string | null;
  actor_id: string;
  note: string | null;
  created_at: string;
  sync_status: SyncStatus;
}

export interface CreditCustomerRecord {
  id: string;
  name: string;
  phone: string | null;
  is_active: boolean;
  version: number;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
  /** Indeks turunan lokal IndexedDB (*search_terms); tidak dikirim ke server/cadangan. */
  search_terms?: string[];
}

export type CustomerCreditSource = 'transaction' | 'manual';
export type CustomerCreditStatus = 'unpaid' | 'partially_paid' | 'settled';

/**
 * Utang pelanggan: catatan terpisah yang merujuk transaksi (atau manual
 * khusus Admin). Transaksi selesai tidak pernah diedit untuk utang.
 * `outstanding_amount` adalah sisa terhitung: principal dikurangi seluruh
 * cicilan dan penyesuaian refund pada `credit_payments`.
 */
export interface CustomerCreditRecord {
  id: string;
  customer_id: string;
  customer_name_snapshot: string;
  transaction_id: string | null;
  source: CustomerCreditSource;
  principal_amount: number;
  outstanding_amount: number;
  status: CustomerCreditStatus;
  /** Jatuh tempo `YYYY-MM-DD`; null = tanpa tempo. */
  due_date?: string | null;
  note: string | null;
  created_by: string;
  version: number;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
  /** Indeks turunan lokal IndexedDB (*search_terms); tidak dikirim ke server/cadangan. */
  search_terms?: string[];
}

export type CreditPaymentKind = 'installment' | 'refund_adjustment';

/**
 * Riwayat pembayaran utang append-only. Cicilan mengurangi sisa sebesar
 * `amount`; penyesuaian refund mengurangi sisa sebesar `amount` (tidak
 * pernah negatif) dan mencatat kelebihan refund di `excess_amount` agar
 * jelas bagian yang harus dikembalikan tunai ke pelanggan.
 */
export interface CreditPaymentRecord {
  id: string;
  credit_id: string;
  customer_id: string;
  kind: CreditPaymentKind;
  amount: number;
  excess_amount: number;
  outstanding_after: number;
  payment_method: PaymentMethod | null;
  refund_id: string | null;
  actor_id: string;
  note: string | null;
  created_at: string;
  sync_status: SyncStatus;
}

export interface SupplierRecord {
  id: string;
  name: string;
  phone: string | null;
  address: string | null;
  is_active: boolean;
  version: number;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
  /** Indeks turunan lokal IndexedDB (*search_terms); tidak dikirim ke server/cadangan. */
  search_terms?: string[];
}

export type SupplierPurchaseStatus = 'unpaid' | 'partially_paid' | 'settled';

/**
 * Pembelian supplier (fitur `supplier_purchases`, status stabil, khusus Admin).
 * Pembelian yang sudah tercatat tidak dapat diubah/dihapus: stok masuk
 * lewat `stock_movements` alasan `purchase`, harga beli per item ada di
 * `supplier_purchase_items`, dan sisa belum lunas adalah utang supplier
 * (`outstanding_amount` = total dikurangi seluruh pembayaran tercatat).
 * Koreksi kesalahan dilakukan lewat penyesuaian stok manual Admin
 * beralasan + pembelian baru bila perlu, bukan mengubah riwayat ini.
 */
export interface SupplierPurchaseRecord {
  id: string;
  supplier_id: string;
  supplier_name_snapshot: string;
  /** Tanggal pembelian `YYYY-MM-DD` (tanggal nota, bukan waktu catat). */
  purchase_date: string;
  total_amount: number;
  paid_amount: number;
  outstanding_amount: number;
  status: SupplierPurchaseStatus;
  /** Jatuh tempo pembayaran `YYYY-MM-DD`; null = tanpa tempo. */
  due_date?: string | null;
  note: string | null;
  created_by: string;
  version: number;
  created_at: string;
  updated_at: string;
  sync_status: SyncStatus;
  /** Indeks turunan lokal IndexedDB (*search_terms); tidak dikirim ke server/cadangan. */
  search_terms?: string[];
}

export interface SupplierPurchaseItemRecord {
  id: string;
  purchase_id: string;
  product_id: string;
  product_name_snapshot: string;
  sku_snapshot: string;
  quantity: number;
  /** Harga beli per satuan pada pembelian ini (integer Rupiah). */
  unit_cost: number;
  line_total: number;
}

export type SupplierPaymentKind = 'initial' | 'installment';

/**
 * Riwayat pembayaran utang supplier append-only. Pembayaran awal saat
 * pembelian dicatat (`initial`) masuk atomik bersama pembelian; cicilan
 * berikutnya (`installment`) entitas outbox tersendiri. Pembayaran
 * melebihi sisa ditolak klien maupun server.
 */
export interface SupplierPaymentRecord {
  id: string;
  purchase_id: string;
  supplier_id: string;
  kind: SupplierPaymentKind;
  amount: number;
  outstanding_after: number;
  payment_method: PaymentMethod;
  actor_id: string;
  note: string | null;
  created_at: string;
  sync_status: SyncStatus;
}

export interface SupplierReturnItemRecord {
  id: string;
  return_id: string;
  purchase_id: string;
  purchase_item_id: string;
  product_id: string;
  product_name_snapshot: string;
  sku_snapshot: string;
  quantity: number;
  unit_cost: number;
  line_total: number;
}

export interface SupplierReturnRecord {
  id: string;
  purchase_id: string;
  supplier_id: string;
  supplier_name_snapshot: string;
  return_date: string;
  total_amount: number;
  debt_reduction_amount: number;
  refund_amount: number;
  refund_method: PaymentMethod | null;
  reason: string;
  note: string | null;
  created_by: string;
  created_at: string;
  sync_status: SyncStatus;
}

export type CashierShiftStatus = 'open' | 'closed';

/**
 * Shift kasir (fitur `cashier_shift`, status stabil, mati secara bawaan).
 *
 * Satu shift terbuka per kasir. Kasir hanya membuka/menutup shift
 * miliknya; Admin melihat semua shift dan dapat menutup shift kasir
 * bila perlu (mis. kasir pulang tanpa menutup), tercatat di
 * `closed_by_id`. Selama terbuka, kolom ringkasan bernilai 0/null dan
 * ringkasan berjalan dihitung dari transaksi/refund; saat ditutup,
 * ringkasan menjadi snapshot resmi shift ini dan tidak berubah lagi.
 *
 * Definisi kas (lihat `src/lib/cashier-shift.ts`): kas seharusnya =
 * modal awal + tunai masuk bersih - refund tunai selama shift;
 * selisih = kas dihitung - kas seharusnya.
 */
export interface CashierShiftRecord {
  id: string;
  cashier_id: string;
  cashier_name_snapshot: string;
  status: CashierShiftStatus;
  /** Modal awal laci (integer Rupiah). */
  opening_cash: number;
  opened_at: string;
  /** Selalu sama dengan cashier_id: shift dibuka pemiliknya sendiri. */
  opened_by_id: string;
  closed_at: string | null;
  /** Pemilik shift, atau Admin yang menutupkan shift kasir. */
  closed_by_id: string | null;
  /** Kas fisik hasil hitung saat tutup; null selama terbuka. */
  counted_cash: number | null;
  /** Modal + tunai masuk - refund tunai; null selama terbuka. */
  expected_cash: number | null;
  /** counted_cash - expected_cash (boleh negatif); null selama terbuka. */
  difference_amount: number | null;
  /** Total penjualan tunai (grand_total metode tunai) pada snapshot tutup. */
  cash_sales_total: number;
  /** Tunai yang benar-benar masuk laci (dibayar sebagian hanya sebesar diterima). */
  cash_received_total: number;
  /** Total penjualan non-tunai (transfer/QRIS manual) pada snapshot tutup. */
  non_cash_sales_total: number;
  transaction_count: number;
  /** Seluruh refund yang diatribusikan ke shift ini pada snapshot tutup. */
  refund_total: number;
  /** Bagian refund yang keluar sebagai tunai dari laci. */
  cash_refund_total: number;
  /** Total kas masuk laci non-penjualan selama shift (fitur cash_drawer_movements). */
  cash_in_total?: number;
  /** Total kas keluar laci non-refund selama shift (fitur cash_drawer_movements). */
  cash_out_total?: number;
  note: string | null;
  version: number;
  created_at: string;
  updated_at: string;
  sync_status: SyncStatus;
}

export type StockOpnameStatus = 'draft' | 'completed' | 'cancelled';

export interface StockOpnameSessionRecord {
  id: string;
  status: StockOpnameStatus;
  note: string | null;
  category_id: string | null;
  item_count: number;
  discrepancy_count: number;
  created_by: string;
  created_by_name_snapshot: string;
  completed_by: string | null;
  completed_at: string | null;
  created_at: string;
  updated_at: string;
  sync_status: SyncStatus;
}

export interface StockOpnameItemRecord {
  id: string;
  session_id: string;
  product_id: string;
  product_name_snapshot: string;
  sku_snapshot: string;
  base_unit_snapshot: BaseUnit;
  system_stock: number;
  physical_stock: number;
  variance: number;
  note: string | null;
}

export type CashDrawerMovementType = 'cash_in' | 'cash_out';

export interface CashDrawerMovementRecord {
  id: string;
  shift_id: string;
  cashier_id: string;
  type: CashDrawerMovementType;
  amount: number;
  category: string;
  note: string;
  expense_id: string | null;
  actor_id: string;
  actor_name_snapshot: string;
  created_at: string;
  sync_status: SyncStatus;
}

export interface TransactionPaymentRecord {
  id: string;
  transaction_id: string;
  payment_method: PaymentMethod;
  /** Nominal yang menutupi tagihan (integer Rupiah). */
  amount_applied: number;
  /** Nominal uang diterima (untuk tunai bisa lebih besar dari amount_applied sehingga ada kembalian). */
  amount_received: number;
  payment_reference: string | null;
  created_at: string;
}

export interface DailyExpenseRecord {
  id: string;
  /** Tanggal pengeluaran `YYYY-MM-DD`. */
  expense_date: string;
  category: string;
  amount: number;
  payment_method: PaymentMethod;
  note: string;
  /** Tautan opsional ke kas keluar laci shift (agar tidak hitung ganda). */
  drawer_movement_id: string | null;
  created_by: string;
  created_by_name_snapshot: string;
  version: number;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
  sync_status: SyncStatus;
}

/**
 * Jurnal manual akuntansi (fitur `full_accounting`, status stabil, khusus Admin).
 * Append-only: tidak diedit/dihapus; pembatalan memakai entri pembalik
 * baru dengan `reversal_of_id` menunjuk jurnal asal dan akun tertukar.
 * Jurnal otomatis tidak disimpan di sini (diturunkan saat dibaca,
 * lihat `src/lib/accounting.ts`).
 */
export interface JournalEntryRecord {
  id: string;
  /** Tanggal jurnal `YYYY-MM-DD` (tanggal kejadian, bukan waktu catat). */
  entry_date: string;
  /** Kode akun bagan bawaan, mis. `cash`, `operating_expense`. */
  debit_account: string;
  credit_account: string;
  amount: number;
  description: string;
  /** Jurnal asal yang dibatalkan entri ini; null untuk jurnal biasa. */
  reversal_of_id: string | null;
  created_by: string;
  created_at: string;
  sync_status: SyncStatus;
  /** Indeks turunan lokal IndexedDB (*search_terms); tidak dikirim ke server/cadangan. */
  search_terms?: string[];
}

export interface StockMovementRecord {
  id: string;
  product_id: string;
  delta: number;
  balance_after: number;
  reason: StockMovementReason;
  transaction_id: string | null;
  /** Pembelian supplier asal movement alasan `purchase`; null selain itu. */
  purchase_id?: string | null;
  /** Retur supplier asal movement alasan `supplier_return`; null selain itu. */
  return_id?: string | null;
  actor_id: string;
  note: string | null;
  created_at: string;
  sync_status: SyncStatus;
}

export interface TransactionRecord {
  id: string;
  receipt_number: string;
  cashier_id: string;
  device_id: string;
  status: TransactionStatus;
  subtotal: number;
  discount_total: number;
  tax_total: number;
  grand_total: number;
  payment_method: PaymentMethod;
  amount_received: number;
  change_amount: number;
  payment_reference: string | null;
  /** Member loyalitas (fitur stabil); null/absen pada transaksi non-member. */
  member_id?: string | null;
  member_name_snapshot?: string | null;
  points_redeemed?: number;
  /** Potongan Rupiah dari penukaran poin; sudah termasuk discount_total. */
  points_discount_amount?: number;
  points_earned?: number;
  /** Utang pelanggan (fitur stabil); null/absen pada transaksi lunas biasa. */
  credit_customer_id?: string | null;
  credit_customer_name_snapshot?: string | null;
  /** Sisa yang menjadi utang; amount_received + credit_amount = grand_total. */
  credit_amount?: number;
  /**
   * Shift kasir (fitur stabil): terisi hanya bila saklar aktif dan kasir
   * punya shift terbuka saat transaksi dibuat; selain itu null dan
   * transaksi berjalan seperti MVP (tanpa shift tetap boleh).
   */
  shift_id?: string | null;
  /** Menandai transaksi pembayaran campuran (split payment); rinciannya disimpan di transaction_payments. */
  is_split_payment?: boolean;
  /** Selisih pembulatan tunai kelipatan Rp100 terdekat (fitur cash_rounding_notes). */
  rounding_amount?: number;
  /** Catatan pesanan opsional pada keranjang (fitur cash_rounding_notes). */
  order_note?: string | null;
  sync_status: SyncStatus;
  created_at: string;
  synced_at: string | null;
  /** Indeks turunan lokal IndexedDB (*search_terms); tidak dikirim ke server/cadangan. */
  search_terms?: string[];
}

export interface TransactionItemRecord {
  id: string;
  transaction_id: string;
  product_id: string;
  product_name_snapshot: string;
  sku_snapshot: string;
  unit_price_snapshot: number;
  price_type?: 'retail' | 'wholesale';
  sale_unit?: SaleUnit;
  /** Snapshot satuan dasar produk saat transaksi; absen pada data lama = pcs. */
  base_unit_snapshot?: BaseUnit;
  pack_size_snapshot?: number | null;
  pack_price_snapshot?: number | null;
  bundle_id?: string | null;
  quantity: number;
  discount_amount: number;
  line_total: number;
  /** Indeks turunan lokal IndexedDB (*search_terms); tidak dikirim ke server/cadangan. */
  search_terms?: string[];
}

export interface RefundItemRecord {
  transaction_item_id: string;
  product_id: string;
  product_name_snapshot: string;
  sku_snapshot: string;
  quantity: number;
  refund_amount: number;
}

export interface RefundRecord {
  id: string;
  transaction_id: string;
  admin_id: string;
  reason: string;
  refund_total: number;
  /** Penyesuaian poin tercatat pada refund ini (fitur loyalitas, status stabil). */
  points_earned_reversed?: number;
  points_redeemed_returned?: number;
  /** Penyesuaian utang tercatat pada refund ini (fitur utang, status stabil). */
  credit_adjustment_amount?: number;
  /** Kelebihan refund di atas sisa utang; dikembalikan tunai ke pelanggan. */
  credit_excess_amount?: number;
  items?: RefundItemRecord[];
  created_at: string;
  sync_status: SyncStatus;
}

export interface OutboxRecord {
  id: string;
  entity_type:
    | 'category'
    | 'product'
    | 'bundle'
    | 'member'
    | 'point_ledger'
    | 'credit_customer'
    | 'customer_credit'
    | 'credit_payment'
    | 'supplier'
    | 'supplier_purchase'
    | 'supplier_payment'
    | 'supplier_return'
    | 'cashier_shift'
    | 'cash_drawer_movement'
    | 'stock_opname_session'
    | 'daily_expense'
    | 'journal_entry'
    | 'audit_log'
    | 'stock_movement'
    | 'transaction'
    | 'refund'
    | 'settings';
  entity_id: string;
  operation: 'create' | 'update' | 'delete';
  payload: Record<string, unknown>;
  idempotency_key: string;
  attempt_count: number;
  last_error: string | null;
  next_retry_at: string | null;
  created_at: string;
  status: OutboxStatus;
}

import type { FeatureFlags } from '@/lib/feature-flags';

export interface StoreSettingsRecord {
  id: 'default';
  store_name: string;
  store_address: string;
  store_phone: string;
  receipt_footer: string;
  tax_enabled: boolean;
  tax_rate_percent: number;
  receipt_width_mm: 58 | 80;
  default_low_stock_threshold: number;
  /** Saklar fitur masa depan; kosong/tiada berarti semua mati. */
  feature_flags?: FeatureFlags;
  /** Periode akuntansi terkunci s.d. tanggal ini (tutup buku disetujui Admin); jurnal manual bertanggal <= tanggal ini ditolak. */
  accounting_locked_through?: string | null;
  version: number;
  updated_at: string;
}

export type AuthMode = 'supabase' | 'local_offline';

export interface UserCacheRecord {
  id: string;
  name: string;
  email?: string | null;
  role: UserRole;
  is_active: boolean;
  pin_hash?: string | null;
  pin_salt?: string | null;
  pin_failed_attempts?: number;
  pin_locked_until?: string | null;
  pin_must_change?: boolean;
  updated_at: string;
}

export interface SessionMetaRecord {
  id: 'current';
  last_user_id: string;
  last_user_name: string;
  last_user_role: UserRole;
  last_online_login_at: string | null;
  offline_session_max_days: number;
  admin_pin_hash: string;
  admin_pin_salt: string;
  pin_failed_attempts: number;
  pin_locked_until: string | null;
  pin_must_change?: boolean;
  is_authenticated?: boolean;
  auth_mode?: AuthMode;
  last_unlocked_at?: string | null;
}

export interface SyncStateRecord {
  id: 'current';
  last_synced_at: string | null;
  server_cursor: string | null;
  pending_count: number;
  last_error: string | null;
  /** Perbaikan antrean data awal database lama sudah dijalankan (Fase 3). */
  bootstrap_repair_done?: boolean;
}

export type SyncConflictEntityType =
  | 'product'
  | 'category'
  | 'settings'
  | 'bundle'
  | 'member'
  | 'credit_customer'
  | 'customer_credit'
  | 'supplier'
  | 'cashier_shift';
export type SyncConflictResolution = 'keep_local' | 'use_server';

export interface SyncConflictRecord {
  id: string;
  entity_type: SyncConflictEntityType;
  entity_id: string;
  entity_label: string;
  local_version: number;
  server_version: number;
  local_data: Record<string, unknown>;
  server_data: Record<string, unknown>;
  detected_at: string;
  status: 'open' | 'resolved';
  resolution: SyncConflictResolution | null;
  resolved_at: string | null;
  resolved_by: string | null;
}

export interface AuditLogRecord {
  id: string;
  action:
    | 'discount_applied'
    | 'stock_override'
    | 'manual_stock_adjustment'
    | 'price_changed'
    | 'refund'
    | 'backup_restored'
    | 'conflict_resolved'
    | 'settings_updated'
    | 'user_updated'
    | 'pin_changed'
    | 'login_success'
    | 'logout'
    | 'credit_recorded'
    | 'credit_payment'
    | 'credit_corrected'
    | 'credit_deleted'
    | 'supplier_purchase_recorded'
    | 'supplier_payment'
    | 'supplier_return_recorded'
    | 'shift_opened'
    | 'shift_closed'
    | 'journal_created'
    | 'journal_reversed'
    | 'member_created'
    | 'member_updated'
    | 'member_deleted'
    | 'member_points_adjusted'
    | 'product_csv_imported'
    | 'stock_opname_completed'
    | 'stock_opname_cancelled'
    | 'cash_drawer_movement_recorded'
    | 'expense_recorded'
    | 'expense_updated'
    | 'expense_deleted'
    | 'product_expiry_updated'
    | 'product_wholesale_updated'
    | 'product_sale_mode_updated';
  actor_id: string;
  entity_type: string;
  entity_id: string;
  reason: string;
  metadata: Record<string, unknown>;
  created_at: string;
  /** Lokal saja: sudah diantrekan ke outbox sinkronisasi audit. */
  sync_enqueued?: boolean;
  /** Indeks turunan lokal IndexedDB (`pending` | `synced`) agar antre audit tidak full-scan. */
  sync_status?: 'pending' | 'synced';
}

export interface CartDraftItem {
  product_id: string;
  quantity: number;
  price_type?: 'retail' | 'wholesale';
  sale_unit?: SaleUnit;
  discount_type: DiscountType;
  discount_value: number;
  discount_reason?: string;
}

export interface CartBundleItem {
  bundle_id: string;
  quantity: number;
}

export interface CartDraftRecord {
  id: 'active';
  items: CartDraftItem[];
  bundles?: CartBundleItem[];
  member_id?: string | null;
  points_redeemed?: number;
  transaction_discount_type: DiscountType;
  transaction_discount_value: number;
  discount_reason: string;
  order_note?: string;
  updated_at: string;
}

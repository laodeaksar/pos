-- 0024: indeks performa query untuk Riwayat, Laporan, Akuntansi, jatuh tempo utang,
-- riwayat stok, dan pull item sinkronisasi multi-tenant (selaras RLS store_id).
-- Idempoten (if not exists) dan non-destruktif; tidak mengubah struktur tabel maupun RLS.

-- ============================================================================
-- 1. ITEM TRANSAKSI (selaras RLS + pull batch store_id & transaction_id IN)
-- ============================================================================
create index if not exists idx_tx_items_store_tx
  on public.transaction_items (store_id, transaction_id);

-- ============================================================================
-- 2. TRANSAKSI & REFUND (filter Riwayat, Laporan, dan Akuntansi per periode)
-- ============================================================================
create index if not exists idx_transactions_store_payment_created
  on public.transactions (store_id, payment_method, created_at desc);

create index if not exists idx_transactions_store_status_created
  on public.transactions (store_id, status, created_at desc);

create index if not exists idx_transactions_store_cashier_created
  on public.transactions (store_id, cashier_id, created_at desc);

create index if not exists idx_refunds_store_created
  on public.refunds (store_id, created_at desc);

-- ============================================================================
-- 3. RIWAYAT STOK PER PRODUK (urutan terbaru lebih dulu)
-- ============================================================================
create index if not exists idx_stock_movements_store_product_created
  on public.stock_movements (store_id, product_id, created_at desc);

-- ============================================================================
-- 4. JATUH TEMPO UTANG PELANGGAN & SUPPLIER (kolom due_date dari migrasi 0023)
-- ============================================================================
create index if not exists idx_customer_credits_store_status_due
  on public.customer_credits (store_id, status, due_date)
  where deleted_at is null and due_date is not null;

create index if not exists idx_supplier_purchases_store_status_due
  on public.supplier_purchases (store_id, status, due_date)
  where due_date is not null;

create index if not exists idx_supplier_purchases_store_date
  on public.supplier_purchases (store_id, purchase_date desc);

-- ============================================================================
-- 5. PEMBAYARAN UTANG PELANGGAN & SUPPLIER PER JENIS (Akuntansi)
-- ============================================================================
create index if not exists idx_credit_payments_store_kind_created
  on public.credit_payments (store_id, kind, created_at);

create index if not exists idx_supplier_payments_store_kind_created
  on public.supplier_payments (store_id, kind, created_at);

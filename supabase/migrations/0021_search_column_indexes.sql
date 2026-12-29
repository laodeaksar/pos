-- 0021: indeks kolom pencarian (pg_trgm GIN + B-tree exact per store_id)
-- Mencakup seluruh tabel yang memiliki fitur pencarian di aplikasi:
-- products, categories, bundles, transactions, transaction_items,
-- members, credit_customers, customer_credits, suppliers,
-- supplier_purchases, dan journal_entries.
-- Aman dijalankan ulang (if not exists) dan non-destruktif; tidak mengubah RLS.

create extension if not exists pg_trgm;

-- ============================================================================
-- 1. PRODUK (nama, SKU, barcode)
-- ============================================================================
create index if not exists idx_products_name_trgm
  on public.products using gin (lower(name) gin_trgm_ops)
  where deleted_at is null;

create index if not exists idx_products_sku_trgm
  on public.products using gin (lower(sku) gin_trgm_ops)
  where deleted_at is null;

create index if not exists idx_products_barcode_trgm
  on public.products using gin (lower(barcode) gin_trgm_ops)
  where deleted_at is null and barcode is not null;

create index if not exists idx_products_store_barcode
  on public.products (store_id, barcode)
  where deleted_at is null and barcode is not null;

create index if not exists idx_products_store_sku_lower
  on public.products (store_id, lower(sku))
  where deleted_at is null;

create index if not exists idx_products_store_name_lower
  on public.products (store_id, lower(name))
  where deleted_at is null;

-- ============================================================================
-- 2. KATEGORI & PAKET PROMO BUNDLE (nama)
-- ============================================================================
create index if not exists idx_categories_name_trgm
  on public.categories using gin (lower(name) gin_trgm_ops)
  where deleted_at is null;

create index if not exists idx_categories_store_name_lower
  on public.categories (store_id, lower(name))
  where deleted_at is null;

create index if not exists idx_bundles_name_trgm
  on public.bundles using gin (lower(name) gin_trgm_ops)
  where deleted_at is null;

create index if not exists idx_bundles_store_name_lower
  on public.bundles (store_id, lower(name))
  where deleted_at is null;

-- ============================================================================
-- 3. TRANSAKSI & ITEM TRANSAKSI (nomor struk, referensi bayar, snapshot produk/SKU)
-- ============================================================================
create index if not exists idx_transactions_receipt_trgm
  on public.transactions using gin (lower(receipt_number) gin_trgm_ops);

create index if not exists idx_transactions_payment_ref_trgm
  on public.transactions using gin (lower(payment_reference) gin_trgm_ops)
  where payment_reference is not null;

create index if not exists idx_transactions_store_receipt_lower
  on public.transactions (store_id, lower(receipt_number));

create index if not exists idx_transactions_store_payment_ref
  on public.transactions (store_id, payment_reference)
  where payment_reference is not null;

create index if not exists idx_tx_items_product_name_trgm
  on public.transaction_items using gin (lower(product_name_snapshot) gin_trgm_ops);

create index if not exists idx_tx_items_sku_trgm
  on public.transaction_items using gin (lower(sku_snapshot) gin_trgm_ops);

create index if not exists idx_tx_items_store_sku_lower
  on public.transaction_items (store_id, lower(sku_snapshot));

-- ============================================================================
-- 4. MEMBER LOYALITAS (nama, telepon)
-- ============================================================================
create index if not exists idx_members_name_trgm
  on public.members using gin (lower(name) gin_trgm_ops)
  where deleted_at is null;

create index if not exists idx_members_phone_trgm
  on public.members using gin (lower(phone) gin_trgm_ops)
  where deleted_at is null and phone is not null;

create index if not exists idx_members_store_phone
  on public.members (store_id, phone)
  where deleted_at is null and phone is not null;

-- ============================================================================
-- 5. PELANGGAN UTANG & CATATAN UTANG PELANGGAN (nama, telepon, catatan)
-- ============================================================================
create index if not exists idx_credit_customers_name_trgm
  on public.credit_customers using gin (lower(name) gin_trgm_ops)
  where deleted_at is null;

create index if not exists idx_credit_customers_phone_trgm
  on public.credit_customers using gin (lower(phone) gin_trgm_ops)
  where deleted_at is null and phone is not null;

create index if not exists idx_credit_customers_store_phone
  on public.credit_customers (store_id, phone)
  where deleted_at is null and phone is not null;

create index if not exists idx_customer_credits_name_trgm
  on public.customer_credits using gin (lower(customer_name_snapshot) gin_trgm_ops)
  where deleted_at is null;

create index if not exists idx_customer_credits_note_trgm
  on public.customer_credits using gin (lower(note) gin_trgm_ops)
  where deleted_at is null and note is not null;

create index if not exists idx_customer_credits_store_name_lower
  on public.customer_credits (store_id, lower(customer_name_snapshot))
  where deleted_at is null;

-- ============================================================================
-- 6. SUPPLIER & PEMBELIAN SUPPLIER (nama, telepon, catatan)
-- ============================================================================
create index if not exists idx_suppliers_name_trgm
  on public.suppliers using gin (lower(name) gin_trgm_ops)
  where deleted_at is null;

create index if not exists idx_suppliers_phone_trgm
  on public.suppliers using gin (lower(phone) gin_trgm_ops)
  where deleted_at is null and phone is not null;

create index if not exists idx_suppliers_store_phone
  on public.suppliers (store_id, phone)
  where deleted_at is null and phone is not null;

create index if not exists idx_supplier_purchases_name_trgm
  on public.supplier_purchases using gin (lower(supplier_name_snapshot) gin_trgm_ops);

create index if not exists idx_supplier_purchases_note_trgm
  on public.supplier_purchases using gin (lower(note) gin_trgm_ops)
  where note is not null;

create index if not exists idx_supplier_purchases_store_name_lower
  on public.supplier_purchases (store_id, lower(supplier_name_snapshot));

-- ============================================================================
-- 7. JURNAL MANUAL AKUNTANSI (keterangan)
-- ============================================================================
create index if not exists idx_journal_entries_description_trgm
  on public.journal_entries using gin (lower(description) gin_trgm_ops);

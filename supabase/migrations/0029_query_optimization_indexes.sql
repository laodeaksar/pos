-- POS Kasir Offline — Migrasi 0029: Indeks Optimasi Kueri Sinkronisasi & Detail Relasional
-- Idempoten & non-destruktif; tidak mengubah struktur tabel, data, maupun kebijakan RLS.

-- 1. Pull inkremental supplier_returns berdasarkan synced_at per toko
create index if not exists idx_supplier_returns_store_synced
  on public.supplier_returns (store_id, synced_at);

-- 2. Kueri tabel anak berdasarkan parent ID dalam pull sinkronisasi (store_id + FK)
create index if not exists idx_tx_items_store_tx
  on public.transaction_items (store_id, transaction_id);

create index if not exists idx_supplier_purchase_items_store_purchase
  on public.supplier_purchase_items (store_id, purchase_id);

create index if not exists idx_supplier_payments_store_purchase
  on public.supplier_payments (store_id, purchase_id);

create index if not exists idx_supplier_return_items_store_product
  on public.supplier_return_items (store_id, product_id);

-- 3. Indeks parsial untuk relasi transaksi/retur pada movement, utang, dan poin
create index if not exists idx_stock_movements_store_tx
  on public.stock_movements (store_id, transaction_id)
  where transaction_id is not null;

create index if not exists idx_stock_movements_store_return
  on public.stock_movements (store_id, return_id)
  where return_id is not null;

create index if not exists idx_customer_credits_store_tx
  on public.customer_credits (store_id, transaction_id)
  where transaction_id is not null;

create index if not exists idx_point_ledger_store_tx
  on public.point_ledger (store_id, transaction_id)
  where transaction_id is not null;

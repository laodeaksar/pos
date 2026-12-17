-- POS Kasir Offline — Migrasi Awal Supabase Postgres & Row Level Security (RLS)
-- Mengikuti ARCHITECTURE.md Bagian 6 (Model Data Online)
-- Jalankan pada proyek Supabase Free Tier sebelum mengaktifkan sinkronisasi online.

create extension if not exists "pgcrypto";

-- 1. Toko (1 toko pada MVP, siap berkembang dengan store_id)
create table if not exists public.stores (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  address text not null default '',
  phone text not null default '',
  receipt_footer text not null default '',
  tax_enabled boolean not null default false,
  tax_rate_percent numeric(5, 2) not null default 0 check (tax_rate_percent >= 0 and tax_rate_percent <= 100),
  receipt_width_mm integer not null default 58 check (receipt_width_mm = 58),
  default_low_stock_threshold integer not null default 5 check (default_low_stock_threshold >= 0),
  version integer not null default 1 check (version >= 1),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 2. Profil pengguna terhubung ke auth.users
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  store_id uuid not null references public.stores(id) on delete restrict,
  name text not null,
  email text,
  role text not null check (role in ('admin', 'cashier')),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_profiles_store_id on public.profiles(store_id);

-- Helper RLS untuk mengambil store_id & role pengguna login secara aman
create or replace function public.current_user_store_id()
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select store_id from public.profiles where id = auth.uid() and is_active = true limit 1;
$$;

create or replace function public.current_user_role()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select role from public.profiles where id = auth.uid() and is_active = true limit 1;
$$;

-- 3. Kategori produk
create table if not exists public.categories (
  id uuid primary key,
  store_id uuid not null references public.stores(id) on delete restrict,
  name text not null,
  is_active boolean not null default true,
  version integer not null default 1 check (version >= 1),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create index if not exists idx_categories_store_updated on public.categories(store_id, updated_at);

-- 4. Produk (version naik setiap perubahan untuk deteksi konflik)
create table if not exists public.products (
  id uuid primary key,
  store_id uuid not null references public.stores(id) on delete restrict,
  sku text not null,
  barcode text,
  name text not null,
  category_id uuid references public.categories(id) on delete set null,
  price bigint not null check (price >= 0),
  stock_on_hand integer not null default 0,
  low_stock_threshold integer not null default 5 check (low_stock_threshold >= 0),
  is_active boolean not null default true,
  version integer not null default 1 check (version >= 1),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  unique (store_id, sku)
);

create index if not exists idx_products_store_updated on public.products(store_id, updated_at);

-- 5. Transaksi (UUID dari perangkat sebagai kunci anti-duplikat; append-only nilai uang)
create table if not exists public.transactions (
  id uuid primary key,
  store_id uuid not null references public.stores(id) on delete restrict,
  receipt_number text not null,
  cashier_id text not null,
  device_id text not null,
  status text not null check (status in ('completed', 'refunded', 'partially_refunded')),
  subtotal bigint not null check (subtotal >= 0),
  discount_total bigint not null default 0 check (discount_total >= 0),
  tax_total bigint not null default 0 check (tax_total >= 0),
  grand_total bigint not null check (grand_total >= 0),
  payment_method text not null check (payment_method in ('cash', 'bank_transfer_manual', 'qris_manual')),
  amount_received bigint not null check (amount_received >= 0),
  change_amount bigint not null default 0 check (change_amount >= 0),
  payment_reference text,
  created_at timestamptz not null,
  synced_at timestamptz not null default now(),
  unique (store_id, receipt_number)
);

create index if not exists idx_transactions_store_created on public.transactions(store_id, created_at desc);

-- 6. Item transaksi (snapshot nama, SKU, dan harga saat dijual)
create table if not exists public.transaction_items (
  id uuid primary key,
  store_id uuid not null references public.stores(id) on delete restrict,
  transaction_id uuid not null references public.transactions(id) on delete restrict,
  product_id uuid not null,
  product_name_snapshot text not null,
  sku_snapshot text not null,
  unit_price_snapshot bigint not null check (unit_price_snapshot >= 0),
  quantity integer not null check (quantity > 0),
  discount_amount bigint not null default 0 check (discount_amount >= 0),
  line_total bigint not null check (line_total >= 0)
);

create index if not exists idx_tx_items_tx_id on public.transaction_items(transaction_id);

-- 7. Riwayat perubahan stok (append-only; sumber kebenaran penjumlahan stok lintas perangkat)
create table if not exists public.stock_movements (
  id uuid primary key,
  store_id uuid not null references public.stores(id) on delete restrict,
  product_id uuid not null,
  delta integer not null check (delta <> 0),
  balance_after integer not null,
  reason text not null check (reason in ('initial', 'sale', 'refund', 'adjustment', 'override_sale')),
  transaction_id uuid,
  actor_id text not null,
  note text,
  created_at timestamptz not null default now(),
  synced_at timestamptz not null default now()
);

create index if not exists idx_stock_movements_store_synced on public.stock_movements(store_id, synced_at);
create index if not exists idx_stock_movements_product on public.stock_movements(store_id, product_id);

-- 8. Refund (koreksi terpisah hanya Admin; transaksi asli tidak dihapus)
create table if not exists public.refunds (
  id uuid primary key,
  store_id uuid not null references public.stores(id) on delete restrict,
  transaction_id uuid not null references public.transactions(id) on delete restrict,
  admin_id text not null,
  reason text not null,
  refund_total bigint not null check (refund_total >= 0),
  items jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_refunds_store_tx on public.refunds(store_id, transaction_id);

-- 9. Audit logs tindakan sensitif Admin
create table if not exists public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores(id) on delete restrict,
  action text not null,
  actor_id text not null,
  entity_type text not null,
  entity_id text not null,
  reason text not null,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_audit_logs_store_created on public.audit_logs(store_id, created_at desc);

-- 10. Resi sinkronisasi anti-duplikat (idempotency_key unik per toko)
create table if not exists public.sync_receipts (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores(id) on delete restrict,
  idempotency_key text not null,
  entity_type text not null,
  entity_id text not null,
  actor_id uuid references auth.users(id),
  received_at timestamptz not null default now(),
  unique (store_id, idempotency_key)
);

create index if not exists idx_sync_receipts_store_received on public.sync_receipts(store_id, received_at desc);

-- ============================================================================
-- ROW LEVEL SECURITY (RLS) — Wajib aktif di seluruh tabel
-- ============================================================================

alter table public.stores enable row level security;
alter table public.profiles enable row level security;
alter table public.categories enable row level security;
alter table public.products enable row level security;
alter table public.transactions enable row level security;
alter table public.transaction_items enable row level security;
alter table public.stock_movements enable row level security;
alter table public.refunds enable row level security;
alter table public.audit_logs enable row level security;
alter table public.sync_receipts enable row level security;

-- Stores: semua pengguna toko boleh baca; hanya Admin boleh ubah
create policy "stores_select_own" on public.stores
  for select using (id = public.current_user_store_id());
create policy "stores_update_admin" on public.stores
  for update using (id = public.current_user_store_id() and public.current_user_role() = 'admin');

-- Profiles: pengguna baca profil dalam toko yang sama; hanya Admin kelola
create policy "profiles_select_store" on public.profiles
  for select using (store_id = public.current_user_store_id());
create policy "profiles_manage_admin" on public.profiles
  for all using (store_id = public.current_user_store_id() and public.current_user_role() = 'admin')
  with check (store_id = public.current_user_store_id() and public.current_user_role() = 'admin');

-- Categories: semua anggota toko boleh baca; hanya Admin ubah
create policy "categories_select_store" on public.categories
  for select using (store_id = public.current_user_store_id());
create policy "categories_manage_admin" on public.categories
  for all using (store_id = public.current_user_store_id() and public.current_user_role() = 'admin')
  with check (store_id = public.current_user_store_id() and public.current_user_role() = 'admin');

-- Products: semua anggota toko boleh baca; hanya Admin ubah harga/data produk
create policy "products_select_store" on public.products
  for select using (store_id = public.current_user_store_id());
create policy "products_manage_admin" on public.products
  for all using (store_id = public.current_user_store_id() and public.current_user_role() = 'admin')
  with check (store_id = public.current_user_store_id() and public.current_user_role() = 'admin');

-- Transactions: anggota toko boleh baca & tambah (tidak boleh hapus; update status hanya Admin untuk refund)
create policy "transactions_select_store" on public.transactions
  for select using (store_id = public.current_user_store_id());
create policy "transactions_insert_store" on public.transactions
  for insert with check (store_id = public.current_user_store_id());
create policy "transactions_update_admin" on public.transactions
  for update using (store_id = public.current_user_store_id() and public.current_user_role() = 'admin');

-- Transaction items: baca & tambah oleh anggota toko (append-only)
create policy "tx_items_select_store" on public.transaction_items
  for select using (store_id = public.current_user_store_id());
create policy "tx_items_insert_store" on public.transaction_items
  for insert with check (store_id = public.current_user_store_id());

-- Stock movements: baca semua anggota toko; tambah penjualan oleh Kasir/Admin, adjustment/refund hanya Admin
create policy "stock_movements_select_store" on public.stock_movements
  for select using (store_id = public.current_user_store_id());
create policy "stock_movements_insert_store" on public.stock_movements
  for insert with check (
    store_id = public.current_user_store_id()
    and (
      reason = 'sale'
      or public.current_user_role() = 'admin'
    )
  );

-- Refunds: baca anggota toko; tambah hanya Admin
create policy "refunds_select_store" on public.refunds
  for select using (store_id = public.current_user_store_id());
create policy "refunds_insert_admin" on public.refunds
  for insert with check (store_id = public.current_user_store_id() and public.current_user_role() = 'admin');

-- Audit logs: baca hanya Admin; tambah anggota toko
create policy "audit_logs_select_admin" on public.audit_logs
  for select using (store_id = public.current_user_store_id() and public.current_user_role() = 'admin');
create policy "audit_logs_insert_store" on public.audit_logs
  for insert with check (store_id = public.current_user_store_id());

-- Sync receipts: anggota toko baca & tambah untuk idempotensi
create policy "sync_receipts_select_store" on public.sync_receipts
  for select using (store_id = public.current_user_store_id());
create policy "sync_receipts_insert_store" on public.sync_receipts
  for insert with check (store_id = public.current_user_store_id());

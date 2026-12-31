-- 0026: Fitur Tahap 2 (pembulatan tunai + catatan pesanan, kedaluwarsa produk, retur supplier)
-- Fitur (di balik saklar Pengaturan > Fitur, default mati):
--   1. cash_rounding_notes: kolom rounding_amount & order_note pada transactions
--   2. expiry_tracking: kolom expiry_date pada products + indeks parsial
--   3. supplier_returns: tabel supplier_returns & supplier_return_items + alasan stock_movements
--
-- Seluruh perintah idempoten (if not exists) dan non-destruktif.

-- 1. Pembulatan tunai & catatan pesanan pada transactions
alter table public.transactions
  add column if not exists rounding_amount bigint not null default 0;

alter table public.transactions
  add column if not exists order_note text;

-- 2. Tanggal kedaluwarsa opsional pada products
alter table public.products
  add column if not exists expiry_date date;

create index if not exists idx_products_store_expiry
  on public.products(store_id, expiry_date)
  where deleted_at is null and expiry_date is not null;

-- 3. Perluas stock_movements untuk retur supplier
alter table public.stock_movements
  add column if not exists return_id uuid;

do $$
declare
  v_conname text;
begin
  for v_conname in
    select con.conname
    from pg_constraint con
    join pg_class rel on rel.oid = con.conrelid
    join pg_namespace nsp on nsp.oid = rel.relnamespace
    where nsp.nspname = 'public'
      and rel.relname = 'stock_movements'
      and con.contype = 'c'
      and pg_get_constraintdef(con.oid) like '%override_sale%'
  loop
    execute format('alter table public.stock_movements drop constraint %I', v_conname);
  end loop;
end $$;

alter table public.stock_movements
  drop constraint if exists stock_movements_reason_check;
alter table public.stock_movements
  add constraint stock_movements_reason_check check (
    reason in ('initial', 'sale', 'refund', 'adjustment', 'override_sale', 'purchase', 'supplier_return')
  );

-- 4. Retur barang ke supplier (khusus Admin)
create table if not exists public.supplier_returns (
  id uuid primary key,
  store_id uuid not null references public.stores(id) on delete cascade,
  purchase_id uuid not null references public.supplier_purchases(id) on delete restrict,
  supplier_id uuid not null references public.suppliers(id) on delete restrict,
  supplier_name_snapshot text not null,
  return_date date not null,
  total_amount bigint not null check (total_amount > 0),
  debt_reduction_amount bigint not null default 0 check (debt_reduction_amount >= 0),
  refund_amount bigint not null default 0 check (refund_amount >= 0),
  refund_method text check (refund_method is null or refund_method in ('cash', 'bank_transfer_manual', 'qris_manual')),
  reason text not null,
  note text,
  created_by text not null,
  created_at timestamptz not null default now(),
  synced_at timestamptz not null default now(),
  constraint supplier_returns_split_check check (debt_reduction_amount + refund_amount = total_amount),
  constraint supplier_returns_refund_method_rule_check check (
    (refund_amount = 0 and refund_method is null) or (refund_amount > 0 and refund_method is not null)
  )
);

create index if not exists idx_supplier_returns_store_purchase
  on public.supplier_returns(store_id, purchase_id, created_at desc);

create index if not exists idx_supplier_returns_store_supplier_date
  on public.supplier_returns(store_id, supplier_id, return_date desc);

alter table public.supplier_returns enable row level security;

drop policy if exists supplier_returns_select_admin on public.supplier_returns;
create policy supplier_returns_select_admin on public.supplier_returns
  for select using (
    store_id = public.current_user_store_id()
    and public.current_user_role() = 'admin'
  );

drop policy if exists supplier_returns_insert_admin on public.supplier_returns;
create policy supplier_returns_insert_admin on public.supplier_returns
  for insert with check (
    store_id = public.current_user_store_id()
    and public.current_user_role() = 'admin'
  );

grant select, insert on public.supplier_returns to authenticated;
grant select, insert, update, delete on public.supplier_returns to service_role;

create table if not exists public.supplier_return_items (
  id uuid primary key,
  store_id uuid not null references public.stores(id) on delete cascade,
  return_id uuid not null references public.supplier_returns(id) on delete cascade,
  purchase_id uuid not null references public.supplier_purchases(id) on delete restrict,
  purchase_item_id uuid not null references public.supplier_purchase_items(id) on delete restrict,
  product_id uuid not null references public.products(id) on delete restrict,
  product_name_snapshot text not null,
  sku_snapshot text not null,
  quantity numeric(14, 3) not null check (quantity > 0),
  unit_cost bigint not null check (unit_cost >= 0),
  line_total bigint not null check (line_total >= 0)
);

create index if not exists idx_supplier_return_items_store_return
  on public.supplier_return_items(store_id, return_id);

create index if not exists idx_supplier_return_items_store_purchase
  on public.supplier_return_items(store_id, purchase_id);

alter table public.supplier_return_items enable row level security;

drop policy if exists supplier_return_items_select_admin on public.supplier_return_items;
create policy supplier_return_items_select_admin on public.supplier_return_items
  for select using (
    store_id = public.current_user_store_id()
    and public.current_user_role() = 'admin'
  );

drop policy if exists supplier_return_items_insert_admin on public.supplier_return_items;
create policy supplier_return_items_insert_admin on public.supplier_return_items
  for insert with check (
    store_id = public.current_user_store_id()
    and public.current_user_role() = 'admin'
  );

grant select, insert on public.supplier_return_items to authenticated;
grant select, insert, update, delete on public.supplier_return_items to service_role;

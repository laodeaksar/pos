-- 0025: Paket operasional inti toko sembako & retail
-- Fitur (di balik saklar Pengaturan > Fitur, beta, default mati):
--   1. product_csv_import_export (memakai tabel products/categories/stock_movements yang ada)
--   2. stock_opname: tabel stock_opname_sessions & stock_opname_items
--   3. cash_drawer_movements: tabel cash_drawer_movements + kolom cash_in_total/cash_out_total pada cashier_shifts
--   4. split_payment: tabel transaction_payments + kolom is_split_payment pada transactions
--   5. flexible_reports_expenses: tabel daily_expenses
--
-- Seluruh perintah idempoten (if not exists) dan non-destruktif.
-- Semua indeks diawali store_id agar selaras dengan kebijakan RLS multi-tenant.

-- ============================================================================
-- 1. PERLUASAN TABEL EXISTING (cashier_shifts & transactions)
-- ============================================================================
alter table public.cashier_shifts
  add column if not exists cash_in_total bigint not null default 0 check (cash_in_total >= 0);

alter table public.cashier_shifts
  add column if not exists cash_out_total bigint not null default 0 check (cash_out_total >= 0);

-- Perbarui constraint aritmetika expected_cash agar menyertakan cash_in_total & cash_out_total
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
      and rel.relname = 'cashier_shifts'
      and con.contype = 'c'
      and pg_get_constraintdef(con.oid) like '%expected_cash = opening_cash + cash_received_total - cash_refund_total%'
  loop
    execute format('alter table public.cashier_shifts drop constraint %I', v_conname);
  end loop;
end $$;

alter table public.cashier_shifts
  drop constraint if exists cashier_shifts_closed_summary_check;
alter table public.cashier_shifts
  add constraint cashier_shifts_closed_summary_check check (
    (status = 'open'
      and closed_at is null and closed_by_id is null
      and counted_cash is null and expected_cash is null
      and difference_amount is null)
    or (status = 'closed'
      and closed_at is not null and closed_by_id is not null
      and counted_cash is not null and expected_cash is not null
      and difference_amount is not null
      and closed_at >= opened_at
      and expected_cash = opening_cash + cash_received_total + cash_in_total - cash_refund_total - cash_out_total
      and difference_amount = counted_cash - expected_cash)
  );

alter table public.transactions
  add column if not exists is_split_payment boolean not null default false;

-- ============================================================================
-- 2. STOCK OPNAME (penghitungan stok fisik massal, khusus Admin)
-- ============================================================================
create table if not exists public.stock_opname_sessions (
  id uuid primary key,
  store_id uuid not null references public.stores(id) on delete cascade,
  status text not null check (status in ('draft', 'completed', 'cancelled')),
  note text,
  category_id uuid references public.categories(id) on delete set null,
  item_count integer not null default 0 check (item_count >= 0),
  discrepancy_count integer not null default 0 check (discrepancy_count >= 0),
  created_by text not null,
  created_by_name_snapshot text not null,
  completed_by text,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_stock_opname_sessions_store_updated
  on public.stock_opname_sessions(store_id, updated_at desc);

create index if not exists idx_stock_opname_sessions_store_status
  on public.stock_opname_sessions(store_id, status, created_at desc);

alter table public.stock_opname_sessions enable row level security;

drop policy if exists stock_opname_sessions_select_store on public.stock_opname_sessions;
create policy stock_opname_sessions_select_store on public.stock_opname_sessions
  for select using (
    store_id = public.current_user_store_id()
    and public.current_user_role() = 'admin'
  );

drop policy if exists stock_opname_sessions_insert_admin on public.stock_opname_sessions;
create policy stock_opname_sessions_insert_admin on public.stock_opname_sessions
  for insert with check (
    store_id = public.current_user_store_id()
    and public.current_user_role() = 'admin'
  );

drop policy if exists stock_opname_sessions_update_admin on public.stock_opname_sessions;
create policy stock_opname_sessions_update_admin on public.stock_opname_sessions
  for update using (
    store_id = public.current_user_store_id()
    and public.current_user_role() = 'admin'
  )
  with check (
    store_id = public.current_user_store_id()
    and public.current_user_role() = 'admin'
  );

grant select, insert, update on public.stock_opname_sessions to authenticated;
grant select, insert, update, delete on public.stock_opname_sessions to service_role;

create table if not exists public.stock_opname_items (
  id uuid primary key,
  store_id uuid not null references public.stores(id) on delete cascade,
  session_id uuid not null references public.stock_opname_sessions(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete restrict,
  product_name_snapshot text not null,
  sku_snapshot text not null,
  base_unit_snapshot text not null default 'pcs' check (base_unit_snapshot in ('pcs', 'kg', 'butir', 'liter')),
  system_stock numeric(14, 3) not null,
  physical_stock numeric(14, 3) not null check (physical_stock >= 0),
  variance numeric(14, 3) not null,
  note text
);

create index if not exists idx_stock_opname_items_store_session
  on public.stock_opname_items(store_id, session_id);

create index if not exists idx_stock_opname_items_store_product
  on public.stock_opname_items(store_id, product_id);

alter table public.stock_opname_items enable row level security;

drop policy if exists stock_opname_items_select_admin on public.stock_opname_items;
create policy stock_opname_items_select_admin on public.stock_opname_items
  for select using (
    store_id = public.current_user_store_id()
    and public.current_user_role() = 'admin'
  );

drop policy if exists stock_opname_items_insert_admin on public.stock_opname_items;
create policy stock_opname_items_insert_admin on public.stock_opname_items
  for insert with check (
    store_id = public.current_user_store_id()
    and public.current_user_role() = 'admin'
  );

grant select, insert on public.stock_opname_items to authenticated;
grant select, insert, update, delete on public.stock_opname_items to service_role;

-- ============================================================================
-- 3. KAS MASUK & KAS KELUAR LACI SHIFT
-- ============================================================================
create table if not exists public.cash_drawer_movements (
  id uuid primary key,
  store_id uuid not null references public.stores(id) on delete cascade,
  shift_id uuid not null references public.cashier_shifts(id) on delete restrict,
  cashier_id text not null,
  type text not null check (type in ('cash_in', 'cash_out')),
  amount bigint not null check (amount > 0),
  category text not null,
  note text not null,
  expense_id uuid,
  actor_id text not null,
  actor_name_snapshot text not null,
  created_at timestamptz not null default now()
);

create index if not exists idx_cash_drawer_movements_store_shift_created
  on public.cash_drawer_movements(store_id, shift_id, created_at desc);

create index if not exists idx_cash_drawer_movements_store_created
  on public.cash_drawer_movements(store_id, created_at desc);

alter table public.cash_drawer_movements enable row level security;

drop policy if exists cash_drawer_movements_select_owner_or_admin on public.cash_drawer_movements;
create policy cash_drawer_movements_select_owner_or_admin on public.cash_drawer_movements
  for select using (
    store_id = public.current_user_store_id()
    and (
      public.current_user_role() = 'admin'
      or cashier_id = auth.uid()::text
    )
  );

drop policy if exists cash_drawer_movements_insert_owner_or_admin on public.cash_drawer_movements;
create policy cash_drawer_movements_insert_owner_or_admin on public.cash_drawer_movements
  for insert with check (
    store_id = public.current_user_store_id()
    and actor_id = auth.uid()::text
    and (
      public.current_user_role() = 'admin'
      or cashier_id = auth.uid()::text
    )
  );

grant select, insert on public.cash_drawer_movements to authenticated;
grant select, insert, update, delete on public.cash_drawer_movements to service_role;

-- ============================================================================
-- 4. PEMBAYARAN CAMPURAN (SPLIT PAYMENT)
-- ============================================================================
create table if not exists public.transaction_payments (
  id uuid primary key,
  store_id uuid not null references public.stores(id) on delete cascade,
  transaction_id uuid not null references public.transactions(id) on delete cascade,
  payment_method text not null check (payment_method in ('cash', 'bank_transfer_manual', 'qris_manual')),
  amount_applied bigint not null check (amount_applied > 0),
  amount_received bigint not null check (amount_received >= 0),
  payment_reference text,
  created_at timestamptz not null default now()
);

create index if not exists idx_transaction_payments_store_tx
  on public.transaction_payments(store_id, transaction_id);

create index if not exists idx_transaction_payments_store_method_created
  on public.transaction_payments(store_id, payment_method, created_at desc);

alter table public.transaction_payments enable row level security;

drop policy if exists transaction_payments_select_store on public.transaction_payments;
create policy transaction_payments_select_store on public.transaction_payments
  for select using (store_id = public.current_user_store_id());

drop policy if exists transaction_payments_insert_store on public.transaction_payments;
create policy transaction_payments_insert_store on public.transaction_payments
  for insert with check (store_id = public.current_user_store_id());

grant select, insert on public.transaction_payments to authenticated;
grant select, insert, update, delete on public.transaction_payments to service_role;

-- ============================================================================
-- 5. CATATAN PENGELUARAN HARIAN (khusus Admin)
-- ============================================================================
create table if not exists public.daily_expenses (
  id uuid primary key,
  store_id uuid not null references public.stores(id) on delete cascade,
  expense_date date not null,
  category text not null,
  amount bigint not null check (amount > 0),
  payment_method text not null check (payment_method in ('cash', 'bank_transfer_manual', 'qris_manual')),
  note text not null,
  drawer_movement_id uuid references public.cash_drawer_movements(id) on delete set null,
  created_by text not null,
  created_by_name_snapshot text not null,
  version integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create index if not exists idx_daily_expenses_store_date
  on public.daily_expenses(store_id, expense_date desc)
  where deleted_at is null;

create index if not exists idx_daily_expenses_store_updated
  on public.daily_expenses(store_id, updated_at desc);

alter table public.daily_expenses enable row level security;

drop policy if exists daily_expenses_select_admin on public.daily_expenses;
create policy daily_expenses_select_admin on public.daily_expenses
  for select using (
    store_id = public.current_user_store_id()
    and public.current_user_role() = 'admin'
  );

drop policy if exists daily_expenses_insert_admin on public.daily_expenses;
create policy daily_expenses_insert_admin on public.daily_expenses
  for insert with check (
    store_id = public.current_user_store_id()
    and public.current_user_role() = 'admin'
  );

drop policy if exists daily_expenses_update_admin on public.daily_expenses;
create policy daily_expenses_update_admin on public.daily_expenses
  for update using (
    store_id = public.current_user_store_id()
    and public.current_user_role() = 'admin'
  )
  with check (
    store_id = public.current_user_store_id()
    and public.current_user_role() = 'admin'
  );

grant select, insert, update on public.daily_expenses to authenticated;
grant select, insert, update, delete on public.daily_expenses to service_role;

-- 0011: pembelian supplier (fitur beta supplier_purchases, mati secara
-- bawaan, khusus Admin). Pembelian tercatat menambah stok lewat
-- stock_movements alasan 'purchase' dan menyimpan harga beli per item;
-- harga beli terakhir produk ada di products.last_purchase_cost untuk
-- margin kelak. Sisa belum lunas adalah utang supplier; pembayaran
-- append-only dan melebihi sisa ditolak. Pembelian yang sudah tercatat
-- tidak dapat diubah/dihapus (tidak ada kebijakan update/delete untuk
-- pengguna terautentikasi pada tabel pembelian/item/pembayaran).

create table if not exists public.suppliers (
  id uuid primary key,
  store_id uuid not null references public.stores(id) on delete cascade,
  name text not null,
  phone text,
  address text,
  is_active boolean not null default true,
  version integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create index if not exists idx_suppliers_store_updated
  on public.suppliers(store_id, updated_at);

alter table public.suppliers enable row level security;

drop policy if exists suppliers_select_store on public.suppliers;
create policy suppliers_select_store on public.suppliers
  for select using (store_id = public.current_user_store_id());
drop policy if exists suppliers_insert_admin on public.suppliers;
create policy suppliers_insert_admin on public.suppliers
  for insert with check (
    store_id = public.current_user_store_id() and public.current_user_role() = 'admin'
  );
drop policy if exists suppliers_update_admin on public.suppliers;
create policy suppliers_update_admin on public.suppliers
  for update using (
    store_id = public.current_user_store_id() and public.current_user_role() = 'admin'
  )
  with check (
    store_id = public.current_user_store_id() and public.current_user_role() = 'admin'
  );
drop policy if exists suppliers_delete_admin on public.suppliers;
create policy suppliers_delete_admin on public.suppliers
  for delete using (
    store_id = public.current_user_store_id() and public.current_user_role() = 'admin'
  );

grant select, insert, update, delete on public.suppliers to authenticated;
grant select, insert, update, delete on public.suppliers to service_role;

create table if not exists public.supplier_purchases (
  id uuid primary key,
  store_id uuid not null references public.stores(id) on delete cascade,
  supplier_id uuid not null references public.suppliers(id) on delete restrict,
  supplier_name_snapshot text not null,
  purchase_date date not null,
  total_amount bigint not null check (total_amount >= 0),
  paid_amount bigint not null default 0 check (paid_amount >= 0),
  outstanding_amount bigint not null check (outstanding_amount >= 0),
  status text not null check (status in ('unpaid', 'partially_paid', 'settled')),
  note text,
  created_by text not null,
  version integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (paid_amount + outstanding_amount = total_amount),
  check (
    (outstanding_amount = 0 and status = 'settled')
    or (outstanding_amount > 0 and outstanding_amount < total_amount and status = 'partially_paid')
    or (outstanding_amount = total_amount and total_amount > 0 and status = 'unpaid')
  )
);

create index if not exists idx_supplier_purchases_store_updated
  on public.supplier_purchases(store_id, updated_at);
create index if not exists idx_supplier_purchases_supplier
  on public.supplier_purchases(store_id, supplier_id);

alter table public.supplier_purchases enable row level security;

drop policy if exists supplier_purchases_select_store on public.supplier_purchases;
create policy supplier_purchases_select_store on public.supplier_purchases
  for select using (store_id = public.current_user_store_id());
-- Insert langsung khusus Admin; jalur resmi adalah RPC atomik di bawah.
drop policy if exists supplier_purchases_insert_admin on public.supplier_purchases;
create policy supplier_purchases_insert_admin on public.supplier_purchases
  for insert with check (
    store_id = public.current_user_store_id() and public.current_user_role() = 'admin'
  );

grant select, insert on public.supplier_purchases to authenticated;
grant select, insert, update, delete on public.supplier_purchases to service_role;

create table if not exists public.supplier_purchase_items (
  id uuid primary key,
  store_id uuid not null references public.stores(id) on delete cascade,
  purchase_id uuid not null references public.supplier_purchases(id) on delete restrict,
  product_id uuid not null references public.products(id) on delete restrict,
  product_name_snapshot text not null,
  sku_snapshot text not null,
  quantity integer not null check (quantity > 0),
  unit_cost bigint not null check (unit_cost >= 0),
  line_total bigint not null check (line_total >= 0),
  check (line_total = quantity * unit_cost)
);

create index if not exists idx_supplier_purchase_items_purchase
  on public.supplier_purchase_items(store_id, purchase_id);

alter table public.supplier_purchase_items enable row level security;

drop policy if exists supplier_purchase_items_select_store on public.supplier_purchase_items;
create policy supplier_purchase_items_select_store on public.supplier_purchase_items
  for select using (store_id = public.current_user_store_id());
drop policy if exists supplier_purchase_items_insert_admin on public.supplier_purchase_items;
create policy supplier_purchase_items_insert_admin on public.supplier_purchase_items
  for insert with check (
    store_id = public.current_user_store_id() and public.current_user_role() = 'admin'
  );

grant select, insert on public.supplier_purchase_items to authenticated;
grant select, insert, update, delete on public.supplier_purchase_items to service_role;

-- Riwayat pembayaran utang supplier append-only;
-- sisa = total pembelian - jumlah amount.
create table if not exists public.supplier_payments (
  id uuid primary key,
  store_id uuid not null references public.stores(id) on delete cascade,
  purchase_id uuid not null references public.supplier_purchases(id) on delete restrict,
  supplier_id uuid not null references public.suppliers(id) on delete restrict,
  kind text not null check (kind in ('initial', 'installment')),
  amount bigint not null check (amount > 0),
  outstanding_after bigint not null check (outstanding_after >= 0),
  payment_method text not null check (
    payment_method in ('cash', 'bank_transfer_manual', 'qris_manual')
  ),
  actor_id text not null,
  note text,
  created_at timestamptz not null default now(),
  synced_at timestamptz not null default now()
);

create index if not exists idx_supplier_payments_store_synced
  on public.supplier_payments(store_id, synced_at);
create index if not exists idx_supplier_payments_purchase
  on public.supplier_payments(store_id, purchase_id);

alter table public.supplier_payments enable row level security;

drop policy if exists supplier_payments_select_store on public.supplier_payments;
create policy supplier_payments_select_store on public.supplier_payments
  for select using (store_id = public.current_user_store_id());
-- Insert langsung khusus Admin; cicilan resmi lewat RPC
-- apply_supplier_payment yang memverifikasi sisa secara atomik.
drop policy if exists supplier_payments_insert_admin on public.supplier_payments;
create policy supplier_payments_insert_admin on public.supplier_payments
  for insert with check (
    store_id = public.current_user_store_id() and public.current_user_role() = 'admin'
  );

grant select, insert on public.supplier_payments to authenticated;
grant select, insert, update, delete on public.supplier_payments to service_role;

-- Harga beli terakhir per produk (hanya berubah lewat pembelian tercatat).
alter table public.products
  add column if not exists last_purchase_cost bigint
    check (last_purchase_cost is null or last_purchase_cost >= 0);

-- Movement stok alasan pembelian + rujukan pembelian asalnya.
alter table public.stock_movements
  add column if not exists purchase_id uuid
    references public.supplier_purchases(id) on delete restrict;

alter table public.stock_movements
  drop constraint if exists stock_movements_reason_check;
alter table public.stock_movements
  add constraint stock_movements_reason_check
  check (reason in ('initial', 'sale', 'refund', 'adjustment', 'override_sale', 'purchase'));

create index if not exists idx_stock_movements_purchase
  on public.stock_movements(store_id, purchase_id)
  where purchase_id is not null;

-- Pembelian + item + movement stok + pembayaran awal + receipt dalam
-- satu transaksi database. Total dihitung ulang dari item dan movement
-- wajib persis menutup jumlah item per produk; kegagalan satu bagian
-- membatalkan semuanya sehingga stok tidak bertambah tanpa pembelian.
create or replace function public.save_supplier_purchase_atomic(
  p_store_id uuid,
  p_actor_id uuid,
  p_idempotency_key text,
  p_payload_hash text,
  p_purchase jsonb,
  p_items jsonb,
  p_movements jsonb,
  p_initial_payment jsonb default null
)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_existing_hash text;
  v_inserted_receipt uuid;
  v_purchase_id uuid := (p_purchase ->> 'id')::uuid;
  v_supplier_id uuid := (p_purchase ->> 'supplier_id')::uuid;
  v_total bigint := (p_purchase ->> 'total_amount')::bigint;
  v_paid bigint := (p_purchase ->> 'paid_amount')::bigint;
  v_outstanding bigint := (p_purchase ->> 'outstanding_amount')::bigint;
  v_computed_total bigint := 0;
  v_item jsonb;
  v_move jsonb;
  v_qty integer;
begin
  perform public.assert_sync_caller(p_store_id, true);

  insert into public.sync_receipts (
    store_id, idempotency_key, entity_type, entity_id, actor_id, payload_hash
  ) values (
    p_store_id, p_idempotency_key, 'supplier_purchase',
    p_purchase ->> 'id', p_actor_id, p_payload_hash
  )
  on conflict (store_id, idempotency_key) do nothing
  returning id into v_inserted_receipt;

  if v_inserted_receipt is null then
    select payload_hash into v_existing_hash
    from public.sync_receipts
    where store_id = p_store_id and idempotency_key = p_idempotency_key
    limit 1;

    if v_existing_hash is not null and v_existing_hash <> p_payload_hash then
      return 'conflict';
    end if;
    return 'duplicate';
  end if;

  -- Pembelian yang sama tidak pernah diterapkan dua kali, walau kunci
  -- sinkronisasinya berbeda (mis. pemulihan cadangan).
  if exists (
    select 1 from public.supplier_purchases
    where id = v_purchase_id and store_id = p_store_id
  ) then
    return 'duplicate';
  end if;

  if not exists (
    select 1 from public.suppliers
    where id = v_supplier_id and store_id = p_store_id and deleted_at is null
  ) then
    raise exception 'Supplier pembelian ini belum diterima server atau sudah dihapus.';
  end if;

  if jsonb_array_length(coalesce(p_items, '[]'::jsonb)) = 0
     or jsonb_array_length(coalesce(p_movements, '[]'::jsonb)) = 0 then
    raise exception 'Pembelian supplier wajib memiliki item dan riwayat stok.';
  end if;

  for v_item in select value from jsonb_array_elements(p_items) loop
    if (v_item ->> 'purchase_id')::uuid <> v_purchase_id
       or (v_item ->> 'line_total')::bigint
            <> (v_item ->> 'quantity')::bigint * (v_item ->> 'unit_cost')::bigint then
      raise exception 'Item pembelian supplier tidak sesuai.';
    end if;
    if not exists (
      select 1 from public.products
      where id = (v_item ->> 'product_id')::uuid and store_id = p_store_id
    ) then
      raise exception 'Produk item pembelian belum diterima server atau bukan milik toko ini.';
    end if;
    v_computed_total := v_computed_total + (v_item ->> 'line_total')::bigint;
  end loop;

  if v_computed_total <> v_total then
    raise exception 'Total pembelian supplier tidak sesuai hasil perhitungan ulang server.';
  end if;

  if v_paid + v_outstanding <> v_total
     or v_paid <> coalesce((p_initial_payment ->> 'amount')::bigint, 0) then
    raise exception 'Pembayaran awal dan sisa utang pembelian supplier tidak sesuai.';
  end if;

  if p_initial_payment is not null and (
    p_initial_payment ->> 'kind' <> 'initial'
    or (p_initial_payment ->> 'purchase_id')::uuid <> v_purchase_id
    or (p_initial_payment ->> 'supplier_id')::uuid <> v_supplier_id
    or (p_initial_payment ->> 'outstanding_after')::bigint <> v_outstanding
  ) then
    raise exception 'Pembayaran awal pembelian supplier tidak sesuai.';
  end if;

  -- Movement wajib satu per produk dan deltanya persis jumlah item.
  if (select count(distinct (value ->> 'product_id'))
        from jsonb_array_elements(p_items))
     <> jsonb_array_length(p_movements) then
    raise exception 'Riwayat stok pembelian tidak sesuai dengan item pembelian supplier.';
  end if;

  for v_move in select value from jsonb_array_elements(p_movements) loop
    select coalesce(sum((value ->> 'quantity')::integer), 0) into v_qty
    from jsonb_array_elements(p_items)
    where (value ->> 'product_id')::uuid = (v_move ->> 'product_id')::uuid;
    if v_move ->> 'reason' <> 'purchase'
       or (v_move ->> 'purchase_id')::uuid <> v_purchase_id
       or nullif(v_move ->> 'transaction_id', '') is not null
       or (v_move ->> 'delta')::integer <> v_qty
       or v_qty = 0 then
      raise exception 'Riwayat stok pembelian tidak sesuai dengan item pembelian supplier.';
    end if;
  end loop;

  insert into public.supplier_purchases (
    id, store_id, supplier_id, supplier_name_snapshot, purchase_date,
    total_amount, paid_amount, outstanding_amount, status, note,
    created_by, version, created_at, updated_at
  ) values (
    v_purchase_id,
    p_store_id,
    v_supplier_id,
    p_purchase ->> 'supplier_name_snapshot',
    (p_purchase ->> 'purchase_date')::date,
    v_total,
    v_paid,
    v_outstanding,
    p_purchase ->> 'status',
    p_purchase ->> 'note',
    p_purchase ->> 'created_by',
    coalesce((p_purchase ->> 'version')::integer, 1),
    (p_purchase ->> 'created_at')::timestamptz,
    now()
  );

  for v_item in select value from jsonb_array_elements(p_items) loop
    insert into public.supplier_purchase_items (
      id, store_id, purchase_id, product_id, product_name_snapshot,
      sku_snapshot, quantity, unit_cost, line_total
    ) values (
      (v_item ->> 'id')::uuid,
      p_store_id,
      v_purchase_id,
      (v_item ->> 'product_id')::uuid,
      v_item ->> 'product_name_snapshot',
      v_item ->> 'sku_snapshot',
      (v_item ->> 'quantity')::integer,
      (v_item ->> 'unit_cost')::bigint,
      (v_item ->> 'line_total')::bigint
    )
    on conflict (id) do nothing;

    -- Harga beli terakhir mengikuti item paling akhir pada pembelian ini.
    update public.products
    set last_purchase_cost = (v_item ->> 'unit_cost')::bigint,
        updated_at = now()
    where id = (v_item ->> 'product_id')::uuid and store_id = p_store_id;
  end loop;

  for v_move in select value from jsonb_array_elements(p_movements) loop
    insert into public.stock_movements (
      id, store_id, product_id, delta, balance_after, reason,
      transaction_id, purchase_id, actor_id, note, created_at, synced_at
    ) values (
      (v_move ->> 'id')::uuid,
      p_store_id,
      (v_move ->> 'product_id')::uuid,
      (v_move ->> 'delta')::integer,
      (v_move ->> 'balance_after')::integer,
      'purchase',
      null,
      v_purchase_id,
      v_move ->> 'actor_id',
      v_move ->> 'note',
      (v_move ->> 'created_at')::timestamptz,
      now()
    )
    on conflict (id) do nothing;

    update public.products
    set stock_on_hand = stock_on_hand + (v_move ->> 'delta')::integer,
        updated_at = now()
    where id = (v_move ->> 'product_id')::uuid and store_id = p_store_id;
  end loop;

  if p_initial_payment is not null then
    insert into public.supplier_payments (
      id, store_id, purchase_id, supplier_id, kind, amount,
      outstanding_after, payment_method, actor_id, note, created_at, synced_at
    ) values (
      (p_initial_payment ->> 'id')::uuid,
      p_store_id,
      v_purchase_id,
      v_supplier_id,
      'initial',
      (p_initial_payment ->> 'amount')::bigint,
      v_outstanding,
      p_initial_payment ->> 'payment_method',
      p_initial_payment ->> 'actor_id',
      p_initial_payment ->> 'note',
      (p_initial_payment ->> 'created_at')::timestamptz,
      now()
    )
    on conflict (id) do nothing;
  end if;

  return 'accepted';
end;
$$;

revoke all on function public.save_supplier_purchase_atomic(uuid, uuid, text, text, jsonb, jsonb, jsonb, jsonb) from public;
grant execute on function public.save_supplier_purchase_atomic(uuid, uuid, text, text, jsonb, jsonb, jsonb, jsonb)
  to authenticated, service_role;

-- Cicilan utang supplier khusus Admin: catat pembayaran dan kurangi
-- sisa secara atomik. Pembayaran melebihi sisa menggagalkan semuanya.
create or replace function public.apply_supplier_payment(
  p_store_id uuid,
  p_payment jsonb
)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_purchase_id uuid := (p_payment ->> 'purchase_id')::uuid;
  v_amount bigint := (p_payment ->> 'amount')::bigint;
  v_total bigint;
  v_paid bigint;
  v_outstanding bigint;
  v_supplier_id uuid;
  v_inserted uuid;
begin
  perform public.assert_sync_caller(p_store_id, true);

  if p_payment ->> 'kind' <> 'installment' then
    raise exception 'Pembayaran awal hanya boleh masuk atomik bersama pembelian supplier.';
  end if;
  if v_amount is null or v_amount <= 0 then
    raise exception 'Nominal pembayaran utang supplier harus lebih dari 0.';
  end if;

  select total_amount, paid_amount, outstanding_amount, supplier_id
    into v_total, v_paid, v_outstanding, v_supplier_id
  from public.supplier_purchases
  where id = v_purchase_id and store_id = p_store_id
  for update;
  if not found then
    raise exception 'Pembelian pembayaran ini belum diterima server atau bukan milik toko ini.';
  end if;
  if v_supplier_id <> (p_payment ->> 'supplier_id')::uuid then
    raise exception 'Supplier pembayaran tidak sesuai catatan pembelian.';
  end if;

  if exists (
    select 1 from public.supplier_payments
    where id = (p_payment ->> 'id')::uuid and store_id = p_store_id
  ) then
    return 'duplicate';
  end if;

  if v_amount > v_outstanding then
    raise exception 'Pembayaran melebihi sisa utang supplier di server.';
  end if;
  v_outstanding := v_outstanding - v_amount;
  v_paid := v_paid + v_amount;

  insert into public.supplier_payments (
    id, store_id, purchase_id, supplier_id, kind, amount,
    outstanding_after, payment_method, actor_id, note, created_at, synced_at
  ) values (
    (p_payment ->> 'id')::uuid,
    p_store_id,
    v_purchase_id,
    v_supplier_id,
    'installment',
    v_amount,
    v_outstanding,
    p_payment ->> 'payment_method',
    p_payment ->> 'actor_id',
    p_payment ->> 'note',
    (p_payment ->> 'created_at')::timestamptz,
    now()
  )
  on conflict (id) do nothing
  returning id into v_inserted;

  if v_inserted is null then
    return 'duplicate';
  end if;

  update public.supplier_purchases
  set paid_amount = v_paid,
      outstanding_amount = v_outstanding,
      status = case
        when v_outstanding <= 0 then 'settled'
        when v_outstanding < v_total then 'partially_paid'
        else 'unpaid'
      end,
      updated_at = now()
  where id = v_purchase_id and store_id = p_store_id;
  return 'accepted';
end;
$$;

revoke all on function public.apply_supplier_payment(uuid, jsonb) from public;
grant execute on function public.apply_supplier_payment(uuid, jsonb)
  to authenticated, service_role;

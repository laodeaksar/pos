-- 0010: utang pelanggan (fitur beta customer_credit, mati secara bawaan).
-- Transaksi hanya boleh dibayar sebagian dalam mode utang resmi: catatan
-- utang terpisah merujuk transaksi dan persis menutup kekurangan, sehingga
-- kasir tidak tertahan; pembayaran kurang tanpa utang resmi ditolak.
-- Utang manual/koreksi/hapus khusus Admin; kasir boleh membuat pelanggan,
-- mencatat utang dari transaksi, dan mencatat pembayaran cicilan.
-- Cicilan melebihi sisa ditolak server. Refund mengurangi sisa utang
-- sebesar nominal refund (tidak negatif); kelebihan tercatat jelas.

create table if not exists public.credit_customers (
  id uuid primary key,
  store_id uuid not null references public.stores(id) on delete cascade,
  name text not null,
  phone text,
  is_active boolean not null default true,
  version integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create index if not exists idx_credit_customers_store_updated
  on public.credit_customers(store_id, updated_at);

alter table public.credit_customers enable row level security;

drop policy if exists credit_customers_select_store on public.credit_customers;
create policy credit_customers_select_store on public.credit_customers
  for select using (store_id = public.current_user_store_id());
drop policy if exists credit_customers_insert_store on public.credit_customers;
create policy credit_customers_insert_store on public.credit_customers
  for insert with check (store_id = public.current_user_store_id());
drop policy if exists credit_customers_update_admin on public.credit_customers;
create policy credit_customers_update_admin on public.credit_customers
  for update using (
    store_id = public.current_user_store_id() and public.current_user_role() = 'admin'
  )
  with check (
    store_id = public.current_user_store_id() and public.current_user_role() = 'admin'
  );
drop policy if exists credit_customers_delete_admin on public.credit_customers;
create policy credit_customers_delete_admin on public.credit_customers
  for delete using (
    store_id = public.current_user_store_id() and public.current_user_role() = 'admin'
  );

grant select, insert, update, delete on public.credit_customers to authenticated;
grant select, insert, update, delete on public.credit_customers to service_role;

create table if not exists public.customer_credits (
  id uuid primary key,
  store_id uuid not null references public.stores(id) on delete cascade,
  customer_id uuid not null references public.credit_customers(id) on delete restrict,
  customer_name_snapshot text not null,
  transaction_id uuid references public.transactions(id) on delete restrict,
  source text not null check (source in ('transaction', 'manual')),
  principal_amount bigint not null check (principal_amount >= 0),
  outstanding_amount bigint not null check (outstanding_amount >= 0),
  status text not null check (status in ('unpaid', 'partially_paid', 'settled')),
  note text,
  created_by text not null,
  version integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  check (outstanding_amount <= principal_amount),
  check (
    (source = 'transaction' and transaction_id is not null)
    or (source = 'manual' and transaction_id is null)
  )
);

create index if not exists idx_customer_credits_store_updated
  on public.customer_credits(store_id, updated_at);
create index if not exists idx_customer_credits_customer
  on public.customer_credits(store_id, customer_id);
create unique index if not exists idx_customer_credits_one_per_transaction
  on public.customer_credits(store_id, transaction_id)
  where transaction_id is not null;

alter table public.customer_credits enable row level security;

drop policy if exists customer_credits_select_store on public.customer_credits;
create policy customer_credits_select_store on public.customer_credits
  for select using (store_id = public.current_user_store_id());
-- Insert langsung hanya utang manual Admin; utang transaksi masuk lewat
-- RPC atomik security definer di bawah.
drop policy if exists customer_credits_insert_admin on public.customer_credits;
create policy customer_credits_insert_admin on public.customer_credits
  for insert with check (
    store_id = public.current_user_store_id() and public.current_user_role() = 'admin'
  );
drop policy if exists customer_credits_update_admin on public.customer_credits;
create policy customer_credits_update_admin on public.customer_credits
  for update using (
    store_id = public.current_user_store_id() and public.current_user_role() = 'admin'
  )
  with check (
    store_id = public.current_user_store_id() and public.current_user_role() = 'admin'
  );

grant select, insert, update on public.customer_credits to authenticated;
grant select, insert, update, delete on public.customer_credits to service_role;

-- Riwayat pembayaran utang append-only; sisa = pokok - jumlah amount.
create table if not exists public.credit_payments (
  id uuid primary key,
  store_id uuid not null references public.stores(id) on delete cascade,
  credit_id uuid not null references public.customer_credits(id) on delete restrict,
  customer_id uuid not null references public.credit_customers(id) on delete restrict,
  kind text not null check (kind in ('installment', 'refund_adjustment')),
  amount bigint not null check (amount >= 0),
  excess_amount bigint not null default 0 check (excess_amount >= 0),
  outstanding_after bigint not null check (outstanding_after >= 0),
  payment_method text check (
    payment_method in ('cash', 'bank_transfer_manual', 'qris_manual')
  ),
  refund_id uuid references public.refunds(id) on delete restrict,
  actor_id text not null,
  note text,
  created_at timestamptz not null default now(),
  synced_at timestamptz not null default now(),
  check (
    (kind = 'installment' and amount > 0 and payment_method is not null and refund_id is null)
    or (kind = 'refund_adjustment' and payment_method is null and refund_id is not null)
  )
);

create index if not exists idx_credit_payments_store_synced
  on public.credit_payments(store_id, synced_at);
create index if not exists idx_credit_payments_credit
  on public.credit_payments(store_id, credit_id);

alter table public.credit_payments enable row level security;

drop policy if exists credit_payments_select_store on public.credit_payments;
create policy credit_payments_select_store on public.credit_payments
  for select using (store_id = public.current_user_store_id());
-- Insert langsung khusus Admin; cicilan kasir masuk lewat RPC
-- apply_credit_payment yang memverifikasi sisa secara atomik.
drop policy if exists credit_payments_insert_admin on public.credit_payments;
create policy credit_payments_insert_admin on public.credit_payments
  for insert with check (
    store_id = public.current_user_store_id() and public.current_user_role() = 'admin'
  );

grant select, insert on public.credit_payments to authenticated;
grant select, insert, update, delete on public.credit_payments to service_role;

-- Snapshot utang pada transaksi; amount_received + credit_amount =
-- grand_total pada transaksi utang, change_amount selalu 0.
alter table public.transactions
  add column if not exists credit_customer_id uuid
    references public.credit_customers(id) on delete restrict;
alter table public.transactions
  add column if not exists credit_customer_name_snapshot text;
alter table public.transactions
  add column if not exists credit_amount bigint not null default 0
    check (credit_amount >= 0);

alter table public.refunds
  add column if not exists credit_adjustment_amount bigint not null default 0
    check (credit_adjustment_amount >= 0);
alter table public.refunds
  add column if not exists credit_excess_amount bigint not null default 0
    check (credit_excess_amount >= 0);

drop function if exists public.save_transaction_atomic(uuid, uuid, text, text, jsonb, jsonb, jsonb, jsonb);
drop function if exists public.save_refund_atomic(uuid, uuid, text, text, jsonb, uuid, text, jsonb, jsonb);

create or replace function public.save_transaction_atomic(
  p_store_id uuid,
  p_actor_id uuid,
  p_idempotency_key text,
  p_payload_hash text,
  p_transaction jsonb,
  p_items jsonb,
  p_movements jsonb,
  p_point_entries jsonb default '[]'::jsonb,
  p_credit jsonb default null
)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_existing_hash text;
  v_inserted_receipt uuid;
  v_tx_existed boolean;
  v_credit_amount bigint := coalesce((p_transaction ->> 'credit_amount')::bigint, 0);
  v_member_id uuid := nullif(p_transaction ->> 'member_id', '')::uuid;
  v_points_redeemed integer := coalesce((p_transaction ->> 'points_redeemed')::integer, 0);
  v_points_discount bigint := coalesce((p_transaction ->> 'points_discount_amount')::bigint, 0);
  v_points_earned integer := coalesce((p_transaction ->> 'points_earned')::integer, 0);
  v_balance integer;
  v_entry jsonb;
begin
  perform public.assert_sync_caller(p_store_id, false);

  insert into public.sync_receipts (
    store_id, idempotency_key, entity_type, entity_id, actor_id, payload_hash
  ) values (
    p_store_id, p_idempotency_key, 'transaction',
    p_transaction ->> 'id', p_actor_id, p_payload_hash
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

  select exists (
    select 1 from public.transactions
    where id = (p_transaction ->> 'id')::uuid and store_id = p_store_id
  ) into v_tx_existed;

  insert into public.transactions (
    id, store_id, receipt_number, cashier_id, device_id, status,
    subtotal, discount_total, tax_total, grand_total, payment_method,
    amount_received, change_amount, payment_reference,
    member_id, member_name_snapshot, points_redeemed, points_discount_amount,
    points_earned, credit_customer_id, credit_customer_name_snapshot, credit_amount,
    created_at, synced_at
  ) values (
    (p_transaction ->> 'id')::uuid,
    p_store_id,
    p_transaction ->> 'receipt_number',
    p_transaction ->> 'cashier_id',
    p_transaction ->> 'device_id',
    p_transaction ->> 'status',
    (p_transaction ->> 'subtotal')::bigint,
    (p_transaction ->> 'discount_total')::bigint,
    (p_transaction ->> 'tax_total')::bigint,
    (p_transaction ->> 'grand_total')::bigint,
    p_transaction ->> 'payment_method',
    (p_transaction ->> 'amount_received')::bigint,
    (p_transaction ->> 'change_amount')::bigint,
    p_transaction ->> 'payment_reference',
    v_member_id,
    p_transaction ->> 'member_name_snapshot',
    v_points_redeemed,
    v_points_discount,
    v_points_earned,
    nullif(p_transaction ->> 'credit_customer_id', '')::uuid,
    p_transaction ->> 'credit_customer_name_snapshot',
    v_credit_amount,
    (p_transaction ->> 'created_at')::timestamptz,
    now()
  )
  on conflict (id) do nothing;

  insert into public.transaction_items (
    id, store_id, transaction_id, product_id, product_name_snapshot,
    sku_snapshot, unit_price_snapshot, price_type, bundle_id, quantity, discount_amount, line_total
  )
  select
    (item ->> 'id')::uuid,
    p_store_id,
    (item ->> 'transaction_id')::uuid,
    (item ->> 'product_id')::uuid,
    item ->> 'product_name_snapshot',
    item ->> 'sku_snapshot',
    (item ->> 'unit_price_snapshot')::bigint,
    coalesce(nullif(item ->> 'price_type', ''), 'retail'),
    nullif(item ->> 'bundle_id', '')::uuid,
    (item ->> 'quantity')::integer,
    (item ->> 'discount_amount')::bigint,
    (item ->> 'line_total')::bigint
  from jsonb_array_elements(coalesce(p_items, '[]'::jsonb)) as item
  on conflict (id) do nothing;

  insert into public.stock_movements (
    id, store_id, product_id, delta, balance_after, reason,
    transaction_id, actor_id, note, created_at, synced_at
  )
  select
    (move ->> 'id')::uuid,
    p_store_id,
    (move ->> 'product_id')::uuid,
    (move ->> 'delta')::integer,
    (move ->> 'balance_after')::integer,
    move ->> 'reason',
    nullif(move ->> 'transaction_id', '')::uuid,
    move ->> 'actor_id',
    move ->> 'note',
    (move ->> 'created_at')::timestamptz,
    now()
  from jsonb_array_elements(coalesce(p_movements, '[]'::jsonb)) as move
  on conflict (id) do nothing;

  -- Poin loyalitas diterapkan atomik bersama transaksi. Potongan poin
  -- resmi (1 poin = Rp100, tidak melebihi saldo) adalah pengecualian
  -- terdefinisi aturan diskon Admin; pelanggaran menggagalkan semuanya.
  if not v_tx_existed and v_member_id is not null then
    select points into v_balance
    from public.members
    where id = v_member_id and store_id = p_store_id
    for update;
    if not found then
      raise exception 'Member pada transaksi ini belum diterima server.';
    end if;
    if v_points_discount <> v_points_redeemed::bigint * 100 then
      raise exception 'Potongan poin tidak sesuai aturan 1 poin = Rp100.';
    end if;
    if v_points_earned <> floor((p_transaction ->> 'grand_total')::bigint / 10000) then
      raise exception 'Poin yang didapat tidak sesuai aturan 1 poin per Rp10.000 total bersih.';
    end if;
    if v_points_redeemed > v_balance then
      raise exception 'Poin yang ditukar melebihi saldo poin member di server.';
    end if;
    for v_entry in
      select value from jsonb_array_elements(coalesce(p_point_entries, '[]'::jsonb))
    loop
      v_balance := v_balance + (v_entry ->> 'delta')::integer;
      insert into public.point_ledger (
        id, store_id, member_id, delta, balance_after, reason,
        transaction_id, refund_id, actor_id, note, created_at, synced_at
      ) values (
        (v_entry ->> 'id')::uuid,
        p_store_id,
        (v_entry ->> 'member_id')::uuid,
        (v_entry ->> 'delta')::integer,
        v_balance,
        v_entry ->> 'reason',
        nullif(v_entry ->> 'transaction_id', '')::uuid,
        nullif(v_entry ->> 'refund_id', '')::uuid,
        v_entry ->> 'actor_id',
        v_entry ->> 'note',
        (v_entry ->> 'created_at')::timestamptz,
        now()
      )
      on conflict (id) do nothing;
    end loop;
    update public.members
    set points = v_balance, updated_at = now()
    where id = v_member_id and store_id = p_store_id;
  elsif not v_tx_existed and jsonb_array_length(coalesce(p_point_entries, '[]'::jsonb)) > 0 then
    raise exception 'Riwayat poin transaksi tanpa member tidak valid.';
  end if;

  -- Utang pelanggan resmi diterapkan atomik bersama transaksi: catatan
  -- utang persis menutup kekurangan pembayaran sebagian. Pembayaran
  -- kurang tanpa utang resmi menggagalkan semuanya.
  if not v_tx_existed then
    if v_credit_amount > 0 or p_credit is not null then
      if p_credit is null or v_credit_amount <= 0 then
        raise exception 'Data utang transaksi tidak lengkap.';
      end if;
      if (p_credit ->> 'source') <> 'transaction'
         or (p_credit ->> 'transaction_id')::uuid <> (p_transaction ->> 'id')::uuid
         or (p_credit ->> 'customer_id')::uuid
              <> nullif(p_transaction ->> 'credit_customer_id', '')::uuid
         or (p_credit ->> 'principal_amount')::bigint <> v_credit_amount
         or (p_credit ->> 'outstanding_amount')::bigint <> v_credit_amount then
        raise exception 'Catatan utang tidak sesuai transaksi ini.';
      end if;
      if (p_transaction ->> 'amount_received')::bigint >= (p_transaction ->> 'grand_total')::bigint
         or (p_transaction ->> 'amount_received')::bigint + v_credit_amount
              <> (p_transaction ->> 'grand_total')::bigint
         or (p_transaction ->> 'change_amount')::bigint <> 0 then
        raise exception 'Uang diterima ditambah sisa utang tidak sama dengan total transaksi.';
      end if;
      if not exists (
        select 1 from public.credit_customers
        where id = (p_credit ->> 'customer_id')::uuid and store_id = p_store_id
      ) then
        raise exception 'Pelanggan utang pada transaksi ini belum diterima server.';
      end if;
      insert into public.customer_credits (
        id, store_id, customer_id, customer_name_snapshot, transaction_id,
        source, principal_amount, outstanding_amount, status, note,
        created_by, version, created_at, updated_at, deleted_at
      ) values (
        (p_credit ->> 'id')::uuid,
        p_store_id,
        (p_credit ->> 'customer_id')::uuid,
        p_credit ->> 'customer_name_snapshot',
        (p_credit ->> 'transaction_id')::uuid,
        'transaction',
        v_credit_amount,
        v_credit_amount,
        'unpaid',
        p_credit ->> 'note',
        p_credit ->> 'created_by',
        coalesce((p_credit ->> 'version')::integer, 1),
        (p_credit ->> 'created_at')::timestamptz,
        now(),
        null
      )
      on conflict (id) do nothing;
    elsif nullif(p_transaction ->> 'credit_customer_id', '') is not null then
      raise exception 'Data utang transaksi tidak lengkap.';
    elsif (p_transaction ->> 'amount_received')::bigint
            < (p_transaction ->> 'grand_total')::bigint then
      raise exception 'Nominal pembayaran kurang dari total transaksi.';
    end if;
  end if;

  if v_tx_existed then
    return 'duplicate';
  end if;
  return 'accepted';
end;
$$;

create or replace function public.save_refund_atomic(
  p_store_id uuid,
  p_actor_id uuid,
  p_idempotency_key text,
  p_payload_hash text,
  p_refund jsonb,
  p_transaction_id uuid,
  p_transaction_status text,
  p_movements jsonb,
  p_point_entries jsonb default '[]'::jsonb,
  p_credit_adjustments jsonb default '[]'::jsonb
)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_existing_hash text;
  v_inserted_receipt uuid;
  v_refund_existed boolean;
  v_credit_id uuid;
  v_outstanding bigint;
  v_principal bigint;
  v_member_id uuid;
  v_balance integer;
  v_entry jsonb;
begin
  perform public.assert_sync_caller(p_store_id, true);

  insert into public.sync_receipts (
    store_id, idempotency_key, entity_type, entity_id, actor_id, payload_hash
  ) values (
    p_store_id, p_idempotency_key, 'refund',
    p_refund ->> 'id', p_actor_id, p_payload_hash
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

  select exists (
    select 1 from public.refunds
    where id = (p_refund ->> 'id')::uuid and store_id = p_store_id
  ) into v_refund_existed;

  insert into public.refunds (
    id, store_id, transaction_id, admin_id, reason, refund_total,
    points_earned_reversed, points_redeemed_returned,
    credit_adjustment_amount, credit_excess_amount, items, created_at
  ) values (
    (p_refund ->> 'id')::uuid,
    p_store_id,
    (p_refund ->> 'transaction_id')::uuid,
    p_refund ->> 'admin_id',
    p_refund ->> 'reason',
    (p_refund ->> 'refund_total')::bigint,
    coalesce((p_refund ->> 'points_earned_reversed')::integer, 0),
    coalesce((p_refund ->> 'points_redeemed_returned')::integer, 0),
    coalesce((p_refund ->> 'credit_adjustment_amount')::bigint, 0),
    coalesce((p_refund ->> 'credit_excess_amount')::bigint, 0),
    coalesce(p_refund -> 'items', '[]'::jsonb),
    (p_refund ->> 'created_at')::timestamptz
  )
  on conflict (id) do nothing;

  update public.transactions
  set status = p_transaction_status
  where id = p_transaction_id and store_id = p_store_id;

  if not found then
    raise exception 'Transaksi refund tidak ditemukan di server.';
  end if;

  insert into public.stock_movements (
    id, store_id, product_id, delta, balance_after, reason,
    transaction_id, actor_id, note, created_at, synced_at
  )
  select
    (move ->> 'id')::uuid,
    p_store_id,
    (move ->> 'product_id')::uuid,
    (move ->> 'delta')::integer,
    (move ->> 'balance_after')::integer,
    move ->> 'reason',
    nullif(move ->> 'transaction_id', '')::uuid,
    move ->> 'actor_id',
    move ->> 'note',
    (move ->> 'created_at')::timestamptz,
    now()
  from jsonb_array_elements(coalesce(p_movements, '[]'::jsonb)) as move
  on conflict (id) do nothing;

  -- Penyesuaian poin refund diterapkan atomik; transaksi asli tidak diubah.
  if not v_refund_existed
     and jsonb_array_length(coalesce(p_point_entries, '[]'::jsonb)) > 0 then
    select member_id into v_member_id
    from public.transactions
    where id = p_transaction_id and store_id = p_store_id;
    if v_member_id is null then
      raise exception 'Riwayat poin refund tanpa member tidak valid.';
    end if;
    select points into v_balance
    from public.members
    where id = v_member_id and store_id = p_store_id
    for update;
    if not found then
      raise exception 'Member pada refund ini belum diterima server.';
    end if;
    for v_entry in
      select value from jsonb_array_elements(coalesce(p_point_entries, '[]'::jsonb))
    loop
      v_balance := v_balance + (v_entry ->> 'delta')::integer;
      insert into public.point_ledger (
        id, store_id, member_id, delta, balance_after, reason,
        transaction_id, refund_id, actor_id, note, created_at, synced_at
      ) values (
        (v_entry ->> 'id')::uuid,
        p_store_id,
        (v_entry ->> 'member_id')::uuid,
        (v_entry ->> 'delta')::integer,
        v_balance,
        v_entry ->> 'reason',
        nullif(v_entry ->> 'transaction_id', '')::uuid,
        nullif(v_entry ->> 'refund_id', '')::uuid,
        v_entry ->> 'actor_id',
        v_entry ->> 'note',
        (v_entry ->> 'created_at')::timestamptz,
        now()
      )
      on conflict (id) do nothing;
    end loop;
    update public.members
    set points = v_balance, updated_at = now()
    where id = v_member_id and store_id = p_store_id;
  end if;

  -- Penyesuaian utang refund diterapkan atomik: sisa berkurang sebesar
  -- refund (tidak pernah negatif), kelebihan tercatat di excess_amount.
  -- Transaksi asli tidak diubah nilainya.
  if not v_refund_existed
     and jsonb_array_length(coalesce(p_credit_adjustments, '[]'::jsonb)) > 0 then
    for v_entry in
      select value from jsonb_array_elements(p_credit_adjustments)
    loop
      v_credit_id := (v_entry ->> 'credit_id')::uuid;
      select outstanding_amount, principal_amount into v_outstanding, v_principal
      from public.customer_credits
      where id = v_credit_id and store_id = p_store_id and deleted_at is null
        and transaction_id = p_transaction_id
      for update;
      if not found then
        raise exception 'Utang pada refund ini belum diterima server.';
      end if;
      if (v_entry ->> 'kind') <> 'refund_adjustment'
         or (v_entry ->> 'refund_id')::uuid <> (p_refund ->> 'id')::uuid
         or (v_entry ->> 'amount')::bigint > v_outstanding
         or (v_entry ->> 'amount')::bigint
              <> least(v_outstanding, (p_refund ->> 'refund_total')::bigint)
         or coalesce((v_entry ->> 'excess_amount')::bigint, 0)
              <> (p_refund ->> 'refund_total')::bigint - (v_entry ->> 'amount')::bigint then
        raise exception 'Penyesuaian utang refund tidak sesuai sisa utang transaksi asli.';
      end if;
      v_outstanding := v_outstanding - (v_entry ->> 'amount')::bigint;
      insert into public.credit_payments (
        id, store_id, credit_id, customer_id, kind, amount, excess_amount,
        outstanding_after, payment_method, refund_id, actor_id, note,
        created_at, synced_at
      ) values (
        (v_entry ->> 'id')::uuid,
        p_store_id,
        v_credit_id,
        (v_entry ->> 'customer_id')::uuid,
        'refund_adjustment',
        (v_entry ->> 'amount')::bigint,
        coalesce((v_entry ->> 'excess_amount')::bigint, 0),
        v_outstanding,
        null,
        (v_entry ->> 'refund_id')::uuid,
        v_entry ->> 'actor_id',
        v_entry ->> 'note',
        (v_entry ->> 'created_at')::timestamptz,
        now()
      )
      on conflict (id) do nothing;
      update public.customer_credits
      set outstanding_amount = v_outstanding,
          status = case
            when v_outstanding <= 0 then 'settled'
            when v_outstanding < v_principal then 'partially_paid'
            else 'unpaid'
          end,
          updated_at = now()
      where id = v_credit_id and store_id = p_store_id;
    end loop;
  elsif not v_refund_existed
        and coalesce((p_refund ->> 'credit_adjustment_amount')::bigint, 0) > 0 then
    raise exception 'Penyesuaian utang refund tidak lengkap.';
  end if;

  if v_refund_existed then
    return 'duplicate';
  end if;
  return 'accepted';
end;
$$;

revoke all on function public.save_transaction_atomic(uuid, uuid, text, text, jsonb, jsonb, jsonb, jsonb, jsonb) from public;
revoke all on function public.save_refund_atomic(uuid, uuid, text, text, jsonb, uuid, text, jsonb, jsonb, jsonb) from public;

grant execute on function public.save_transaction_atomic(uuid, uuid, text, text, jsonb, jsonb, jsonb, jsonb, jsonb)
  to authenticated, service_role;
grant execute on function public.save_refund_atomic(uuid, uuid, text, text, jsonb, uuid, text, jsonb, jsonb, jsonb)
  to authenticated, service_role;


-- Pembayaran cicilan kasir/Admin: catat pembayaran dan kurangi sisa
-- secara atomik. Pembayaran melebihi sisa menggagalkan semuanya.
create or replace function public.apply_credit_payment(
  p_store_id uuid,
  p_payment jsonb
)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_credit_id uuid := (p_payment ->> 'credit_id')::uuid;
  v_amount bigint := (p_payment ->> 'amount')::bigint;
  v_outstanding bigint;
  v_principal bigint;
  v_customer_id uuid;
  v_inserted uuid;
begin
  perform public.assert_sync_caller(p_store_id, false);

  if p_payment ->> 'kind' <> 'installment' then
    raise exception 'Pembayaran utang ini hanya boleh cicilan pelanggan.';
  end if;
  if v_amount is null or v_amount <= 0 then
    raise exception 'Nominal pembayaran cicilan harus lebih dari 0.';
  end if;
  if nullif(p_payment ->> 'payment_method', '') is null
     or nullif(p_payment ->> 'refund_id', '') is not null then
    raise exception 'Pembayaran cicilan wajib metode pembayaran dan tanpa refund.';
  end if;

  select outstanding_amount, principal_amount, customer_id
    into v_outstanding, v_principal, v_customer_id
  from public.customer_credits
  where id = v_credit_id and store_id = p_store_id and deleted_at is null
  for update;
  if not found then
    raise exception 'Utang pembayaran ini belum diterima server atau sudah dihapus Admin.';
  end if;
  if v_customer_id <> (p_payment ->> 'customer_id')::uuid then
    raise exception 'Pelanggan pembayaran utang tidak sesuai catatan utang.';
  end if;

  if exists (
    select 1 from public.credit_payments
    where id = (p_payment ->> 'id')::uuid and store_id = p_store_id
  ) then
    return 'duplicate';
  end if;

  if v_amount > v_outstanding then
    raise exception 'Pembayaran cicilan melebihi sisa utang di server.';
  end if;
  v_outstanding := v_outstanding - v_amount;

  insert into public.credit_payments (
    id, store_id, credit_id, customer_id, kind, amount, excess_amount,
    outstanding_after, payment_method, refund_id, actor_id, note,
    created_at, synced_at
  ) values (
    (p_payment ->> 'id')::uuid,
    p_store_id,
    v_credit_id,
    v_customer_id,
    'installment',
    v_amount,
    0,
    v_outstanding,
    p_payment ->> 'payment_method',
    null,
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

  update public.customer_credits
  set outstanding_amount = v_outstanding,
      status = case
        when v_outstanding <= 0 then 'settled'
        when v_outstanding < v_principal then 'partially_paid'
        else 'unpaid'
      end,
      updated_at = now()
  where id = v_credit_id and store_id = p_store_id;
  return 'accepted';
end;
$$;

revoke all on function public.apply_credit_payment(uuid, jsonb) from public;
grant execute on function public.apply_credit_payment(uuid, jsonb)
  to authenticated, service_role;

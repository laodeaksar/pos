-- 0009: member & poin loyalitas (fitur beta loyalty, mati secara bawaan).
-- Aturan poin: bertambah 1 poin per Rp10.000 total bersih transaksi selesai;
-- ditukar 1 poin = potongan Rp100, maksimal total belanja dan saldo member.
-- Potongan poin resmi yang diverifikasi server adalah pengecualian
-- terdefinisi aturan diskon Admin (seperti paket bundle): kasir boleh
-- menerapkannya tanpa PIN Admin, server menolak potongan melebihi saldo/total.
-- CRUD member khusus Admin; perubahan poin dari transaksi kasir/refund
-- diterapkan atomik lewat RPC transaksi/refund di bawah.

create table if not exists public.members (
  id uuid primary key,
  store_id uuid not null references public.stores(id) on delete cascade,
  name text not null,
  phone text,
  -- Saldo poin; dapat negatif hanya bila refund mengurangi poin hasil
  -- transaksi yang saldonya sudah terpakai.
  points integer not null default 0,
  is_active boolean not null default true,
  version integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create index if not exists idx_members_store_updated
  on public.members(store_id, updated_at);

alter table public.members enable row level security;

drop policy if exists members_select_store on public.members;
create policy members_select_store on public.members
  for select using (store_id = public.current_user_store_id());
drop policy if exists members_manage_admin on public.members;
create policy members_manage_admin on public.members
  for all using (store_id = public.current_user_store_id() and public.current_user_role() = 'admin')
  with check (store_id = public.current_user_store_id() and public.current_user_role() = 'admin');

grant select, insert, update, delete on public.members to authenticated;
grant select, insert, update, delete on public.members to service_role;

-- Riwayat poin append-only; saldo member adalah jumlah delta riwayatnya.
create table if not exists public.point_ledger (
  id uuid primary key,
  store_id uuid not null references public.stores(id) on delete cascade,
  member_id uuid not null references public.members(id) on delete restrict,
  delta integer not null check (delta <> 0),
  balance_after integer not null,
  reason text not null check (reason in (
    'earn', 'redeem', 'refund_earn_reversal', 'refund_redeem_return', 'manual_adjustment'
  )),
  transaction_id uuid references public.transactions(id) on delete restrict,
  refund_id uuid references public.refunds(id) on delete restrict,
  actor_id text not null,
  note text,
  created_at timestamptz not null default now(),
  synced_at timestamptz not null default now()
);

create index if not exists idx_point_ledger_store_synced
  on public.point_ledger(store_id, synced_at);
create index if not exists idx_point_ledger_member
  on public.point_ledger(store_id, member_id);

alter table public.point_ledger enable row level security;

drop policy if exists point_ledger_select_store on public.point_ledger;
create policy point_ledger_select_store on public.point_ledger
  for select using (store_id = public.current_user_store_id());
drop policy if exists point_ledger_insert_admin on public.point_ledger;
create policy point_ledger_insert_admin on public.point_ledger
  for insert with check (
    store_id = public.current_user_store_id() and public.current_user_role() = 'admin'
  );

grant select, insert on public.point_ledger to authenticated;
grant select, insert, update, delete on public.point_ledger to service_role;

-- Snapshot poin pada transaksi; points_discount_amount sudah termasuk
-- discount_total agar total dapat dihitung ulang server.
alter table public.transactions
  add column if not exists member_id uuid references public.members(id) on delete restrict;
alter table public.transactions
  add column if not exists member_name_snapshot text;
alter table public.transactions
  add column if not exists points_redeemed integer not null default 0 check (points_redeemed >= 0);
alter table public.transactions
  add column if not exists points_discount_amount bigint not null default 0
    check (points_discount_amount >= 0);
alter table public.transactions
  add column if not exists points_earned integer not null default 0 check (points_earned >= 0);

alter table public.refunds
  add column if not exists points_earned_reversed integer not null default 0
    check (points_earned_reversed >= 0);
alter table public.refunds
  add column if not exists points_redeemed_returned integer not null default 0
    check (points_redeemed_returned >= 0);

-- RPC atomik diperbarui dengan parameter riwayat poin (default kosong agar
-- pemanggil lama tetap bekerja). Tanda tangan lama dibuang agar tidak ambigu.
drop function if exists public.save_transaction_atomic(uuid, uuid, text, text, jsonb, jsonb, jsonb);
drop function if exists public.save_refund_atomic(uuid, uuid, text, text, jsonb, uuid, text, jsonb);

create or replace function public.save_transaction_atomic(
  p_store_id uuid,
  p_actor_id uuid,
  p_idempotency_key text,
  p_payload_hash text,
  p_transaction jsonb,
  p_items jsonb,
  p_movements jsonb,
  p_point_entries jsonb default '[]'::jsonb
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
    points_earned, created_at, synced_at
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
  p_point_entries jsonb default '[]'::jsonb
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
    points_earned_reversed, points_redeemed_returned, items, created_at
  ) values (
    (p_refund ->> 'id')::uuid,
    p_store_id,
    (p_refund ->> 'transaction_id')::uuid,
    p_refund ->> 'admin_id',
    p_refund ->> 'reason',
    (p_refund ->> 'refund_total')::bigint,
    coalesce((p_refund ->> 'points_earned_reversed')::integer, 0),
    coalesce((p_refund ->> 'points_redeemed_returned')::integer, 0),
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

  if v_refund_existed then
    return 'duplicate';
  end if;
  return 'accepted';
end;
$$;

revoke all on function public.save_transaction_atomic(uuid, uuid, text, text, jsonb, jsonb, jsonb, jsonb) from public;
revoke all on function public.save_refund_atomic(uuid, uuid, text, text, jsonb, uuid, text, jsonb, jsonb) from public;

grant execute on function public.save_transaction_atomic(uuid, uuid, text, text, jsonb, jsonb, jsonb, jsonb)
  to authenticated, service_role;
grant execute on function public.save_refund_atomic(uuid, uuid, text, text, jsonb, uuid, text, jsonb, jsonb)
  to authenticated, service_role;

-- Penyesuaian poin manual Admin: catat ledger dan terapkan deltanya ke
-- saldo secara atomik. Saldo server hanya berubah lewat point_ledger;
-- pembaruan record member tidak menimpa saldo.
create or replace function public.apply_manual_point_adjustment(
  p_store_id uuid,
  p_entry jsonb
)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_balance integer;
  v_inserted uuid;
begin
  perform public.assert_sync_caller(p_store_id, true);

  if p_entry ->> 'reason' <> 'manual_adjustment' then
    raise exception 'Riwayat poin ini hanya boleh penyesuaian manual Admin.';
  end if;

  select points into v_balance
  from public.members
  where id = (p_entry ->> 'member_id')::uuid and store_id = p_store_id
  for update;
  if not found then
    raise exception 'Member riwayat poin belum diterima server.';
  end if;

  v_balance := v_balance + (p_entry ->> 'delta')::integer;
  insert into public.point_ledger (
    id, store_id, member_id, delta, balance_after, reason,
    transaction_id, refund_id, actor_id, note, created_at, synced_at
  ) values (
    (p_entry ->> 'id')::uuid,
    p_store_id,
    (p_entry ->> 'member_id')::uuid,
    (p_entry ->> 'delta')::integer,
    v_balance,
    p_entry ->> 'reason',
    null,
    null,
    p_entry ->> 'actor_id',
    p_entry ->> 'note',
    (p_entry ->> 'created_at')::timestamptz,
    now()
  )
  on conflict (id) do nothing
  returning id into v_inserted;

  if v_inserted is null then
    return 'duplicate';
  end if;

  update public.members
  set points = v_balance, updated_at = now()
  where id = (p_entry ->> 'member_id')::uuid and store_id = p_store_id;
  return 'accepted';
end;
$$;

revoke all on function public.apply_manual_point_adjustment(uuid, jsonb) from public;
grant execute on function public.apply_manual_point_adjustment(uuid, jsonb)
  to authenticated, service_role;

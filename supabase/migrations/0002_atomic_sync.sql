-- POS Kasir Offline — Fase 4: penyimpanan sinkronisasi atomik
-- Transaksi + item + riwayat stok + sync receipt disimpan dalam SATU transaksi
-- database lewat fungsi RPC. Kegagalan satu bagian membatalkan semuanya,
-- sehingga tidak ada transaksi server tanpa itemnya.
-- Jalankan setelah 0001_initial_pos_schema.sql. Jangan ubah migrasi 0001.

-- Hash payload untuk mendeteksi idempotency_key sama dengan isi berbeda.
alter table public.sync_receipts
  add column if not exists payload_hash text;

-- Hubungan item/riwayat stok ke produk dan transaksi (bootstrap Fase 3
-- memastikan produk diterima server sebelum transaksi).
do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'transaction_items_product_fk'
  ) then
    alter table public.transaction_items
      add constraint transaction_items_product_fk
      foreign key (product_id) references public.products(id) on delete restrict;
  end if;

  if not exists (
    select 1 from pg_constraint where conname = 'stock_movements_product_fk'
  ) then
    alter table public.stock_movements
      add constraint stock_movements_product_fk
      foreign key (product_id) references public.products(id) on delete restrict;
  end if;

  if not exists (
    select 1 from pg_constraint where conname = 'stock_movements_transaction_fk'
  ) then
    alter table public.stock_movements
      add constraint stock_movements_transaction_fk
      foreign key (transaction_id) references public.transactions(id) on delete restrict;
  end if;
end $$;

-- Pemeriksaan pemanggil RPC: bila dipanggil dengan token pengguna, profil
-- aktif pengguna wajib milik toko yang sama (dan Admin bila diminta).
-- Panggilan service_role dari server aplikasi (auth.uid() null) tetap
-- dibatasi p_store_id yang sudah diverifikasi server aplikasi.
create or replace function public.assert_sync_caller(p_store_id uuid, p_require_admin boolean)
returns void
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_profile public.profiles%rowtype;
begin
  if auth.uid() is null then
    return;
  end if;

  select * into v_profile
  from public.profiles
  where id = auth.uid() and is_active = true
  limit 1;

  if not found or v_profile.store_id <> p_store_id then
    raise exception 'Akun tidak terhubung ke toko ini.' using errcode = '42501';
  end if;

  if p_require_admin and v_profile.role <> 'admin' then
    raise exception 'Tindakan ini hanya diizinkan untuk akun Admin.' using errcode = '42501';
  end if;
end;
$$;

-- Simpan transaksi + item + riwayat stok + receipt secara atomik.
-- Mengembalikan 'accepted', 'duplicate' (payload sama), atau 'conflict'
-- (idempotency_key sama tetapi isi payload berbeda).
create or replace function public.save_transaction_atomic(
  p_store_id uuid,
  p_actor_id uuid,
  p_idempotency_key text,
  p_payload_hash text,
  p_transaction jsonb,
  p_items jsonb,
  p_movements jsonb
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
    amount_received, change_amount, payment_reference, created_at, synced_at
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
    (p_transaction ->> 'created_at')::timestamptz,
    now()
  )
  on conflict (id) do nothing;

  insert into public.transaction_items (
    id, store_id, transaction_id, product_id, product_name_snapshot,
    sku_snapshot, unit_price_snapshot, quantity, discount_amount, line_total
  )
  select
    (item ->> 'id')::uuid,
    p_store_id,
    (item ->> 'transaction_id')::uuid,
    (item ->> 'product_id')::uuid,
    item ->> 'product_name_snapshot',
    item ->> 'sku_snapshot',
    (item ->> 'unit_price_snapshot')::bigint,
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

  if v_tx_existed then
    return 'duplicate';
  end if;
  return 'accepted';
end;
$$;

-- Simpan refund + status transaksi + riwayat stok + receipt secara atomik.
create or replace function public.save_refund_atomic(
  p_store_id uuid,
  p_actor_id uuid,
  p_idempotency_key text,
  p_payload_hash text,
  p_refund jsonb,
  p_transaction_id uuid,
  p_transaction_status text,
  p_movements jsonb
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
    id, store_id, transaction_id, admin_id, reason, refund_total, items, created_at
  ) values (
    (p_refund ->> 'id')::uuid,
    p_store_id,
    (p_refund ->> 'transaction_id')::uuid,
    p_refund ->> 'admin_id',
    p_refund ->> 'reason',
    (p_refund ->> 'refund_total')::bigint,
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

  if v_refund_existed then
    return 'duplicate';
  end if;
  return 'accepted';
end;
$$;

revoke all on function public.assert_sync_caller(uuid, boolean) from public;
revoke all on function public.save_transaction_atomic(uuid, uuid, text, text, jsonb, jsonb, jsonb) from public;
revoke all on function public.save_refund_atomic(uuid, uuid, text, text, jsonb, uuid, text, jsonb) from public;

grant execute on function public.save_transaction_atomic(uuid, uuid, text, text, jsonb, jsonb, jsonb)
  to authenticated, service_role;
grant execute on function public.save_refund_atomic(uuid, uuid, text, text, jsonb, uuid, text, jsonb)
  to authenticated, service_role;

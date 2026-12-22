-- 0012: shift kasir (fitur beta cashier_shift, mati secara bawaan).
--
-- Satu shift terbuka per kasir (indeks unik parsial di bawah). Kasir
-- hanya membuka/menutup shift miliknya; Admin melihat semua shift dan
-- dapat menutup shift kasir bila perlu, tercatat di closed_by_id.
-- Admin tidak membuka shift atas nama kasir lain (opened_by_id wajib
-- sama dengan cashier_id). Selama saklar mati tidak ada shift yang
-- dibuat dan transaksi berjalan seperti MVP.
--
-- Definisi kas: kas seharusnya (expected_cash) = modal awal
-- (opening_cash) + tunai masuk bersih (cash_received_total) - refund
-- tunai selama shift (cash_refund_total); selisih (difference_amount)
-- = kas dihitung (counted_cash) - kas seharusnya. Penjualan tunai/
-- non-tunai, jumlah transaksi, dan refund adalah snapshot saat shift
-- ditutup, dihitung perangkat dari transaksi/refund teratribusi
-- (shift_id transaksi bila ada, selain itu cashier_id + rentang waktu
-- shift). Server memeriksa aritmetika dan kepemilikan, bukan
-- menghitung ulang ringkasan dari transaksi yang mungkin belum
-- seluruhnya tersinkron saat shift ditutup.
--
-- Transaksi saat saklar aktif dan kasir punya shift terbuka dikaitkan
-- lewat transactions.shift_id; selain itu shift_id null dan transaksi
-- tetap sah (kasir tidak terblokir hanya karena belum membuka shift).

create table if not exists public.cashier_shifts (
  id uuid primary key,
  store_id uuid not null references public.stores(id) on delete cascade,
  cashier_id text not null,
  cashier_name_snapshot text not null,
  status text not null check (status in ('open', 'closed')),
  opening_cash bigint not null check (opening_cash >= 0),
  opened_at timestamptz not null,
  opened_by_id text not null,
  closed_at timestamptz,
  closed_by_id text,
  counted_cash bigint check (counted_cash is null or counted_cash >= 0),
  expected_cash bigint,
  difference_amount bigint,
  cash_sales_total bigint not null default 0 check (cash_sales_total >= 0),
  cash_received_total bigint not null default 0 check (cash_received_total >= 0),
  non_cash_sales_total bigint not null default 0 check (non_cash_sales_total >= 0),
  transaction_count integer not null default 0 check (transaction_count >= 0),
  refund_total bigint not null default 0 check (refund_total >= 0),
  cash_refund_total bigint not null default 0 check (cash_refund_total >= 0),
  note text,
  version integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (opened_by_id = cashier_id),
  check (
    (status = 'open'
      and closed_at is null and closed_by_id is null
      and counted_cash is null and expected_cash is null
      and difference_amount is null)
    or (status = 'closed'
      and closed_at is not null and closed_by_id is not null
      and counted_cash is not null and expected_cash is not null
      and difference_amount is not null
      and closed_at >= opened_at
      and expected_cash = opening_cash + cash_received_total - cash_refund_total
      and difference_amount = counted_cash - expected_cash)
  )
);

create index if not exists idx_cashier_shifts_store_updated
  on public.cashier_shifts(store_id, updated_at);
create index if not exists idx_cashier_shifts_cashier
  on public.cashier_shifts(store_id, cashier_id, opened_at);
-- Satu shift terbuka per kasir per toko, ditegakkan database.
create unique index if not exists idx_cashier_shifts_one_open_per_cashier
  on public.cashier_shifts(store_id, cashier_id)
  where status = 'open';

alter table public.cashier_shifts enable row level security;

-- Kasir hanya melihat shift miliknya; Admin melihat semua shift toko.
drop policy if exists cashier_shifts_select_owner_or_admin on public.cashier_shifts;
create policy cashier_shifts_select_owner_or_admin on public.cashier_shifts
  for select using (
    store_id = public.current_user_store_id()
    and (
      public.current_user_role() = 'admin'
      or cashier_id = auth.uid()::text
    )
  );
-- Shift hanya dibuka pemiliknya sendiri (termasuk Admin untuk dirinya).
drop policy if exists cashier_shifts_insert_owner on public.cashier_shifts;
create policy cashier_shifts_insert_owner on public.cashier_shifts
  for insert with check (
    store_id = public.current_user_store_id()
    and cashier_id = auth.uid()::text
    and opened_by_id = auth.uid()::text
    and status = 'open'
  );
-- Penutupan oleh pemilik shift atau Admin yang menutupkan shift kasir.
drop policy if exists cashier_shifts_update_owner_or_admin on public.cashier_shifts;
create policy cashier_shifts_update_owner_or_admin on public.cashier_shifts
  for update using (
    store_id = public.current_user_store_id()
    and (
      public.current_user_role() = 'admin'
      or cashier_id = auth.uid()::text
    )
  )
  with check (
    store_id = public.current_user_store_id()
    and (
      public.current_user_role() = 'admin'
      or cashier_id = auth.uid()::text
    )
  );
-- Tidak ada kebijakan delete: riwayat shift tidak dihapus.

grant select, insert, update on public.cashier_shifts to authenticated;
grant select, insert, update, delete on public.cashier_shifts to service_role;

-- Kaitan transaksi ke shift terbuka kasir saat transaksi dibuat.
alter table public.transactions
  add column if not exists shift_id uuid
    references public.cashier_shifts(id) on delete restrict;

create index if not exists idx_transactions_shift
  on public.transactions(store_id, shift_id)
  where shift_id is not null;

-- RPC transaksi atomik diperbarui: menyimpan shift_id dan memverifikasi
-- shift milik toko ini serta milik kasir transaksi. Definisi lain sama
-- seperti 0010 (poin loyalitas + utang pelanggan tetap atomik).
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
  v_shift_id uuid := nullif(p_transaction ->> 'shift_id', '')::uuid;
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

  -- Shift kasir (0012): transaksi terikat shift wajib merujuk shift
  -- milik toko ini dan milik kasir transaksi. Transaksi tanpa shift
  -- (saklar mati / belum buka shift) tetap sah seperti MVP.
  if v_shift_id is not null and not exists (
    select 1 from public.cashier_shifts
    where id = v_shift_id and store_id = p_store_id
      and cashier_id = p_transaction ->> 'cashier_id'
  ) then
    raise exception 'Shift pada transaksi ini belum diterima server atau bukan milik kasir transaksi.';
  end if;

  insert into public.transactions (
    id, store_id, receipt_number, cashier_id, device_id, status,
    subtotal, discount_total, tax_total, grand_total, payment_method,
    amount_received, change_amount, payment_reference,
    member_id, member_name_snapshot, points_redeemed, points_discount_amount,
    points_earned, credit_customer_id, credit_customer_name_snapshot, credit_amount,
    shift_id, created_at, synced_at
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
    v_shift_id,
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
    transaction_id, purchase_id, actor_id, note, created_at, synced_at
  )
  select
    (move ->> 'id')::uuid,
    p_store_id,
    (move ->> 'product_id')::uuid,
    (move ->> 'delta')::integer,
    (move ->> 'balance_after')::integer,
    move ->> 'reason',
    nullif(move ->> 'transaction_id', '')::uuid,
    nullif(move ->> 'purchase_id', '')::uuid,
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

revoke all on function public.save_transaction_atomic(uuid, uuid, text, text, jsonb, jsonb, jsonb, jsonb, jsonb) from public;
grant execute on function public.save_transaction_atomic(uuid, uuid, text, text, jsonb, jsonb, jsonb, jsonb, jsonb)
  to authenticated, service_role;

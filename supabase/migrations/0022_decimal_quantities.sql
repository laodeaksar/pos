-- Kuantitas desimal untuk satuan kg/liter (mis. jual 0,5 kg).
-- Kolom jumlah/stok menjadi numeric; uang tetap integer Rupiah.
-- RPC atomik diperbarui cast jumlahnya dari integer ke numeric.

alter table public.products
  alter column stock_on_hand type numeric,
  alter column pack_size type numeric;
alter table public.transaction_items
  alter column quantity type numeric,
  alter column pack_size_snapshot type numeric;
alter table public.stock_movements
  alter column delta type numeric,
  alter column balance_after type numeric;
alter table public.supplier_purchase_items
  alter column quantity type numeric;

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
    sku_snapshot, unit_price_snapshot, sale_unit, base_unit_snapshot, pack_size_snapshot, pack_price_snapshot,
    price_type, bundle_id, quantity, discount_amount, line_total
  )
  select
    (item ->> 'id')::uuid,
    p_store_id,
    (item ->> 'transaction_id')::uuid,
    (item ->> 'product_id')::uuid,
    item ->> 'product_name_snapshot',
    item ->> 'sku_snapshot',
    (item ->> 'unit_price_snapshot')::bigint,
    coalesce(nullif(item ->> 'sale_unit', ''), 'pcs'),
    coalesce(nullif(item ->> 'base_unit_snapshot', ''), 'pcs'),
    nullif(item ->> 'pack_size_snapshot', '')::numeric,
    nullif(item ->> 'pack_price_snapshot', '')::bigint,
    coalesce(nullif(item ->> 'price_type', ''), 'retail'),
    nullif(item ->> 'bundle_id', '')::uuid,
    (item ->> 'quantity')::numeric,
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
    (move ->> 'delta')::numeric,
    (move ->> 'balance_after')::numeric,
    move ->> 'reason',
    nullif(move ->> 'transaction_id', '')::uuid,
    nullif(move ->> 'purchase_id', '')::uuid,
    move ->> 'actor_id',
    move ->> 'note',
    (move ->> 'created_at')::timestamptz,
    now()
  from jsonb_array_elements(coalesce(p_movements, '[]'::jsonb)) as move
  on conflict (id) do nothing;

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
    (move ->> 'delta')::numeric,
    (move ->> 'balance_after')::numeric,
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
    select coalesce(sum((value ->> 'quantity')::numeric), 0) into v_qty
    from jsonb_array_elements(p_items)
    where (value ->> 'product_id')::uuid = (v_move ->> 'product_id')::uuid;
    if v_move ->> 'reason' <> 'purchase'
       or (v_move ->> 'purchase_id')::uuid <> v_purchase_id
       or nullif(v_move ->> 'transaction_id', '') is not null
       or (v_move ->> 'delta')::numeric <> v_qty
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
      (v_item ->> 'quantity')::numeric,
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
      (v_move ->> 'delta')::numeric,
      (v_move ->> 'balance_after')::numeric,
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
    set stock_on_hand = stock_on_hand + (v_move ->> 'delta')::numeric,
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

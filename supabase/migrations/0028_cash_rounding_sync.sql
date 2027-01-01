-- 0028: Sinkronisasi pembulatan tunai (rounding_amount) & catatan pesanan (order_note)
-- Memperbarui RPC save_transaction_atomic agar:
--   1. Menyimpan kolom is_split_payment, rounding_amount, dan order_note secara atomik.
--   2. Memvalidasi aturan ketat pembulatan kelipatan Rp100 terdekat khusus pembayaran tunai
--      tunggal lunas (0 atau persis hasil pembulatan resmi), serta menolak pembulatan non-nol
--      pada pembayaran non-tunai, pembayaran campuran (split), maupun utang pelanggan.
--   3. Memeriksa nominal diterima dan kembalian tunai terhadap total setelah pembulatan
--      (grand_total + rounding_amount).
--
-- Seluruh perintah idempoten dan non-destruktif.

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
  v_is_split_payment boolean := coalesce((p_transaction ->> 'is_split_payment')::boolean, false);
  v_rounding_amount bigint := coalesce((p_transaction ->> 'rounding_amount')::bigint, 0);
  v_order_note text := nullif(p_transaction ->> 'order_note', '');
  v_grand_total bigint := (p_transaction ->> 'grand_total')::bigint;
  v_amount_received bigint := (p_transaction ->> 'amount_received')::bigint;
  v_change_amount bigint := (p_transaction ->> 'change_amount')::bigint;
  v_payment_method text := p_transaction ->> 'payment_method';
  v_expected_rounding bigint;
  v_payable_total bigint;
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

  -- Validasi ketat pembulatan tunai (0028) sebelum penulisan transaksi baru.
  if not v_tx_existed then
    if v_is_split_payment then
      if v_rounding_amount <> 0 then
        raise exception 'Pembulatan tunai tidak berlaku untuk pembayaran campuran.';
      end if;
    elsif v_credit_amount > 0 or p_credit is not null then
      if v_rounding_amount <> 0 then
        raise exception 'Pembulatan tunai tidak berlaku untuk transaksi utang pelanggan.';
      end if;
    elsif v_payment_method = 'cash' then
      if v_rounding_amount <> 0 then
        if v_grand_total <= 0 then
          raise exception 'Nominal pembulatan tunai tidak sesuai aturan kelipatan Rp100.';
        end if;
        v_expected_rounding := ((v_grand_total + 50) / 100) * 100 - v_grand_total;
        if v_rounding_amount <> v_expected_rounding then
          raise exception 'Nominal pembulatan tunai tidak sesuai aturan kelipatan Rp100.';
        end if;
      end if;
    elsif v_rounding_amount <> 0 then
      raise exception 'Pembulatan tunai hanya berlaku untuk pembayaran tunai.';
    end if;
  end if;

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
    shift_id, is_split_payment, rounding_amount, order_note, created_at, synced_at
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
    v_grand_total,
    v_payment_method,
    v_amount_received,
    v_change_amount,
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
    v_is_split_payment,
    v_rounding_amount,
    v_order_note,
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
    if v_points_earned <> floor(v_grand_total / 10000) then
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
      if v_amount_received >= v_grand_total
         or v_amount_received + v_credit_amount <> v_grand_total
         or v_change_amount <> 0 then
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
    elsif not v_is_split_payment and v_payment_method = 'cash' then
      v_payable_total := v_grand_total + v_rounding_amount;
      if v_amount_received < v_payable_total then
        raise exception 'Nominal pembayaran kurang dari total transaksi.';
      end if;
      if v_change_amount <> v_amount_received - v_payable_total then
        raise exception 'Nominal kembalian tunai tidak sesuai hasil perhitungan ulang.';
      end if;
    elsif v_amount_received < v_grand_total then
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

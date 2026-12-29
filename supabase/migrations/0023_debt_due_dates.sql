-- Jatuh tempo utang pelanggan dan utang supplier.
alter table public.customer_credits
  add column if not exists due_date date;
alter table public.supplier_purchases
  add column if not exists due_date date;

-- RPC pembelian supplier menyimpan due_date (berbasis versi migrasi 0022).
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
    total_amount, paid_amount, outstanding_amount, status, due_date, note,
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
    nullif(p_purchase ->> 'due_date', '')::date,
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

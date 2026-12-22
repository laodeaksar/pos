-- 0007: harga grosir opsional per produk + jenis harga pada item transaksi
-- (fitur beta wholesale_price). Snapshot harga tetap sumber kebenaran struk.

alter table public.products
  add column if not exists wholesale_price bigint
  check (wholesale_price is null or wholesale_price >= 0);

alter table public.transaction_items
  add column if not exists price_type text not null default 'retail'
  check (price_type in ('retail', 'wholesale'));

-- RPC transaksi diperbarui agar price_type ikut tersimpan atomik.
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
    sku_snapshot, unit_price_snapshot, price_type, quantity, discount_amount, line_total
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

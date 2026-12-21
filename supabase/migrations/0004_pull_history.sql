-- 0004: pull riwayat & laporan (pulih setelah hapus cache / ganti perangkat).
-- Transaksi perlu updated_at agar perubahan status oleh refund ikut terunduh;
-- refund perlu synced_at (waktu server) karena created_at berasal dari jam klien.

alter table public.transactions
  add column if not exists updated_at timestamptz not null default now();

update public.transactions
set updated_at = synced_at
where updated_at > synced_at;

alter table public.refunds
  add column if not exists synced_at timestamptz not null default now();

update public.refunds
set synced_at = created_at
where synced_at > created_at;

create index if not exists idx_transactions_store_updated
  on public.transactions(store_id, updated_at);
create index if not exists idx_refunds_store_synced
  on public.refunds(store_id, synced_at);

create or replace function public.touch_transaction_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists trg_transactions_touch_updated_at on public.transactions;
create trigger trg_transactions_touch_updated_at
  before update on public.transactions
  for each row execute function public.touch_transaction_updated_at();

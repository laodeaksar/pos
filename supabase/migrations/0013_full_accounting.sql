-- 0013: akuntansi lengkap (fitur beta full_accounting, mati secara bawaan).
--
-- Hanya jurnal MANUAL Admin yang disimpan di tabel ini, append-only:
-- tidak ada kebijakan update/delete untuk authenticated, pembatalan
-- memakai entri pembalik baru (reversal_of_id menunjuk jurnal asal,
-- akun debit/kredit tertukar, nominal sama; indeks unik parsial
-- memastikan satu jurnal hanya dibatalkan sekali). Jurnal otomatis
-- (penjualan, HPP, refund, utang, pembelian supplier) diturunkan saat
-- dibaca dari data sumbernya di aplikasi dan tidak disimpan ganda.
-- Akun memakai bagan bawaan sederhana retail; akun kustom belum ada.
-- Selama saklar mati tidak ada jurnal yang dibuat dan perilaku MVP
-- tidak berubah.

create table if not exists public.journal_entries (
  id uuid primary key,
  store_id uuid not null references public.stores(id) on delete cascade,
  entry_date date not null,
  debit_account text not null check (debit_account in (
    'cash', 'bank', 'receivable', 'inventory', 'payable', 'capital',
    'sales', 'sales_discount', 'other_income', 'cogs',
    'operating_expense', 'other_expense'
  )),
  credit_account text not null check (credit_account in (
    'cash', 'bank', 'receivable', 'inventory', 'payable', 'capital',
    'sales', 'sales_discount', 'other_income', 'cogs',
    'operating_expense', 'other_expense'
  )),
  amount bigint not null check (amount > 0),
  description text not null check (char_length(btrim(description)) >= 3),
  reversal_of_id uuid references public.journal_entries(id) on delete restrict,
  created_by text not null,
  created_at timestamptz not null default now(),
  synced_at timestamptz not null default now(),
  check (debit_account <> credit_account),
  check (reversal_of_id is null or reversal_of_id <> id)
);

create index if not exists idx_journal_entries_store_synced
  on public.journal_entries(store_id, synced_at);
create index if not exists idx_journal_entries_store_date
  on public.journal_entries(store_id, entry_date);
-- Satu jurnal hanya dapat dibatalkan sekali.
create unique index if not exists idx_journal_entries_one_reversal
  on public.journal_entries(store_id, reversal_of_id)
  where reversal_of_id is not null;

alter table public.journal_entries enable row level security;

-- Jurnal akuntansi hanya untuk Admin toko ini (baca dan catat).
drop policy if exists journal_entries_select_admin on public.journal_entries;
create policy journal_entries_select_admin on public.journal_entries
  for select using (
    store_id = public.current_user_store_id()
    and public.current_user_role() = 'admin'
  );
drop policy if exists journal_entries_insert_admin on public.journal_entries;
create policy journal_entries_insert_admin on public.journal_entries
  for insert with check (
    store_id = public.current_user_store_id()
    and public.current_user_role() = 'admin'
    and created_by = auth.uid()::text
  );
-- Tidak ada kebijakan update/delete: jurnal manual tidak diedit/dihapus.

grant select, insert on public.journal_entries to authenticated;
grant select, insert, update, delete on public.journal_entries to service_role;

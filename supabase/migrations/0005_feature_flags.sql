-- 0005: saklar fitur masa depan pada pengaturan toko.
-- Kosong berarti semua fitur masa depan mati; hanya Admin yang mengubah
-- lewat jalur sinkronisasi pengaturan yang sudah ada (RLS stores tetap).

alter table public.stores
  add column if not exists feature_flags jsonb not null default '{}'::jsonb;

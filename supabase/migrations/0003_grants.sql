-- Hak akses tabel/fungsi untuk peran Supabase.
-- Tanpa grant ini, PostgREST menolak semua permintaan (42501) walaupun
-- RLS sudah benar. Ditemukan saat staging pertama 2026-12-17.
-- RLS tetap menjadi penjaga baris; grant hanya membuka pintunya.

grant usage on schema public to anon, authenticated, service_role;
grant select, insert, update, delete on all tables in schema public
  to authenticated, service_role;
grant execute on all functions in schema public
  to authenticated, service_role;

alter default privileges in schema public
  grant select, insert, update, delete on tables to authenticated, service_role;
alter default privileges in schema public
  grant execute on functions to authenticated, service_role;

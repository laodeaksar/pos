-- Kunci periode akuntansi hasil tutup buku yang disetujui Admin.
-- Tanggal terakhir periode terkunci (mis. 2026-12-31); null = belum ada
-- tutup buku. Nilai hanya bergerak maju lewat sinkronisasi pengaturan.
alter table public.stores
  add column if not exists accounting_locked_through date;

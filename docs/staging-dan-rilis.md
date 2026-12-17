# Staging dan Gerbang Rilis — POS Kasir Offline

Fase 8 membutuhkan akun Supabase dan Cloudflare milik Project Owner.
Dokumen ini adalah urutan kerjanya; jangan memakai data toko asli sebelum
seluruh gerbang di bawah lulus dan Project Owner menyetujui pilot.

## Bukti yang sudah ada sebelum staging

- Unit/integration test, typecheck, build: lulus lokal.
- Playwright offline (Desktop Chrome + emulasi Pixel 7): lulus lokal.
- Migrasi `0001` + `0002` divalidasi di Postgres lokal (PGlite):
  `pnpm run test:db` membuktikan RPC atomik, duplicate/conflict,
  penolakan antar-toko, kegagalan tanpa data sebagian, dan refund
  hanya Admin. Ini belum menggantikan uji Supabase sungguhan.
- `wrangler deploy --dry-run`: bundle Worker terbaca (total upload
  ±2,3 MB, gzip ±501 KB), belum deploy sungguhan.

## Langkah staging

1. Buat proyek Supabase **staging** terpisah dari produksi.
2. Jalankan migrasi berurutan dari kosong di SQL Editor / Supabase CLI:
   `supabase/migrations/0001_initial_pos_schema.sql`, lalu
   `0002_atomic_sync.sql`.
3. Buat satu toko uji, satu Admin uji, satu Kasir uji (lihat README
   bagian "Membuat Admin pertama"). Buat toko kedua + pengguna kedua
   khusus uji isolasi RLS.
4. Deploy ke Cloudflare staging:
   `wrangler secret put SUPABASE_URL`, `SUPABASE_ANON_KEY`
   (dan `SUPABASE_SERVICE_ROLE_KEY` hanya bila diperlukan), lalu
   `pnpm run deploy`. Gunakan nama Worker staging yang berbeda bila
   perlu, misalnya lewat `--name pos-kasir-offline-staging`.
5. Jalankan checklist pilot di bawah pada URL staging.
6. Catat hasil di checklist perangkat (`docs/checklist-uji-perangkat.md`)
   untuk HP Android dan printer 58 mm sungguhan.

## Checklist pilot staging

- [ ] Login pertama Admin, buat PIN (tidak ada PIN bawaan).
- [ ] Produk dan stok awal tersinkron; perangkat kedua mengunduhnya.
- [ ] Transaksi offline, reload offline, buka PIN, transaksi lagi.
- [ ] Sinkronisasi setelah online: tidak duplikat.
- [ ] Transaksi diskon Kasir tertahan sampai Admin sinkron.
- [ ] Refund Admin: stok kembali, status berubah, audit tercatat.
- [ ] Laporan CSV dan PDF; total cocok dengan riwayat.
- [ ] Backup lalu restore ke profil browser bersih.
- [ ] Sesi offline 7 hari: PIN lokal tidak memperpanjang batas.
- [ ] Konflik produk dua perangkat terdeteksi dan bisa dipilih.
- [ ] Jaringan putus di tengah sinkronisasi: retry tidak menggandakan.
- [ ] Dua toko: pengguna toko A tidak dapat membaca/menulis data toko B.

## Rollback

- **Aplikasi:** deploy ulang commit/tag sebelumnya ke Cloudflare
  (`wrangler rollback` atau deploy build lama). Data lokal perangkat
  tidak dihapus; antrean sinkronisasi tetap aman.
- **Migrasi gagal di staging:** perbaiki di staging, jangan lanjut ke
  produksi. Migrasi yang sudah terlanjur jalan di produksi tidak diubah;
  buat migrasi perbaikan baru. Khusus penambahan foreign key `0002`:
  bila gagal karena item/riwayat stok yatim, bersihkan data yatim dulu,
  lalu jalankan ulang (migrasi aman dijalankan ulang).
- **Secret bocor:** rotasi key di Supabase/Cloudflare, deploy ulang,
  dan anggap data yang sempat terekspos perlu diaudit.

## Gerbang produksi

- [ ] Fase 1–7 selesai dan buktinya tersedia.
- [ ] CI hijau pada commit rilis (termasuk job e2e).
- [ ] Migrasi staging dari kosong berhasil.
- [ ] Uji dua toko membuktikan isolasi data.
- [ ] Admin pertama produksi dibuat tanpa PIN bawaan, secret baru.
- [ ] Backup awal dan prosedur pemulihan sudah diuji.
- [ ] Project Owner menyetujui pilot dengan data toko asli.

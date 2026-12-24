# POS Kasir Offline

Aplikasi kasir offline-first untuk toko retail kecil dan sembako. Transaksi,
stok, dan laporan tetap jalan tanpa internet (IndexedDB), lalu tersinkron ke
Supabase saat online. Struk 58 mm lewat dialog cetak browser, pembayaran
tunai/transfer manual/QRIS manual, bahasa Indonesia dan Rupiah.

Dokumen produk dan arsitektur: [`PRD.md`](PRD.md) dan
[`ARCHITECTURE.md`](ARCHITECTURE.md). Aturan kerja AI builder:
[`AGENTS.md`](AGENTS.md).

## Menjalankan lokal

Syarat: Node.js 26+ dan pnpm 10 (lihat `packageManager` di `package.json`).

```bash
pnpm install --frozen-lockfile
pnpm run dev
```

Buka `http://localhost:3000`. Tanpa konfigurasi Supabase, aplikasi berjalan
mode lokal dan login online tidak tersedia.

Perintah lain:

```bash
pnpm run typecheck   # pemeriksaan TypeScript
pnpm run test        # unit + integration test (Vitest)
pnpm run build       # build produksi
```

## Menyiapkan Supabase

1. Buat proyek di [supabase.com](https://supabase.com).
2. Jalankan migrasi berurutan dari folder `supabase/migrations/` melalui
   SQL Editor atau Supabase CLI:
   - `0001_initial_pos_schema.sql`
   - `0002_atomic_sync.sql`
3. Salin `.env.example` menjadi `.env` lalu isi `SUPABASE_URL` dan
   `SUPABASE_ANON_KEY` dari Settings → API proyek Supabase.
   `SUPABASE_SERVICE_ROLE_KEY` hanya diisi bila benar-benar diperlukan.

> **Peringatan:** service-role key tidak boleh pernah masuk browser.
> Semua variabel di atas hanya dipakai server; jangan menambahkan prefix
> `VITE_` dan jangan menulis nilai rahasia ke repo.

## Membuat Admin pertama

1. Di Supabase Dashboard → Authentication, buat pengguna Admin (email +
   kata sandi).
2. Buat baris toko di tabel `stores`, lalu baris profil di tabel `profiles`
   untuk pengguna tersebut dengan `role = 'admin'`, `is_active = true`, dan
   `store_id` toko tadi.
3. Buka aplikasi, login online sebagai Admin, lalu buat PIN perangkat
   (4–8 digit) saat diminta. Tidak ada PIN bawaan.
4. Sinkronisasi pertama setelah penyiapan toko harus dilakukan saat login
   sebagai Admin agar data awal (pengaturan, kategori, produk, stok awal)
   diterima server.

## Deploy ke Cloudflare Workers

Konfigurasi ada di `wrangler.jsonc` dan plugin `@cloudflare/vite-plugin`
sudah terpasang di `vite.config.ts`.

```bash
pnpm dlx wrangler login
pnpm dlx wrangler secret put SUPABASE_URL
pnpm dlx wrangler secret put SUPABASE_ANON_KEY
# bila diperlukan:
pnpm dlx wrangler secret put SUPABASE_SERVICE_ROLE_KEY
pnpm run deploy
```

Sebelum deploy pertama, uji build staging dan pastikan login serta
sinkronisasi berhasil tanpa secret bocor ke browser.

## Menguji offline

1. Jalankan aplikasi, login online sebagai Admin, dan sinkronkan sekali.
2. Matikan jaringan (atau aktifkan mode pesawat / DevTools → Network →
   Offline), lalu muat ulang halaman.
3. Aplikasi harus tetap terbuka, meminta PIN, dan transaksi penjualan
   tetap bisa disimpan. Transaksi masuk antrean sinkronisasi.
4. Nyalakan jaringan lagi; antrean terkirim otomatis. Transaksi berdiskon
   atau override stok yang dibuat Kasir menunggu persetujuan Admin saat
   sinkronisasi.

Sesi offline berlaku maksimum 7 hari sejak login online terakhir dan
dilindungi PIN perangkat.

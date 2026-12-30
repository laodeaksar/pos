# ARCHITECTURE.md — POS Kasir Offline

> Arsitektur teknis untuk MVP POS Kasir Offline.
> Sumber keputusan produk: `PRD.md` (keputusan awal terkunci 16 Desember 2026).
> Jika dokumen ini bertentangan dengan PRD, PRD yang menang dan konfliknya harus dilaporkan ke Project Owner.

## 1. Ringkasan Arsitektur

Aplikasi adalah **PWA offline-first** berbasis **TanStack Start** (`@tanstack/react-start`).

Prinsip utama:

1. **Perangkat kasir adalah sumber kebenaran untuk transaksi yang sedang berjalan.** Transaksi disimpan ke IndexedDB terlebih dahulu, tanpa menunggu server.
2. **Server adalah alat sinkronisasi, cadangan, dan laporan online**, bukan syarat menyelesaikan transaksi.
3. **Semua perubahan penting dicatat sebagai riwayat** (terutama stok dan transaksi), bukan hanya angka akhir yang ditimpa.
4. **Pengiriman ulang harus aman.** Transaksi yang sama tidak boleh tercatat dua kali di server.
5. **MVP tetap sederhana:** 1 toko, 1 perangkat kasir utama, layanan gratis (Rp0).

```text
┌──────────────────────────────────────────────────────────────┐
│ Perangkat Kasir (Browser / PWA terpasang)                    │
│                                                              │
│  TanStack Start + React UI                                   │
│  ├─ Layar Kasir / Produk / Riwayat / Laporan                 │
│  ├─ Service Worker (cache tampilan aplikasi)                 │
│  └─ IndexedDB via Dexie.js                                   │
│     ├─ products, categories, stock_movements                 │
│     ├─ transactions, transaction_items                       │
│     ├─ outbox (antrean sinkronisasi)                         │
│     └─ settings, session_meta, sync_state                    │
└──────────────────────────┬───────────────────────────────────┘
                           │ hanya saat online
                           ▼
┌──────────────────────────────────────────────────────────────┐
│ Cloudflare Workers (hosting TanStack Start)                  │
│  ├─ Hono API (/api/*): validasi, otorisasi, endpoint REST    │
│  └─ Server functions: kompatibel dengan alur klien           │
└──────────────────────────┬───────────────────────────────────┘
                           ▼
┌──────────────────────────────────────────────────────────────┐
│ Supabase Free Tier                                           │
│  ├─ Auth (login Admin/Kasir)                                 │
│  └─ Postgres (data online, RLS aktif)                        │
└──────────────────────────────────────────────────────────────┘
```

## 2. Tech Stack

| Bagian | Pilihan | Alasan |
|---|---|---|
| Framework | TanStack Start (`@tanstack/react-start`) | Diminta Project Owner; full-stack React |
| API Server | Hono (`hono`) di dalam catch-all `/api/$` TanStack Start | Ringan, berbasis Web Fetch, kompatibel penuh Cloudflare Workers (menggantikan Express) |
| Routing | TanStack Router (file-based, `src/routes/`) + `validateSearch` (Zod v4) | Bawaan ekosistem TanStack Start; seluruh 6 rute memvalidasi search params URL, menghapus parameter bawaan, dan memakai `replace: true` |
| Build tool | Vite | Jalur resmi TanStack Start dan Cloudflare |
| Bahasa | TypeScript mode strict | Mengurangi kesalahan data uang/stok |
| UI / styling | StyleX (`@stylexjs/stylex` + `@stylexjs/unplugin`, dipin 0.19.2) modular (`src/styles/controls/*`, `layout.ts`, `spacing.ts`, `surfaces.ts`, `typography.ts`, `responsive.ts`) | Satu-satunya sistem gaya sejak migrasi 18 Desember 2026; token tema `pos`/`pos-dark` dipertahankan persis, dipecah per domain/kontrol dan digabungkan di `src/styles/utilities.ts` |
| Komponen | Komponen React reusable di `src/components/ui/` | Satu pola untuk tombol, input, select, kalender popover, modal, tabel, dan status di seluruh aplikasi |
| Database lokal | IndexedDB via Dexie.js | Tetap bekerja offline, transaksi besar, query terindeks |
| Cache aplikasi | PWA manifest + service worker manual | Aplikasi dapat dipasang dan dibuka offline |
| Data online di UI | TanStack Query + `@tanstack/react-router-ssr-query` | Jembatan query/mutasi online (status server, sesi online, sinkronisasi) dengan dehidrasi/hidrasi SSR; bukan penyimpan transaksi lokal |
| Mesin tabel | TanStack Table v9 (`@tanstack/react-table`, dipin 9.3.1) | Mesin headless DataTable: sorting dan pagination client-side atas data lokal Dexie; tampilan tetap StyleX/token tema |
| Database online | Supabase Postgres free tier | Cadangan dan sinkronisasi |
| Login online | Supabase Auth | Admin/Kasir, tanpa membuat sistem kata sandi sendiri |
| Hosting | Cloudflare Workers free tier | Hosting resmi yang didukung TanStack Start |
| Form & Validasi | TanStack Form (`@tanstack/react-form`) + Zod v4 | State form terstruktur memakai `validationLogic: revalidateLogic()` dan `validators: { onDynamic: schema }` di klien, validasi URL `validateSearch`, serta validasi ulang Zod di server |
| Uji unit/integrasi | Vitest + fake-indexeddb | Menguji uang, keranjang, stok, struk refund, scroll-lock, `validateSearch`, dan database lokal |
| Uji end-to-end | Playwright | Menguji alur kasir termasuk mode offline |

Jangan menambah layanan berbayar, server khusus, atau penyedia pembayaran pada MVP.

## 3. Batas Server dan Klien

TanStack Start bersifat full-stack dan sebagian kode dapat berjalan di server maupun browser. Untuk POS offline, batas berikut wajib dijaga:

### Harus berjalan lokal di perangkat

- Pencarian produk dan barcode.
- Keranjang, diskon, pajak, total, pembayaran, dan kembalian.
- Penyimpanan transaksi dan pengurangan stok.
- Riwayat transaksi lokal dan laporan harian lokal.
- Struk layar, PDF, dan cetak 58 mm.
- Antrean sinkronisasi.

Halaman kasir **tidak boleh** bergantung pada server function, route loader server, atau API online untuk tugas di atas.

### Hanya berjalan di server saat online

- Login dan pemeriksaan sesi online.
- Menerima antrean sinkronisasi dari perangkat.
- Mengirim perubahan produk/pengaturan dari server ke perangkat.
- Pemeriksaan peran Admin/Kasir untuk tindakan online.
- Laporan online lintas perangkat (bila nanti dibutuhkan).

Kode yang menyentuh rahasia server, kunci layanan Supabase, atau database online harus berada di server function dan tidak boleh ikut terkirim ke browser.

## 4. Struktur Folder

```text
.
├── AGENTS.md
├── ARCHITECTURE.md
├── PRD.md
├── public/
│   ├── manifest.webmanifest
│   ├── sw.js                  # service worker manual
│   └── icons/
├── src/
│   ├── routes/
│   │   ├── __root.tsx         # RootDocument, RootError/RootNotFound, runtime & auth provider
│   │   ├── index.tsx          # redirect langsung ke /kasir
│   │   ├── login.tsx          # halaman masuk standalone (tanpa AppShell & SyncProvider)
│   │   ├── _app.tsx           # pathless layout terautentikasi (SyncProvider + WorkspaceShell)
│   │   ├── _app/
│   │   │   ├── kasir.tsx
│   │   │   ├── produk.tsx
│   │   │   ├── riwayat.tsx
│   │   │   ├── laporan.tsx
│   │   │   ├── utang.tsx
│   │   │   ├── akuntansi.tsx
│   │   │   ├── member.tsx
│   │   │   ├── supplier.tsx
│   │   │   ├── pengaturan.tsx
│   │   │   └── design-system.tsx
│   │   └── api/
│   │       └── $.ts           # catch-all server route delegasi ke Hono (/api/*)
│   ├── features/
│   │   ├── pos/               # keranjang, pembayaran, struk & logika refund struk (receipt.logic.ts)
│   │   ├── products/          # produk, kategori, stok, paket promo, label harga
│   │   ├── transactions/      # riwayat transaksi & refund
│   │   ├── reports/           # laporan harian, laporan lanjutan, ekspor CSV/PDF
│   │   ├── customer-credit/   # utang pelanggan, cicilan, koreksi & detail (/utang)
│   │   ├── accounting/        # jurnal umum, buku besar, neraca, laba rugi, analisa & tutup buku (/akuntansi)
│   │   ├── members/           # member & riwayat poin loyalitas (/member)
│   │   ├── suppliers/         # supplier, pembelian stok & pembayaran utang supplier (/supplier)
│   │   ├── settings/          # pengaturan toko, pengguna, saklar fitur, audit log, cadangan & pemulihan
│   │   ├── design-system/     # halaman katalog & audit komponen UI (/design-system)
│   │   ├── auth/              # sesi, PIN, peran, layar kunci PIN (lintas rute)
│   │   └── sync/              # outbox, push, pull, konflik, status (lintas rute)
│   ├── lib/
│   │   ├── db/                # skema Dexie, migrasi, repository lokal
│   │   ├── route-search.ts    # skema Zod v4 & validator validateSearch + sanitasi redirect internal
│   │   ├── router-context.ts  # konteks router & factory QueryClient per router/SSR
│   │   ├── scroll-lock.ts     # pengunci scroll halaman belakang berbasis stack untuk overlay
│   │   ├── money.ts           # uang Rupiah sebagai bilangan bulat
│   │   ├── ids.ts             # UUID dan device ID
│   │   ├── form.ts            # helper TanStack Form & ekstraksi pesan error Zod
│   │   ├── format.ts          # format angka/tanggal Indonesia
│   │   ├── pwa.ts             # status online/offline & hook pembaruan SW
│   │   ├── theme.ts           # manajemen tema Sistem/Terang/Gelap
│   │   └── version.ts         # versi aplikasi & cache SW
│   ├── server/
│   │   ├── hono.app.ts        # router API Hono (/api/health, /api/auth/*, middleware)
│   │   ├── auth.ts            # pemeriksaan sesi, login Supabase, dan peran di server
│   │   ├── auth.functions.ts  # server functions autentikasi (berbagi logika dengan Hono)
│   │   ├── sync.functions.ts  # server functions sinkronisasi
│   │   └── supabase.server.ts # klien server Supabase
│   ├── components/
│   │   ├── ui/                # komponen reusable: Button, IconButton, Input, Select, Calendar, Modal, ConfirmProvider, DataTable, Tabs, Badge, Toast, ThemeToggle
│   │   └── layout/            # AppRuntimeProvider, WorkspaceShell, AppShell, FeatureRouteGuard, RootFallbacks, PWAInstallButton
│   ├── router.tsx
│   ├── routeTree.gen.ts       # dihasilkan otomatis, jangan diedit manual
│   ├── styles.css
│   └── styles/
│       ├── tokens.stylex.ts   # token warna/radius tema pos + pos-dark (defineVars light-dark)
│       ├── utilities.ts       # aggregator objek u (menggabungkan layout, spacing, surfaces, typography, responsive, controls)
│       ├── layout.ts          # utilitas flex, grid, posisi, ukuran, overflow
│       ├── spacing.ts         # utilitas padding, margin, gap
│       ├── surfaces.ts        # utilitas warna latar, teks, border, shadow, radius
│       ├── typography.ts      # utilitas ukuran/ketebalan teks dan tabular-nums
│       ├── responsive.ts      # utilitas breakpoint dan entri combo_* dasar+kondisional
│       └── controls/          # gaya StyleX terpisah per kontrol (alert, badge, button, calendar, card, checkbox, input, join, loading, menu, misc, modal, select, table, tabs, toast, toggle)
├── supabase/
│   └── migrations/            # migrasi Postgres dan RLS
├── tests/
│   ├── unit/
│   ├── integration/
│   └── e2e/
├── package.json
├── tsconfig.json
├── vite.config.ts
└── wrangler.jsonc
```

Nama file boleh menyesuaikan konvensi TanStack Start versi yang dipakai, tetapi pemisahan `features/`, `lib/db/`, dan `server/` harus dipertahankan.

### 4.1 Validasi URL Search Params (`validateSearch`)

Seluruh 6 rute halaman memasang `validateSearch` memakai skema **Zod v4** terpusat di `src/lib/route-search.ts`:

| Rute | Validator | Parameter Valid (semua opsional; nilai default dihapus) |
|---|---|---|
| `/kasir` (`/_app/kasir`) | `validateKasirSearch` | `q` (pencarian teks), `category` (selain `'all'`) |
| `/produk` (`/_app/produk`) | `validateProdukSearch` | `q`, `category` (selain `'all'`), `stock` (`'low' \| 'out'`) |
| `/riwayat` (`/_app/riwayat`) | `validateRiwayatSearch` | `scope` (`'all'`), `date` (`YYYY-MM-DD` valid, dihapus saat `scope === 'all'`), `q`, `payment`, `status` |
| `/laporan` (`/_app/laporan`) | `validateLaporanSearch` | `date` (`YYYY-MM-DD` valid; default hari ini dihapus dari URL) |
| `/pengaturan` (`/_app/pengaturan`) | `validatePengaturanSearch` | `tab` (`'users' \| 'backup' \| 'audit' \| 'features'`; default `'store'` dihapus) |
| `/login` | `validateLoginSearch` | `tab` (`'local'`; default `'online'` dihapus), `redirect` (disanitasi via `sanitizeInternalRedirect`) |

Aturan teknis `validateSearch`:
- Semua tipe hasil validasi (`KasirSearch`, `ProdukSearch`, dll.) memiliki seluruh properti opsional agar `<Link to="/kasir">` dan `redirect({ to: '/kasir' })` tidak dipaksa mengisi `search`.
- Di Zod v4, setiap field memakai `z.unknown().optional().transform(...)` sehingga nilai tidak valid atau kosong otomatis jatuh kembali ke `undefined` tanpa melempar error halaman.
- Halaman membaca state dari `useSearch({ from: '<routeId>' })` dan memperbarui URL melalui `useNavigate({ from: '<publicFullPath>' })` dengan `replace: true` agar tombol Back browser tidak dipenuhi riwayat ketikan/filter.
- `sanitizeInternalRedirect` hanya mengizinkan jalur internal aplikasi (`/kasir`, `/produk`, `/riwayat`, `/laporan`, `/pengaturan` beserta query opsional) dan memblokir protokol eksternal, `//`, backslash, serta loop ke `/login`. `WorkspaceShell` meneruskan lokasi aktif saat mengalihkan pengguna belum login ke `/login`.

## 5. Model Data Lokal (IndexedDB)

Semua ID adalah UUID yang dibuat di perangkat. Semua waktu disimpan sebagai ISO 8601 UTC dan ditampilkan dalam zona waktu perangkat. Semua uang disimpan sebagai **bilangan bulat Rupiah**; jangan memakai bilangan desimal untuk uang.

### 5.1 `categories`

- `id`, `name`, `is_active`, `version`, `created_at`, `updated_at`, `deleted_at`

### 5.2 `products`

- `id`, `sku` (unik), `barcode` (unik bila terisi), `name`, `category_id`
- `price` (Rupiah bulat, tidak boleh negatif)
- `base_unit` (satuan dasar `pcs`/`kg`/`butir`/`liter`, bawaan `pcs`; dipilih lewat popover satuan pada input Isi per Pack di form produk, tersinkron, migrasi `0018`, Dexie v14; item transaksi menyimpan `base_unit_snapshot` agar label struk riwayat tidak berubah)
- `stock_on_hand` (hasil akhir untuk tampilan cepat)
- `low_stock_threshold` (bawaan 5)
- `is_active`, `version`, `created_at`, `updated_at`, `deleted_at`

`stock_on_hand` adalah ringkasan. Riwayat resmi perubahan stok tetap berada di `stock_movements`.

### 5.3 `stock_movements`

- `id`, `product_id`, `delta` (positif/negatif), `balance_after`
- `reason`: `initial`, `sale`, `refund`, `adjustment`, `override_sale`
- `transaction_id` (bila terkait), `actor_id`, `note`, `created_at`
- `sync_status`: `pending`, `synced`, `failed`

Perubahan stok tidak boleh diedit atau dihapus. Koreksi dibuat sebagai movement baru.

### 5.4 `transactions`

- `id` (UUID dari perangkat, juga kunci anti-duplikat)
- `receipt_number` (nomor struk yang mudah dibaca manusia, unik per perangkat)
- `cashier_id`, `device_id`, `status`: `completed`, `refunded`, `partially_refunded`
- `subtotal`, `discount_total`, `tax_total`, `grand_total`
- `payment_method`: `cash`, `bank_transfer_manual`, `qris_manual`
- `amount_received`, `change_amount`
- `sync_status`: `pending`, `synced`, `failed`
- `created_at`, `synced_at`

Transaksi selesai tidak boleh diedit atau dihapus.

### 5.5 `transaction_items`

- `id`, `transaction_id`, `product_id`
- `product_name_snapshot`, `sku_snapshot`, `unit_price_snapshot`
- `quantity`, `discount_amount`, `line_total`

Nama dan harga disalin saat penjualan agar perubahan produk tidak mengubah riwayat lama.

### 5.6 `refunds`

- `id`, `transaction_id`, `admin_id`, `reason`, `refund_total`, `created_at`, `sync_status`
- Item refund mencatat produk dan jumlah yang dikembalikan; stok bertambah melalui `stock_movements` baru.

### 5.7 `outbox`

Antrean sinkronisasi keluar:

- `id`, `entity_type`, `entity_id`, `operation`
- `payload` (isi perubahan yang sudah divalidasi)
- `idempotency_key` (unik; untuk transaksi memakai ID transaksi)
- `attempt_count`, `last_error`, `next_retry_at`
- `created_at`, `status`: `pending`, `sending`, `failed`, `done`

Outbox ditulis dalam transaksi database lokal yang sama dengan perubahan datanya.

### 5.8 Tabel pendukung

- `settings`: nama toko, pajak aktif/persen, ukuran struk, saklar fitur masa depan (`feature_flags`, kosong berarti semua mati), dan pengaturan Admin lain. Registri fitur di `src/lib/feature-flags.ts`; fitur `planned` belum punya kode dan tidak boleh menyala, perubahan saklar hanya Admin dan tercatat di audit log. Kolom server `stores.feature_flags` jsonb (migrasi `0005`).
- Registri fitur masa depan (`src/lib/feature-flags.ts`) memuat Gelombang A `beta` (barcode kamera, struk 80 mm, label harga, harga grosir, promo bundle), Gelombang B member/poin, utang pelanggan, pembelian supplier, shift kasir, dan laporan lanjutan `beta` (Gelombang B lengkap), akuntansi lengkap Gelombang C `beta`, dan sisa Gelombang C `planned` yang butuh keputusan tersendiri (QRIS terhubung penyedia, banyak cabang, toko online/aplikasi pelanggan). Semua mati secara bawaan; `normalizeFeatureFlags` membuang kunci tak dikenal dan memaksa fitur `planned` tetap mati di klien maupun server.
- Fitur Gelombang A berstatus `beta` (mati secara bawaan, hanya tampil saat saklar aktif): barcode kamera (`BarcodeDetector` bawaan browser), struk 80 mm (`receipt_width_mm` 58|80, migrasi `0006`), label harga produk terfilter (mode cetak `labels` terpisah dari struk), harga grosir per produk/item (`products.wholesale_price`, snapshot `price_type`, migrasi `0007`, Dexie v6), dan promo bundle (`bundles` lokal+server, komponen jsonb, diskon paket dialokasikan proporsional ke item komponen dan diverifikasi server terhadap definisi paket Admin sehingga kasir tidak tertahan aturan diskon bebas; migrasi `0008`, Dexie v7). Migrasi `0006`–`0008` belum diterapkan ke staging.
- Member & poin loyalitas Gelombang B berstatus `beta` (mati secara bawaan, hanya tampil saat saklar aktif): `members` (nama, telepon opsional, saldo `points`, CRUD khusus Admin di menu Member & Poin (route `/member`, khusus Admin)) dan `point_ledger` append-only (saldo = jumlah delta, pola movement stok; Dexie v8, migrasi `0009` belum diterapkan ke staging). Aturan di `src/lib/loyalty.ts`: poin bertambah 1 per Rp10.000 total bersih (`grand_total` akhir), ditukar 1 poin = potongan Rp100 maksimal total sebelum potongan poin dan saldo member. Snapshot poin pada transaksi (`member_id`, `member_name_snapshot`, `points_redeemed`, `points_discount_amount` yang sudah termasuk `discount_total`, `points_earned`); potongan poin resmi diverifikasi server terhadap saldo member sehingga kasir tidak tertahan aturan diskon bebas, potongan melebihi saldo/total ditolak server. Riwayat poin transaksi/refund masuk atomik bersama transaksi/refund (RPC `save_transaction_atomic`/`save_refund_atomic` parameter `p_point_entries`), penyesuaian manual Admin sebagai entitas outbox `point_ledger` tersendiri (saldo server hanya berubah lewat ledger; pembaruan record member tidak menimpa saldo, sehingga edit member saat transaksi berpoin belum tersinkron tidak menggandakan saldo), CRUD member konflik versi seperti bundle, pull member+ledger dengan saldo dihitung ulang dari delta, dan ikut cadangan JSON. Refund menyesuaikan poin kumulatif proporsional terhadap nominal refund (penuh bila refund penuh) tercatat di `refunds.points_earned_reversed`/`points_redeemed_returned` tanpa mengubah transaksi asli; penyesuaian refund tetap berjalan walau saklar kini mati agar riwayat tidak tertinggal, sedangkan CRUD member dan poin transaksi baru ditolak repository/checkout selama saklar mati.
- Utang pelanggan Gelombang B berstatus `beta` (mati secara bawaan, hanya tampil saat saklar aktif): `credit_customers` (nama, telepon opsional; buat boleh Kasir, ubah/hapus khusus Admin), `customer_credits` (catatan terpisah merujuk transaksi atau manual Admin; pokok, sisa terhitung, status belum/sebagian/lunas, soft delete), dan `credit_payments` append-only (cicilan nominal/waktu/pelaku/metode dan penyesuaian refund; sisa = pokok dikurangi seluruh pembayaran; Dexie v9, migrasi `0010` belum diterapkan ke staging). Aturan di `src/lib/customer-credit.ts`: transaksi hanya boleh dibayar sebagian dalam mode utang resmi (snapshot `credit_customer_id`, `credit_customer_name_snapshot`, `credit_amount`; uang diterima + sisa = `grand_total`, kembalian 0), pembayaran kurang tanpa utang resmi ditolak klien dan server, cicilan melebihi sisa ditolak, utang manual/koreksi/hapus khusus Admin tercatat audit. Utang transaksi masuk atomik bersama transaksi (RPC parameter `p_credit`) dan penyesuaian refund atomik bersama refund (`p_credit_adjustments`, tercatat di `refunds.credit_adjustment_amount`/`credit_excess_amount`; sisa tidak negatif, kelebihan dikembalikan tunai) sehingga kasir tidak tertahan; pelanggan/manual/cicilan sebagai entitas outbox tersendiri, cicilan server lewat RPC `apply_credit_payment` yang memverifikasi sisa, koreksi pokok dihitung ulang server dari pembayaran tercatat, konflik versi pelanggan/utang seperti member, pull pelanggan+utang+pembayaran dengan sisa dihitung ulang, dan ikut cadangan JSON. Daftar/laporan utang terpisah di halaman `/utang` (route tersendiri sejak 2026-12-24; tautan lama `/laporan?tab=utang` di-redirect; saklar mati mengarahkan ke `/laporan` dengan toast). Penyesuaian refund tetap berjalan walau saklar kini mati agar riwayat tidak tertinggal, sedangkan logika utang baru ditolak repository/checkout selama saklar mati.
- Pembelian supplier Gelombang B berstatus `beta` (mati secara bawaan, hanya tampil saat saklar aktif, seluruhnya khusus Admin di Pengaturan > Supplier & Pembelian): `suppliers` (nama, telepon/alamat opsional, CRUD Admin; hapus ditolak selama masih ada utang), `supplier_purchases` (supplier, tanggal nota, total, dibayar, sisa terhitung, status belum/sebagian/lunas; tidak dapat diubah/dihapus), `supplier_purchase_items` (snapshot produk/SKU, jumlah, harga beli per satuan `unit_cost`, total baris), dan `supplier_payments` append-only (pembayaran awal atomik bersama pembelian + cicilan; sisa = total dikurangi seluruh pembayaran, overpay ditolak klien/server; Dexie v10, migrasi `0011` belum diterapkan ke staging). Aturan di `src/lib/supplier-purchases.ts`. Stok bertambah lewat `stock_movements` alasan `purchase` dengan `purchase_id`; harga beli terakhir produk di `products.last_purchase_cost` hanya berubah lewat pembelian tercatat (edit produk biasa tidak menimpanya, server mempertahankan nilai lama pada upsert produk) agar kelak dapat dipakai margin, sedangkan riwayat harga beli per pembelian tetap di item. Pembelian masuk atomik bersama item+movement+pembayaran awal (RPC `save_supplier_purchase_atomic` menghitung ulang total, memverifikasi movement persis menutup item, memperbarui stok dan harga beli terakhir server; movement alasan `purchase` yang dikirim terpisah ditolak), cicilan lewat RPC `apply_supplier_payment` yang memverifikasi sisa, CRUD supplier konflik versi seperti member, pull supplier+pembelian+item+pembayaran dengan sisa dan harga beli terakhir dihitung ulang (item pembelian paling akhir menurut tanggal nota lalu waktu catat), dan ikut cadangan JSON. Selama saklar mati logika supplier/pembelian/pembayaran ditolak repository dan UI tidak dirender; data lama tidak dihapus.
- Shift kasir Gelombang B berstatus `beta` (mati secara bawaan, hanya tampil saat saklar aktif, panel Shift Kasir di halaman Kasir): `cashier_shifts` (kasir + snapshot nama, status terbuka/ditutup, modal awal, waktu buka/tutup, penutup, kas dihitung/seharusnya/selisih, snapshot ringkasan penjualan tunai/tunai masuk/non-tunai/jumlah transaksi/refund/refund tunai, catatan; Dexie v11, migrasi `0012` belum diterapkan ke staging). Aturan di `src/lib/cashier-shift.ts`: satu shift terbuka per kasir (repository, server, dan indeks unik parsial Postgres), kasir hanya membuka/menutup/melihat shift miliknya, Admin melihat semua dan dapat menutupkan shift kasir (tercatat `closed_by_id`) tetapi tidak membuka shift atas nama kasir lain. Atribusi transaksi: `transactions.shift_id` terisi hanya bila saklar aktif dan kasir punya shift terbuka saat checkout (snapshot akurat); transaksi tanpa `shift_id` milik kasir yang sama dalam rentang waktu shift ikut dihitung, transaksi shift lain tidak. Refund diatribusikan bila dibuat dalam rentang shift atas transaksi kasir yang sama. Kas seharusnya = modal awal + tunai masuk bersih (`grand_total` transaksi tunai lunas, `amount_received` bila dibayar sebagian utang resmi) - refund tunai (refund transaksi tunai; berutang hanya kelebihan di atas sisa utang; non-tunai tidak mengurangi laci); selisih = kas dihitung - kas seharusnya. Snapshot ringkasan disimpan saat tutup dan tidak dihitung ulang. Selama saklar mati UI tidak dirender, logika shift ditolak repository, `shift_id` transaksi null, dan kasir tetap bertransaksi tanpa shift seperti MVP (saat aktif pun tanpa shift terbuka tetap boleh). Buka shift masuk outbox mendahului transaksi yang merujuknya dan tutup shift menyusul setelah transaksi/refund; server memverifikasi pemilik/Admin, satu terbuka per kasir, transisi buka→tutup, aritmetika kas, dan shift transaksi milik kasirnya; konflik penutupan dua perangkat menjadi konflik Admin; pull shift dan ikut cadangan JSON (cadangan dengan dua shift terbuka per kasir atau transaksi merujuk shift yang tidak ada ditolak).
- Laporan lanjutan Gelombang B berstatus `beta` (mati secara bawaan, tab Laporan > Laporan Lanjutan `?tab=lanjutan` hanya dirender saat saklar aktif; selama mati halaman Laporan persis MVP dan produk/nama kasir tidak ikut dibaca): murni membaca data lokal yang sudah ada (transaksi, item, refund, `products.last_purchase_cost`/stok, `users_cache` untuk nama kasir), tanpa tabel Dexie/Supabase, migrasi, outbox, atau sinkronisasi baru. Perhitungan fungsi murni `buildAdvancedReport` di `src/lib/advanced-reports.ts`, kolom tabel di `src/features/reports/advanced-reports.columns.tsx` (DataTable reusable), UI di `AdvancedReportsTab.tsx`. Periode inklusif berakhir pada tanggal filter laporan harian terpilih (preset tanggal terpilih/7/30 hari terakhir, rentang ditampilkan); transaksi masuk menurut tanggal lokal perangkat dan refund diatribusikan ke transaksi asalnya (tanggal/jam/kasir/produk transaksi itu, sama seperti laporan harian), walau refund dicatat hari lain. Produk terlaris: qty bersih dan omzet bersih (`line_total` dikurangi refund item); margin hanya bila `last_purchase_cost` tersedia (margin = omzet bersih − qty bersih × harga beli terakhir, harga jual rata-rata = omzet bersih ÷ qty bersih; selain itu `null`/"tidak tersedia"; diskon per transaksi dan pajak tidak dialokasikan, dan margin perkiraan karena harga beli terakhir bukan historis). Penjualan per jam memakai jam lokal perangkat (24 baris di logika, UI menampilkan jam bertransaksi) dan per kasir, keduanya total bersih `grand_total` dikurangi refund. Prediksi stok produk aktif: rata-rata harian = qty bersih periode ÷ hari kalender periode, perkiraan hari habis = stok ÷ rata-rata (ditandai `runs_out_soon` bila ≤ 7 hari, `out_of_stock` bila stok 0 dan ada penjualan, `no_sales_data` bila tanpa penjualan bersih).
- Akuntansi lengkap Gelombang C berstatus `beta` (mati secara bawaan, halaman `/akuntansi` (route tersendiri sejak 2026-12-24, `section` di URL; tautan lama `/laporan?tab=akuntansi&section=...` di-redirect mempertahankan section/tanggal) hanya dirender saat saklar aktif, saklar mati mengarahkan ke `/laporan` dengan toast; selama mati data akuntansi tidak ikut dibaca): logika murni di `src/lib/accounting.ts` (bagan akun bawaan 12 akun, jurnal otomatis turunan, buku besar, neraca saldo, laba rugi, neraca sederhana, CSV), kolom di `src/features/accounting/accounting.columns.tsx`, UI di `src/features/accounting/` (`AccountingPage.tsx`, `AccountingTab.tsx`, `AccountingStatementPanels.tsx`, `ManualJournalModal.tsx`, dll.), repository jurnal manual `src/lib/db/journal.repo.ts`. Jurnal manual Admin append-only di `journal_entries` (Dexie v12, migrasi `0013` belum diterapkan ke staging; RLS select/insert khusus Admin toko, tanpa update/delete) ikut outbox entitas `journal_entry`, sinkronisasi penuh (server khusus Admin memvalidasi bagan akun, pencatat, dan entri pembalik: jurnal asal wajib ada, akun tertukar, nominal sama, satu pembalik per jurnal juga ditegakkan indeks unik parsial), pull gabung berdasarkan ID, audit `journal_created`/`journal_reversed`, dan cadangan JSON (pembalik tanpa asal atau ganda ditolak). Jurnal otomatis TIDAK disimpan: diturunkan saat dibaca dari transaksi (Debit Kas/Bank sebesar total bersih dibayar + Piutang sebesar sisa utang + Potongan Penjualan, Kredit Penjualan subtotal+pajak karena pajak belum dijurnal terpisah), HPP item × `last_purchase_cost` bila tersedia (selain itu ditandai tidak lengkap, tidak dikarang), refund (Debit Penjualan; Kredit Piutang sebesar penyesuaian utang dan Kas/Bank sebesar kelebihan; persediaan kembali bila HPP diketahui), cicilan utang pelanggan dari transaksi (penyesuaian refund tidak dijurnal lagi; utang manual + cicilannya dikecualikan dengan peringatan karena asal ekonominya tidak diketahui), pembelian supplier (Debit Persediaan, Kredit Kas/Bank pembayaran awal + Utang Supplier sisa; pembayaran awal tidak dijurnal lagi), dan cicilan utang supplier. Periode mengikuti tanggal akhir filter laporan (preset tanggal terpilih/7/30 hari/semua); buku besar saldo awal sebelum periode + mutasi + saldo akhir, neraca saldo dan neraca kumulatif per akhir periode (aset Kas+Bank+Piutang+Persediaan, kewajiban Utang Supplier, ekuitas Modal + laba ditahan kumulatif), laba rugi periode. Batas: HPP harga beli terakhir bukan FIFO/rata-rata, saldo awal persediaan/modal lewat jurnal manual Admin, bukan pengganti akuntan.
- `users_cache`: ID, nama, peran, status aktif. **Jangan simpan kata sandi.**
- `session_meta`: pengguna terakhir, waktu login online terakhir, batas sesi offline 7 hari, pemeriksa PIN yang sudah di-hash dengan salt.
- `sync_state`: waktu sinkronisasi terakhir, kursor unduhan server, jumlah antrean, kesalahan terakhir.
- `audit_logs`: tindakan sensitif Admin, pelaku, waktu, dan alasan.
- `cart_draft`: keranjang yang belum selesai agar tidak hilang saat browser tertutup.

### 5.9 Migrasi lokal

- Setiap perubahan skema IndexedDB menaikkan versi Dexie dan menyediakan migrasi.
- Migrasi tidak boleh menghapus transaksi atau outbox yang belum tersinkron.
- Uji migrasi dari versi sebelumnya sebelum rilis.

## 6. Model Data Online (Supabase Postgres)

Tabel online mencerminkan data lokal, ditambah `store_id` agar siap berkembang, walaupun MVP hanya 1 toko:

- `stores`, `profiles` (terhubung ke Supabase Auth, peran `admin`/`cashier`)
- `categories`, `products`, `stock_movements`
- `transactions`, `transaction_items`, `refunds`
- `bundles`, `members`, `point_ledger`, `credit_customers`, `customer_credits`, `credit_payments`, `suppliers`, `supplier_purchases`, `supplier_purchase_items`, `supplier_payments`, `cashier_shifts`, `journal_entries` (fitur beta di balik saklar)
- `audit_logs`, `sync_receipts`

Aturan wajib:

- Row Level Security (RLS) aktif di semua tabel.
- Pengguna hanya dapat mengakses data `store_id` miliknya.
- Kasir tidak dapat mengubah harga, stok manual, atau menghapus transaksi melalui API online.
- `transactions.id` unik. Pengiriman ulang ID yang sama harus berhasil tanpa membuat baris kedua.
- `stock_movements.id` unik dan bersifat append-only.
- `products.version` bertambah setiap perubahan untuk mendeteksi konflik.
- Kunci `service_role` Supabase hanya boleh ada di server, tidak pernah di browser.

## 7. Alur Transaksi Offline

```text
Kasir menekan "Selesaikan Transaksi"
  → validasi keranjang, stok, pembayaran, diskon, pajak
  → satu transaksi IndexedDB:
      simpan transactions
      simpan transaction_items
      kurangi products.stock_on_hand
      simpan stock_movements (reason = sale)
      simpan outbox
      kosongkan cart_draft
  → tampilkan struk
  → status: Menunggu Sinkronisasi
```

Jika satu langkah gagal, seluruh transaksi lokal dibatalkan. Aplikasi tidak boleh menampilkan transaksi berhasil bila penyimpanan lokal gagal.

Aturan stok:

- Kasir tidak dapat menjual melebihi `stock_on_hand`.
- Pengecualian hanya oleh Admin/PIN Admin, wajib alasan, dan dicatat sebagai `override_sale` serta audit log.
- Diskon hanya oleh Admin/PIN Admin.
- Pajak bawaan 0% dan hanya diubah Admin.

## 8. Sinkronisasi

### 8.1 Push (perangkat ke server)

1. Ambil outbox `pending` dari yang paling lama.
2. Kirim dalam kelompok kecil ke server function.
3. Server memvalidasi sesi, peran, bentuk data, total uang, dan kepemilikan toko.
4. Server menulis data dengan kunci anti-duplikat.
5. Server mengembalikan daftar ID yang diterima.
6. Perangkat menandai data dan outbox sebagai `synced`/`done` hanya setelah konfirmasi server.

Kegagalan jaringan tidak menghapus data lokal. Percobaan ulang memakai jeda bertahap dan tombol **Coba Sinkron Lagi**.

### 8.2 Pull (server ke perangkat)

1. Setelah push selesai, perangkat meminta perubahan sejak kursor terakhir.
2. Perubahan produk, kategori, pengaturan, riwayat stok, **transaksi beserta itemnya, dan refund** diterapkan ke IndexedDB, sehingga riwayat dan laporan pulih setelah hapus cache atau ganti perangkat (login online sekali, sinkronisasi awal otomatis). Riwayat diunduh per halaman 500 transaksi/refund (`has_more` + kursor lanjutan) sampai habis.
3. Kursor hanya maju setelah perubahan berhasil disimpan lokal. Transaksi memakai `transactions.updated_at` (migrasi `0004`, trigger menyentuh setiap update) agar perubahan status oleh refund ikut terunduh; refund memakai `refunds.synced_at` (waktu server).
4. Jika produk lokal yang sama juga berubah dan belum tersinkron, tampilkan konflik untuk dipilih Admin. Transaksi/refund lokal yang belum tersinkron tidak ditimpa versi server.
5. Transaksi yang belum pernah tersinkron lalu cache dihapus tidak dapat dipulihkan; modal Status Offline mengingatkan untuk sinkron dulu.

### 8.3 Konflik

- **Transaksi dan refund:** tidak saling menimpa; setiap catatan mempunyai UUID sendiri.
- **Stok:** movement dari semua perangkat dijumlahkan. Jangan menimpa stok hanya dengan angka akhir dari satu perangkat.
- **Produk/kategori/pengaturan:** gunakan `version`. Bila versi server dan lokal sama-sama berubah dari versi dasar yang sama, minta Admin memilih. Jangan menimpa diam-diam.
- **Penghapusan produk:** gunakan `deleted_at` (soft delete) agar riwayat transaksi tetap utuh.

## 9. PWA dan Service Worker

- Sediakan `manifest.webmanifest`, ikon, nama aplikasi, dan mode tampilan standalone.
- Service worker manual di `public/sw.js` dengan versi cache yang jelas.
- Saat online, halaman memakai strategi network-first agar pengguna mendapat versi terbaru.
- Saat offline, tampilkan app shell dan aset yang sudah di-cache.
- Aset hasil build dengan nama ber-hash boleh memakai cache-first.
- **Jangan cache** respons login, server function sinkronisasi, atau data pribadi.
- Pembaruan aplikasi tidak boleh memaksa reload di tengah transaksi. Tampilkan pemberitahuan **Versi baru tersedia** dan terapkan saat kasir siap.
- Setelah persiapan pertama, aplikasi harus dapat dibuka dan menyelesaikan transaksi dalam mode offline.

Karena TanStack Start memakai SSR (halaman awal dibuat server), halaman kasir harus dirancang agar setelah app shell termuat, data kasir dibaca dari IndexedDB di browser. Jangan menganggap halaman SSR yang ter-cache sebagai sumber data transaksi.

## 10. Login, PIN, dan Peran

- Login pertama dan login ulang dilakukan online melalui Supabase Auth.
- Setelah login, sesi offline berlaku paling lama 7 hari.
- Membuka kembali aplikasi dilindungi PIN pengguna.
- PIN tidak disimpan sebagai teks biasa. Simpan pemeriksa PIN yang di-hash dengan salt memakai Web Crypto, batasi percobaan salah, dan kunci sementara setelah percobaan berulang.
- Peran:
  - **Kasir:** transaksi, lihat produk/stok, riwayat, laporan harian lokal.
  - **Admin:** semua hak Kasir, ditambah produk, harga, stok manual, diskon, refund, pengguna, pengaturan, cadangan, dan penyelesaian konflik.
- Pemeriksaan peran dilakukan di UI untuk kemudahan dan di server untuk keamanan online. Menyembunyikan tombol saja tidak cukup.

## 11. Komponen UI Reusable dan Modal

- Gunakan **StyleX** untuk layout, jarak, responsivitas, dan komponen dasar seperti button, input, select, kalender popover, badge, alert, table, card, dan modal. Gaya bersama dipecah modular di `src/styles/` (`layout.ts`, `spacing.ts`, `surfaces.ts`, `typography.ts`, `responsive.ts`, dan `src/styles/controls/*`) lalu digabungkan kembali ke objek `u` di `src/styles/utilities.ts`; token berada di `src/styles/tokens.stylex.ts`; CSS global minimal di `src/styles.css` hanya untuk reset, skema warna, selector anak (`data-sx`), validator, modal terbuka, tabel, dan cetak.
- **Peringatan cascade layer:** StyleX dikompilasi ke `@layer priority1..9`. Aturan global tanpa layer akan mengalahkan semua utilitas StyleX, jadi reset/aturan dasar wajib dibungkus `@layer base` (dideklarasikan sebelum layer StyleX) dan hanya aturan penimpa yang sengaja tanpa layer.
- **Peringatan merge kondisional:** `stylex.props` membuang nilai dasar bila entri kondisional (`sm:`/`hover:`/dll) menimpa properti yang sama. Untuk pasangan dasar+kondisional wajib memakai entri `combo_*` di `src/styles/responsive.ts` (diekspor melalui `utilities.ts`) yang menggabungkan nilai `default` dan kondisinya dalam satu entri.
- Semua pola UI yang dipakai lebih dari sekali wajib menjadi komponen reusable di `src/components/ui/`, bukan disalin antar-halaman.
- Komponen reusable minimum untuk MVP:
  - `Button`, `IconButton`
  - `TextInput`, `NumberInput`, `PasswordInput`, `Select`, `Calendar`, `SearchInput`, `Checkbox`, `Toggle`
  - `Modal`, `FormModal`, `ConfirmProvider` & `useConfirm`
  - `Card`, `Badge`, `Alert`, `Toast`, `Tabs`
  - `DataTable`, `EmptyState`, `LoadingState`
  - `MoneyText`, `StockBadge`, `SyncStatusBadge`, `ThemeToggle`
  - `PageHeader`, `AppShell`
- **Penguncian Scroll Latar Belakang (`src/lib/scroll-lock.ts`):** overlay yang mengambang di atas halaman (`PinLockScreen`, menu navigasi desktop/mobile pada `AppShell`, `Modal`, popover `Select`, dan popover `Calendar`) wajib memakai hook `useScrollLock` (`acquireScrollLock` berbasis reference-count/stack). Saat satu atau lebih overlay aktif, scroll dokumen belakang dikunci, lebar scrollbar dikompensasi agar layout tidak melompat, dan kunci baru dilepas ketika seluruh overlay sudah tertutup.
- Komponen fitur seperti `ProductCard`, `CartItemRow`, dan `ReceiptPreview` tinggal di folder fiturnya, tetapi harus memakai komponen `ui/` di dalamnya.
- Komponen reusable menerima data dan aksi melalui props yang jelas. Komponen `ui/` tidak boleh membaca IndexedDB, Supabase, atau status sinkronisasi secara langsung.
- Semua form (autentikasi, produk/stok/kategori, pembayaran/diskon/refund, dan pengaturan) wajib memakai `@tanstack/react-form` dengan `validationLogic: revalidateLogic()` dan skema Zod melalui `validators: { onDynamic: schema }`. Komponen input (`TextInput`, `NumberInput`, `PasswordInput`, `Select`) menampilkan pesan error Zod dari TanStack Form secara langsung sambil mempertahankan perilaku validator (`data-sx="validator"` / `data-sx="validator-hint"`, diatur di `src/styles.css`) tanpa duplikasi pesan.
- Gunakan token tema resmi proyek dari `src/styles/tokens.stylex.ts` (nilai oklch dan radius sama persis dengan tema lama):
  - `pos` — tema terang bawaan (`color-scheme: light`).
  - `pos-dark` — tema gelap (`color-scheme: dark`).
  - Token memakai `light-dark(...)` sehingga satu token melayani kedua tema mengikuti `color-scheme` aktif.
- **Dark mode wajib didukung** dengan tiga pilihan pengguna: **Sistem**, **Terang**, dan **Gelap**.
  - Pilihan Sistem mengikuti `prefers-color-scheme` perangkat, sehingga `pos-dark` aktif otomatis saat perangkat dalam mode gelap.
  - Pilihan Terang memasang `data-theme="pos"` pada elemen `<html>`.
  - Pilihan Gelap memasang `data-theme="pos-dark"` pada elemen `<html>`.
  - Pilihan pengguna disimpan lokal di perangkat dan diterapkan sebelum halaman pertama digambar, agar tidak ada kedipan tema yang salah.
  - Sediakan komponen reusable `ThemeToggle` di header/pengaturan.
- Komponen harus memakai warna semantik dari token (`base100`, `base200`, `baseContent`, `primary`, `success`, `warning`, `error`, dan seterusnya di `tokens.stylex.ts`). Jangan mengunci warna putih/hitam/abu secara langsung di komponen, karena akan rusak di dark mode.
- Warna status harus tetap sama maknanya di kedua tema: sukses, peringatan stok, offline, dan kesalahan. Jangan membuat warna acak per halaman.
- Struk cetak dan PDF selalu memakai tampilan terang agar hasil cetak jelas, walaupun aplikasi sedang dalam dark mode.
- Uji layar kasir, modal, tabel, dan struk layar dalam tema terang dan gelap.

### Aturan modal responsif

Semua modal memakai satu komponen reusable `Modal` berbasis elemen `<dialog>` dan gaya StyleX (`getModalDialogStyles` / `getModalBoxStyles`):

- **Modal umum & form (`placement="responsive"`, bawaan):**
  - **HP / layar kecil:** modal muncul dari bawah (*bottom sheet*).
  - **PC / layar `sm` ke atas:** modal muncul di tengah.
  - Pola gayanya: `u.modal` + `u.modal_bottom` + `u.sm_modal_middle` + `u.combo_modal_bottom_middle`.
- **Dialog konfirmasi (`ConfirmProvider` + hook `useConfirm`):**
  - Menggantikan komponen deklaratif `ConfirmModal` di seluruh aplikasi; `ConfirmProvider` dipasang satu kali di root aplikasi bersama `ToastProvider`.
  - Memakai fondasi komponen `Modal` yang sama dengan `placement="center"` (`u.modal` + `u.modal_middle`), sehingga **selalu muncul di tengah layar** baik di HP maupun PC.
  - Memakai pola imperatif `const confirmed = await confirm({ ... })` yang mengembalikan `Promise<boolean>` sederhana (`true` saat disetujui, `false` saat dibatalkan).
  - Klik tombol Batal, tombol tutup, klik latar belakang (backdrop), atau tombol `Esc` otomatis membatalkan dan mengembalikan `false`.
- Isi modal memakai gaya `u.modal_box`; tombol aksi memakai `u.modal_action`.
- Modal harus dapat ditutup dengan tombol tutup, tombol Batal, klik backdrop, dan tombol Esc, kecuali modal yang memang wajib diselesaikan.
- Fokus keyboard harus masuk ke modal saat dibuka dan kembali ke tombol pembuka saat ditutup.
- Di HP, **tombol aksi modal berisi input wajib selalu berada di atas keyboard layar** dan tetap terlihat saat pengguna mengetik. Tombol tidak boleh tertutup keyboard, hilang ke bawah layar, atau mengharuskan pengguna menutup keyboard dulu untuk menekan Simpan/Bayar/Batal.
- Untuk menjamin itu, komponen reusable `Modal` harus:
  - Memakai struktur kolom: judul tetap di atas, isi modal dapat digulir, dan area tombol aksi menempel (*sticky*) di bagian bawah modal.
  - Membatasi tinggi modal mengikuti area yang benar-benar terlihat, memakai satuan `dvh` dan bukan `vh` biasa.
  - Memakai viewport meta `interactive-widget=resizes-content` agar di Android area halaman menyusut saat keyboard muncul dan tombol naik ke atas keyboard.
  - Memakai `window.visualViewport` sebagai cadangan di browser yang tidak menghormati `interactive-widget` (terutama iOS Safari), dengan menghitung tinggi keyboard dan menggeser/mengecilkan modal sesuai area terlihat.
  - Menambah ruang aman bawah (`safe-area-inset-bottom`) agar tombol tidak menempel ke tepi atau tertutup bilah gestur.
  - Menggulir input yang sedang fokus ke area terlihat, tanpa mendorong tombol aksi keluar layar.
- Uji modal berisi input (pembayaran, produk, PIN, diskon, refund) di HP Android dan, bila tersedia, iPhone: buka keyboard, pastikan tombol aksi tetap terlihat di atas keyboard dan dapat ditekan.
- Jangan membuat modal khusus per halaman dengan pola berbeda. Perbedaan isi dilakukan melalui props/children pada komponen `Modal` atau pemanggilan `useConfirm` untuk konfirmasi.

Contoh pemakaian modal: pembayaran, tambah/ubah produk, diskon Admin, PIN Admin, refund, dan konflik sinkronisasi (`Modal`/`FormModal`); serta konfirmasi kosongkan keranjang, hapus produk/kategori, dan pemulihan cadangan (`useConfirm`).

## 12. Struk, Barcode, dan Ekspor

- Struk 58 mm memakai CSS cetak khusus; juga dapat ditampilkan di layar dan disimpan sebagai PDF.
- `getTransactionDetail` di `src/lib/db/transactions.repo.ts` selalu memuat daftar `refunds` terkait transaksi. `computeReceiptRefundSummary` (`src/features/pos/receipt.logic.ts`) menghitung ringkasan refund secara murni sehingga `ReceiptPreview` dan `ReceiptModal` tetap menampilkan rincian transaksi asli (item, subtotal, diskon, pajak, total awal, pembayaran, kembalian) sekaligus menambahkan badge status (`REFUND SEBAGIAN` / `REFUND PENUH`), indikator qty direfund per item, baris potongan **Refund**, dan **Total Bersih** setelah refund.
- Printer adalah printer yang terdaftar di perangkat dan dipilih melalui dialog cetak browser. Tidak ada integrasi printer khusus pada MVP.
- Barcode scanner USB/Bluetooth diperlakukan sebagai keyboard (keyboard wedge): hasil pindai mengisi pencarian dan memilih produk yang cocok.
- Pemindaian kamera adalah tambahan bila browser mendukung; kegagalannya tidak boleh mengganggu kasir manual.
- Laporan harian diekspor ke CSV dan PDF dari data lokal, sehingga tetap bisa dibuat offline. Header bagian "Rincian Transaksi" pada `ReportsPage` responsif dua baris di mobile agar judul, ringkasan, dan tombol cetak tidak saling bertabrakan.

## 13. Cadangan dan Pemulihan

- Admin dapat mengunduh cadangan JSON berisi skema versi, produk, kategori, stok, transaksi, item, refund, movement, pengaturan, dan outbox yang belum tersinkron.
- File cadangan berisi data usaha. Tampilkan peringatan agar disimpan di tempat aman.
- Pemulihan memvalidasi versi skema dan isi file sebelum menulis.
- Pemulihan tidak boleh menimpa data yang ada tanpa konfirmasi Admin yang jelas.
- Setelah pemulihan, tampilkan ringkasan jumlah data dan status sinkronisasi.

## 14. Penanganan Kesalahan

- Kesalahan penyimpanan lokal: hentikan transaksi baru, tampilkan pesan sederhana, dan arahkan Admin membuat cadangan.
- Kesalahan sinkronisasi: data tetap lokal, tampilkan jumlah antrean dan alasan sederhana, sediakan tombol coba lagi.
- Sesi offline kedaluwarsa: transaksi lama tetap aman; minta login ulang saat online sebelum transaksi baru, sesuai aturan PRD.
- Konflik produk: tampilkan kedua versi untuk dipilih Admin.
- Jangan menampilkan pesan kesalahan teknis mentah, token, atau kunci rahasia ke pengguna.

Indikator status selalu terlihat: **Online/Offline**, jumlah menunggu sinkronisasi, dan waktu sinkronisasi terakhir.

## 15. Keamanan dan Konfigurasi

- Rahasia hanya melalui environment variable server. Jangan commit file `.env`.
- Variabel yang boleh diketahui browser harus dibedakan secara eksplisit dari rahasia server.
- Validasi semua input di klien dan ulangi validasi penting di server.
- Server menghitung ulang total transaksi dari item, diskon, dan pajak; jangan percaya total dari klien begitu saja.
- Catat audit log untuk diskon, override stok, refund, perubahan harga/stok manual, pemulihan cadangan, dan penyelesaian konflik.
- Jangan menyimpan kata sandi, token mentah, atau kunci layanan di IndexedDB, log, atau file cadangan.

## 16. Pengujian Wajib

### Unit

- Perhitungan uang, diskon, pajak, total, dan kembalian.
- Ringkasan struk pasca-refund sebagian maupun penuh (`receipt.logic.ts`).
- Aturan stok cukup/tidak cukup dan override Admin.
- Format Rupiah dan tanggal Indonesia.
- Validasi parameter URL (`validateSearch`) untuk seluruh rute dan sanitasi `redirect` login (`route-search.ts`).
- Penguncian scroll berlapis (`scroll-lock.ts`) serta perilaku komponen reusable (`Calendar`, `Select`, `SearchInput`, `ConfirmProvider`, `TanStack Form`).

### Integrasi lokal

- Transaksi tersimpan bersama item, movement stok, dan outbox dalam satu proses.
- Kegagalan di tengah proses membatalkan seluruh transaksi lokal.
- Data tetap ada setelah database lokal ditutup dan dibuka kembali.
- Migrasi skema IndexedDB tidak menghapus antrean belum tersinkron.

### Sinkronisasi

- Push berhasil menandai data sebagai tersinkron.
- Push gagal tidak menghapus data lokal.
- Pengiriman ulang transaksi yang sama tidak membuat duplikat di server.
- Konflik produk terdeteksi dan tidak menimpa diam-diam.
- Movement stok dari dua perangkat dijumlahkan dengan benar.

### End-to-end

- Persiapan online, pasang PWA, matikan jaringan, buka ulang aplikasi.
- Selesaikan transaksi tunai, transfer manual, dan QRIS manual saat offline.
- Tutup dan buka kembali browser; transaksi dan stok tetap benar.
- Nyalakan jaringan; antrean tersinkron otomatis.
- Kasir tidak dapat mengubah harga, memberi diskon, refund, atau mengubah stok manual.
- Laporan harian sama dengan total transaksi selesai.

## 17. Deployment

- Aplikasi di-deploy ke Cloudflare Workers free tier.
- Database dan Auth memakai Supabase free tier.
- Migrasi Supabase dijalankan sebelum aplikasi versi baru menerima sinkronisasi.
- Setiap rilis mencatat versi aplikasi dan versi cache service worker.
- Periksa batas free tier sebelum rilis. Jika batas terlampaui, laporkan ke Project Owner; jangan mengaktifkan layanan berbayar sendiri.
- Sediakan halaman atau indikator versi aplikasi agar masalah di perangkat kasir mudah ditelusuri.

## 18. Keputusan Arsitektur (ADR Ringkas)

1. **IndexedDB adalah database utama kasir** karena transaksi tidak boleh bergantung pada internet.
2. **Outbox pattern** dipakai agar perubahan lokal dan antrean sinkronisasi selalu konsisten.
3. **UUID dari perangkat** dipakai sebagai kunci anti-duplikat transaksi.
4. **Stok memakai ledger movement** agar penjualan offline dari perangkat berbeda dapat dijumlahkan dan diaudit.
5. **Uang memakai bilangan bulat Rupiah** untuk menghindari selisih desimal.
6. **Service worker manual** dipakai agar perilaku cache PWA jelas dan tidak bertabrakan dengan build SSR TanStack Start.
7. **QRIS/transfer manual** dipakai pada MVP untuk menghindari biaya dan integrasi penyedia pembayaran.
8. **StyleX dengan komponen reusable** dipakai sebagai satu-satunya sistem gaya sejak migrasi 18 Desember 2026 dari Tailwind CSS + daisyUI (tampilan dan token tema dipertahankan sama persis) agar UI konsisten dan CSS hasil build lebih kecil. Modal umum memakai pola HP dari bawah dan PC di tengah, sedangkan dialog konfirmasi melalui `ConfirmProvider` / `useConfirm` selalu muncul di tengah layar.
9. **Satu toko pada MVP**, tetapi `store_id` disiapkan di server agar pengembangan berikutnya tidak mengharuskan perubahan total.
10. **Hono menggantikan Express untuk layer API `/api/*`** yang dipasang melalui catch-all server route TanStack Start (`/api/$`), karena berbasis Web Standard Fetch sehingga berjalan langsung di Cloudflare Workers free tier tanpa dependensi Node khusus.
11. **TanStack Form (`@tanstack/react-form`) + Zod Standard Schema (`revalidateLogic()` + `onDynamic`)** dipakai pada seluruh form agar validasi awal tidak mengganggu saat mengetik pertama kali, langsung revalidasi saat diubah pasca-submit, dan menyatu bersih dengan perilaku validator `data-sx` di `src/styles.css`.
12. **Pathless layout route `_app` + `WorkspaceShell` terpisah** memisahkan shell kasir terautentikasi dan `SyncProvider` dari root document (`__root.tsx`), rute `/login`, redirect `/`, dan API `/api/*`, sambil mempertahankan seluruh URL publik dan cache PWA tanpa perubahan.
13. **StyleX modular per kontrol (`src/styles/controls/*`)** memisahkan definisi gaya komponen (`button`, `input`, `select`, `calendar`, `modal`, `table`, dsb.) dan utilitas layout/spacing/surface agar mudah dirawat sambil tetap diekspor lewat satu objek `u` di `src/styles/utilities.ts`.
14. **Scroll lock terpusat berbasis stack (`src/lib/scroll-lock.ts`)** memastikan `PinLockScreen`, menu melayang `AppShell` (mobile & desktop), `Modal`, serta popover `Select` dan `Calendar` mengunci scroll halaman belakang secara konsisten tanpa konflik saat overlay bertumpuk.
15. **Struk 58 mm pasca-refund bersifat aditif** (`computeReceiptRefundSummary`): data transaksi awal tetap utuh untuk keperluan audit, lalu ditambah ringkasan status refund, qty item direfund, potongan nominal Refund, dan Total Bersih.
16. **Validasi URL search params (`validateSearch`) berbasis Zod v4** diterapkan di seluruh 6 rute halaman dengan penghapusan parameter default, `replace: true` untuk pembaruan filter/pencarian, serta whitelist `sanitizeInternalRedirect` pada `/login`.
13. **StyleX modular per kontrol (`src/styles/controls/*`)** memisahkan definisi gaya komponen (`button`, `input`, `select`, `calendar`, `modal`, `table`, dsb.) dan utilitas layout/spacing/surface agar mudah dirawat sambil tetap diekspor lewat satu objek `u` di `src/styles/utilities.ts`.
14. **Scroll lock terpusat berbasis stack (`src/lib/scroll-lock.ts`)** memastikan `PinLockScreen`, menu melayang `AppShell` (mobile & desktop), `Modal`, serta popover `Select` dan `Calendar` mengunci scroll halaman belakang secara konsisten tanpa konflik saat overlay bertumpuk.
15. **Struk 58 mm pasca-refund bersifat aditif** (`computeReceiptRefundSummary`): data transaksi awal tetap utuh untuk keperluan audit, lalu ditambah ringkasan status refund, qty item direfund, potongan nominal Refund, dan Total Bersih.
16. **DataTable memakai TanStack Table v9** (`useTable` + satu `dataTableFeatures` bersama di `src/components/ui/DataTable.tsx`, hanya fitur sorting + pagination yang didaftarkan). Kolom dibuat lewat `columnHelperFor<TData>()` dan disimpan di file `*.columns.tsx` pada fitur masing-masing (`products`, `transactions`, `reports`, riwayat stok); kolom data memakai `accessor`, kolom aksi memakai `display`, `align`/`className`/`maxWidth` di `meta`. Sorting memakai accessor sebagai nilai pembanding (klik header: naik, turun, urutan awal; kolom tak terurut diberi `enableSorting: false`). Pagination opt-in lewat props `pageSize` (Produk dan Transaksi 25; modal Riwayat Stok dan Laporan tanpa pagination). Isi cell: teks biasa satu baris terpotong tiga titik bila kepanjangan (dengan `title` untuk teks penuh), badge selalu sebaris dan tidak terpisah ke bawah.
17. **Validasi URL search params (`validateSearch`) berbasis Zod v4** diterapkan di seluruh 6 rute halaman dengan penghapusan parameter default, `replace: true` untuk pembaruan filter/pencarian, serta whitelist `sanitizeInternalRedirect` pada `/login`.

## 19. Di Luar MVP

Jangan bangun pada versi pertama:

- Banyak cabang dan perpindahan stok antar-cabang.
- Loyalitas, poin, dan member di luar aturan beta `loyalty` di atas (mis. tingkatan member, kedaluwarsa poin).
- Integrasi penyedia pembayaran QRIS/kartu.
- Pembelian supplier dan utang-piutang supplier di luar aturan beta `supplier_purchases` di atas (mis. retur pembelian, jatuh tempo/pengingat utang, piutang supplier).
- Akuntansi di luar aturan beta `full_accounting` di atas (mis. akun kustom, FIFO/rata-rata, jurnal pajak terpisah, tutup buku/periode terkunci, atau laporan arus kas).
- Toko online atau aplikasi pelanggan.
- Prediksi stok dan laporan lanjutan di luar aturan beta `advanced_reports` di atas (mis. peramalan musiman, ekspor laporan lanjutan, atau margin historis per batch pembelian).
- Shift kasir di luar aturan beta `cashier_shift` di atas (mis. kas masuk/keluar manual di tengah shift, serah terima kas antar-shift, atau mewajibkan shift sebelum transaksi).

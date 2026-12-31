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
| Routing | TanStack Router (file-based, `src/routes/`) + `validateSearch` (Zod v4) | Bawaan ekosistem TanStack Start; seluruh rute utama dan fitur memvalidasi search params URL (filter/tanggal/tab), menghapus parameter bawaan, dan memakai `replace: true` |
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

Seluruh rute halaman utama dan fitur memasang `validateSearch` memakai skema **Zod v4** terpusat di `src/lib/route-search.ts`:

| Rute | Validator | Parameter Valid (semua opsional; nilai default dihapus) |
|---|---|---|
| `/kasir` (`/_app/kasir`) | `validateKasirSearch` | `category` (selain `'all'`) |
| `/produk` (`/_app/produk`) | `validateProdukSearch` | `category` (selain `'all'`), `stock` (`'low' \| 'out'`) |
| `/riwayat` (`/_app/riwayat`) | `validateRiwayatSearch` | `scope` (`'all'`), `date` (`YYYY-MM-DD` valid, dihapus saat `scope === 'all'`), `payment`, `status` |
| `/laporan` (`/_app/laporan`) | `validateLaporanSearch` | `date`, `startDate`, `endDate` (`YYYY-MM-DD` valid), `tab` (`'lanjutan' \| 'pengeluaran'`, plus nilai lama `'utang' \| 'akuntansi'` untuk redirect), `section` |
| `/utang` (`/_app/utang`) | `validateUtangSearch` | — (parameter `?q=` lama dibuang) |
| `/member` (`/_app/member`) | `validateMemberSearch` | — (parameter `?q=` lama dibuang) |
| `/supplier` (`/_app/supplier`) | `validateSupplierSearch` | `section` (`'purchases' \| 'debt'`) |
| `/akuntansi` (`/_app/akuntansi`) | `validateAkuntansiSearch` | `date` (`YYYY-MM-DD` valid), `section` (`'buku-besar' \| 'neraca-saldo' \| 'laba-rugi' \| 'neraca' \| 'analisa' \| 'tutup-buku'`) |
| `/pengaturan` (`/_app/pengaturan`) | `validatePengaturanSearch` | `tab` (`'users' \| 'backup' \| 'audit' \| 'features'`, plus nilai lama `'members' \| 'supplier'` untuk redirect; default `'store'` dihapus) |
| `/login` | `validateLoginSearch` | `tab` (`'local'`; default `'online'` dihapus), `redirect` (disanitasi via `sanitizeInternalRedirect`) |

Aturan teknis `validateSearch`:
- Semua tipe hasil validasi (`KasirSearch`, `ProdukSearch`, dll.) memiliki seluruh properti opsional agar `<Link to="/kasir">` dan `redirect({ to: '/kasir' })` tidak dipaksa mengisi `search`.
- Di Zod v4, setiap field memakai `z.unknown().optional().transform(...)` sehingga nilai tidak valid atau kosong otomatis jatuh kembali ke `undefined` tanpa melempar error halaman.
- Teks pencarian (`q`) sengaja **tidak** disimpan di URL dan menjadi state lokal halaman (`/kasir`, `/produk`, `/riwayat`, `/utang`, `/member`, `/supplier`), karena navigasi router per ketikan/Backspace menyebabkan crash `SearchInput` di Chrome Android; parameter `?q=` pada tautan lama otomatis dibuang oleh skema.
- Halaman membaca state dari `useSearch({ from: '<routeId>' })` dan memperbarui URL melalui `useNavigate({ from: '<publicFullPath>' })` dengan `replace: true` agar tombol Back browser tidak dipenuhi riwayat filter.
- `sanitizeInternalRedirect` hanya mengizinkan jalur internal aplikasi (`/kasir`, `/produk`, `/riwayat`, `/laporan`, `/utang`, `/akuntansi`, `/member`, `/supplier`, `/pengaturan` beserta query opsional) dan memblokir protokol eksternal, `//`, backslash, serta loop ke `/login`. `WorkspaceShell` meneruskan lokasi aktif saat mengalihkan pengguna belum login ke `/login`.

## 5. Model Data Lokal (IndexedDB)

Semua ID adalah UUID yang dibuat di perangkat. Semua waktu disimpan sebagai ISO 8601 UTC dan ditampilkan dalam zona waktu perangkat. Semua uang disimpan sebagai **bilangan bulat Rupiah**; jangan memakai bilangan desimal untuk uang.

### 5.1 `categories`

- `id`, `name`, `is_active`, `version`, `created_at`, `updated_at`, `deleted_at`

### 5.2 `products`

- `id`, `sku` (unik), `barcode` (unik bila terisi), `name`, `category_id`
- `price` (Rupiah bulat, tidak boleh negatif)
- `base_unit` (satuan dasar `pcs`/`kg`/`butir`/`liter`, bawaan `pcs`, dengan label wadah kemasan otomatis `Pack`/`Karung`/`Rak`/`Jerigen`; migrasi `0018`, Dexie v14). Jumlah desimal hingga 3 angka di belakang koma didukung untuk `kg` dan `liter` (migrasi `0022`), sedangkan `pcs` dan `butir` tetap bilangan bulat.
- `pack_size` (bilangan bulat aman > 1 bila produk punya kemasan; migrasi `0015`), `pack_price` (harga per kemasan opsional/khusus atau otomatis `price * pack_size`; migrasi `0017`), `discount_percent` (0–100 khusus penjualan kemasan, tidak digabung grosir; migrasi `0016`)
- `sale_mode` (`'both'` bawaan `Unit & Satuan`, `'unit_only'` `Satuan saja`, `'pack_only'` `<Kemasan> saja`; diatur dari popover aksi cepat produk `Penjualan Unit / Satuan`; migrasi `0027`, Dexie v20)
- `wholesale_price` (harga grosir per kemasan; migrasi `0007`) & `wholesale_min_qty` (jumlah kemasan minimum agar harga grosir otomatis aktif; migrasi `0019`), `last_purchase_cost` (harga beli terakhir per satuan dasar dari pembelian supplier), `expiry_date` (tanggal kedaluwarsa opsional; migrasi `0026`)
- `stock_on_hand` (hasil akhir untuk tampilan cepat; mendukung desimal 3 angka untuk `kg`/`liter`)
- `low_stock_threshold` (bawaan 5)
- `is_active`, `version`, `created_at`, `updated_at`, `deleted_at`

`stock_on_hand` adalah ringkasan. Riwayat resmi perubahan stok tetap berada di `stock_movements`.

### 5.3 `stock_movements`

- `id`, `product_id`, `delta` (positif/negatif; mendukung desimal untuk `kg`/`liter`), `balance_after`
- `reason`: `initial`, `sale`, `refund`, `adjustment`, `override_sale`, `purchase`, `supplier_return`, `opname`
- `transaction_id` / `purchase_id` (bila terkait), `actor_id`, `note`, `created_at`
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
- `base_unit_snapshot`, `sale_unit` (`'unit' | 'pack'`), `pack_size_snapshot`, `pack_price_snapshot`
- `price_type` (`'retail' | 'wholesale'`), `bundle_id` (opsional bila item berasal dari paket bundle)
- `quantity`, `discount_amount`, `line_total`

Nama, SKU, satuan, kemasan, dan harga disalin saat penjualan agar perubahan produk di kemudian hari tidak mengubah riwayat maupun struk lama.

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

### 5.8 Tabel pendukung (skema Dexie saat ini: v20)

- `settings`: nama toko, pajak aktif/persen, ukuran struk (selalu dinormalisasi ke standar `58` mm), tanggal kunci tutup buku akuntansi (`accounting_locked_through`, migrasi `0020`), saklar fitur masa depan (`feature_flags`, kosong berarti semua mati), dan pengaturan Admin lain. Registri fitur di `src/lib/feature-flags.ts`; fitur `planned` belum punya kode dan tidak boleh menyala, perubahan saklar hanya Admin dan tercatat di audit log. Kolom server `stores.feature_flags` jsonb (migrasi `0005`).
- Registri fitur masa depan (`src/lib/feature-flags.ts`) memuat **18 fitur `stable`** (semuanya mati secara bawaan, offline-first) dan **3 fitur `planned`** (`qris_connected`, `multi_branch`, `online_store`). `normalizeFeatureFlags` membuang kunci tak dikenal (termasuk `receipt_80mm` yang telah dihapus) dan memaksa fitur `planned` tetap mati di klien maupun server.
- **Katalog, harga & penjualan (`stable`):** barcode kamera (`camera_barcode`, offline dengan bingkai bidik/flash/mode beruntun/input manual), label harga produk (`price_labels`, cetak label dengan satuan dasar, harga kemasan untuk `pack_only`, dan info kemasan untuk `both`), harga grosir (`wholesale_price`: otomatis per kemasan saat jumlah kemasan mencapai `wholesale_min_qty` dan `wholesale_price` > harga beli kemasan, tidak digabung diskon kemasan, dikelola dari popover `Atur Harga Grosir`, disembunyikan saat `sale_mode === 'unit_only'`, snapshot `price_type`; migrasi `0007` & `0019`), promo bundle (`bundle_promo`: `bundles` lokal+server, komponen jsonb, diskon paket dialokasikan proporsional dan diverifikasi server; item bundle dikecualikan dari validasi `sale_mode`; migrasi `0008`), pembayaran campuran (`split_payment`: `transaction_payments` lokal+server untuk kombinasi tunai/transfer/QRIS manual; migrasi `0025`), serta pembulatan tunai & catatan pesanan (`cash_rounding_notes`: pembulatan kelipatan Rp100 khusus pembayaran tunai tunggal + kolom catatan pesanan pada transaksi; migrasi `0026`).
- **Member & poin loyalitas (`loyalty`, `stable`):** `members` (nama, telepon opsional, saldo `points`, CRUD khusus Admin di `/member`) dan `point_ledger` append-only (saldo = jumlah delta; migrasi `0009`). Aturan di `src/lib/loyalty.ts`: 1 poin per Rp10.000 total bersih, tukar 1 poin = potongan Rp100 maksimal total sebelum potongan poin dan saldo member. Snapshot poin pada transaksi diverifikasi server terhadap saldo member, masuk atomik lewat RPC `save_transaction_atomic`/`save_refund_atomic`, penyesuaian manual Admin lewat outbox `point_ledger`, dan ikut cadangan JSON. Refund menyesuaikan poin proporsional terhadap nominal refund tanpa mengubah transaksi asli (tetap berjalan walau saklar dimatikan).
- **Utang pelanggan (`customer_credit`, `stable`):** `credit_customers`, `customer_credits` (termasuk `due_date` opsional, migrasi `0023`), dan `credit_payments` append-only (migrasi `0010`). Aturan di `src/lib/customer-credit.ts`: transaksi hanya boleh dibayar sebagian dalam mode utang resmi (uang diterima + sisa = `grand_total`, kembalian 0), cicilan melebihi sisa ditolak, utang manual/koreksi/hapus khusus Admin tercatat audit. Masuk atomik bersama transaksi/refund dan cicilan lewat RPC `apply_credit_payment`. Halaman terpisah `/utang` (tautan lama `/laporan?tab=utang` di-redirect).
- **Pembelian & retur supplier (`supplier_purchases` & `supplier_returns`, `stable`):** khusus Admin di halaman `/supplier` (tautan lama `/pengaturan?tab=supplier` di-redirect). Tabel `suppliers`, `supplier_purchases` (termasuk `due_date` opsional, migrasi `0023`), `supplier_purchase_items`, `supplier_payments` append-only (migrasi `0011`), serta `supplier_returns` dan `supplier_return_items` (migrasi `0026`). Pembelian menambah stok lewat movement `purchase` dan memperbarui `products.last_purchase_cost` (RPC `save_supplier_purchase_atomic`, cicilan lewat `apply_supplier_payment`); pembelian tercatat tidak dapat diubah/dihapus. Retur supplier mengurangi stok lewat movement `supplier_return` dan otomatis memotong sisa utang supplier.
- **Shift kasir & mutasi laci (`cashier_shift` & `cash_drawer_movements`, `stable`):** `cashier_shifts` (migrasi `0012`, satu shift terbuka per kasir lewat indeks unik parsial Postgres) dan `cash_drawer_movements` (migrasi `0025`, pencatatan kas masuk/keluar laci selama shift). Kas seharusnya memperhitungkan modal awal + tunai masuk bersih + kas masuk laci − kas keluar laci − refund tunai. Transaksi tanpa shift terbuka tetap diizinkan agar kasir tidak terblokir.
- **Stok opname, CSV & kedaluwarsa (`stock_opname`, `product_csv_import_export`, `expiry_tracking`, `stable`):** `stock_opname_sessions` dan `stock_opname_items` (migrasi `0025`) menyimpan draf hitung fisik offline hingga Admin menerapkan penyesuaian stok tercatat (`reason = 'opname'`). Impor/ekspor CSV produk (khusus Admin) mendukung `sale_mode`, `discount_percent`, `pack_size` bilangan bulat > 1, dan validasi grosir. Pelacakan kedaluwarsa (`products.expiry_date`, migrasi `0026`) menampilkan peringatan 30 hari sebelum kedaluwarsa di Produk dan Kasir tanpa memblokir penjualan.
- **Laporan rentang tanggal, pengeluaran & laporan lanjutan (`flexible_reports_expenses` & `advanced_reports`, `stable`):** `daily_expenses` (migrasi `0025`) mencatat pengeluaran operasional harian dan ditampilkan pada tab Laporan > Pengeluaran bersama filter rentang tanggal bebas (`startDate`–`endDate`) dan laba bersih sederhana. Laporan lanjutan (`src/lib/advanced-reports.ts`, tab `?tab=lanjutan`) murni membaca data lokal (produk terlaris, perkiraan margin memakai `last_purchase_cost`, penjualan per jam/kasir, prediksi stok habis ≤ 7 hari).
- **Akuntansi lengkap (`full_accounting`, `stable`):** halaman `/akuntansi` (tautan lama `/laporan?tab=akuntansi` di-redirect) mencakup jurnal umum, buku besar, neraca saldo, laba rugi, neraca sederhana, analisa, dan tutup buku (`accounting_locked_through`, migrasi `0020`). Logika murni di `src/lib/accounting.ts` (bagan akun bawaan 12 akun), jurnal manual Admin append-only di `journal_entries` (migrasi `0013`) dengan pembatalan entri pembalik, serta jurnal otomatis turunan saat dibaca tanpa disimpan ganda.
- `users_cache`: ID, nama, peran, status aktif. **Jangan simpan kata sandi.**
- `session_meta`: pengguna terakhir, waktu login online terakhir, batas sesi offline 7 hari, pemeriksa PIN yang sudah di-hash dengan salt.
- `sync_state`: waktu sinkronisasi terakhir, kursor unduhan server, jumlah antrean, kesalahan terakhir.
- `sync_conflicts`: daftar konflik lokal vs server yang menunggu keputusan Admin.
- `audit_logs`: tindakan sensitif Admin, pelaku, waktu, dan alasan.
- `cart_draft`: keranjang aktif dan keranjang ditahan agar tidak hilang saat browser tertutup (otomatis diselaraskan ulang bila `sale_mode` produk berubah).

### 5.9 Migrasi lokal

- Setiap perubahan skema IndexedDB menaikkan versi Dexie (saat ini `POS_DB_SCHEMA_VERSION = 20`) dan menyediakan migrasi non-destruktif.
- Migrasi tidak boleh menghapus transaksi atau outbox yang belum tersinkron.
- Uji migrasi dari versi sebelumnya sebelum rilis.

## 6. Model Data Online (Supabase Postgres)

Tabel online mencerminkan data lokal, ditambah `store_id` agar siap berkembang, walaupun MVP hanya 1 toko. Seluruh perubahan skema dikelola melalui migrasi **`supabase/migrations/0001` hingga `0027`** dan divalidasi secara lokal memakai PGlite (`tests/db/validate-migrations.mjs`, termasuk ekstensi `pg_trgm` untuk migrasi `0021`):

- `stores`, `profiles` (terhubung ke Supabase Auth, peran `admin`/`cashier`), `login_attempts` (pembatasan percobaan login server, migrasi `0014`)
- `categories`, `products` (termasuk `pack_size`, `discount_percent`, `pack_price`, `base_unit`, `wholesale_min_qty`, `expiry_date`, `sale_mode`, migrasi `0015`–`0019`, `0026`–`0027`), `stock_movements` (mendukung angka desimal untuk `kg`/`liter`, migrasi `0022`)
- `transactions`, `transaction_items`, `transaction_payments`, `refunds`
- `bundles`, `members`, `point_ledger`, `credit_customers`, `customer_credits`, `credit_payments`, `suppliers`, `supplier_purchases`, `supplier_purchase_items`, `supplier_payments`, `supplier_returns`, `supplier_return_items`, `cashier_shifts`, `cash_drawer_movements`, `journal_entries`, `stock_opname_sessions`, `stock_opname_items`, `daily_expenses` (seluruhnya fitur `stable` di balik saklar)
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
3. Server memvalidasi sesi, peran, bentuk data, total uang, kepemilikan toko, serta aturan **`sale_mode` produk** secara seragam untuk Kasir maupun Admin (`unit_only` menolak penjualan kemasan, `pack_only` mewajibkan penjualan kemasan kelipatan `pack_size`, sementara item komponen paket bundle dengan `bundle_id` dikecualikan agar paket tetap sah).
4. Server menulis data dengan kunci anti-duplikat.
5. Server mengembalikan daftar ID yang diterima.
6. Perangkat menandai data dan outbox sebagai `synced`/`done` hanya setelah konfirmasi server.

Kegagalan jaringan tidak menghapus data lokal. Percobaan ulang memakai jeda bertahap dan tombol **Coba Sinkron Lagi**.

### 8.2 Pull (server ke perangkat)

1. Setelah push selesai, perangkat meminta perubahan sejak kursor terakhir.
2. Perubahan produk (dengan normalisasi kompatibilitas perangkat lama untuk `base_unit`, `pack_size`, `pack_price`, `discount_percent`, dan `sale_mode`), kategori, pengaturan, riwayat stok, **transaksi beserta itemnya, dan refund** diterapkan ke IndexedDB, sehingga riwayat dan laporan pulih setelah hapus cache atau ganti perangkat (login online sekali, sinkronisasi awal otomatis). Riwayat diunduh per halaman 500 transaksi/refund (`has_more` + kursor lanjutan) sampai habis.
3. Kursor hanya maju setelah perubahan berhasil disimpan lokal. Transaksi memakai `transactions.updated_at` (migrasi `0004`, trigger menyentuh setiap update) agar perubahan status oleh refund ikut terunduh; refund memakai `refunds.synced_at` (waktu server).
4. Jika produk lokal yang sama juga berubah dan belum tersinkron, bandingkan seluruh kolom penting (termasuk `sale_mode`, `pack_size`, `pack_price`, `discount_percent`, `wholesale_price`, `wholesale_min_qty`, `base_unit`, `expiry_date`, dan `category_id`) dan tampilkan konflik untuk dipilih Admin di `ConflictResolutionModal`. Transaksi/refund lokal yang belum tersinkron tidak ditimpa versi server.
5. Transaksi yang belum pernah tersinkron lalu cache dihapus tidak dapat dipulihkan; modal Status Offline mengingatkan untuk sinkron dulu.

### 8.3 Konflik

- **Transaksi dan refund:** tidak saling menimpa; setiap catatan mempunyai UUID sendiri.
- **Stok:** movement dari semua perangkat dijumlahkan. Jangan menimpa stok hanya dengan angka akhir dari satu perangkat.
- **Produk/kategori/pengaturan:** gunakan `version` dan perbandingan kolom lengkap. Bila versi server dan lokal sama-sama berubah dari versi dasar yang sama, tampilkan perbandingan rinci (nama, SKU, harga, mode jual, isi & harga kemasan, diskon kemasan, harga grosir + minimum kemasan, batas stok, status) di `ConflictResolutionModal` dan minta Admin memilih. Jangan menimpa diam-diam.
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

- Admin dapat mengunduh cadangan JSON berisi skema versi, produk (termasuk `base_unit`, `pack_size`, `pack_price`, `sale_mode`, `discount_percent`, harga grosir, `last_purchase_cost`, dan `expiry_date`), kategori, stok, transaksi, item (termasuk `sale_unit`, `base_unit_snapshot`, `pack_size_snapshot`, dan `pack_price_snapshot`), refund, movement, pengaturan, data fitur aktif, dan outbox yang belum tersinkron.
- File cadangan berisi data usaha. Tampilkan peringatan agar disimpan di tempat aman.
- Pemulihan memvalidasi versi skema dan isi file sebelum menulis, serta menormalisasi cadangan lama agar aman dipakai ulang.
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
- Aturan satuan dasar, angka desimal (`kg`/`liter`), kemasan (`pack_size` bulat > 1, `pack_price`, `discount_percent`), `sale_mode`, harga grosir otomatis per kemasan, serta impor/ekspor CSV produk.
- Ringkasan struk pasca-refund sebagian maupun penuh (`receipt.logic.ts`).
- Aturan stok cukup/tidak cukup dan override Admin.
- Format Rupiah dan tanggal Indonesia.
- Validasi parameter URL (`validateSearch`) untuk seluruh rute dan sanitasi `redirect` login (`route-search.ts`).
- Penguncian scroll berlapis (`scroll-lock.ts`) serta perilaku komponen reusable (`Calendar`, `Select`, `SearchInput`, `ConfirmProvider`, `TanStack Form`).

### Integrasi lokal & database

- Transaksi tersimpan bersama item, movement stok, dan outbox dalam satu proses.
- Kegagalan di tengah proses membatalkan seluruh transaksi lokal.
- Data tetap ada setelah database lokal ditutup dan dibuka kembali.
- Migrasi skema IndexedDB (hingga Dexie v20) tidak menghapus antrean belum tersinkron.
- Cadangan dan pemulihan JSON mempertahankan kemasan, mode jual, diskon produk, serta snapshot satuan/kemasan item transaksi (termasuk cadangan lama).
- Validasi migrasi Supabase `0001`–`0027` secara lokal memakai PGlite (`pnpm test:db` / `tests/db/validate-migrations.mjs`), termasuk idempotensi ulang dan pemeriksaan RLS.

### Sinkronisasi

- Push berhasil menandai data sebagai tersinkron.
- Push gagal tidak menghapus data lokal.
- Pengiriman ulang transaksi yang sama tidak membuat duplikat di server.
- Validasi `sale_mode` transaksi di server berjalan seragam untuk Kasir dan Admin, dengan pengecualian item komponen paket bundle.
- Konflik produk (termasuk `sale_mode`, kemasan, diskon, grosir) terdeteksi dan tidak menimpa diam-diam.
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
16. **DataTable memakai TanStack Table v9** (`useTable` + satu `dataTableFeatures` bersama di `src/components/ui/DataTable.tsx`, hanya fitur sorting + pagination yang didaftarkan). Kolom dibuat lewat `columnHelperFor<TData>()` dan disimpan di file `*.columns.tsx` pada fitur masing-masing (`products`, `transactions`, `reports`, riwayat stok); kolom data memakai `accessor`, kolom aksi memakai `display`, `align`/`className`/`maxWidth` di `meta`. Sorting memakai accessor sebagai nilai pembanding (klik header: naik, turun, urutan awal; kolom tak terurut diberi `enableSorting: false`). Pagination opt-in lewat props `pageSize` (Produk dan Transaksi 25; modal Riwayat Stok dan Laporan tanpa pagination). Isi cell: teks biasa satu baris terpotong tiga titik bila kepanjangan (dengan `title` untuk teks penuh), badge selalu sebaris dan tidak terpisah ke bawah.
17. **Validasi URL search params (`validateSearch`) berbasis Zod v4** diterapkan di seluruh rute utama dan fitur dengan penghapusan parameter default, `replace: true` untuk pembaruan filter, penyimpanan teks pencarian (`q`) secara lokal demi stabilitas `SearchInput` Chrome Android, serta whitelist `sanitizeInternalRedirect` pada `/login`.
18. **Mode jual & kemasan produk (`sale_mode`, `pack_size` bulat > 1, `pack_price`, `discount_percent`, grosir otomatis per kemasan)** dijaga konsisten lintas lapisan: pengaturan cepat melalui popover produk, penyesuaian otomatis keranjang aktif/ditahan saat mode jual berubah, penyelarasan CSV/label harga/cadangan JSON, deteksi konflik lengkap, dan validasi server yang seragam untuk Kasir maupun Admin dengan pengecualian item komponen paket bundle.

## 19. Di Luar MVP

Belum tersedia atau berada di luar cakupan saat ini:

- Banyak cabang dan perpindahan stok antar-cabang (`multi_branch`, `planned`).
- Integrasi penyedia pembayaran QRIS/kartu terhubung otomatis (`qris_connected`, `planned`).
- Toko online atau aplikasi pelanggan (`online_store`, `planned`).
- Loyalitas di luar aturan `loyalty` saat ini (mis. tingkatan member atau kedaluwarsa poin).
- Pembelian supplier di luar aturan `supplier_purchases`/`supplier_returns` saat ini (mis. pengingat otomatis lintas kanal atau piutang supplier non-retur).
- Akuntansi di luar aturan `full_accounting` saat ini (mis. akun kustom, metode FIFO/rata-rata, jurnal pajak terpisah, atau laporan arus kas).
- Laporan lanjutan di luar aturan `advanced_reports` saat ini (mis. peramalan musiman atau margin historis per batch pembelian).
- Shift kasir di luar aturan `cashier_shift`/`cash_drawer_movements` saat ini (mis. serah terima kas antar-shift atau mewajibkan shift sebelum transaksi).

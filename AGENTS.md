# AGENTS.md — POS Kasir Offline

Instruksi ini berlaku untuk semua AI coding agent dan pengembang yang bekerja di repositori ini.

## 1. Baca Dulu Sebelum Bekerja

Sebelum menulis atau mengubah kode, baca:

1. `PRD.md` — kebutuhan produk dan keputusan awal MVP yang terkunci.
2. `ARCHITECTURE.md` — arsitektur teknis, model data, offline, dan sinkronisasi.
3. File ini (`AGENTS.md`) — aturan kerja.

Urutan kebenaran bila ada konflik:

1. Instruksi terbaru Project Owner.
2. `PRD.md`.
3. `ARCHITECTURE.md`.
4. `AGENTS.md`.
5. Kebiasaan umum framework.

Jika menemukan konflik, berhenti pada bagian yang konflik, jelaskan dengan bahasa sederhana, dan minta keputusan Project Owner. Jangan memilih diam-diam.

## 2. Ringkasan Proyek

POS Kasir Offline adalah aplikasi kasir PWA offline-first untuk toko retail kecil, termasuk sembako.

- Framework: TanStack Start (`@tanstack/react-start`), TanStack Router (dengan `validateSearch` Zod v4 di seluruh rute), Vite, TypeScript strict.
- API Server: Hono (`hono`) untuk rute `/api/*` di dalam TanStack Start (berbasis Web Fetch, menggantikan Express, siap Cloudflare Workers).
- UI: StyleX (`@stylexjs/stylex` + `@stylexjs/unplugin`, versi dipin persis) modular per domain/kontrol, dengan komponen React reusable. Token di `src/styles/tokens.stylex.ts`, modul kontrol di `src/styles/controls/*`, aggregator utilitas `u` di `src/styles/utilities.ts`, CSS global minimal di `src/styles.css`.
- Form & Validasi: TanStack Form (`@tanstack/react-form`) dengan `validationLogic: revalidateLogic()` dan `validators: { onDynamic: schema }` (Zod v4 Standard Schema), dipadukan dengan perilaku validator `data-sx="validator"` / `data-sx="validator-hint"` di `src/styles.css`, serta `src/lib/route-search.ts` untuk `validateSearch`.
- Database lokal: IndexedDB via Dexie.js.
- Database online dan login: Supabase free tier.
- Hosting: Cloudflare Workers free tier.
- Bahasa antarmuka: Bahasa Indonesia.
- Mata uang: Rupiah, disimpan sebagai bilangan bulat.
- MVP: 1 toko, 1 perangkat kasir utama, laptop/tablet melalui browser, tetap dapat digunakan di HP Android.

## 3. Keputusan Terkunci

Keputusan berikut disetujui Project Owner pada 16 Desember 2026. Jangan ubah tanpa persetujuan eksplisit:

- Nama aplikasi: **POS Kasir Offline**.
- Pembayaran: tunai, transfer bank manual, dan QRIS manual. Tidak ada integrasi penyedia pembayaran pada MVP.
- Struk standar 58 mm melalui dialog cetak browser, layar, atau PDF (opsi struk 80 mm tidak digunakan). Printer tidak wajib.
- Barcode scanner opsional: USB/Bluetooth mode keyboard dan kamera bila browser mendukung.
- Pajak bawaan 0%, hanya Admin yang dapat mengaktifkan/mengubah.
- Diskon per item/per transaksi hanya Admin atau PIN Admin (pengecualian hanya diskon kemasan produk, harga grosir otomatis per kemasan, promo bundle, dan potongan poin member yang aturannya ditetapkan Admin dan diverifikasi server).
- Kasir tidak dapat menjual melebihi stok. Override hanya Admin/PIN Admin dengan alasan wajib.
- Batas stok menipis bawaan 5 satuan, dapat diubah per produk oleh Admin.
- Satuan dasar produk dipilih Admin di form produk lewat popover satuan pada input Isi per Kemasan: `pcs` (bawaan), `kg`, `butir`, atau `liter` (dengan label wadah otomatis `Pack`, `Karung`, `Rak`, `Jerigen`). Jumlah desimal hingga 3 angka di belakang koma didukung untuk `kg` dan `liter` (`pcs`/`butir` tetap bilangan bulat). Kemasan (`pack_size` bilangan bulat aman > 1, `pack_price` opsional/otomatis, `discount_percent` 0–100 khusus kemasan dan tidak digabung grosir), **mode jual** (`both` = `Unit & Satuan`, `unit_only` = `Satuan saja`, `pack_only` = `<Kemasan> saja`), serta harga grosir otomatis per kemasan (`wholesale_price` + `wholesale_min_qty`, dikelola dari popover aksi cepat produk) dijaga konsisten lintas Produk, Kasir, Keranjang/Keranjang Ditahan (penyesuaian otomatis saat mode berubah), Label Harga, CSV, Cadangan JSON, dan validasi server (seragam untuk Admin maupun Kasir, dengan pengecualian item komponen paket bundle). Stok/transaksi tercatat dalam satuan dasar dengan snapshot (`base_unit_snapshot`, `sale_unit`, `pack_size_snapshot`, `pack_price_snapshot`) pada item transaksi.
- Sesi offline paling lama 7 hari, dilindungi PIN pengguna.
- Refund hanya Admin, wajib alasan, stok kembali, transaksi asli tidak dihapus, dan struk 58 mm menampilkan nilai awal plus status refund, qty direfund, nominal potongan Refund, dan Total Bersih.
- Konflik produk (termasuk mode jual, isi/harga kemasan, diskon kemasan, dan harga grosir) ditampilkan rinci untuk dipilih Admin; perubahan stok dijumlahkan dari riwayat movement.
- Ekspor laporan CSV dan PDF.
- UI memakai StyleX sebagai satu-satunya sistem gaya (migrasi dari Tailwind CSS + daisyUI pada 18 Desember 2026 atas arahan Project Owner, tampilan sama). Komponen yang dipakai berulang wajib reusable, termasuk popover `Select` dan `Calendar`.
- Tema resmi adalah `pos` (terang, bawaan) dan `pos-dark` (gelap), didefinisikan sebagai token `light-dark(...)` di `src/styles/tokens.stylex.ts` dengan nilai warna/radius yang sama persis seperti tema lama. Dark mode wajib didukung dengan pilihan Sistem/Terang/Gelap.
- Modal umum responsif: di HP muncul dari bawah, di PC/layar `sm` ke atas muncul di tengah. Khusus dialog konfirmasi menggunakan `ConfirmProvider` dan hook `useConfirm` (mengembalikan `Promise<boolean>`) yang selalu muncul di tengah layar di semua ukuran layar, dan otomatis batal (`false`) bila backdrop diklik atau `Esc` ditekan.
- Scroll halaman belakang wajib terkunci saat layar kasir terkunci (PIN), menu melayang (mobile maupun desktop), modal, serta popover `Select`/`Calendar` terbuka (`src/lib/scroll-lock.ts`).
- Parameter URL (`validateSearch`) aktif di seluruh rute utama dan fitur (`Kasir`, `Produk`, `Riwayat`, `Laporan`, `Pengaturan`, `Login`, `Utang`, `Member`, `Supplier`, `Akuntansi`) khusus untuk filter/tanggal/status/tab (bukan teks pencarian `q`), menghapus parameter bawaan agar URL bersih, dan memakai `replace: true` agar riwayat tombol Back tetap rapi.
- Hosting Cloudflare Workers free tier dan Supabase free tier.
- Tidak ada layanan berbayar pada MVP.

## 4. Aturan Paling Penting: Offline-First

- Kasir harus tetap dapat mencari produk, membuat keranjang, menghitung total, menerima pembayaran, menyimpan transaksi, mengurangi stok, dan menampilkan struk **tanpa internet**.
- Simpan transaksi ke IndexedDB terlebih dahulu. Jangan menunggu server.
- Halaman kasir tidak boleh bergantung pada server function, API online, atau route loader server untuk data transaksi.
- TanStack Query (`@tanstack/react-query` + `@tanstack/react-router-ssr-query`) adalah jembatan query/mutasi **online** saja: status server, probe sesi online, dan mutasi sinkronisasi, dengan `queryOptions`/query key terpusat (`src/lib/router-context.ts`, `*.queries.ts` per fitur). Jangan jadikan cache query sebagai database transaksi; data kasir/produk/stok/transaksi tetap dibaca dari Dexie (`useLiveQuery`).
- `QueryClient` wajib dibuat per router/per request SSR di `getRouter()`, tidak pernah singleton modul. Route data lokal tidak diberi loader server.
- Form membaca state reaktif dengan `useSelector` dari `@tanstack/react-form`; `useStore` sudah deprecated dan dilarang.
- Service worker menyimpan app shell dan aset, bukan data transaksi dan bukan respons login/sinkronisasi.
- Jika penyimpanan lokal gagal, jangan tampilkan transaksi sebagai berhasil.

Setiap perubahan yang menyentuh kasir, produk, stok, atau sinkronisasi wajib diuji dalam mode offline.

## 5. Cara Bekerja Bertahap

Kerjakan sesuai tahap di PRD. Jangan melompat tahap. Fitur masa depan hanya dikerjakan atas arahan eksplisit Project Owner dan wajib di balik saklar fitur (lihat aturan di bawah).

1. Fondasi lokal: produk, kategori, stok, IndexedDB.
2. Kasir offline: keranjang, pembayaran, transaksi lokal, stok, struk.
3. PWA: pasang aplikasi, buka ulang, transaksi offline.
4. Riwayat dan laporan lokal.
5. Login, PIN, dan peran Admin/Kasir.
6. Sinkronisasi online dan anti-duplikat.
7. Cadangan, pemulihan, dan pengujian menyeluruh.

Untuk setiap tahap:

- Jelaskan rencana singkat sebelum mulai bila pekerjaannya besar.
- Buat perubahan sekecil mungkin yang menyelesaikan tahap tersebut.
- Jalankan pengujian yang relevan.
- Laporkan hasil, cara menguji, dan hal yang belum dikerjakan.
- Berhenti dan tunggu persetujuan Project Owner sebelum lanjut tahap berikutnya, kecuali Project Owner sudah memerintahkan lanjut.

Fitur masa depan (registri resmi `src/lib/feature-flags.ts`, tab Pengaturan > Fitur) hanya dikerjakan atas arahan eksplisit Project Owner, per gelombang/fitur, dengan aturan:

- Fitur baru wajib terdaftar di registri sebelum kodenya dibuat; status `planned` berarti belum ada kode dan saklarnya tidak boleh menyala, `beta` berarti ada kode dan konfirmasi saat Admin mengaktifkan, `stable` berarti siap dipakai umum.
- Semua fitur masa depan mati secara bawaan. Selama mati: UI fitur tidak dirender, logika transaksinya tidak jalan, dan perilaku MVP tidak berubah; tes lama tetap hijau tanpa mengubah ekspektasi.
- Hanya Admin yang mengubah saklar; perubahan tercatat di audit log dan ikut sinkronisasi pengaturan toko. Menonaktifkan fitur tidak menghapus data fitur dan tidak mengubah riwayat.
- Fitur yang menyentuh uang/stok tetap tunduk keputusan terkunci: diskon bebas/refund/override hanya Admin/PIN Admin (pengecualian hanya diskon kemasan produk resmi, harga grosir otomatis per kemasan resmi, diskon paket bundle resmi, potongan poin member resmi, dan pembayaran sebagian utang pelanggan resmi yang diverifikasi server terhadap aturan/definisi/saldo/catatan utang Admin), transaksi selesai tidak diedit, uang integer Rupiah. Validasi `sale_mode` transaksi di server berjalan seragam untuk Kasir maupun Admin dengan pengecualian item komponen paket bundle (`bundle_id`).
- Fitur yang butuh internet wajib menandai `requiresOnline` dan gagal dengan pesan jelas saat offline. Kredensial integrasi (mis. QRIS terhubung) tidak pernah disimpan di Pengaturan aplikasi.
- **18 fitur berstatus `stable`** di `src/lib/feature-flags.ts` (semuanya mati secara bawaan, bekerja offline, Dexie v20, migrasi Supabase `0001`–`0027`; opsi struk 80 mm sudah dihapus):
  - Katalog & Penjualan: barcode kamera (`camera_barcode`), label harga produk (`price_labels`), harga grosir otomatis per kemasan (`wholesale_price`, dikelola via popover produk dan tidak digabung diskon kemasan), promo bundle (`bundle_promo`), pembayaran campuran/split (`split_payment`), pembulatan tunai kelipatan Rp100 & catatan pesanan (`cash_rounding_notes`).
  - Pelanggan & Utang: member & poin loyalitas (`loyalty`, `/member`, 1 poin per Rp10.000, tukar 1 poin = Rp100), utang pelanggan (`customer_credit`, `/utang`, termasuk jatuh tempo opsional).
  - Stok, Supplier & Shift: impor & ekspor CSV produk (`product_csv_import_export`, mendukung `sale_mode`, `discount_percent`, `pack_size` bulat > 1, dan validasi grosir), stok opname (`stock_opname`), pelacakan kedaluwarsa (`expiry_tracking`, peringatan 30 hari tanpa blokir), pembelian supplier (`supplier_purchases`, `/supplier`, termasuk jatuh tempo opsional), retur barang ke supplier (`supplier_returns`, movement `supplier_return` + potong utang otomatis), shift kasir (`cashier_shift`), dan kas masuk & keluar laci (`cash_drawer_movements`).
  - Laporan & Akuntansi: laporan rentang tanggal & pengeluaran operasional (`flexible_reports_expenses`), laporan lanjutan & prediksi stok (`advanced_reports`, murni baca data lokal), serta akuntansi lengkap (`full_accounting`, `/akuntansi`, bagan 12 akun bawaan, jurnal manual append-only + pembalik, jurnal otomatis turunan, analisa, dan tutup buku `accounting_locked_through`).
- **3 fitur masih `planned`** (saklar nonaktif "Belum tersedia"): QRIS terhubung penyedia (`qris_connected`), banyak cabang (`multi_branch`), dan toko online/aplikasi pelanggan (`online_store`).

## 6. Perintah Proyek

Gunakan `pnpm`. Sediakan dan jaga perintah berikut di `package.json`:

```bash
pnpm install
pnpm dev
pnpm build
pnpm typecheck
pnpm lint
pnpm test
pnpm test:db
pnpm test:e2e
pnpm preview:cf
pnpm deploy
```

- Jangan mengganti package manager tanpa persetujuan Project Owner.
- Jangan mengedit `src/routeTree.gen.ts` secara manual; file itu dihasilkan otomatis.
- Jika perintah di atas belum ada pada tahap awal, buat perintahnya bersama fondasi proyek.
- Sebelum menyatakan selesai, jalankan minimal `pnpm typecheck`, `pnpm lint`, dan `pnpm test`. Jalankan `pnpm build` dan `pnpm test:e2e` bila perubahan menyentuh routing, PWA, kasir, atau sinkronisasi.
- Jika pengujian gagal, laporkan kegagalannya apa adanya. Jangan menyembunyikan atau menghapus pengujian agar terlihat lulus.

## 7. Aturan Kode

- TypeScript strict. Hindari `any`; bila terpaksa, jelaskan alasannya di komentar singkat.
- Pisahkan kode sesuai `ARCHITECTURE.md`: `features/`, `lib/db/`, `lib/`, `server/`, dan `components/`.
- Komponen UI tidak boleh menulis IndexedDB secara langsung. Gunakan repository/service di `lib/db/` atau `features/`.
- Logika uang, keranjang, stok, dan sinkronisasi harus berupa fungsi yang dapat diuji tanpa UI.
- Uang selalu bilangan bulat Rupiah. Jangan memakai float untuk harga, total, diskon, pajak, pembayaran, atau kembalian.
- Semua ID memakai UUID dari perangkat. Nomor struk manusia dibuat terpisah dan unik per perangkat.
- Semua waktu disimpan UTC dalam format ISO 8601 dan ditampilkan sesuai zona waktu perangkat.
- Validasi form klien wajib memakai `@tanstack/react-form` (`validationLogic: revalidateLogic()`, `validators: { onDynamic: schema }`) dengan skema Zod yang jelas dan tetap ulangi validasi penting di server.
- Validasi parameter URL (`validateSearch`) dipusatkan di `src/lib/route-search.ts` memakai Zod v4 (`z.unknown().optional().transform(...)` + interface semua-opsional eksplisit agar `<Link to="/...">` tanpa `search` tetap valid). Di halaman, baca parameter lewat `useSearch({ from: '/_app/<route>' })` (atau `'/login'`) dan perbarui lewat `useNavigate({ from: '/<route>' })` (gunakan *public fullPath*, bukan pathless layout ID `'/_app/...'`) dengan `replace: true` serta menghapus nilai default/kosong. Parameter `redirect` pada `/login` wajib melewati `sanitizeInternalRedirect`. Teks pencarian (`q`) sengaja tidak di URL dan menjadi state lokal halaman Kasir/Produk/Riwayat, karena navigasi router per ketikan/Backspace adalah akar crash `SearchInput` di Chrome Android; URL hanya untuk filter (kategori, stok, tanggal, pembayaran, status, tab).
- Nama variabel, fungsi, dan tabel memakai Bahasa Inggris yang jelas. Teks yang dilihat pengguna memakai Bahasa Indonesia sederhana.
- Hindari jargon pada pesan pengguna. Contoh: gunakan “Menunggu Sinkronisasi”, bukan istilah teknis antrean.
- Jangan menambah library besar bila kebutuhan dapat dipenuhi library yang sudah ada atau fitur bawaan browser.
- Setiap library baru harus gratis untuk penggunaan MVP dan alasannya dijelaskan dalam laporan perubahan.

## 8. Aturan Data dan Sinkronisasi

- Transaksi selesai tidak boleh diedit atau dihapus. Koreksi melalui refund terpisah.
- Item transaksi menyimpan salinan nama, SKU, harga, satuan dasar (`base_unit_snapshot`), satuan jual (`sale_unit`), serta isi & harga kemasan saat dijual (`pack_size_snapshot`, `pack_price_snapshot`).
- Perubahan stok selalu membuat `stock_movements` baru. Jangan hanya mengubah angka stok akhir.
- Transaksi, item, pengurangan stok, movement, dan outbox harus disimpan dalam satu transaksi IndexedDB.
- Outbox dikirim dari yang paling lama dan hanya ditandai selesai setelah server mengonfirmasi.
- Server wajib anti-duplikat berdasarkan UUID transaksi dan movement.
- Server menghitung ulang total dari item, diskon, dan pajak serta menegakkan aturan `sale_mode` untuk Admin maupun Kasir (dengan pengecualian item komponen paket bundle).
- Konflik produk tidak boleh ditimpa diam-diam; periksa perubahan kolom lengkap (termasuk mode jual, kemasan, diskon, grosir) dan tampilkan untuk dipilih Admin.
- Penghapusan produk memakai soft delete (`deleted_at`) agar riwayat tetap utuh.
- Perubahan skema IndexedDB wajib menaikkan versi Dexie (saat ini v20) dan menyediakan migrasi yang tidak menghapus transaksi/outbox belum tersinkron.
- Perubahan skema Supabase wajib melalui file migrasi di `supabase/migrations/` (saat ini `0001`–`0027`), termasuk RLS dan kebijakan aksesnya, serta ikut divalidasi di `tests/db/validate-migrations.mjs` (`pnpm test:db`).

## 9. Keamanan

- Jangan commit `.env`, token, kata sandi, kunci Supabase `service_role`, atau rahasia lain.
- Rahasia server hanya melalui environment variable server dan hanya dibaca kode di `src/server/`.
- Jangan mengirim kunci rahasia ke browser, IndexedDB, log, file cadangan, atau pesan kesalahan.
- RLS Supabase aktif di semua tabel. Pengguna hanya mengakses `store_id` miliknya.
- Pemeriksaan peran Admin/Kasir dilakukan di server untuk tindakan online. Menyembunyikan tombol di UI tidak cukup.
- PIN tidak disimpan sebagai teks biasa. Simpan pemeriksa PIN yang di-hash dengan salt dan batasi percobaan salah.
- Catat audit log untuk diskon, override stok, refund, perubahan harga/stok manual, pemulihan cadangan, dan penyelesaian konflik.
- Jangan mengaktifkan layanan berbayar, mengubah domain, menghapus data produksi, atau menjalankan migrasi destruktif tanpa persetujuan eksplisit Project Owner.

## 10. UI dan Pengalaman Pengguna

- Layar kasir adalah layar utama setelah login.
- Status Online/Offline, jumlah menunggu sinkronisasi, dan waktu sinkronisasi terakhir selalu terlihat.
- Tombol dan angka harus mudah dibaca/ditekan di laptop, tablet, dan HP Android.
- Alur transaksi harus cepat: cari/pindai produk, atur jumlah, bayar, struk.
- Pesan kesalahan harus menjelaskan apa yang terjadi dan apa yang dapat dilakukan pengguna.
- Pembaruan PWA tidak boleh memaksa reload di tengah transaksi.
- Jangan mengubah keputusan tampilan yang sudah disetujui Project Owner tanpa bertanya.
- Gunakan StyleX untuk layout/responsivitas dan komponen dasar. Letakkan gaya khusus kontrol baru di `src/styles/controls/` lalu gabungkan di `src/styles/utilities.ts`. Jangan menambah library UI lain tanpa persetujuan Project Owner.
- Aturan StyleX yang wajib diingat: (1) CSS global dasar wajib di `@layer base` sebelum layer StyleX `priority1..9`, karena aturan tanpa layer mengalahkan semua utilitas; hanya aturan penimpa (`data-sx`, validator, modal terbuka, cetak) yang tanpa layer. (2) `stylex.props` membuang nilai dasar bila entri kondisional (`sm:`/`hover:`) menimpa properti yang sama — pakai entri `combo_*` di `src/styles/responsive.ts` (diekspor melalui `src/styles/utilities.ts`) untuk pasangan dasar+kondisional. (3) Shorthand `border: 1px solid ...` di StyleX kehilangan lebar/garisnya — selalu tulis `borderWidth`/`borderStyle`/`borderColor` terpisah. (4) Karena StyleX memakai `property-specificity` secara bawaan, utilitas global (`u.*` dan kontrol dasar yang bisa ditimpa) memakai *longhand* 4 sisi (`paddingTop`..`paddingLeft`, `marginTop`..`marginLeft`, `borderTop*`..`borderLeft*`), sedangkan gaya lokal komponen yang berdiri sendiri memakai bentuk ringkas (`padding`/`margin` tunggal, `paddingBlock`/`paddingInline`/`marginInline`, `borderColor`/`borderRadius`), kecuali bila secara eksplisit menimpa utilitas/kontrol ber-*longhand* (tetap pakai *longhand* agar *override* menang).
- Pola UI yang dipakai lebih dari sekali wajib dibuat sebagai komponen reusable di `src/components/ui/`. Jangan menyalin markup tombol, input, select, kalender, modal, tabel, badge, atau toast antar-halaman.
- Komponen minimum: `Button`, `IconButton`, `TextInput`, `NumberInput`, `PasswordInput`, `Select`, `Calendar`, `SearchInput`, `Checkbox`, `Toggle`, `Modal`, `FormModal`, `ConfirmProvider`, `useConfirm`, `Card`, `Badge`, `Alert`, `Toast`, `DataTable`, `EmptyState`, `LoadingState`, `MoneyText`, `StockBadge`, `SyncStatusBadge`, `Tabs`, `ThemeToggle`, `PageHeader`, dan `AppShell`.
- Label form: kolom wajib ditandai bintang merah lewat satu prop `required` pada `TextInput`/`NumberInput`/`PasswordInput`/`Select` (prop itu sekaligus atribut wajib dan `aria-required`; tidak ada prop `requiredMark` terpisah). Kolom opsional tanpa tanda dan labelnya tidak menulis kata "(Opsional)".
- Tabel memakai komponen reusable `DataTable` bermesin TanStack Table v9 (`@tanstack/react-table` dipin persis): satu `dataTableFeatures` + `columnHelperFor<TData>()` dari `src/components/ui/DataTable.tsx` adalah satu-satunya jalan membuat kolom, dan definisi kolom disimpan di file `*.columns.tsx` pada fitur masing-masing, bukan inline di halaman. Sorting memakai accessor kolom (kolom tak terurut: `enableSorting: false`), pagination opt-in lewat props `pageSize`. Isi cell wajib satu baris: teks biasa terpotong tiga titik bila kepanjangan (sertakan `title`), badge sebaris tidak terpisah ke bawah.
- Komponen di `src/components/ui/` hanya menerima props (atau menyediakan UI provider/hook murni seperti `ToastProvider`/`ConfirmProvider`) dan tidak boleh membaca IndexedDB, Supabase, atau status sinkronisasi secara langsung.
- Semua overlay yang dapat menggulir atau menutupi halaman (`PinLockScreen`, menu desktop/mobile `AppShell`, `Modal`, popover `Select`, dan popover `Calendar`) wajib memakai `useScrollLock` dari `src/lib/scroll-lock.ts` — jangan menyetel `document.body.style.overflow` secara manual agar tumpukan overlay tidak saling melepas lock.
- Semua modal wajib memakai komponen reusable `Modal` yang sama, berbasis `<dialog>` dan gaya StyleX (`getModalDialogStyles`/`getModalBoxStyles`). Modal umum/form memakai pola HP dari bawah dan PC di tengah, sedangkan dialog konfirmasi wajib memakai `useConfirm` (`ConfirmProvider`) dengan `placement="center"` (selalu di tengah layar di HP maupun PC), mengembalikan `Promise<boolean>`, dan batal otomatis (`false`) saat klik backdrop atau tombol Esc.
- Modal harus mendukung tombol tutup/Batal, klik backdrop, tombol Esc, dan pengelolaan fokus keyboard, kecuali modal wajib yang disetujui Project Owner.
- Di HP, tombol aksi modal wajib selalu berada di atas keyboard layar dan tetap dapat ditekan saat pengguna mengetik. Jangan biarkan tombol Simpan/Bayar/Batal tertutup keyboard.
- Komponen reusable `Modal` harus memakai isi yang dapat digulir dengan area tombol aksi menempel di bawah, tinggi berbasis `dvh`, viewport meta `interactive-widget=resizes-content`, cadangan `window.visualViewport` untuk browser yang tidak menghormatinya, dan ruang aman `safe-area-inset-bottom`.
- Uji modal berisi input dengan keyboard terbuka di HP sebelum menyatakan selesai.
- Gunakan token tema resmi proyek dari `src/styles/tokens.stylex.ts`: `pos` untuk terang dan `pos-dark` untuk gelap. Jangan mengganti nama tema, warna, radius, atau gaya tombol per halaman tanpa persetujuan Project Owner.
- Dark mode wajib bekerja dengan pilihan Sistem/Terang/Gelap melalui komponen reusable `ThemeToggle`. Pilihan disimpan lokal dan diterapkan sebelum halaman pertama digambar agar tidak berkedip.
- Pilihan manual memakai `data-theme="pos"` atau `data-theme="pos-dark"` pada `<html>`. Pilihan Sistem mengikuti `prefers-color-scheme` perangkat.
- Komponen wajib memakai warna semantik dari token (`base100`, `base200`, `baseContent`, `primary`, `success`, `warning`, `error`, dan seterusnya). Jangan mengunci warna putih/hitam secara langsung di komponen.
- Struk cetak dan PDF selalu terang, walaupun aplikasi sedang dark mode, dan pasca-refund wajib memakai `computeReceiptRefundSummary` (`src/features/pos/receipt.logic.ts`) agar nilai awal, status refund, qty item direfund, nominal Refund, dan Total Bersih tampil konsisten.
- Uji kasir, modal, dan tabel dalam tema terang dan gelap sebelum menyatakan selesai.

## 11. Pengujian Wajib

Tambah atau perbarui pengujian setiap kali mengubah logika berikut:

- Uang, diskon, pajak, total, kembalian, dan perhitungan struk pasca-refund sebagian/penuh.
- Satuan dasar, angka desimal (`kg`/`liter`), kemasan (`pack_size` bulat > 1, `pack_price`, `discount_percent`), `sale_mode`, harga grosir otomatis per kemasan, serta impor/ekspor CSV produk.
- Stok cukup, stok tidak cukup, dan override Admin.
- Penyimpanan transaksi lokal dan pembatalan seluruh proses bila gagal.
- Data tetap ada setelah browser/database lokal dibuka kembali.
- Migrasi IndexedDB (hingga v20) dan validasi migrasi Supabase `0001`–`0027` memakai PGlite (`pnpm test:db`).
- Cadangan dan pemulihan JSON mempertahankan pengaturan kemasan, mode jual, diskon produk, dan snapshot satuan/kemasan item transaksi (termasuk kompatibilitas cadangan lama).
- Sinkronisasi berhasil, gagal, coba lagi, anti-duplikat, dan validasi `sale_mode` server (seragam untuk Admin & Kasir, mengecualikan item bundle).
- Konflik produk (termasuk mode jual, kemasan, diskon, grosir) dan penjumlahan movement stok.
- Hak Kasir vs Admin.
- Laporan harian dan ekspor.
- Validasi parameter URL (`validateSearch`) di seluruh rute, sanitasi redirect login, dan penguncian scroll overlay berlapis (`scroll-lock`).
- Alur end-to-end offline: buka aplikasi tanpa jaringan, transaksi, tutup/buka browser, lalu sinkron saat online.

Pengujian tidak boleh bergantung pada layanan berbayar. Gunakan fake-indexeddb dan lingkungan uji lokal sebisa mungkin.

## 12. Git dan Perubahan File

- Buat commit kecil per tahap atau per perbaikan yang jelas.
- Pesan commit singkat dan menjelaskan hasil, misalnya `feat(pos): simpan transaksi offline ke IndexedDB`.
- Jangan mencampur perubahan fitur, format besar-besaran, dan pembaruan library dalam satu commit.
- Jangan menghapus file atau data pengguna tanpa persetujuan.
- Perbarui `PRD.md` hanya bila Project Owner mengubah keputusan produk.
- Perbarui `ARCHITECTURE.md` bila struktur, model data, sinkronisasi, atau pilihan teknologi berubah.
- Perbarui file ini bila aturan kerja atau perintah proyek berubah.

## 13. Laporan Selesai

Setiap laporan selesai kepada Project Owner memakai Bahasa Indonesia sederhana dan berisi:

1. Apa yang sudah dibuat atau diubah.
2. File utama yang berubah.
3. Pengujian yang dijalankan dan hasilnya.
4. Cara Project Owner menguji, termasuk mode offline bila relevan.
5. Hal yang belum dikerjakan atau risiko yang masih ada.
6. Tahap berikutnya yang diusulkan.

Jangan menyatakan “selesai” bila build atau pengujian penting gagal. Sampaikan kegagalan, penyebab yang diketahui, dan langkah berikutnya.

## 14. Definisi Selesai MVP

MVP hanya selesai bila seluruh kriteria lulus di `PRD.md` terpenuhi, termasuk:

- Aplikasi dapat dibuka dan bertransaksi tanpa internet setelah persiapan pertama.
- Transaksi offline tetap ada setelah browser ditutup dan dibuka kembali.
- Stok, struk, riwayat, dan laporan harian benar.
- Sinkronisasi otomatis aman dari duplikat dan kegagalan tidak menghapus data lokal.
- Hak Admin/Kasir berjalan.
- Cadangan lokal dapat diunduh dan dipulihkan.
- Fitur masa depan hanya di balik saklar Pengaturan > Fitur, mati secara bawaan, dan tidak mengubah perilaku MVP selama mati.

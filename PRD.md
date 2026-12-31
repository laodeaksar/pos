# PRD: POS Offline dengan TanStack Start

> Dokumen ini untuk AI Coding Builder (Cursor, Bolt, Lovable, dan sejenisnya).
> Baca seluruh dokumen sebelum mulai. Jangan menulis fitur di luar MVP pada versi pertama.
> **Status: keputusan awal MVP terkunci** atas persetujuan Project Owner pada 16 Desember 2026. AI Builder harus mengikuti keputusan di bawah. Jika ada kebutuhan yang bertentangan, tanyakan kepada Project Owner sebelum mengubahnya. Buat nilai yang memang berupa pengaturan toko agar mudah diubah Admin, bukan nilai yang terkunci di dalam kode.

## Keputusan Awal untuk MVP (Terkunci)

Keputusan berikut sudah disetujui Project Owner pada 16 Desember 2026 agar MVP sederhana, gratis, dan cepat diuji:

- **Nama aplikasi:** POS Kasir Offline.
- **Jenis usaha:** toko retail kecil, termasuk toko sembako.
- **Target pengguna utama:** pemilik toko dan kasir yang tidak harus paham teknologi.
- **Jumlah toko/cabang:** 1 toko, tanpa cabang pada MVP.
- **Jumlah perangkat kasir:** 1 perangkat utama. Data tetap dirancang agar dapat disinkronkan bila nanti ada perangkat tambahan.
- **Perangkat utama:** laptop atau tablet melalui browser. Tampilan harus tetap dapat digunakan di HP Android.
- **Metode pembayaran:** tunai, transfer bank manual, dan QRIS manual. Pada pembayaran manual, kasir memeriksa bukti pembayaran lalu menandai transaksi sebagai lunas; aplikasi tidak terhubung ke penyedia pembayaran.
- **Printer struk:** struk ukuran standar 58 mm melalui dialog cetak browser, untuk printer yang sudah terdaftar di perangkat (opsi struk 80 mm tidak digunakan). Printer tidak wajib; struk juga dapat ditampilkan di layar atau disimpan sebagai PDF. Jika transaksi sudah direfund sebagian atau penuh, struk tetap menampilkan nilai awal ditambah ringkasan status refund, jumlah item direfund, potongan nominal **Refund**, dan **Total Bersih**.
- **Barcode scanner:** opsional. Dukung scanner USB/Bluetooth yang bekerja seperti keyboard, serta pemindaian memakai kamera perangkat bila browser mengizinkan.
- **Pajak:** nonaktif secara bawaan (0%). Admin dapat mengaktifkan dan mengubah persentasenya di pengaturan.
- **Diskon:** diskon per item dan per transaksi dalam persen atau nominal rupiah. Diskon hanya dapat diberikan Admin atau dengan PIN Admin (pengecualian hanya diskon kemasan produk, harga grosir otomatis per kemasan, promo bundle, dan potongan poin member yang aturannya ditetapkan Admin dan diverifikasi server).
- **Stok tidak cukup:** kasir tidak dapat menjual melebihi stok yang tercatat. Admin dapat memberi pengecualian dengan PIN dan wajib mengisi alasan.
- **Batas stok menipis:** 5 satuan secara bawaan, dapat diubah per produk oleh Admin.
- **Satuan dasar, desimal, kemasan, dan mode jual:** Admin memilih satuan dasar produk di form produk (`pcs` bawaan, `kg`, `butir`, atau `liter`, dengan label wadah kemasan otomatis `pack`/`karung`/`rak`/`jerigen`). Jumlah desimal hingga 3 angka di belakang koma didukung untuk satuan `kg` dan `liter` (sedangkan `pcs` dan `butir` tetap bilangan bulat). Produk dapat memiliki isi per kemasan bilangan bulat lebih dari 1, harga kemasan khusus atau otomatis, diskon persen khusus penjualan kemasan (tidak digabung dengan harga grosir), serta **mode jual** (`Unit & Satuan`, `Satuan saja`, atau `<Kemasan> saja`) yang dapat diatur lewat popover aksi cepat di halaman Produk. Perubahan mode jual menyesuaikan keranjang aktif maupun keranjang ditahan secara otomatis, dan aturan mode jual ditegakkan konsisten di Kasir maupun server untuk Kasir dan Admin (dengan pengecualian item komponen paket bundle).
- **Sesi offline:** pengguna yang sudah login dapat bekerja offline paling lama 7 hari. Setelah itu, aplikasi meminta login ulang saat internet tersedia. Membuka aplikasi kembali dilindungi PIN pengguna.
- **Refund/pembatalan transaksi selesai:** hanya Admin, wajib mengisi alasan, stok item yang dikembalikan bertambah kembali, riwayat transaksi asli tidak dihapus, dan struk menampilkan nilai awal beserta potongan Refund dan Total Bersih secara ringkas (status refund, qty direfund, dan nominal refund).
- **Penyelesaian konflik data:** transaksi tidak saling menimpa karena setiap transaksi mempunyai kode unik. Perubahan stok dijumlahkan dari riwayat perubahan. Jika data produk yang sama diubah dari dua perangkat (termasuk mode jual, isi/harga kemasan, diskon kemasan, dan harga grosir), tampilkan kedua versi secara rinci dan minta Admin memilih.
- **Format ekspor laporan:** CSV (file tabel sederhana yang dapat dibuka di spreadsheet) dan PDF untuk laporan harian.
- **Bahasa dan mata uang:** Bahasa Indonesia dan Rupiah, dengan format angka Indonesia.
- **Hosting:** Cloudflare Workers free tier untuk aplikasi, Supabase free tier untuk database online dan login.
- **Tampilan:** StyleX (`@stylexjs/stylex` + `@stylexjs/unplugin`, versi dipin persis) modular per kontrol/utilitas, dengan komponen reusable termasuk `Select` dan `Calendar` popover. Migrasi dari Tailwind CSS + daisyUI dilakukan 18 Desember 2026 atas arahan Project Owner dengan tampilan yang sama: token warna/radius tema `pos`/`pos-dark` dipertahankan persis di `src/styles/tokens.stylex.ts`. Modal umum di HP muncul dari bawah dan di PC muncul di tengah, sedangkan dialog konfirmasi memakai hook `useConfirm` (`ConfirmProvider`) dan selalu muncul di tengah layar di HP maupun PC. Layar kasir terkunci, menu melayang (mobile dan desktop), modal, serta popover `Select`/`Calendar` mengunci scroll halaman di belakangnya. Tema resmi `pos` (terang) dan `pos-dark` (gelap), dengan dark mode pilihan Sistem/Terang/Gelap.
- **Parameter URL (`validateSearch`):** filter, tanggal, status, dan tab pada seluruh halaman (`Kasir`, `Produk`, `Riwayat`, `Laporan`, `Pengaturan`, `Login`, serta halaman fitur aktif `Utang`, `Member`, `Supplier`, dan `Akuntansi`) divalidasi di URL; parameter bernilai bawaan otomatis dihapus agar URL tetap bersih dan setiap perubahan memakai mode *replace* agar tombol Back browser tetap rapi. Teks pencarian sengaja disimpan sebagai state lokal halaman (bukan di URL) agar kolom pencarian tetap stabil di Chrome Android.

## 1. Ringkasan Produk

Aplikasi ini adalah **POS** (*Point of Sale*, aplikasi kasir untuk mencatat penjualan) yang tetap dapat digunakan saat internet mati.

Masalah yang ingin diselesaikan adalah kasir tidak boleh berhenti melayani pembeli hanya karena koneksi internet terputus. Produk, harga, stok, dan transaksi harus tersimpan terlebih dahulu di perangkat kasir. Ketika internet kembali, data dikirim ke server untuk cadangan dan laporan.

Prinsip utamanya: **offline-first** (mengutamakan penyimpanan lokal). Internet adalah alat sinkronisasi, bukan syarat untuk menyelesaikan transaksi.

## 2. Target Pengguna

- Pengguna utama: pemilik toko retail kecil dan kasirnya.
- Peran yang diusulkan untuk MVP:
  - **Kasir:** membuka aplikasi, memilih produk, menerima pembayaran, dan mencetak atau menampilkan struk.
  - **Pemilik/Admin:** mengelola produk, harga, stok, pengguna, dan melihat laporan.
- Perangkat utama: laptop atau tablet melalui browser; tampilan juga harus dapat digunakan di HP Android.

## 3. User Flow

### 3.1 Persiapan pertama kali (butuh internet)

1. Admin membuka aplikasi dan login.
2. Admin mengisi atau mengimpor data produk, harga, dan stok awal.
3. Aplikasi mengunduh data tersebut ke penyimpanan lokal perangkat.
4. Aplikasi dipasang sebagai **PWA** (*Progressive Web App*, aplikasi web yang bisa dipasang seperti aplikasi di perangkat).
5. Admin melakukan satu transaksi percobaan, lalu menguji aplikasi dalam keadaan offline.

### 3.2 Transaksi saat offline

1. Kasir membuka aplikasi tanpa internet.
2. Kasir mencari produk berdasarkan nama atau kode, atau memilih dari daftar produk.
3. Kasir menambahkan produk ke keranjang dan mengatur jumlahnya.
4. Aplikasi menghitung subtotal, diskon bila diberikan Admin, pajak bila diaktifkan Admin (bawaan 0%), dan total.
5. Kasir memilih metode pembayaran dan memasukkan jumlah uang yang diterima.
6. Aplikasi menghitung kembalian.
7. Kasir menekan tombol **Selesaikan Transaksi**.
8. Transaksi langsung tersimpan di perangkat, stok lokal berkurang, dan struk dapat ditampilkan atau dicetak.
9. Transaksi diberi status **Menunggu Sinkronisasi**.

### 3.3 Sinkronisasi saat internet kembali

1. Aplikasi mendeteksi koneksi internet kembali.
2. Aplikasi mengirim transaksi yang menunggu secara berurutan.
3. Server memeriksa apakah transaksi yang sama sudah pernah diterima, agar tidak tercatat dua kali.
4. Jika berhasil, status transaksi berubah menjadi **Tersinkron**.
5. Jika gagal, transaksi tetap tersimpan lokal, aplikasi menampilkan alasan sederhana, dan kasir dapat menekan **Coba Sinkron Lagi**.
6. Aplikasi mengunduh perubahan produk, harga, dan stok terbaru dari server.

### 3.4 Pengelolaan produk dan stok

1. Admin menambah atau mengubah produk, kategori, harga jual, dan stok.
2. Perubahan tersimpan lokal terlebih dahulu.
3. Saat online, perubahan dikirim ke server.
4. Jika data produk yang sama diubah dari dua perangkat, aplikasi tidak boleh menimpa data secara diam-diam. Tampilkan kedua versi untuk dipilih Admin. Perubahan stok tidak dipilih salah satu, tetapi dijumlahkan dari riwayat perubahan stok.

## 4. Fitur MVP

Fitur berikut wajib ada pada versi rilis pertama:

### Kasir
- Daftar produk dengan pencarian nama dan kode produk.
- Keranjang belanja: tambah, kurangi, ubah jumlah, dan hapus item.
- Perhitungan subtotal, total, uang diterima, dan kembalian.
- Pembayaran tunai.
- Pembayaran transfer bank manual dan QRIS manual, dengan kasir memeriksa bukti pembayaran sebelum menandai transaksi lunas. Tidak ada integrasi penyedia pembayaran pada MVP.
- Struk ukuran 58 mm yang dapat ditampilkan di layar, disimpan sebagai PDF, atau dicetak melalui dialog cetak browser ke printer yang terdaftar di perangkat; setelah refund sebagian atau penuh, struk menampilkan nilai awal beserta status refund, qty item direfund, potongan nominal Refund, dan Total Bersih.
- Pembatalan transaksi yang belum selesai.
- Transaksi tetap dapat diselesaikan tanpa internet.

### Produk dan stok
- **CRUD produk** (CRUD = tambah, lihat, ubah, dan hapus data).
- Kategori produk.
- Harga jual dan stok saat ini.
- Peringatan stok menipis dengan batas yang dapat diatur Admin.
- Stok berkurang otomatis setelah transaksi selesai.
- Riwayat perubahan stok, agar selisih stok dapat ditelusuri.

### Riwayat dan laporan
- Riwayat transaksi per hari.
- Detail transaksi dan status sinkronisasinya.
- Laporan penjualan harian: jumlah transaksi, total penjualan, dan total per metode pembayaran.
- Ekspor laporan ke CSV dan PDF.

### Offline dan sinkronisasi
- Aplikasi dapat dibuka kembali setelah browser ditutup, tanpa internet.
- Data produk, stok, transaksi, dan antrean sinkronisasi tersimpan di perangkat.
- Indikator yang jelas: **Online**, **Offline**, jumlah transaksi menunggu, dan waktu sinkronisasi terakhir.
- Sinkronisasi otomatis saat internet kembali, plus tombol sinkronisasi manual.
- Transaksi yang sama tidak boleh tercatat dua kali di server.
- Cadangan data lokal yang dapat diunduh Admin, dan pemulihan dari file cadangan.

### Pengguna dan keamanan dasar
- Login Admin dan Kasir saat pertama kali dan saat online.
- Sesi kasir yang sudah login tetap dapat bekerja offline paling lama 7 hari, dan membuka aplikasi kembali dilindungi PIN pengguna.
- Kasir tidak dapat mengubah harga, menghapus transaksi selesai, atau mengubah stok manual.
- Tindakan sensitif oleh Admin dicatat dalam riwayat aktivitas.

## Fitur Masa Depan

Fitur tambahan di luar MVP disiapkan di balik **saklar fitur** pada Pengaturan > Fitur: mati secara bawaan, hanya Admin yang dapat mengaktifkan, perubahan saklar tercatat di audit log, dan selama mati fitur tidak tampil serta tidak mengubah alur kasir maupun data yang sudah ada. Registri resmi fitur ada di `src/lib/feature-flags.ts` dengan status `planned` (belum ada kode, saklar nonaktif "Belum tersedia"), `beta` (ada kode, masih uji, konfirmasi saat diaktifkan), atau `stable` (sudah matang dan siap dipakai saat diaktifkan Admin).

Saat ini terdapat **18 fitur berstatus `stable`** (semuanya bekerja offline penuh dan mati secara bawaan) dan **3 fitur berstatus `planned`**. Opsi struk 80 mm sudah dihapus agar seluruh cetak struk konsisten memakai standar 58 mm.

### Katalog, Harga, dan Penjualan (`stable`)

- **Barcode kamera (`camera_barcode`):** pindai barcode produk memakai kamera HP/tablet/laptop secara offline dengan bingkai bidik, flash, mode beruntun, dan input manual bila browser mendukung.
- **Label harga produk (`price_labels`):** cetak label nama, harga satuan dasar, info atau harga per kemasan sesuai mode jual produk, dan barcode/SKU dari halaman Produk.
- **Harga grosir (`wholesale_price`):** harga grosir **otomatis per kemasan** (`pack`/`karung`/`rak`/`jerigen`) ketika jumlah kemasan pada keranjang mencapai batas minimum (`wholesale_min_qty`) dan harga grosir berada di atas harga beli kemasan; tidak digabung dengan diskon kemasan. Dikelola Admin melalui popover aksi cepat (`Atur Harga Grosir`) di halaman Produk dan disembunyikan pada produk bermode jual `Satuan saja`.
- **Promo bundle (`bundle_promo`):** paket hemat beberapa produk dengan satu harga paket yang dikelola Admin; item komponen paket bundle dikecualikan dari batasan mode jual satuan/kemasan agar paket tetap sah di Kasir maupun server.
- **Pembayaran campuran / split (`split_payment`):** terima satu transaksi dengan kombinasi tunai, transfer bank manual, dan QRIS manual sekaligus, tercatat lengkap di rincian pembayaran, struk, dan laporan.
- **Pembulatan tunai & catatan pesanan (`cash_rounding_notes`):** bulatkan total pembayaran tunai tunggal ke kelipatan Rp100 terdekat dan tambahkan catatan pesanan pada struk serta riwayat transaksi.

### Pelanggan, Member, dan Utang (`stable`)

- **Member dan poin loyalitas (`loyalty`):** Admin mengelola member (nama, telepon opsional, poin) di halaman Member & Poin (`/member`, khusus Admin); kasir memilih member saat transaksi. Poin bertambah otomatis 1 poin per Rp10.000 total bersih dan dapat ditukar menjadi potongan transaksi 1 poin = Rp100, maksimal sebesar total belanja dan saldo poin member. Potongan poin tercatat jelas di transaksi dan struk. Refund menyesuaikan poin secara tercatat (proporsional terhadap nominal refund, penuh bila refund penuh) tanpa mengubah transaksi lama.
- **Utang pelanggan (`customer_credit`):** pelanggan utang (nama, telepon opsional); transaksi hanya dapat dibayar sebagian dalam mode utang resmi di pembayaran Kasir (sisa persisnya tercatat sebagai utang terpisah yang merujuk transaksi), atau utang manual khusus Admin, dengan dukungan tanggal jatuh tempo opsional. Pembayaran cicilan tercatat append-only (nominal, waktu, pelaku, metode) dan pembayaran melebihi sisa ditolak. Kasir boleh mencatat utang dari transaksi dan cicilan; hanya Admin yang dapat mencatat utang manual, mengoreksi, atau menghapus utang. Daftar utang, sisa, riwayat pembayaran, dan laporan utang terpisah ada di halaman Utang Pelanggan (`/utang`) dan tidak mencampur laporan penjualan. Refund transaksi berutang mengurangi sisa utang sebesar nominal refund (kelebihan tercatat untuk dikembalikan tunai) tanpa mengubah transaksi asli.

### Stok, Supplier, dan Operasional Toko (`stable`)

- **Impor & ekspor CSV produk (`product_csv_import_export`):** khusus Admin di halaman Produk untuk mengunduh template/katalog CSV serta mengimpor atau memperbarui produk secara massal dengan pratinjau validasi, termasuk dukungan kolom `sale_mode`, `discount_percent`, `pack_size` bilangan bulat lebih dari 1, dan validasi aturan harga grosir.
- **Stok opname (`stock_opname`):** khusus Admin untuk menghitung stok fisik banyak produk sekaligus, melihat selisih otomatis, menyimpan draf offline, dan menerapkan penyesuaian stok tercatat lewat movement stok.
- **Pelacakan tanggal kedaluwarsa (`expiry_tracking`):** simpan tanggal kedaluwarsa opsional per produk dan tampilkan peringatan 30 hari sebelum kedaluwarsa di katalog produk dan layar kasir tanpa memblokir transaksi.
- **Pembelian supplier (`supplier_purchases`):** khusus Admin di halaman Supplier & Pembelian (`/supplier`). Supplier dikelola Admin; pembelian mencatat supplier, tanggal nota, tanggal jatuh tempo opsional, item produk + jumlah + harga beli per satuan, dan total. Stok bertambah lewat movement stok alasan pembelian dan memperbarui harga beli terakhir produk (`last_purchase_cost`). Bagian yang belum dibayar menjadi utang supplier dengan cicilan append-only (overpay ditolak). Pembelian tercatat tidak dapat diubah atau dihapus.
- **Retur barang ke supplier (`supplier_returns`):** khusus Admin untuk mencatat retur barang dari pembelian supplier dengan pengurangan stok tercatat (alasan `supplier_return`) dan pemotongan sisa utang supplier otomatis.
- **Shift kasir (`cashier_shift`):** panel Shift Kasir di halaman Kasir. Satu shift terbuka per kasir dengan modal awal; kasir hanya mengelola shift miliknya sedangkan Admin melihat semua dan dapat menutupkan shift kasir. Ringkasan shift mencatat penjualan tunai, non-tunai, jumlah transaksi, refund, dan selisih kas. Transaksi tanpa shift terbuka tetap diizinkan agar kasir tidak terblokir.
- **Kas masuk & keluar laci (`cash_drawer_movements`):** catat mutasi kas masuk (mis. tambahan uang kembalian) dan kas keluar laci selama shift kasir berjalan sehingga perhitungan kas seharusnya tetap akurat.

### Laporan Lanjutan dan Akuntansi (`stable`)

- **Laporan rentang tanggal & pengeluaran (`flexible_reports_expenses`):** filter laporan penjualan untuk rentang tanggal bebas di halaman Laporan serta catat pengeluaran operasional harian ringan dengan ringkasan laba bersih sederhana.
- **Laporan lanjutan dan prediksi stok (`advanced_reports`):** tab Laporan > Laporan Lanjutan yang murni membaca data lokal untuk periode yang berakhir pada tanggal filter laporan (1, 7, atau 30 hari terakhir). Memuat produk terlaris (qty dan omzet bersih setelah refund), perkiraan margin per produk berdasarkan `last_purchase_cost` ("tidak tersedia" bila harga beli belum ada), penjualan per jam dan per kasir, serta prediksi stok menipis berdasarkan rata-rata penjualan harian (ditandai bila perkiraan habis ≤ 7 hari atau stok habis).
- **Akuntansi lengkap (`full_accounting`):** halaman Akuntansi (`/akuntansi`) berisi jurnal umum, buku besar per akun, neraca saldo, laba rugi, neraca sederhana, analisa, dan tutup buku (kunci periode akuntansi) plus ekspor CSV. Menggunakan bagan akun bawaan 12 akun (tanpa akun kustom), jurnal manual Admin append-only dengan pembatalan entri pembalik, serta jurnal otomatis yang diturunkan saat dibaca dari penjualan, HPP, refund, pembayaran utang pelanggan dari transaksi, pembelian supplier, dan pembayaran utang supplier tanpa disimpan ganda. Batas pencatatan: HPP memakai harga beli terakhir, saldo awal lewat jurnal manual Admin, pajak belum dijurnal terpisah, utang manual dikecualikan dengan peringatan, dan ini alat bantu pencatatan bukan pengganti akuntan.

### Fitur Terencana (`planned` — belum tersedia)

- **QRIS terhubung penyedia (`qris_connected`, butuh online):** pembayaran QRIS dinamis terkonfirmasi otomatis lewat penyedia pembayaran. Selama belum tersedia, QRIS dan transfer dicatat manual.
- **Banyak cabang (`multi_branch`):** stok dan laporan per cabang termasuk perpindahan stok antar-cabang.
- **Toko online / aplikasi pelanggan (`online_store`, butuh online):** katalog dan pemesanan online untuk pelanggan toko.

Aturan fitur masa depan: menonaktifkan fitur tidak menghapus data yang sudah dibuat fitur itu; fitur yang menyentuh uang/stok tetap tunduk keputusan terkunci (diskon bebas dan refund hanya Admin/PIN Admin, transaksi selesai tidak diedit) dengan pengecualian terdefinisi: diskon kemasan resmi, harga grosir otomatis per kemasan resmi, diskon paket bundle resmi, dan potongan poin member resmi yang diverifikasi server terhadap aturan/definisi/saldo Admin boleh diterapkan kasir tanpa PIN Admin; pembayaran sebagian hanya sah sebagai utang pelanggan resmi yang diverifikasi server (uang diterima + sisa utang = total); kredensial integrasi tidak disimpan di Pengaturan aplikasi.

## 5. Panduan Logika Aplikasi

### 5.1 Data yang disimpan

- **Produk:** kode unik, nama, kategori, harga jual satuan, satuan dasar (`pcs`/`kg`/`butir`/`liter`), isi dan harga kemasan, mode jual (`Unit & Satuan`, `Satuan saja`, `<Kemasan> saja`), diskon kemasan, harga grosir dan minimum kemasan, harga beli terakhir, tanggal kedaluwarsa opsional, stok, batas stok menipis, status aktif/nonaktif, waktu perubahan terakhir.
- **Transaksi:** kode unik transaksi, waktu transaksi, kasir, daftar item, jumlah, harga saat transaksi, diskon, pajak, total, metode pembayaran (atau rincian pembayaran campuran), uang diterima, kembalian, catatan pesanan opsional, dan status sinkronisasi.
- **Item transaksi:** produk, nama produk saat dijual, SKU saat dijual, satuan dasar, satuan jual, isi & harga kemasan saat dijual, harga satuan saat dijual, jenis harga (`retail`/`wholesale`), jumlah, diskon, subtotal item, dan referensi paket bundle bila ada. Salinan ini disimpan pada transaksi agar perubahan produk di kemudian hari tidak mengubah riwayat maupun struk lama.
- **Perubahan stok:** produk, jumlah perubahan, alasan, waktu, pengguna, dan transaksi terkait bila ada.
- **Antrean sinkronisasi:** jenis data, kode unik data, isi perubahan, waktu dibuat, jumlah percobaan kirim, dan status terakhir.
- **Pengguna:** nama, peran Admin/Kasir, dan status aktif/nonaktif. Kata sandi tidak boleh disimpan sebagai teks biasa di perangkat.

### 5.2 Aturan transaksi

- Saat tombol **Selesaikan Transaksi** ditekan, periksa keranjang tidak kosong, total valid, aturan mode jual terpenuhi (`Satuan saja` hanya menjual satuan dasar, `<Kemasan> saja` wajib kelipatan isi kemasan, sedangkan item komponen paket bundle dikecualikan), dan uang diterima tidak kurang dari total untuk pembayaran tunai (kecuali mode utang pelanggan resmi).
- Simpan transaksi ke database lokal terlebih dahulu. Jangan menunggu server.
- Kurangi stok lokal dalam proses yang sama dengan penyimpanan transaksi, agar transaksi tidak tersimpan tanpa pengurangan stok, atau sebaliknya.
- Jika stok tidak cukup, kasir tidak dapat menyelesaikan penjualan melebihi stok tercatat. Admin dapat memberi pengecualian dengan PIN dan wajib mengisi alasan.
- Beri setiap transaksi kode unik yang dibuat di perangkat, agar pengiriman ulang tidak membuat transaksi ganda.
- Transaksi yang sudah selesai tidak boleh diedit atau dihapus. Koreksi dilakukan melalui refund/pembatalan terpisah oleh Admin, wajib mengisi alasan, stok item yang dikembalikan bertambah kembali, dan struk transaksi tersebut menampilkan nilai awal disertai status refund, qty direfund, potongan nominal Refund, serta Total Bersih.

### 5.3 Aturan offline

- Halaman kasir, produk, riwayat lokal, dan laporan harian lokal harus dapat dibuka tanpa internet setelah persiapan pertama.
- Jangan membuat halaman kasir bergantung pada **server function** (fungsi yang berjalan di server) untuk mencari produk, menghitung total, atau menyimpan transaksi.
- Gunakan **service worker** (penjaga cache di browser) untuk menyimpan tampilan aplikasi agar dapat dibuka offline.
- Gunakan **IndexedDB** (database di dalam browser/perangkat) untuk produk, stok, transaksi, dan antrean sinkronisasi.
- Jika penyimpanan lokal hampir penuh atau gagal ditulis, hentikan transaksi baru dan tampilkan peringatan yang jelas. Jangan berpura-pura transaksi berhasil.

### 5.4 Aturan sinkronisasi

- Kirim antrean dari yang paling lama.
- Server menerima kode unik transaksi, memvalidasi ulang total serta aturan mode jual (sama seperti Kasir, dengan pengecualian item komponen paket bundle), dan menolak duplikat secara aman: pengiriman ulang transaksi yang sama menghasilkan status berhasil tanpa membuat data kedua.
- Transaksi hanya ditandai **Tersinkron** setelah server mengonfirmasi penerimaan.
- Jika pengiriman gagal di tengah jalan, data lokal tidak boleh hilang dan harus dapat dicoba lagi.
- Perubahan produk dan stok dari server diunduh setelah antrean lokal selesai dikirim. Jika ada perubahan produk lokal yang belum tersinkron dan berbeda dengan server (termasuk mode jual, isi/harga kemasan, diskon kemasan, dan harga grosir), konflik ditampilkan untuk dipilih Admin.
- Untuk stok dari banyak perangkat, server harus mencatat perubahan stok sebagai riwayat, bukan hanya menimpa angka akhir, agar penjualan offline dari perangkat berbeda tidak saling menghapus.
- File cadangan dan pemulihan mencakup seluruh pengaturan produk (termasuk kemasan, mode jual, dan diskon) serta salinan satuan dan kemasan pada item transaksi lama.
- Tampilkan jumlah data menunggu dan kesalahan sinkronisasi terakhir dengan bahasa sederhana.

### 5.5 Tampilan dan kemudahan penggunaan

- Layar kasir adalah layar utama setelah login.
- Tombol dan angka harus mudah dibaca dan ditekan pada laptop, tablet, dan HP Android.
- Status online/offline harus selalu terlihat, bukan tersembunyi di menu pengaturan.
- Bahasa antarmuka: Bahasa Indonesia.
- Mata uang dan format angka: Rupiah dengan format angka Indonesia.
- Modal memakai satu komponen reusable: modal umum/form di HP muncul dari bawah dan di PC muncul di tengah, sedangkan dialog konfirmasi memakai `ConfirmProvider` dan hook `useConfirm` yang selalu muncul di tengah layar (baik di HP maupun PC), mengembalikan `Promise<boolean>`, dan batal otomatis bila latar belakang diklik atau tombol Esc ditekan. Di HP, tombol aksi modal berisi input wajib selalu berada di atas keyboard layar dan tetap dapat ditekan saat pengguna mengetik.
- Pemilih tanggal memakai komponen popover `Calendar` reusable dan pemilih opsi memakai `Select` reusable. Saat layar kasir terkunci (PIN), menu melayang (mobile dan desktop), modal, atau popover `Select`/`Calendar` terbuka, scroll halaman di belakangnya dikunci agar tidak ikut tergulir.
- Filter, tanggal, status, dan tab di semua halaman tersinkron dengan parameter URL yang tervalidasi, menghapus parameter bawaan agar URL bersih, dan memakai pembaruan *replace* agar tombol Back browser tetap nyaman. Teks pencarian disimpan sebagai state lokal halaman agar kolom pencarian stabil di Chrome Android.
- Dark mode didukung dengan pilihan Sistem, Terang, dan Gelap. Pilihan pengguna diingat di perangkat. Struk cetak/PDF selalu terang.

## 6. Rekomendasi Tech-Stack Gratis (Rp0)

- **TanStack Start** (`@tanstack/react-start`, framework React full-stack yang diminta Project Owner): untuk aplikasi web, halaman, dan fungsi server saat online.
  - Catatan penting: TanStack Start saja tidak membuat aplikasi otomatis offline. Kemampuan offline harus dibangun khusus dengan PWA, service worker, dan IndexedDB seperti pada bagian 5.3.
- **TanStack Router** (pengatur halaman): mengikuti ekosistem TanStack Start.
- **StyleX:** satu-satunya sistem gaya (layout, responsivitas, dan komponen seperti tombol, input, dan modal) dengan token tema `pos`/`pos-dark`. Komponen yang dipakai berulang wajib dibuat reusable agar tampilan konsisten.
- **TanStack Query** (pengatur pengambilan data online): hanya untuk data online dan sinkronisasi; jangan jadikan satu-satunya tempat menyimpan transaksi kasir.
- **IndexedDB** melalui library lokal gratis seperti Dexie.js: database utama di perangkat kasir.
- **PWA + service worker:** agar aplikasi dapat dipasang dan dibuka tanpa internet.
- **Supabase free tier** (database online dan autentikasi; autentikasi = proses login): untuk cadangan, sinkronisasi antar-perangkat, dan laporan online. Batas free tier harus diperiksa lagi saat implementasi.
- **Cloudflare Workers free tier:** hosting aplikasi TanStack Start untuk MVP.
- **GitHub:** penyimpanan kode dan riwayat perubahan.

Jangan menggunakan layanan berbayar atau server khusus pada MVP. Jika batas layanan gratis terlampaui, laporkan kepada Project Owner sebelum mengaktifkan layanan berbayar.

## 7. Urutan Pengerjaan untuk AI Builder

Kerjakan satu tahap, uji, lalu lanjut ke tahap berikutnya:

1. **Tahap 1 — Fondasi lokal:** produk, kategori, stok, dan penyimpanan IndexedDB.
2. **Tahap 2 — Kasir offline:** keranjang, pembayaran tunai, kembalian, transaksi lokal, pengurangan stok, dan struk.
3. **Tahap 3 — PWA:** aplikasi dapat dipasang, dibuka ulang, dan menyelesaikan transaksi dalam mode offline.
4. **Tahap 4 — Riwayat dan laporan lokal:** riwayat transaksi, laporan harian, indikator sinkronisasi.
5. **Tahap 5 — Login dan peran:** Admin/Kasir serta pembatasan tindakan sensitif.
6. **Tahap 6 — Sinkronisasi online:** antrean, pengiriman ulang yang aman, pencegahan duplikat, dan unduhan perubahan server.
7. **Tahap 7 — Cadangan dan pengujian:** ekspor/pemulihan cadangan dan pengujian offline menyeluruh.

## 8. Kriteria Lulus MVP

- [ ] Setelah persiapan pertama, aplikasi dapat dibuka tanpa internet.
- [ ] Kasir dapat menyelesaikan transaksi tunai tanpa internet.
- [ ] Transaksi offline tetap ada setelah browser ditutup dan dibuka kembali.
- [ ] Stok berkurang sesuai item yang terjual.
- [ ] Struk menampilkan item, total, pembayaran, kembalian, serta potongan Refund dan Total Bersih setelah refund dengan benar.
- [ ] Status **Menunggu Sinkronisasi** terlihat untuk transaksi offline.
- [ ] Saat internet kembali, transaksi terkirim otomatis tanpa tercatat dua kali.
- [ ] Kegagalan sinkronisasi tidak menghapus transaksi lokal.
- [ ] Kasir tidak dapat mengubah harga atau menghapus transaksi selesai.
- [ ] Laporan harian sama dengan total transaksi selesai pada hari tersebut.
- [ ] Admin dapat mengunduh cadangan data lokal.
- [ ] Fitur masa depan hanya ada di balik saklar Pengaturan > Fitur, mati secara bawaan, dan tidak mengubah perilaku MVP selama mati.

## Prompt Pembuka untuk AI Builder

Salin prompt berikut bersama dokumen PRD ini:

> Baca PRD POS Offline ini sampai selesai sebelum menulis kode. Bangun MVP dengan TanStack Start (`@tanstack/react-start`) sebagai aplikasi PWA offline-first. Prioritas tertinggi adalah kasir tetap dapat menyelesaikan transaksi tanpa internet, dengan data tersimpan di IndexedDB dan antrean sinkronisasi yang aman dari duplikat. Kerjakan bertahap sesuai urutan pada PRD, mulai dari Tahap 1 dan Tahap 2. Jangan kerjakan fitur masa depan. Ikuti Keputusan Awal untuk MVP yang sudah terkunci. Buat nilai pengaturan toko agar mudah diubah Admin. Jika ada keputusan yang bertentangan dengan kebutuhan toko saya, tanyakan sebelum mengubahnya. Setelah setiap tahap, jelaskan cara mengujinya dengan bahasa sederhana, termasuk cara menguji mode offline.

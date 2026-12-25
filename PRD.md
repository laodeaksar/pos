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
- **Printer struk:** struk ukuran 58 mm melalui dialog cetak browser, untuk printer yang sudah terdaftar di perangkat. Printer tidak wajib; struk juga dapat ditampilkan di layar atau disimpan sebagai PDF. Jika transaksi sudah direfund sebagian atau penuh, struk tetap menampilkan nilai awal ditambah ringkasan status refund, jumlah item direfund, potongan nominal **Refund**, dan **Total Bersih**.
- **Barcode scanner:** opsional. Dukung scanner USB/Bluetooth yang bekerja seperti keyboard, serta pemindaian memakai kamera perangkat bila browser mengizinkan.
- **Pajak:** nonaktif secara bawaan (0%). Admin dapat mengaktifkan dan mengubah persentasenya di pengaturan.
- **Diskon:** diskon per item dan per transaksi dalam persen atau nominal rupiah. Diskon hanya dapat diberikan Admin atau dengan PIN Admin.
- **Stok tidak cukup:** kasir tidak dapat menjual melebihi stok yang tercatat. Admin dapat memberi pengecualian dengan PIN dan wajib mengisi alasan.
- **Batas stok menipis:** 5 satuan secara bawaan, dapat diubah per produk oleh Admin.
- **Sesi offline:** pengguna yang sudah login dapat bekerja offline paling lama 7 hari. Setelah itu, aplikasi meminta login ulang saat internet tersedia. Membuka aplikasi kembali dilindungi PIN pengguna.
- **Refund/pembatalan transaksi selesai:** hanya Admin, wajib mengisi alasan, stok item yang dikembalikan bertambah kembali, riwayat transaksi asli tidak dihapus, dan struk menampilkan nilai awal beserta potongan Refund dan Total Bersih secara ringkas (status refund, qty direfund, dan nominal refund).
- **Penyelesaian konflik data:** transaksi tidak saling menimpa karena setiap transaksi mempunyai kode unik. Perubahan stok dijumlahkan dari riwayat perubahan. Jika data produk yang sama diubah dari dua perangkat, tampilkan kedua versi dan minta Admin memilih.
- **Format ekspor laporan:** CSV (file tabel sederhana yang dapat dibuka di spreadsheet) dan PDF untuk laporan harian.
- **Bahasa dan mata uang:** Bahasa Indonesia dan Rupiah, dengan format angka Indonesia.
- **Hosting:** Cloudflare Workers free tier untuk aplikasi, Supabase free tier untuk database online dan login.
- **Tampilan:** StyleX (`@stylexjs/stylex` + `@stylexjs/unplugin`, versi dipin persis) modular per kontrol/utilitas, dengan komponen reusable termasuk `Select` dan `Calendar` popover. Migrasi dari Tailwind CSS + daisyUI dilakukan 18 Desember 2026 atas arahan Project Owner dengan tampilan yang sama: token warna/radius tema `pos`/`pos-dark` dipertahankan persis di `src/styles/tokens.stylex.ts`. Modal umum di HP muncul dari bawah dan di PC muncul di tengah, sedangkan dialog konfirmasi memakai hook `useConfirm` (`ConfirmProvider`) dan selalu muncul di tengah layar di HP maupun PC. Layar kasir terkunci, menu melayang (mobile dan desktop), modal, serta popover `Select`/`Calendar` mengunci scroll halaman di belakangnya. Tema resmi `pos` (terang) dan `pos-dark` (gelap), dengan dark mode pilihan Sistem/Terang/Gelap.
- **Parameter URL (`validateSearch`):** pencarian, filter, tanggal, dan tab pada seluruh halaman (`Kasir`, `Produk`, `Riwayat`, `Laporan`, `Pengaturan`, dan `Login`) divalidasi di URL; parameter bernilai bawaan otomatis dihapus agar URL tetap bersih dan setiap perubahan memakai mode *replace* agar tombol Back browser tetap rapi.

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

Fitur masa depan **tidak termasuk MVP** dan tidak boleh mengubah perilaku MVP. Atas arahan Project Owner (22 Desember 2026), fitur masa depan disiapkan di balik **saklar fitur** pada Pengaturan > Fitur: mati secara bawaan, hanya Admin yang dapat mengaktifkan, perubahan saklar tercatat di audit log, dan selama mati fitur tidak tampil serta tidak mengubah alur kasir maupun data yang sudah ada. Registri resmi fitur ada di `src/lib/feature-flags.ts` dengan status `planned` (belum ada kode, saklar nonaktif "Belum tersedia"), `beta` (ada kode, masih uji, konfirmasi saat diaktifkan), atau `stable`.

Gelombang A — sudah diimplementasikan lokal berstatus `beta` (22 Desember 2026, belum tentu ter-deploy; periksa status rilis):

- Barcode kamera (`camera_barcode`): pindai barcode memakai kamera perangkat bila browser mendukung.
- Struk 80 mm (`receipt_80mm`): pilihan lebar struk selain 58 mm.
- Label harga (`price_labels`): cetak label nama, harga, dan barcode/SKU produk.
- Harga grosir (`wholesale_price`): harga kedua per produk, dipilih kasir per item keranjang.
- Promo bundle (`bundle_promo`): paket beberapa produk dengan harga paket, dikelola Admin.

Gelombang B — member & poin, utang pelanggan, pembelian supplier, shift kasir, dan laporan lanjutan sudah diimplementasikan lokal berstatus `beta` (22 Desember 2026, belum tentu ter-deploy; periksa status rilis), sehingga Gelombang B lengkap:

- Member dan poin loyalitas (`loyalty`): Admin mengelola member (nama, telepon opsional, poin) di menu Member & Poin (route `/member`, khusus Admin); kasir memilih member saat transaksi. Poin bertambah otomatis 1 poin per Rp10.000 total bersih (total akhir yang dibayar setelah semua diskon dan pajak) dan dapat ditukar menjadi potongan transaksi 1 poin = Rp100, maksimal sebesar total belanja dan saldo poin member. Potongan poin tercatat jelas di transaksi dan struk. Refund menyesuaikan poin secara tercatat (poin hasil transaksi dikurangi dan poin yang ditukar dikembalikan, proporsional terhadap nominal refund, penuh bila refund penuh) tanpa mengubah transaksi lama.
- Utang pelanggan (`customer_credit`): pelanggan utang (nama, telepon opsional); transaksi hanya dapat dibayar sebagian dalam mode utang resmi di pembayaran Kasir (pilih/buat pelanggan, uang diterima kurang dari total, sisa persisnya tercatat sebagai utang terpisah yang merujuk transaksi), atau utang manual khusus Admin. Pembayaran cicilan tercatat (nominal, waktu, pelaku, metode), sisa berkurang sampai lunas, pembayaran melebihi sisa ditolak. Kasir boleh mencatat utang dari transaksi dan cicilan; hanya Admin yang dapat mencatat utang manual, mengoreksi, atau menghapus utang (soft delete/koreksi tercatat audit). Daftar utang, sisa, riwayat pembayaran, dan laporan utang terpisah (total sisa, per pelanggan, lunas/belum) ada di halaman Utang Pelanggan (`/utang`, hanya saat saklar aktif) dan tidak mencampur laporan penjualan. Refund transaksi berutang mengurangi sisa utang sebesar nominal refund (tidak negatif; kelebihan tercatat jelas untuk dikembalikan tunai) tanpa mengubah transaksi asli.
- Pembelian supplier (`supplier_purchases`): khusus Admin di Pengaturan > Supplier & Pembelian. Supplier (nama, telepon/alamat opsional) dikelola Admin; pembelian mencatat supplier, tanggal nota, item produk + jumlah + harga beli per satuan, dan total. Stok bertambah lewat riwayat stok alasan pembelian, harga beli tersimpan per item dan sebagai harga beli terakhir produk (untuk margin kelak). Bagian yang belum dibayar menjadi utang supplier; pembayaran cicilan tercatat append-only (nominal, waktu, pelaku, metode), pembayaran melebihi sisa ditolak, status belum lunas/sebagian/lunas. Pembelian yang sudah tercatat tidak dapat diubah atau dihapus agar riwayat stok dan utang tidak berubah diam-diam; koreksi kesalahan lewat penyesuaian stok manual Admin beralasan dan/atau pembelian baru. Kasir tidak dapat mengakses fitur ini.
- Shift kasir (`cashier_shift`): panel Shift Kasir di halaman Kasir. Kasir membuka shift dengan modal awal (satu shift terbuka per kasir, hanya miliknya sendiri) dan menutupnya dengan kas hasil hitung; Admin melihat riwayat semua shift dan dapat menutupkan shift kasir bila perlu (mis. kasir pulang tanpa menutup), tercatat siapa yang menutup. Ringkasan shift: penjualan tunai, penjualan non-tunai, jumlah transaksi, dan refund selama shift, dihitung dari transaksi/refund yang ada berdasarkan kasir + rentang waktu shift; transaksi yang dibuat saat saklar aktif dan shift terbuka dikaitkan `shift_id` untuk snapshot yang akurat. Kas seharusnya = modal awal + tunai masuk bersih (transaksi tunai lunas sebesar totalnya, dibayar sebagian sebesar uang diterima) dikurangi refund tunai selama shift (refund transaksi non-tunai tidak mengurangi laci; refund transaksi tunai berutang hanya mengurangi laci sebesar kelebihan di atas sisa utang); selisih = kas dihitung dikurangi kas seharusnya. Selama saklar mati panel tidak tampil, logika shift ditolak, transaksi tidak dikaitkan ke shift, dan kasir tetap dapat bertransaksi tanpa shift seperti MVP; saat saklar aktif pun transaksi tanpa shift terbuka tetap boleh agar kasir tidak terblokir.
- Laporan lanjutan dan prediksi stok (`advanced_reports`): tab Laporan > Laporan Lanjutan yang hanya tampil saat saklar aktif, murni membaca data lokal perangkat (tanpa tabel/migrasi/sinkronisasi baru) untuk periode yang berakhir pada tanggal filter laporan harian terpilih (tanggal terpilih, 7 hari terakhir, atau 30 hari terakhir, rentangnya ditampilkan jelas). Isinya: produk terlaris (qty dan omzet bersih setelah refund atas transaksi periode itu), margin per produk bila harga beli terakhir (`last_purchase_cost` dari pembelian supplier) tercatat — margin = omzet bersih dikurangi qty bersih dikali harga beli terakhir, harga jual rata-rata = omzet bersih dibagi qty bersih; bila harga beli belum ada tampil "tidak tersedia", tidak dikarang — penjualan per jam (zona waktu perangkat, total bersih), penjualan per kasir (total bersih), dan prediksi stok menipis sederhana (rata-rata penjualan bersih harian selama periode; perkiraan hari stok habis = stok saat ini dibagi rata-rata itu, ditandai bila habis dalam 7 hari atau stok sudah habis; produk tanpa penjualan bersih pada periode ditandai tidak ada data). Margin adalah perkiraan karena memakai harga beli terakhir, bukan harga beli historis, dan diskon per transaksi/pajak tidak dialokasikan ke produk.

Gelombang C — akuntansi lengkap sudah diimplementasikan lokal berstatus `beta` atas arahan Project Owner (23 Desember 2026, belum tentu ter-deploy; periksa status rilis); sisanya terdaftar `planned` dan butuh keputusan bisnis/keamanan tersendiri:

- Akuntansi lengkap (`full_accounting`): halaman Akuntansi (`/akuntansi`) hanya saat saklar aktif, berisi jurnal umum, buku besar per akun, neraca saldo, laba rugi, dan neraca sederhana untuk periode terpilih, plus ekspor CSV jurnal dan laba rugi. Bagan akun bawaan sederhana retail (Kas, Bank/QRIS/Transfer, Piutang Pelanggan, Persediaan, Utang Supplier, Modal Pemilik, Penjualan, Potongan Penjualan, Pendapatan Lain, Harga Pokok Penjualan, Beban Operasional, Beban Lain); akun kustom belum ada. Jurnal manual khusus Admin (tanggal, akun debit/kredit berbeda, nominal, keterangan) tersimpan append-only dan tersinkron; pembatalan memakai entri pembalik, bukan edit/hapus. Jurnal otomatis diturunkan saat dibaca dari penjualan tunai/non-tunai/kredit, HPP, refund, pembayaran utang pelanggan dari transaksi, pembelian supplier, dan pembayaran utang supplier, tanpa disimpan ganda. Batas MVP: HPP memakai harga beli terakhir (bukan FIFO/rata-rata) dan item tanpa harga beli ditandai tidak lengkap, persediaan/modal awal dicatat Admin lewat jurnal manual, pajak belum dijurnal terpisah, utang pelanggan manual tidak dijurnal otomatis, dan ini alat bantu pencatatan bukan pengganti akuntan.
- Pembayaran QRIS atau kartu yang terhubung langsung ke penyedia pembayaran (`qris_connected`). Pada MVP dan selama saklar mati, QRIS dan transfer hanya dicatat manual.
- Banyak cabang dan perpindahan stok antar-cabang (`multi_branch`).
- Aplikasi pelanggan atau toko online (`online_store`).

Aturan fitur masa depan: menonaktifkan fitur tidak menghapus data yang sudah dibuat fitur itu; fitur yang menyentuh uang/stok tetap tunduk keputusan terkunci (diskon dan refund hanya Admin/PIN Admin, transaksi selesai tidak diedit) dengan pengecualian terdefinisi: diskon paket bundle resmi dan potongan poin member resmi yang diverifikasi server terhadap definisi/saldo Admin boleh diterapkan kasir tanpa PIN Admin, sedangkan potongan yang melebihi saldo poin atau total transaksi ditolak server; pembayaran sebagian hanya sah sebagai utang pelanggan resmi yang diverifikasi server (uang diterima + sisa utang = total), pembayaran kurang tanpa utang resmi tetap ditolak; kredensial integrasi tidak disimpan di Pengaturan aplikasi.

## 5. Panduan Logika Aplikasi

### 5.1 Data yang disimpan

- **Produk:** kode unik, nama, kategori, harga jual, stok, batas stok menipis, status aktif/nonaktif, waktu perubahan terakhir.
- **Transaksi:** kode unik transaksi, waktu transaksi, kasir, daftar item, jumlah, harga saat transaksi, diskon, pajak, total, metode pembayaran, uang diterima, kembalian, dan status sinkronisasi.
- **Item transaksi:** produk, nama produk saat dijual, harga saat dijual, jumlah, dan subtotal item. Nama dan harga harus disalin ke transaksi, agar perubahan harga produk di kemudian hari tidak mengubah riwayat penjualan lama.
- **Perubahan stok:** produk, jumlah perubahan, alasan, waktu, pengguna, dan transaksi terkait bila ada.
- **Antrean sinkronisasi:** jenis data, kode unik data, isi perubahan, waktu dibuat, jumlah percobaan kirim, dan status terakhir.
- **Pengguna:** nama, peran Admin/Kasir, dan status aktif/nonaktif. Kata sandi tidak boleh disimpan sebagai teks biasa di perangkat.

### 5.2 Aturan transaksi

- Saat tombol **Selesaikan Transaksi** ditekan, periksa keranjang tidak kosong, total valid, dan uang diterima tidak kurang dari total untuk pembayaran tunai.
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
- Server menerima kode unik transaksi dan menolak duplikat secara aman: pengiriman ulang transaksi yang sama menghasilkan status berhasil tanpa membuat data kedua.
- Transaksi hanya ditandai **Tersinkron** setelah server mengonfirmasi penerimaan.
- Jika pengiriman gagal di tengah jalan, data lokal tidak boleh hilang dan harus dapat dicoba lagi.
- Perubahan produk dan stok dari server diunduh setelah antrean lokal selesai dikirim.
- Untuk stok dari banyak perangkat, server harus mencatat perubahan stok sebagai riwayat, bukan hanya menimpa angka akhir, agar penjualan offline dari perangkat berbeda tidak saling menghapus.
- Tampilkan jumlah data menunggu dan kesalahan sinkronisasi terakhir dengan bahasa sederhana.

### 5.5 Tampilan dan kemudahan penggunaan

- Layar kasir adalah layar utama setelah login.
- Tombol dan angka harus mudah dibaca dan ditekan pada laptop, tablet, dan HP Android.
- Status online/offline harus selalu terlihat, bukan tersembunyi di menu pengaturan.
- Bahasa antarmuka: Bahasa Indonesia.
- Mata uang dan format angka: Rupiah dengan format angka Indonesia.
- Modal memakai satu komponen reusable: modal umum/form di HP muncul dari bawah dan di PC muncul di tengah, sedangkan dialog konfirmasi memakai `ConfirmProvider` dan hook `useConfirm` yang selalu muncul di tengah layar (baik di HP maupun PC), mengembalikan `Promise<boolean>`, dan batal otomatis bila latar belakang diklik atau tombol Esc ditekan. Di HP, tombol aksi modal berisi input wajib selalu berada di atas keyboard layar dan tetap dapat ditekan saat pengguna mengetik.
- Pemilih tanggal memakai komponen popover `Calendar` reusable dan pemilih opsi memakai `Select` reusable. Saat layar kasir terkunci (PIN), menu melayang (mobile dan desktop), modal, atau popover `Select`/`Calendar` terbuka, scroll halaman di belakangnya dikunci agar tidak ikut tergulir.
- Filter, pencarian, tanggal, dan tab di semua halaman tersinkron dengan parameter URL yang tervalidasi, menghapus parameter bawaan agar URL bersih, dan memakai pembaruan *replace* agar tombol Back browser tetap nyaman.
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

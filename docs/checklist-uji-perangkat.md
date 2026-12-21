# Checklist Uji Perangkat — POS Kasir Offline

Diisi saat uji perangkat sungguhan (Fase 7). Tulis tanggal, perangkat,
browser, dan hasil tiap baris. Jangan menandai lulus tanpa benar-benar
mencoba.

Tanggal uji: ____  Penguji: ____  Perangkat/browser: ____

## HP Android (keyboard terbuka)

- [ ] Modal pembayaran: tombol aksi tetap di atas keyboard dan bisa ditekan.
- [ ] Modal produk: tombol Simpan tetap terlihat saat mengetik.
- [ ] Modal PIN: tombol tetap terlihat saat mengetik PIN.
- [ ] Modal diskon: tombol tetap terlihat saat mengetik.
- [ ] Modal refund: tombol tetap terlihat saat mengetik alasan.
- [ ] Modal umum muncul dari bawah di HP; dialog konfirmasi di tengah.
- [ ] Tema Sistem/Terang/Gelap berganti benar; struk tetap terang.

## Printer struk 58 mm

- [ ] Struk tercetak rapi di kertas 58 mm (tidak terpotong kanan/kiri).
- [ ] Nama toko, item, total, pembayaran, kembalian terbaca jelas.
- [ ] Struk dapat disimpan sebagai PDF dari dialog cetak.
- [ ] Laporan dapat disimpan sebagai PDF dan diekspor CSV; total CSV
      cocok dengan riwayat transaksi.

## Barcode

- [ ] Scanner mode keyboard: pindai barcode, produk masuk keranjang.
- [ ] Pencarian SKU/barcode manual lalu Enter bekerja.
- [ ] Kamera barcode: **ditunda dari MVP** (belum ada implementasi);
      keputusan ini dicatat eksplisit, bukan dianggap selesai.

## Offline dan pembaruan

- [ ] Pasang PWA ke layar utama, buka dari ikon saat offline.
- [ ] Tutup dan buka kembali browser saat offline; PIN membuka kasir.
- [ ] Transaksi tunai, transfer manual, dan QRIS manual selesai offline.
- [ ] Pembaruan service worker tidak memaksa reload saat keranjang berisi.
- [ ] Backup lalu restore ke profil browser bersih berhasil; PIN dan
      token tidak ikut terbawa.

## Pulih setelah hapus cache

- [ ] Buat transaksi, sinkronkan sampai status tidak ada yang menunggu.
- [ ] Hapus data situs/cache browser, buka aplikasi, login online.
- [ ] Riwayat, Laporan, dan struk lama kembali dengan total yang sama.
- [ ] Transaksi yang belum tersinkron tidak ikut kembali (memang hilang) — pastikan pengingat di modal Status Offline muncul sebelum hapus cache.

-- 0019: batas minimum kemasan untuk harga grosir otomatis per produk.
-- Harga grosir berlaku hanya dalam mode kemasan (Karung/Pack/Rak/Jerigen)
-- ketika jumlah kemasan >= wholesale_min_qty dan harga grosir > harga beli kemasan.

alter table public.products
  add column if not exists wholesale_min_qty integer
  check (wholesale_min_qty is null or wholesale_min_qty >= 1);

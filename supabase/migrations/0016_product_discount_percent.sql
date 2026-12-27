-- Diskon tetap per produk (persen). Otomatis tampil di keranjang.
alter table public.products
  add column if not exists discount_percent integer
  check (discount_percent is null or (discount_percent >= 0 and discount_percent <= 100));

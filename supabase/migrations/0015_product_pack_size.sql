-- Isi pcs per pack pada produk. Stok dan transaksi tetap dalam pcs.
alter table public.products
  add column if not exists pack_size integer
  check (pack_size is null or (pack_size >= 1 and pack_size <= 10000));

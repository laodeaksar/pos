-- 0027: Mode penjualan produk (unit & satuan / satuan saja / kemasan saja)
-- Menambahkan kolom sale_mode pada public.products secara idempoten dan non-destruktif.

alter table public.products
  add column if not exists sale_mode text not null default 'both';

alter table public.products
  drop constraint if exists products_sale_mode_check;

alter table public.products
  add constraint products_sale_mode_check check (
    sale_mode in ('both', 'unit_only', 'pack_only')
  );

-- 0006: lebar struk 80 mm (fitur beta receipt_80mm).
-- Constraint lama hanya mengizinkan 58; longgarkan menjadi 58 atau 80.

alter table public.stores
  drop constraint if exists stores_receipt_width_mm_check;

alter table public.stores
  add constraint stores_receipt_width_mm_check
  check (receipt_width_mm in (58, 80));

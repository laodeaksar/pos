import { z } from 'zod';

export const categorySchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, 'Nama kategori wajib diisi.')
    .max(60, 'Nama kategori maksimal 60 karakter.'),
});

export const productFormSchema = z.object({
  sku: z
    .string()
    .trim()
    .min(2, 'Kode SKU minimal 2 karakter.')
    .max(40, 'Kode SKU maksimal 40 karakter.'),
  barcode: z.string().trim().max(64, 'Barcode maksimal 64 karakter.').optional().or(z.literal('')),
  name: z
    .string()
    .trim()
    .min(2, 'Nama produk minimal 2 karakter.')
    .max(120, 'Nama produk maksimal 120 karakter.'),
  category_id: z.string().nullable(),
  price: z
    .number({ error: 'Harga jual wajib diisi dengan angka bulat.' })
    .int('Harga jual harus bilangan bulat Rupiah.')
    .min(0, 'Harga jual tidak boleh negatif.'),
  initial_stock: z
    .number({ error: 'Stok awal wajib diisi dengan angka bulat.' })
    .int('Stok awal harus bilangan bulat.')
    .min(0, 'Stok awal tidak boleh negatif.'),
  low_stock_threshold: z
    .number({ error: 'Batas stok menipis wajib diisi.' })
    .int('Batas stok menipis harus bilangan bulat.')
    .min(0, 'Batas stok menipis tidak boleh negatif.'),
  is_active: z.boolean(),
});

export const stockAdjustmentSchema = z.object({
  direction: z.enum(['in', 'out']),
  quantity: z
    .number({ error: 'Jumlah perubahan stok wajib diisi.' })
    .int('Jumlah harus bilangan bulat.')
    .min(1, 'Jumlah perubahan minimal 1.'),
  note: z
    .string()
    .trim()
    .min(3, 'Alasan penyesuaian stok minimal 3 karakter.')
    .max(200, 'Alasan maksimal 200 karakter.'),
});

import { z } from 'zod';
import { formatRupiah } from '@/lib/format';
import { integerFieldSchema, type NumberFieldValue } from '@/lib/form';
import { hasPackUnit } from '@/lib/pack';
import { packContainerLabel } from '@/lib/unit';
import { resolvePackPurchaseCost } from '@/lib/wholesale';
import type { BaseUnit } from '@/lib/db/schema';

export const categorySchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, 'Nama kategori minimal 2 karakter.')
    .max(60, 'Nama kategori maksimal 60 karakter.'),
});

export type CategoryFormValues = z.infer<typeof categorySchema>;

export interface ProductFormValues {
  name: string;
  sku: string;
  barcode: string;
  category_id: string;
  price: NumberFieldValue;
  wholesale_price: NumberFieldValue;
  wholesale_min_qty: NumberFieldValue;
  base_unit: BaseUnit;
  pack_size: NumberFieldValue;
  pack_price: NumberFieldValue;
  discount_percent: NumberFieldValue;
  initial_stock: NumberFieldValue;
  low_stock_threshold: NumberFieldValue;
  is_active: boolean;
}

export function createProductFormSchema(isEdit: boolean, lastPurchaseCost: number | null = null) {
  return z
    .object({
      name: z
        .string()
        .trim()
        .min(2, 'Nama produk minimal 2 karakter.')
        .max(120, 'Nama produk maksimal 120 karakter.'),
      sku: z
        .string()
        .trim()
        .min(2, 'Kode SKU minimal 2 karakter.')
        .max(40, 'Kode SKU maksimal 40 karakter.'),
      barcode: z.string().trim().max(64, 'Barcode maksimal 64 karakter.'),
      category_id: z.string(),
      price: integerFieldSchema({
        requiredMessage: 'Harga jual wajib diisi dengan angka bulat.',
        integerMessage: 'Harga jual harus bilangan bulat Rupiah.',
        min: 0,
        minMessage: 'Harga jual tidak boleh negatif.',
      }),
      wholesale_price: z
        .union([z.number(), z.literal('')])
        .refine(
          (v) => v === '' || (Number.isSafeInteger(v) && v >= 0),
          'Harga grosir harus bilangan bulat Rupiah 0 atau lebih, atau kosongkan.',
        ),
      wholesale_min_qty: z
        .union([z.number(), z.literal('')])
        .refine(
          (v) => v === '' || (Number.isSafeInteger(v) && v >= 1 && v <= 10000),
          'Min. grosir harus bilangan bulat minimal 1 kemasan, atau kosongkan.',
        ),
      base_unit: z.enum(['pcs', 'kg', 'butir', 'liter']),
      pack_size: z
        .union([z.number(), z.literal('')])
        .refine(
          (v) => v === '' || (Number.isSafeInteger(v) && v >= 1 && v <= 10000),
          'Isi per kemasan harus bilangan bulat 1 atau lebih, atau kosongkan.',
        ),
      pack_price: z
        .union([z.number(), z.literal('')])
        .refine(
          (v) => v === '' || (Number.isSafeInteger(v) && v >= 0),
          'Harga per kemasan harus bilangan bulat Rupiah 0 atau lebih, atau kosongkan.',
        ),
      discount_percent: z
        .union([z.number(), z.literal('')])
        .refine(
          (v) => v === '' || (Number.isSafeInteger(v) && v >= 0 && v <= 100),
          'Diskon produk harus 0-100 persen, atau kosongkan.',
        ),
      initial_stock: isEdit
        ? z.union([z.number(), z.literal('')])
        : integerFieldSchema({
            requiredMessage: 'Stok awal wajib diisi dengan angka bulat.',
            integerMessage: 'Stok awal harus bilangan bulat.',
            min: 0,
            minMessage: 'Stok awal tidak boleh negatif.',
          }),
      low_stock_threshold: integerFieldSchema({
        requiredMessage: 'Batas stok menipis wajib diisi.',
        integerMessage: 'Batas stok menipis harus bilangan bulat.',
        min: 0,
        minMessage: 'Batas stok menipis tidak boleh negatif.',
      }),
      is_active: z.boolean(),
    })
    .superRefine((data, ctx) => {
      const packSize = typeof data.pack_size === 'number' ? data.pack_size : null;
      if (!hasPackUnit(packSize)) return;
      if (typeof data.wholesale_price !== 'number') return;

      const containerLower = packContainerLabel(data.base_unit).toLowerCase();
      if (data.wholesale_min_qty === '') {
        ctx.addIssue({
          code: 'custom',
          path: ['wholesale_min_qty'],
          message: `Min. grosir wajib diisi (minimal 1 ${containerLower}) saat harga grosir diatur.`,
        });
      }

      const packPurchaseCost = resolvePackPurchaseCost(lastPurchaseCost, packSize);
      if (packPurchaseCost !== null && data.wholesale_price <= packPurchaseCost) {
        ctx.addIssue({
          code: 'custom',
          path: ['wholesale_price'],
          message: `Harga grosir per ${containerLower} harus lebih besar dari harga beli per ${containerLower} (${formatRupiah(packPurchaseCost)}).`,
        });
      }
    });
}

export const productFormSchema = createProductFormSchema(false);

export interface StockAdjustmentFormValues {
  direction: 'in' | 'out';
  quantity: NumberFieldValue;
  note: string;
}

export function createStockAdjustmentSchema(currentStock: number) {
  return z
    .object({
      direction: z.enum(['in', 'out']),
      quantity: integerFieldSchema({
        requiredMessage: 'Jumlah perubahan stok wajib diisi.',
        integerMessage: 'Jumlah harus bilangan bulat.',
        min: 1,
        minMessage: 'Jumlah perubahan minimal 1.',
      }),
      note: z
        .string()
        .trim()
        .min(3, 'Alasan penyesuaian stok minimal 3 karakter.')
        .max(200, 'Alasan maksimal 200 karakter.'),
    })
    .superRefine((data, ctx) => {
      if (data.direction === 'out' && typeof data.quantity === 'number') {
        if (currentStock - data.quantity < 0) {
          ctx.addIssue({
            code: 'custom',
            path: ['quantity'],
            message: 'Pengurangan melebihi stok yang tersedia.',
          });
        }
      }
    });
}

export const stockAdjustmentSchema = z.object({
  direction: z.enum(['in', 'out']),
  quantity: integerFieldSchema({
    requiredMessage: 'Jumlah perubahan stok wajib diisi.',
    integerMessage: 'Jumlah harus bilangan bulat.',
    min: 1,
    minMessage: 'Jumlah perubahan minimal 1.',
  }),
  note: z
    .string()
    .trim()
    .min(3, 'Alasan penyesuaian stok minimal 3 karakter.')
    .max(200, 'Alasan maksimal 200 karakter.'),
});

export interface ProductDiscountFormValues {
  discount_percent: NumberFieldValue;
}

export const productDiscountSchema = z.object({
  discount_percent: z
    .union([z.number(), z.literal('')])
    .refine(
      (v) => v === '' || (Number.isSafeInteger(v) && v >= 0 && v <= 100),
      'Diskon produk harus bilangan bulat antara 0 sampai 100 persen.',
    ),
});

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


export interface ProductFormValues {
  name: string;
  sku: string;
  category_id: string;
  price: NumberFieldValue;
  base_unit: BaseUnit;
  pack_size: NumberFieldValue;
  pack_price: NumberFieldValue;
  initial_stock: NumberFieldValue;
  low_stock_threshold: NumberFieldValue;
  is_active: boolean;
}

export function createProductFormSchema(_isEdit: boolean) {
  return z.object({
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
    category_id: z.string(),
    price: integerFieldSchema({
      requiredMessage: 'Harga jual wajib diisi dengan angka bulat.',
      integerMessage: 'Harga jual harus bilangan bulat Rupiah.',
      min: 0,
      minMessage: 'Harga jual tidak boleh negatif.',
    }),
    base_unit: z.enum(['pcs', 'kg', 'butir', 'liter']),
    pack_size: z
      .union([z.number(), z.literal('')])
      .refine(
        (v) => v === '' || (Number.isFinite(v) && v > 1 && v <= 10000),
        'Isi per kemasan harus lebih dari 1, atau kosongkan.',
      ),
    pack_price: z
      .union([z.number(), z.literal('')])
      .refine(
        (v) => v === '' || (Number.isSafeInteger(v) && v >= 0),
        'Harga per kemasan harus bilangan bulat Rupiah 0 atau lebih, atau kosongkan.',
      ),
    initial_stock: z
      .union([z.number(), z.literal('')])
      .refine(
        (v) => v === '' || (Number.isFinite(v) && v >= 0),
        'Stok awal harus angka 0 atau lebih (boleh desimal untuk kg/liter).',
      ),
    low_stock_threshold: integerFieldSchema({
      requiredMessage: 'Batas stok menipis wajib diisi.',
      integerMessage: 'Batas stok menipis harus bilangan bulat.',
      min: 0,
      minMessage: 'Batas stok menipis tidak boleh negatif.',
    }),
    is_active: z.boolean(),
  });
}

export interface ProductWholesaleFormValues {
  wholesale_price: NumberFieldValue;
  wholesale_min_qty: NumberFieldValue;
}

export function createProductWholesaleSchema(
  packSize: number | null,
  lastPurchaseCost: number | null,
  baseUnit: BaseUnit,
) {
  return z
    .object({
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
    })
    .superRefine((data, ctx) => {
      if (!hasPackUnit(packSize)) return;
      if (typeof data.wholesale_price !== 'number') return;

      const containerLower = packContainerLabel(baseUnit).toLowerCase();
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

export interface ProductUnitSaleFormValues {
  sale_mode: 'both' | 'unit_only' | 'pack_only';
  pack_size: NumberFieldValue;
  pack_price: NumberFieldValue;
}

export function createProductUnitSaleSchema(baseUnit: BaseUnit) {
  const container = packContainerLabel(baseUnit);
  const containerLower = container.toLowerCase();
  return z
    .object({
      sale_mode: z.enum(['both', 'unit_only', 'pack_only']),
      pack_size: z
        .union([z.number(), z.literal('')])
        .refine(
          (v) => v === '' || (Number.isSafeInteger(v) && v > 1 && v <= 10000),
          `Isi per ${containerLower} harus bilangan bulat antara 2 sampai 10.000, atau kosongkan.`,
        ),
      pack_price: z
        .union([z.number(), z.literal('')])
        .refine(
          (v) => v === '' || (Number.isSafeInteger(v) && v >= 0),
          `Harga per ${containerLower} harus bilangan bulat Rupiah 0 atau lebih, atau kosongkan.`,
        ),
    })
    .superRefine((data, ctx) => {
      if (data.sale_mode !== 'unit_only' && (data.pack_size === '' || !hasPackUnit(data.pack_size))) {
        const modeLabel = data.sale_mode === 'pack_only' ? `${container} saja` : 'Unit & Satuan';
        ctx.addIssue({
          code: 'custom',
          path: ['pack_size'],
          message: `Isi per ${containerLower} wajib lebih dari 1 untuk mode ${modeLabel}.`,
        });
      }
    });
}


export interface StockAdjustmentFormValues {
  direction: 'in' | 'out';
  quantity: NumberFieldValue;
  note: string;
}

export function createStockAdjustmentSchema(currentStock: number) {
  return z
    .object({
      direction: z.enum(['in', 'out']),
      quantity: z
        .union([z.number(), z.literal('')])
        .refine(
          (v) => typeof v === 'number' && Number.isFinite(v) && v > 0,
          'Jumlah perubahan stok harus lebih dari 0 (boleh desimal untuk kg/liter).',
        ),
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

export interface ProductBarcodeFormValues {
  barcode: string;
}

export const productBarcodeSchema = z.object({
  barcode: z.string().trim().max(64, 'Barcode maksimal 64 karakter.'),
});

export interface ProductExpiryFormValues {
  expiry_date: string;
}

export const productExpirySchema = z.object({
  expiry_date: z
    .string()
    .trim()
    .refine(
      (v) => v === '' || /^\d{4}-\d{2}-\d{2}$/.test(v),
      'Format tanggal kedaluwarsa harus YYYY-MM-DD.',
    ),
});

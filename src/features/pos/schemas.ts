import { z } from 'zod';
import type { PaymentMethod } from '@/lib/db/schema';
import { formatRupiah } from '@/lib/format';
import type { NumberFieldValue } from '@/lib/form';
import type { DiscountType } from '@/lib/money';

export interface PaymentFormValues {
  paymentMethod: PaymentMethod;
  cashReceived: NumberFieldValue;
  proofChecked: boolean;
  reference: string;
}

export function createPaymentFormSchema(grandTotal: number) {
  return z
    .object({
      paymentMethod: z.enum(['cash', 'bank_transfer_manual', 'qris_manual']),
      cashReceived: z.union([z.number(), z.literal('')]),
      proofChecked: z.boolean(),
      reference: z.string().trim().max(120, 'Catatan referensi maksimal 120 karakter.'),
    })
    .superRefine((data, ctx) => {
      if (data.paymentMethod === 'cash') {
        if (data.cashReceived === '' || Number.isNaN(data.cashReceived)) {
          ctx.addIssue({
            code: 'custom',
            path: ['cashReceived'],
            message: 'Masukkan nominal uang tunai yang diterima.',
          });
          return;
        }
        if (!Number.isInteger(data.cashReceived) || data.cashReceived < 0) {
          ctx.addIssue({
            code: 'custom',
            path: ['cashReceived'],
            message: 'Nominal uang tunai harus berupa bilangan bulat.',
          });
          return;
        }
        if (data.cashReceived < grandTotal) {
          ctx.addIssue({
            code: 'custom',
            path: ['cashReceived'],
            message: `Uang diterima kurang ${formatRupiah(grandTotal - data.cashReceived)}.`,
          });
        }
      } else if (!data.proofChecked) {
        ctx.addIssue({
          code: 'custom',
          path: ['proofChecked'],
          message: 'Centang konfirmasi pemeriksaan bukti pembayaran terlebih dahulu.',
        });
      }
    });
}

export interface AdminPinFormValues {
  discountType: DiscountType;
  discountValue: NumberFieldValue;
  reason: string;
  pin: string;
}

export function createAdminPinFormSchema(
  kind: 'stock_override' | 'transaction_discount' | 'item_discount',
) {
  const isDiscount = kind === 'transaction_discount' || kind === 'item_discount';

  return z
    .object({
      discountType: z.enum(['none', 'nominal', 'percent']),
      discountValue: z.union([z.number(), z.literal('')]),
      reason: z.string().trim().max(200, 'Alasan maksimal 200 karakter.'),
      pin: z
        .string()
        .trim()
        .regex(/^\d{4,8}$/, 'PIN Admin harus berupa 4 sampai 8 digit angka.'),
    })
    .superRefine((data, ctx) => {
      if (kind === 'stock_override' && data.reason.length < 3) {
        ctx.addIssue({
          code: 'custom',
          path: ['reason'],
          message: 'Alasan pengecualian stok wajib diisi minimal 3 karakter.',
        });
      }

      if (isDiscount && data.discountType !== 'none') {
        if (data.discountValue === '' || Number.isNaN(data.discountValue)) {
          ctx.addIssue({
            code: 'custom',
            path: ['discountValue'],
            message:
              data.discountType === 'percent'
                ? 'Masukkan persentase diskon (0–100%).'
                : 'Masukkan nominal diskon dalam Rupiah.',
          });
        } else if (!Number.isInteger(data.discountValue) || data.discountValue < 0) {
          ctx.addIssue({
            code: 'custom',
            path: ['discountValue'],
            message: 'Nilai diskon harus bilangan bulat dan tidak boleh negatif.',
          });
        } else if (data.discountType === 'percent' && data.discountValue > 100) {
          ctx.addIssue({
            code: 'custom',
            path: ['discountValue'],
            message: 'Diskon persen maksimal 100%.',
          });
        }

        if ((data.discountValue === '' || data.discountValue > 0) && data.reason.length < 3) {
          ctx.addIssue({
            code: 'custom',
            path: ['reason'],
            message: 'Alasan pemberian diskon wajib diisi minimal 3 karakter.',
          });
        }
      }
    });
}

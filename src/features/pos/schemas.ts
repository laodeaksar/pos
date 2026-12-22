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
  /** Mode utang resmi (hanya dirender saat fitur Utang Pelanggan aktif). */
  creditMode?: boolean;
  creditCustomerId?: string;
  newCreditCustomerName?: string;
  newCreditCustomerPhone?: string;
}

export function createPaymentFormSchema(grandTotal: number) {
  return z
    .object({
      paymentMethod: z.enum(['cash', 'bank_transfer_manual', 'qris_manual']),
      cashReceived: z.union([z.number(), z.literal('')]),
      proofChecked: z.boolean(),
      reference: z.string().trim().max(120, 'Catatan referensi maksimal 120 karakter.'),
      creditMode: z.boolean().optional().default(false),
      creditCustomerId: z.string().optional().default(''),
      newCreditCustomerName: z.string().trim().max(120).optional().default(''),
      newCreditCustomerPhone: z.string().trim().max(20).optional().default(''),
    })
    .superRefine((data, ctx) => {
      if (data.creditMode) {
        // Bayar sebagian resmi: uang diterima < total, sisanya utang
        // pelanggan yang dipilih/dibuat. Di luar mode ini pembayaran
        // kurang tetap ditolak seperti MVP.
        if (data.cashReceived === '' || Number.isNaN(data.cashReceived)) {
          ctx.addIssue({
            code: 'custom',
            path: ['cashReceived'],
            message: 'Masukkan nominal uang diterima (boleh 0 bila seluruhnya utang).',
          });
        } else if (!Number.isInteger(data.cashReceived) || data.cashReceived < 0) {
          ctx.addIssue({
            code: 'custom',
            path: ['cashReceived'],
            message: 'Nominal uang diterima harus bilangan bulat minimal 0.',
          });
        } else if (data.cashReceived >= grandTotal) {
          ctx.addIssue({
            code: 'custom',
            path: ['cashReceived'],
            message: 'Uang diterima mencapai total; selesaikan sebagai transaksi lunas.',
          });
        }
        const isNewCustomer = data.creditCustomerId === '__new';
        if (!data.creditCustomerId) {
          ctx.addIssue({
            code: 'custom',
            path: ['creditCustomerId'],
            message: 'Pilih pelanggan utang atau buat pelanggan baru.',
          });
        } else if (isNewCustomer && data.newCreditCustomerName.length < 2) {
          ctx.addIssue({
            code: 'custom',
            path: ['newCreditCustomerName'],
            message: 'Nama pelanggan baru minimal 2 karakter.',
          });
        }
        if (
          isNewCustomer &&
          data.newCreditCustomerPhone !== '' &&
          !/^[0-9+\-\s()]{6,20}$/.test(data.newCreditCustomerPhone)
        ) {
          ctx.addIssue({
            code: 'custom',
            path: ['newCreditCustomerPhone'],
            message: 'Nomor telepon pelanggan tidak valid.',
          });
        }
        const received = data.cashReceived === '' ? 0 : data.cashReceived;
        if (data.paymentMethod !== 'cash' && received > 0 && !data.proofChecked) {
          ctx.addIssue({
            code: 'custom',
            path: ['proofChecked'],
            message: 'Centang konfirmasi pemeriksaan bukti pembayaran terlebih dahulu.',
          });
        }
        return;
      }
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

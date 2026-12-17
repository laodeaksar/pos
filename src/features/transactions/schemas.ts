import { z } from 'zod';

export interface RefundFormValues {
  qtyByItemId: Record<string, number>;
  reason: string;
  pin: string;
}

export const refundFormSchema = z
  .object({
    qtyByItemId: z.record(z.string(), z.number().int().min(0)),
    reason: z
      .string()
      .trim()
      .min(3, 'Alasan refund wajib diisi minimal 3 karakter.')
      .max(200, 'Alasan refund maksimal 200 karakter.'),
    pin: z
      .string()
      .trim()
      .regex(/^\d{4,8}$/, 'PIN Admin harus berupa 4 sampai 8 digit angka.'),
  })
  .superRefine((data, ctx) => {
    const totalSelected = Object.values(data.qtyByItemId).reduce((acc, qty) => acc + qty, 0);
    if (totalSelected <= 0) {
      ctx.addIssue({
        code: 'custom',
        path: ['qtyByItemId'],
        message: 'Pilih minimal 1 item barang yang akan direfund.',
      });
    }
  });

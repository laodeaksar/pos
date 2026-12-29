import { z } from 'zod';
import type { BadgeVariant } from '@/components/ui';
import type {
  CustomerCreditRecord,
  CustomerCreditStatus,
  PaymentMethod,
} from '@/lib/db/schema';
import { integerFieldSchema, toIntegerOrDefault, type NumberFieldValue } from '@/lib/form';
import { PHONE_ERROR_MESSAGE, isValidIndonesianPhone } from '@/lib/phone';

export type CreditStatusFilter = 'all' | CustomerCreditStatus;

export const CREDIT_STATUS_LABELS: Record<CustomerCreditStatus, string> = {
  unpaid: 'Belum dibayar',
  partially_paid: 'Dibayar sebagian',
  settled: 'Lunas',
};

export const CREDIT_STATUS_BADGE_VARIANT: Record<CustomerCreditStatus, BadgeVariant> = {
  unpaid: 'warning',
  partially_paid: 'info',
  settled: 'success',
};

export const CREDIT_METHOD_LABELS: Record<PaymentMethod, string> = {
  cash: 'Tunai',
  bank_transfer_manual: 'Transfer Manual',
  qris_manual: 'QRIS Manual',
};

export function filterCustomerCredits(
  credits: CustomerCreditRecord[],
  filters: { search: string; status: CreditStatusFilter },
): CustomerCreditRecord[] {
  const query = filters.search.trim().toLowerCase();
  return credits.filter((credit) => {
    if (filters.status !== 'all' && credit.status !== filters.status) {
      return false;
    }
    if (!query) return true;
    const nameMatch = credit.customer_name_snapshot.toLowerCase().includes(query);
    const noteMatch = (credit.note ?? '').toLowerCase().includes(query);
    const sourceLabel = credit.source === 'transaction' ? 'dari transaksi' : 'manual admin';
    const sourceMatch = sourceLabel.includes(query);
    return nameMatch || noteMatch || sourceMatch;
  });
}

export const installmentSchema = z.object({
  amount: integerFieldSchema({
    requiredMessage: 'Nominal cicilan wajib diisi.',
    integerMessage: 'Nominal cicilan harus bilangan bulat.',
  }).refine((val) => toIntegerOrDefault(val, 0) > 0, {
    message: 'Nominal cicilan harus lebih dari 0.',
  }),
  paymentMethod: z.enum(['cash', 'bank_transfer_manual', 'qris_manual']),
  note: z.string().trim().max(200, 'Catatan maksimal 200 karakter.'),
});

export const manualCreditSchema = z
  .object({
    customerId: z.string(),
    newName: z.string().trim().max(120, 'Nama pelanggan maksimal 120 karakter.'),
    newPhone: z.string().trim().max(20, 'Nomor telepon maksimal 20 karakter.'),
    amount: integerFieldSchema({
      requiredMessage: 'Nominal utang wajib diisi.',
      integerMessage: 'Nominal utang harus bilangan bulat.',
    }).refine((val) => toIntegerOrDefault(val, 0) > 0, {
      message: 'Nominal utang harus lebih dari 0.',
    }),
    dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Jatuh tempo tidak valid.'),
    note: z.string().trim().max(200, 'Catatan maksimal 200 karakter.'),
  })
  .superRefine((data, ctx) => {
    if (!data.customerId) {
      ctx.addIssue({
        code: 'custom',
        path: ['customerId'],
        message: 'Pilih pelanggan atau buat pelanggan baru.',
      });
    }
    if (data.customerId === '__new' && data.newName.length < 2) {
      ctx.addIssue({
        code: 'custom',
        path: ['newName'],
        message: 'Nama pelanggan baru minimal 2 karakter.',
      });
    }
    if (
      data.customerId === '__new' &&
      data.newPhone !== '' &&
      !isValidIndonesianPhone(data.newPhone)
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['newPhone'],
        message: PHONE_ERROR_MESSAGE,
      });
    }
  });

export const correctionCreditSchema = z.object({
  principalAmount: integerFieldSchema({
    requiredMessage: 'Pokok utang hasil koreksi wajib diisi.',
    integerMessage: 'Pokok utang harus bilangan bulat.',
  }).refine((val) => toIntegerOrDefault(val, 0) > 0, {
    message: 'Pokok utang harus lebih dari 0.',
  }),
  reason: z
    .string()
    .trim()
    .min(3, 'Alasan koreksi wajib diisi (minimal 3 karakter).')
    .max(200, 'Alasan maksimal 200 karakter.'),
});

export const deleteCreditSchema = z.object({
  reason: z
    .string()
    .trim()
    .min(3, 'Alasan menghapus utang wajib diisi (minimal 3 karakter).')
    .max(200, 'Alasan maksimal 200 karakter.'),
});

export interface InstallmentFormValues {
  amount: NumberFieldValue;
  paymentMethod: PaymentMethod;
  note: string;
}

export interface ManualCreditFormValues {
  customerId: string;
  newName: string;
  newPhone: string;
  amount: NumberFieldValue;
  dueDate: string;
  note: string;
}

export interface CorrectionCreditFormValues {
  principalAmount: NumberFieldValue;
  reason: string;
}

export interface DeleteCreditFormValues {
  reason: string;
}

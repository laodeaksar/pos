import { z } from 'zod';
import type { UserRole } from '@/lib/db/schema';
import { integerFieldSchema, type NumberFieldValue } from '@/lib/form';
import { MIN_BACKUP_PASSWORD_LENGTH } from '@/lib/password-strength';
import { PHONE_ERROR_MESSAGE, isValidIndonesianPhone } from '@/lib/phone';

export interface StoreSettingsFormValues {
  store_name: string;
  store_address: string;
  store_phone: string;
  receipt_footer: string;
  tax_enabled: boolean;
  receipt_width_mm: 58;
  tax_rate_percent: NumberFieldValue;
  default_low_stock_threshold: NumberFieldValue;
}

export const storeSettingsFormSchema = z
  .object({
    store_name: z
      .string()
      .trim()
      .min(2, 'Nama toko wajib diisi minimal 2 karakter.')
      .max(100, 'Nama toko maksimal 100 karakter.'),
    store_address: z.string().trim().max(200, 'Alamat toko maksimal 200 karakter.'),
    store_phone: z
      .string()
      .trim()
      .max(20, 'Nomor telepon maksimal 20 karakter.')
      .refine((value) => isValidIndonesianPhone(value), {
        message: PHONE_ERROR_MESSAGE,
      }),
    receipt_footer: z.string().trim().max(160, 'Pesan footer struk maksimal 160 karakter.'),
    tax_enabled: z.boolean(),
    receipt_width_mm: z.literal(58),
    tax_rate_percent: z.union([z.number(), z.literal('')]),
    default_low_stock_threshold: integerFieldSchema({
      requiredMessage: 'Batas stok menipis bawaan wajib diisi.',
      integerMessage: 'Batas stok menipis harus bilangan bulat.',
      min: 0,
      minMessage: 'Batas stok menipis bawaan tidak boleh negatif.',
    }),
  })
  .superRefine((data, ctx) => {
    if (!data.tax_enabled) return;
    if (data.tax_rate_percent === '' || Number.isNaN(data.tax_rate_percent)) {
      ctx.addIssue({
        code: 'custom',
        path: ['tax_rate_percent'],
        message: 'Masukkan tarif pajak antara 0 sampai 100%.',
      });
      return;
    }
    if (!Number.isInteger(data.tax_rate_percent)) {
      ctx.addIssue({
        code: 'custom',
        path: ['tax_rate_percent'],
        message: 'Tarif pajak harus berupa bilangan bulat.',
      });
      return;
    }
    if (data.tax_rate_percent < 0 || data.tax_rate_percent > 100) {
      ctx.addIssue({
        code: 'custom',
        path: ['tax_rate_percent'],
        message: 'Persentase pajak harus antara 0% sampai 100%.',
      });
    }
  });

export interface UserFormValues {
  name: string;
  email: string;
  role: UserRole;
  is_active: boolean;
  pin: string;
}

export function createUserFormSchema(isEdit: boolean) {
  return z
    .object({
      name: z
        .string()
        .trim()
        .min(2, 'Nama pengguna minimal 2 karakter.')
        .max(80, 'Nama pengguna maksimal 80 karakter.'),
      email: z
        .string()
        .trim()
        .refine(
          (val) => val === '' || z.string().email().safeParse(val).success,
          'Masukkan alamat email yang valid.',
        ),
      role: z.enum(['admin', 'cashier']),
      is_active: z.boolean(),
      pin: z.string().trim(),
    })
    .superRefine((data, ctx) => {
      if (!isEdit && !/^\d{6}$/.test(data.pin)) {
        ctx.addIssue({
          code: 'custom',
          path: ['pin'],
          message: 'PIN awal pengguna harus tepat 6 digit angka.',
        });
      }
    });
}

export interface ChangePinFormValues {
  newPin: string;
  confirmPin: string;
}

export const changePinFormSchema = z
  .object({
    newPin: z
      .string()
      .trim()
      .regex(/^\d{6}$/, 'PIN baru harus berupa tepat 6 digit angka.'),
    confirmPin: z
      .string()
      .trim()
      .regex(/^\d{6}$/, 'Ulangi tepat 6 digit PIN baru yang sama.'),
  })
  .superRefine((data, ctx) => {
    if (data.newPin !== data.confirmPin) {
      ctx.addIssue({
        code: 'custom',
        path: ['confirmPin'],
        message: 'Konfirmasi PIN tidak sama dengan PIN baru.',
      });
    }
  });

export interface BackupDownloadFormValues {
  password: string;
  confirmPassword: string;
}

export const backupDownloadFormSchema = z
  .object({
    password: z
      .string()
      .min(1, 'Kata sandi cadangan wajib diisi.')
      .min(
        MIN_BACKUP_PASSWORD_LENGTH,
        `Kata sandi cadangan minimal ${MIN_BACKUP_PASSWORD_LENGTH} karakter.`,
      ),
    confirmPassword: z.string().min(1, 'Ulangi kata sandi cadangan wajib diisi.'),
  })
  .superRefine((data, ctx) => {
    if (data.confirmPassword.length > 0 && data.password !== data.confirmPassword) {
      ctx.addIssue({
        code: 'custom',
        path: ['confirmPassword'],
        message: 'Konfirmasi kata sandi cadangan tidak sama.',
      });
    }
  });

export interface BackupDecryptFormValues {
  password: string;
}

export const backupDecryptFormSchema = z.object({
  password: z.string().min(1, 'Masukkan kata sandi cadangan untuk membuka file.'),
});

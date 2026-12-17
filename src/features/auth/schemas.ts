import { z } from 'zod';

const pinPattern = /^\d{4,8}$/;

export const onlineLoginSchema = z.object({
  email: z
    .string()
    .trim()
    .min(1, 'Email akun wajib diisi.')
    .email('Masukkan alamat email yang valid.'),
  password: z.string().min(6, 'Kata sandi minimal 6 karakter.'),
  initialQuickPin: z
    .string()
    .trim()
    .refine(
      (val) => val === '' || pinPattern.test(val),
      'PIN buka cepat harus berupa 4 sampai 8 digit angka.',
    ),
});

export type OnlineLoginFormValues = z.infer<typeof onlineLoginSchema>;

export const localPinLoginSchema = z.object({
  selectedUserId: z.string().min(1, 'Pilih akun pengguna terlebih dahulu.'),
  pin: z
    .string()
    .trim()
    .regex(pinPattern, 'PIN harus berupa 4 sampai 8 digit angka.'),
});

export type LocalPinLoginFormValues = z.infer<typeof localPinLoginSchema>;

export const pinUnlockSchema = z.object({
  pin: z
    .string()
    .trim()
    .regex(pinPattern, 'PIN harus berupa 4 sampai 8 digit angka.'),
});

export type PinUnlockFormValues = z.infer<typeof pinUnlockSchema>;

import { z } from 'zod';

const pinPattern = /^\d{6}$/;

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
    .regex(pinPattern, 'Buat PIN buka cepat tepat 6 digit angka.'),
});

export type OnlineLoginFormValues = z.infer<typeof onlineLoginSchema>;

export const localPinLoginSchema = z.object({
  selectedUserId: z.string().min(1, 'Pilih akun pengguna terlebih dahulu.'),
  pin: z
    .string()
    .trim()
    .regex(pinPattern, 'PIN harus berupa tepat 6 digit angka.'),
});

export type LocalPinLoginFormValues = z.infer<typeof localPinLoginSchema>;

export const pinUnlockSchema = z.object({
  pin: z
    .string()
    .trim()
    .regex(pinPattern, 'PIN harus berupa tepat 6 digit angka.'),
});

export type PinUnlockFormValues = z.infer<typeof pinUnlockSchema>;

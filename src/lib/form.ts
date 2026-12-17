import { z } from 'zod';

export type NumberFieldValue = number | '';

/**
 * Mengekstrak pesan error pertama yang ramah dibaca dari `field.state.meta.errors`
 * milik TanStack Form (mendukung objek Standard Schema / Zod maupun string biasa).
 */
export function getFieldError(errors: ReadonlyArray<unknown> | undefined): string | undefined {
  if (!errors || errors.length === 0) return undefined;

  for (const err of errors) {
    if (!err) continue;
    if (typeof err === 'string') {
      const trimmed = err.trim();
      if (trimmed) return trimmed;
      continue;
    }
    if (typeof err === 'object' && 'message' in err) {
      const msg = (err as { message?: unknown }).message;
      if (typeof msg === 'string' && msg.trim()) {
        return msg.trim();
      }
    }
  }

  return undefined;
}

export interface IntegerFieldSchemaOptions {
  requiredMessage: string;
  integerMessage?: string;
  min?: number;
  minMessage?: string;
  max?: number;
  maxMessage?: string;
}

/**
 * Skema Zod yang cocok dengan nilai `number | ''` dari komponen NumberInput.
 * Menjaga tipe form TanStack tetap bersih tanpa `as any` dan menampilkan
 * pesan validasi spesifik langsung di field.
 */
export function integerFieldSchema(options: IntegerFieldSchemaOptions) {
  const {
    requiredMessage,
    integerMessage = 'Nilai harus berupa bilangan bulat.',
    min,
    minMessage,
    max,
    maxMessage,
  } = options;

  return z.union([z.number(), z.literal('')]).superRefine((val, ctx) => {
    if (val === '' || Number.isNaN(val)) {
      ctx.addIssue({
        code: 'custom',
        message: requiredMessage,
      });
      return;
    }
    if (!Number.isInteger(val)) {
      ctx.addIssue({
        code: 'custom',
        message: integerMessage,
      });
      return;
    }
    if (min !== undefined && val < min) {
      ctx.addIssue({
        code: 'custom',
        message: minMessage ?? `Nilai minimal ${min}.`,
      });
      return;
    }
    if (max !== undefined && val > max) {
      ctx.addIssue({
        code: 'custom',
        message: maxMessage ?? `Nilai maksimal ${max}.`,
      });
    }
  });
}

/**
 * Helper aman untuk mengonversi `NumberFieldValue` yang sudah lolos validasi menjadi integer.
 */
export function toIntegerOrDefault(value: NumberFieldValue, fallback = 0): number {
  return value === '' || !Number.isFinite(value) ? fallback : Math.trunc(value);
}

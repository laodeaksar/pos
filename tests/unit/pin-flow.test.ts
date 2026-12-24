import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { localPinLoginSchema, onlineLoginSchema, pinUnlockSchema } from '@/features/auth/schemas';
import { createAdminPinFormSchema } from '@/features/pos/schemas';
import { changePinFormSchema, createUserFormSchema } from '@/features/settings/schemas';
import { refundFormSchema } from '@/features/transactions/schemas';
import { validatePinFormat } from '@/lib/db/auth.repo';
import { PIN_LENGTH, PIN_REGEX } from '@/lib/db/pin.repo';

const ROOT_DIR = path.resolve(import.meta.dirname, '../..');

describe('Kebijakan PIN tepat 6 digit & alur 2-langkah PIN Admin otomatis', () => {
  it('hanya menerima PIN tepat 6 digit angka di seluruh validator & skema', () => {
    expect(PIN_LENGTH).toBe(6);
    expect(PIN_REGEX.test('123456')).toBe(true);
    expect(PIN_REGEX.test('1234')).toBe(false);
    expect(PIN_REGEX.test('12345')).toBe(false);
    expect(PIN_REGEX.test('1234567')).toBe(false);
    expect(PIN_REGEX.test('12345678')).toBe(false);

    expect(() => validatePinFormat('1234')).toThrow('PIN harus berupa tepat 6 digit angka.');
    expect(() => validatePinFormat('12345')).toThrow('PIN harus berupa tepat 6 digit angka.');
    expect(() => validatePinFormat('1234567')).toThrow('PIN harus berupa tepat 6 digit angka.');
    expect(validatePinFormat('123456')).toBe('123456');

    expect(pinUnlockSchema.safeParse({ pin: '1234' }).success).toBe(false);
    expect(pinUnlockSchema.safeParse({ pin: '12345678' }).success).toBe(false);
    expect(pinUnlockSchema.safeParse({ pin: '123456' }).success).toBe(true);

    expect(localPinLoginSchema.safeParse({ selectedUserId: 'u1', pin: '12345' }).success).toBe(
      false,
    );
    expect(localPinLoginSchema.safeParse({ selectedUserId: 'u1', pin: '654321' }).success).toBe(
      true,
    );

    expect(
      onlineLoginSchema.safeParse({
        email: 'admin@toko.id',
        password: 'password123',
        initialQuickPin: '1234',
      }).success,
    ).toBe(false);
    expect(
      onlineLoginSchema.safeParse({
        email: 'admin@toko.id',
        password: 'password123',
        initialQuickPin: '123456',
      }).success,
    ).toBe(true);

    expect(
      createUserFormSchema(false).safeParse({
        name: 'Kasir Baru',
        email: '',
        role: 'cashier',
        is_active: true,
        pin: '1234',
      }).success,
    ).toBe(false);

    expect(
      changePinFormSchema.safeParse({
        newPin: '1234567',
        confirmPin: '1234567',
      }).success,
    ).toBe(false);
  });

  it('memisahkan langkah PIN Admin keluar dari formulir Langkah 1 Diskon, Override Stok, dan Refund', () => {
    // Skema langkah 1 tidak mewajibkan field pin
    expect(
      createAdminPinFormSchema('transaction_discount').safeParse({
        discountType: 'nominal',
        discountValue: 5000,
        reason: 'Promo member',
      }).success,
    ).toBe(true);
    expect(
      createAdminPinFormSchema('stock_override').safeParse({
        discountType: 'nominal',
        discountValue: '',
        reason: 'Stok fisik ada di rak belakang',
      }).success,
    ).toBe(true);
    expect(
      refundFormSchema.safeParse({
        qtyByItemId: { 'item-1': 1 },
        reason: 'Barang cacat',
      }).success,
    ).toBe(true);

    const adminPinModalSrc = fs.readFileSync(
      path.join(ROOT_DIR, 'src/features/pos/AdminPinModal.tsx'),
      'utf-8',
    );
    expect(adminPinModalSrc).toContain('AdminPinPromptModal');
    expect(adminPinModalSrc).not.toContain('<PasswordInput');

    const refundModalSrc = fs.readFileSync(
      path.join(ROOT_DIR, 'src/features/transactions/RefundModal.tsx'),
      'utf-8',
    );
    expect(refundModalSrc).toContain('AdminPinPromptModal');
    expect(refundModalSrc).not.toContain('<PasswordInput');
  });

  it('mengimplementasikan auto-verifikasi 6 digit + pengunci ganda + fokus ulang pada seluruh layar PIN', () => {
    const promptSrc = fs.readFileSync(
      path.join(ROOT_DIR, 'src/features/pos/AdminPinPromptModal.tsx'),
      'utf-8',
    );
    expect(promptSrc).toContain('digits.length === PIN_LENGTH');
    expect(promptSrc).toContain('verifyingRef.current');
    expect(promptSrc).toContain('inputRef.current?.focus()');
    expect(promptSrc).toContain('data-autofocus');

    const pinLockSrc = fs.readFileSync(
      path.join(ROOT_DIR, 'src/features/auth/PinLockScreen.tsx'),
      'utf-8',
    );
    expect(pinLockSrc).toContain('digits.length === PIN_LENGTH');
    expect(pinLockSrc).toContain('autoVerifyingRef.current');
    expect(pinLockSrc).toContain('pinInputRef.current?.focus()');

    const loginSrc = fs.readFileSync(
      path.join(ROOT_DIR, 'src/features/auth/LoginPage.tsx'),
      'utf-8',
    );
    expect(loginSrc).toContain('digits.length === PIN_LENGTH');
    expect(loginSrc).toContain('localAutoVerifyingRef.current');
    expect(loginSrc).toContain('localPinInputRef.current?.focus()');
  });
});

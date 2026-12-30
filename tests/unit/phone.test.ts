import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  PHONE_ERROR_MESSAGE,
  computeFormattedCursorPosition,
  countNormalizedDigitsBeforeCursor,
  formatPhoneDisplay,
  formatPhoneNumberId,
  isValidIndonesianPhone,
  normalizePhoneDigits,
  normalizeStoredPhone,
} from '@/lib/phone';
import { storeSettingsFormSchema } from '@/features/settings/schemas';
import { manualCreditSchema } from '@/features/customer-credit/customer-credit.schemas';
import { createPaymentFormSchema } from '@/features/pos/schemas';

const ROOT_DIR = path.resolve(import.meta.dirname, '../..');

function readProjectFile(relativePath: string): string {
  return fs.readFileSync(path.join(ROOT_DIR, relativePath), 'utf-8');
}

describe('Format dan validasi nomor telepon Indonesia', () => {
  it('memformat nomor HP lokal dengan pola 4-4-sisa', () => {
    expect(formatPhoneNumberId('0812')).toBe('0812');
    expect(formatPhoneNumberId('08123456')).toBe('0812-3456');
    expect(formatPhoneNumberId('0812345678')).toBe('0812-3456-78');
    expect(formatPhoneNumberId('081234567890')).toBe('0812-3456-7890');
    expect(formatPhoneNumberId('0852123456789')).toBe('0852-1234-56789');
  });

  it('mengonversi awalan +62 dan 62 ke format lokal 0', () => {
    expect(normalizePhoneDigits('+62 812 3456 7890')).toBe('081234567890');
    expect(formatPhoneNumberId('+62 812 3456 7890')).toBe('0812-3456-7890');
    expect(formatPhoneNumberId('6281234567890')).toBe('0812-3456-7890');
    expect(formatPhoneNumberId('+62 21 5551 2345')).toBe('021-5551-2345');
    // Saat masih mengetik '62' tanpa '+' atau digit ketiga, jangan diubah prematur
    expect(formatPhoneNumberId('62')).toBe('62');
    expect(formatPhoneNumberId('628')).toBe('08');
    expect(formatPhoneNumberId('+62')).toBe('0');
  });

  it('memformat telepon kabel kode area 3 digit dan 4 digit', () => {
    // 3-digit area code: 021, 022, 024, 031, 061
    expect(formatPhoneNumberId('0215551234')).toBe('021-5551-234');
    expect(formatPhoneNumberId('02155512345')).toBe('021-5551-2345');
    expect(formatPhoneNumberId('0318431234')).toBe('031-8431-234');
    expect(formatPhoneNumberId('0224231234')).toBe('022-4231-234');
    // 4-digit area code
    expect(formatPhoneNumberId('0274123456')).toBe('0274-123456');
    expect(formatPhoneNumberId('02518321234')).toBe('0251-8321-234');
  });

  it('memvalidasi nomor opsional, batas 8-14 digit lokal, dan menolak input tidak valid', () => {
    expect(isValidIndonesianPhone('')).toBe(true);
    expect(isValidIndonesianPhone('   ')).toBe(true);
    expect(isValidIndonesianPhone('0812-3456-7890')).toBe(true);
    expect(isValidIndonesianPhone('+62 812 3456 7890')).toBe(true);
    expect(isValidIndonesianPhone('021-5551-2345')).toBe(true);
    expect(isValidIndonesianPhone('0274123456')).toBe(true);
    expect(isValidIndonesianPhone('02112345')).toBe(true); // 8 digit minimum

    expect(isValidIndonesianPhone('0812345')).toBe(false); // terlalu pendek (7 digit)
    expect(isValidIndonesianPhone('081234567890123')).toBe(false); // 15 digit > 14
    expect(isValidIndonesianPhone('1234567890')).toBe(false); // tidak diawali 0 / +62
    expect(isValidIndonesianPhone('0812abc3456')).toBe(false); // mengandung huruf
  });

  it('merapikan data tersimpan dan tampilan fallback secara aman', () => {
    expect(normalizeStoredPhone('')).toBeNull();
    expect(normalizeStoredPhone('   ')).toBeNull();
    expect(normalizeStoredPhone(null)).toBeNull();
    expect(normalizeStoredPhone('+62 812 3456 7890')).toBe('0812-3456-7890');
    expect(formatPhoneDisplay('081234567890', 'Tanpa telepon')).toBe('0812-3456-7890');
    expect(formatPhoneDisplay(null, 'Tanpa telepon')).toBe('Tanpa telepon');
    expect(formatPhoneDisplay('', '-')).toBe('-');
  });

  it('menjaga posisi kursor saat auto-format dan konversi +62', () => {
    expect(countNormalizedDigitsBeforeCursor('0812-3456', 5)).toBe(4);
    expect(computeFormattedCursorPosition('0812-3456', 4)).toBe(4);
    expect(computeFormattedCursorPosition('0812-3456', 5)).toBe(6);
    expect(countNormalizedDigitsBeforeCursor('+62 812', 7)).toBe(4); // 0812
    expect(computeFormattedCursorPosition('0812', 4)).toBe(4);
  });

  it('menerapkan validator terpusat pada skema form toko, utang manual, dan kasir', () => {
    const invalidStore = storeSettingsFormSchema.safeParse({
      store_name: 'Toko Berkah',
      store_address: 'Jl. Pasar 1',
      store_phone: '0812abc',
      receipt_footer: '',
      tax_enabled: false,
      receipt_width_mm: 58,
      tax_rate_percent: 0,
      default_low_stock_threshold: 5,
    });
    expect(invalidStore.success).toBe(false);
    if (!invalidStore.success) {
      expect(invalidStore.error.issues.some((i) => i.message === PHONE_ERROR_MESSAGE)).toBe(true);
    }

    const validStore = storeSettingsFormSchema.safeParse({
      store_name: 'Toko Berkah',
      store_address: 'Jl. Pasar 1',
      store_phone: '021-5551-2345',
      receipt_footer: '',
      tax_enabled: false,
      receipt_width_mm: 58,
      tax_rate_percent: 0,
      default_low_stock_threshold: 5,
    });
    expect(validStore.success).toBe(true);

    const invalidManualCredit = manualCreditSchema.safeParse({
      customerId: '__new',
      newName: 'Ibu Ani',
      newPhone: '12345',
      amount: 10000,
      note: '',
    });
    expect(invalidManualCredit.success).toBe(false);

    const posSchema = createPaymentFormSchema(50000);
    const validPosCredit = posSchema.safeParse({
      paymentMethod: 'cash',
      cashReceived: 10000,
      proofChecked: false,
      reference: '',
      creditMode: true,
      creditCustomerId: '__new',
      newCreditCustomerName: 'Ibu Ani',
      newCreditCustomerPhone: '0812-3456-7890',
    });
    expect(validPosCredit.success).toBe(true);

    const invalidPosCredit = posSchema.safeParse({
      paymentMethod: 'cash',
      cashReceived: 10000,
      proofChecked: false,
      reference: '',
      creditMode: true,
      creditCustomerId: '__new',
      newCreditCustomerName: 'Ibu Ani',
      newCreditCustomerPhone: '08123',
    });
    expect(invalidPosCredit.success).toBe(false);
  });

  it('memakai komponen PhoneInput dan formatPhoneDisplay di seluruh layar input dan tampilan', () => {
    for (const inputFile of [
      'src/features/settings/StoreProfileTab.tsx',
      'src/features/members/MemberFormModal.tsx',
      'src/features/suppliers/SupplierFormModal.tsx',
      'src/features/customer-credit/ManualCreditModal.tsx',
      'src/features/pos/PaymentModal.tsx',
    ]) {
      expect(readProjectFile(inputFile), inputFile).toContain('<PhoneInput');
    }

    for (const displayFile of [
      'src/features/pos/ReceiptPreview.tsx',
      'src/features/reports/DailyReportPrintSheet.tsx',
      'src/features/members/MembersTab.tsx',
      'src/features/members/MemberDetailModal.tsx',
      'src/features/suppliers/SupplierMobileCards.tsx',
      'src/features/suppliers/SupplierDetailModal.tsx',
      'src/features/customer-credit/ManualCreditModal.tsx',
      'src/features/pos/PaymentModal.tsx',
      'src/features/sync/ConflictResolutionModal.tsx',
    ]) {
      expect(readProjectFile(displayFile), displayFile).toContain('formatPhoneDisplay(');
    }
  });
});

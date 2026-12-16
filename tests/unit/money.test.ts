import { describe, expect, it } from 'vitest';
import { formatNumberId, formatRupiah } from '@/lib/format';
import {
  buildQuickCashSuggestions,
  calculateCartTotals,
  calculateCashChange,
  calculateLineTotal,
} from '@/lib/money';

describe('money & formatting calculations', () => {
  it('menghitung subtotal, diskon item, diskon transaksi, dan pajak 0% bawaan dengan bilangan bulat', () => {
    const result = calculateCartTotals({
      items: [
        { unitPrice: 18500, quantity: 2, discountType: 'nominal', discountValue: 1000 },
        { unitPrice: 3500, quantity: 3, discountType: 'none', discountValue: 0 },
      ],
      transactionDiscountType: 'percent',
      transactionDiscountValue: 10,
      taxEnabled: false,
      taxRatePercent: 0,
    });

    // Item 1: 37.000 - 1.000 = 36.000; Item 2: 10.500 -> subtotal after item discount = 46.500
    // Transaction discount 10% = 4.650 -> grand total = 41.850
    expect(result.grossSubtotal).toBe(47500);
    expect(result.itemDiscountTotal).toBe(1000);
    expect(result.transactionDiscountAmount).toBe(4650);
    expect(result.discountTotal).toBe(5650);
    expect(result.taxTotal).toBe(0);
    expect(result.grandTotal).toBe(41850);
  });

  it('menghitung pajak jika diaktifkan Admin', () => {
    const result = calculateCartTotals({
      items: [{ unitPrice: 10000, quantity: 2 }],
      taxEnabled: true,
      taxRatePercent: 11,
    });

    expect(result.taxableBase).toBe(20000);
    expect(result.taxTotal).toBe(2200);
    expect(result.grandTotal).toBe(22200);
  });

  it('menolak angka pecahan (float) dan harga negatif', () => {
    expect(() => calculateLineTotal({ unitPrice: 1500.5, quantity: 1 })).toThrow();
    expect(() => calculateLineTotal({ unitPrice: -1000, quantity: 1 })).toThrow();
    expect(() => calculateLineTotal({ unitPrice: 1000, quantity: 0 })).toThrow();
  });

  it('menghitung kembalian tunai dan menolak bila uang diterima kurang', () => {
    expect(calculateCashChange(41850, 50000)).toBe(8150);
    expect(calculateCashChange(25000, 25000)).toBe(0);
    expect(() => calculateCashChange(25000, 20000)).toThrow(/kurang/i);
  });

  it('membuat saran nominal tunai cepat mulai dari uang pas', () => {
    const suggestions = buildQuickCashSuggestions(18500);
    expect(suggestions[0]).toBe(18500);
    expect(suggestions).toContain(20000);
    expect(suggestions).toContain(50000);
  });

  it('memformat Rupiah dan angka Indonesia dengan benar', () => {
    expect(formatRupiah(72000)).toBe('Rp72.000');
    expect(formatRupiah(-5000)).toBe('-Rp5.000');
    expect(formatNumberId(1250000)).toBe('1.250.000');
  });
});

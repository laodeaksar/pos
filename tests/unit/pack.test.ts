import { describe, expect, it } from 'vitest';
import { calculateLineTotal } from '@/lib/money';
import { formatQuantityWithUnit, normalizeBaseUnit, productBaseUnit } from '@/lib/unit';
import {
  convertPackPurchase,
  formatPcsAsPack,
  hasPackUnit,
  pcsToPack,
  resolvePackSalePrice,
  resolveTransactionItemPackDisplay,
} from '@/lib/pack';

describe('konversi pack/pcs', () => {
  it('pembelian pack menjadi pcs dan harga per pcs', () => {
    expect(convertPackPurchase({ packCount: 2, packPrice: 120000, pcsPerPack: 12 })).toEqual({
      quantityPcs: 24,
      unitCostPcs: 10000,
      total: 240000,
    });
  });
  it('harga pack tidak bulat dibulatkan per pcs, total tetap harga pack', () => {
    const result = convertPackPurchase({ packCount: 1, packPrice: 100000, pcsPerPack: 12 });
    expect(result.unitCostPcs).toBe(8333);
    expect(result.total).toBe(100000);
  });
  it('pcs menjadi pack untuk penjualan', () => {
    expect(pcsToPack(30, 12)).toEqual({ packs: 2, remainderPcs: 6 });
    expect(formatPcsAsPack(24, 12)).toBe('2 pack');
    expect(formatPcsAsPack(30, 12)).toBe('2 pack + 6 pcs');
    expect(formatPcsAsPack(5, null)).toBe('5 pcs');
  });

  it('menghitung harga jual pack: harga khusus opsional atau bawaan satuan x isi pack', () => {
    expect(hasPackUnit(12)).toBe(true);
    expect(hasPackUnit(1)).toBe(false);
    expect(hasPackUnit(null)).toBe(false);

    expect(resolvePackSalePrice(3500, 12, null)).toBe(42000);
    expect(resolvePackSalePrice(3500, 12, undefined)).toBe(42000);
    expect(resolvePackSalePrice(3500, 12, 40000)).toBe(40000);

    // Hitung baris dengan harga khusus pack tanpa pecahan float
    const line = calculateLineTotal({
      unitPrice: 3500,
      quantity: 24,
      packSize: 12,
      packPrice: 40000,
    });
    expect(line.grossTotal).toBe(80000);
    expect(line.lineTotal).toBe(80000);

    expect(() =>
      calculateLineTotal({
        unitPrice: 3500,
        quantity: 25,
        packSize: 12,
        packPrice: 40000,
      }),
    ).toThrow(/kelipatan isi per pack/i);
  });

  it('memformat tampilan item struk untuk penjualan pack dan pcs', () => {
    expect(
      resolveTransactionItemPackDisplay({
        quantity: 24,
        unit_price_snapshot: 3500,
        sale_unit: 'pack',
        pack_size_snapshot: 12,
        pack_price_snapshot: 40000,
      }),
    ).toEqual({
      isPackSale: true,
      packCount: 2,
      packSize: 12,
      displayPrice: 40000,
      qtySummary: '2 pack (24 pcs)',
    });

    expect(
      resolveTransactionItemPackDisplay({
        quantity: 3,
        unit_price_snapshot: 3500,
        sale_unit: 'pcs',
      }),
    ).toEqual({
      isPackSale: false,
      packCount: 0,
      packSize: null,
      displayPrice: 3500,
      qtySummary: '3 pcs',
    });
  });

  it('label satuan dasar mengikuti pilihan produk (beras kg, telur butir, minyak liter)', () => {
    expect(normalizeBaseUnit('kg')).toBe('kg');
    expect(normalizeBaseUnit(undefined)).toBe('pcs');
    expect(normalizeBaseUnit('dus')).toBe('pcs');
    expect(productBaseUnit({})).toBe('pcs');
    expect(productBaseUnit({ base_unit: 'kg' })).toBe('kg');
    expect(formatQuantityWithUnit(25, 'kg')).toBe('25 kg');

    expect(formatPcsAsPack(25, 25, 'kg')).toBe('1 karung');
    expect(formatPcsAsPack(30, 25, 'kg')).toBe('1 karung + 5 kg');
    expect(formatPcsAsPack(30, 30, 'butir')).toBe('1 rak');
    expect(formatPcsAsPack(5, null, 'butir')).toBe('5 butir');

    expect(
      resolveTransactionItemPackDisplay({
        quantity: 25,
        unit_price_snapshot: 15000,
        sale_unit: 'pack',
        base_unit_snapshot: 'kg',
        pack_size_snapshot: 25,
        pack_price_snapshot: 350000,
      }).qtySummary,
    ).toBe('1 karung (25 kg)');

    expect(
      resolveTransactionItemPackDisplay({
        quantity: 60,
        unit_price_snapshot: 2000,
        sale_unit: 'pack',
        base_unit_snapshot: 'butir',
        pack_size_snapshot: 30,
        pack_price_snapshot: 58000,
      }).qtySummary,
    ).toBe('2 rak (60 butir)');

    expect(
      resolveTransactionItemPackDisplay({
        quantity: 5,
        unit_price_snapshot: 18000,
        sale_unit: 'pack',
        base_unit_snapshot: 'liter',
        pack_size_snapshot: 5,
        pack_price_snapshot: 85000,
      }).qtySummary,
    ).toBe('1 jerigen (5 liter)');

    expect(
      resolveTransactionItemPackDisplay({
        quantity: 3,
        unit_price_snapshot: 15000,
        sale_unit: 'pcs',
        base_unit_snapshot: 'kg',
      }).qtySummary,
    ).toBe('3 kg');
  });
});

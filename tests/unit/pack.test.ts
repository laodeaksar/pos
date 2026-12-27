import { describe, expect, it } from 'vitest';
import { convertPackPurchase, formatPcsAsPack, pcsToPack } from '@/lib/pack';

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
});

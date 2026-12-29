import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  formatQuantity,
  isDecimalUnit,
  normalizeQuantity,
  quantityStep,
} from '@/lib/quantity';
import { calculateLineTotal } from '@/lib/money';
import {
  addProductToCart,
  decrementProductInCart,
  updateCartItemQuantity,
} from '@/features/pos/cart.logic';
import type { ProductRecord } from '@/lib/db/schema';

function product(overrides: Partial<ProductRecord>): ProductRecord {
  return {
    id: 'p1',
    sku: 'SMB-001',
    barcode: null,
    name: 'Beras',
    category_id: null,
    price: 14000,
    stock_on_hand: 25,
    low_stock_threshold: 5,
    is_active: true,
    version: 1,
    created_at: '2026-12-30T00:00:00.000Z',
    updated_at: '2026-12-30T00:00:00.000Z',
    deleted_at: null,
    base_unit: 'kg',
    ...overrides,
  } as ProductRecord;
}

describe('kuantitas desimal kg/liter', () => {
  it('satuan timbang/takar desimal, pcs/butir bulat', () => {
    expect(isDecimalUnit('kg')).toBe(true);
    expect(isDecimalUnit('liter')).toBe(true);
    expect(isDecimalUnit('pcs')).toBe(false);
    expect(isDecimalUnit('butir')).toBe(false);
    expect(quantityStep('kg')).toBe(0.25);
    expect(quantityStep('pcs')).toBe(1);
    expect(normalizeQuantity(0.5004, 'kg')).toBe(0.5);
    expect(normalizeQuantity(2.6, 'pcs')).toBe(3);
    expect(formatQuantity(0.5)).toBe('0,5');
    expect(formatQuantity(1.25)).toBe('1,25');
    expect(formatQuantity(25)).toBe('25');
  });

  it('total baris desimal dibulatkan ke Rupiah bulat', () => {
    expect(calculateLineTotal({ unitPrice: 14000, quantity: 0.5 }).lineTotal).toBe(7000);
    expect(calculateLineTotal({ unitPrice: 17500, quantity: 0.25 }).lineTotal).toBe(4375);
    expect(calculateLineTotal({ unitPrice: 10000, quantity: 0.333 }).lineTotal).toBe(3330);
    expect(() => calculateLineTotal({ unitPrice: 14000, quantity: 0 })).toThrow();
    expect(() => calculateLineTotal({ unitPrice: 14000, quantity: 0.0001 })).toThrow();
  });

  it('keranjang kg: tambah 1, kurangi per 0,25, set 0,5 langsung', () => {
    const beras = product({});
    let result = addProductToCart([], beras);
    expect(result.items[0]?.quantity).toBe(1);
    result = decrementProductInCart(result.items, beras);
    expect(result.items[0]?.quantity).toBe(0.75);
    result = decrementProductInCart(result.items, beras);
    expect(result.items[0]?.quantity).toBe(0.5);
    result = updateCartItemQuantity(result.items, beras, 2.5);
    expect(result.items[0]?.quantity).toBe(2.5);
    result = updateCartItemQuantity(result.items, beras, 0);
    expect(result.items).toHaveLength(0);
  });

  it('stok desimal membatasi keranjang', () => {
    const minyak = product({ base_unit: 'liter', stock_on_hand: 0.5, price: 20000 });
    const result = addProductToCart([], minyak);
    expect(result.items[0]?.quantity).toBe(0.25);
    const over = updateCartItemQuantity(result.items, minyak, 0.75);
    expect(over.exceededStock).toBe(true);
    expect(over.items[0]?.quantity).toBe(0.25);
  });

  it('indikator nilai +/- keranjang desimal tampil ringkas otomatis (grid mirror + size=1) dan bisa diketik langsung saat diklik', () => {
    const rootDir = process.cwd();
    const rowSrc = fs.readFileSync(path.join(rootDir, 'src/features/pos/CartItemRow.tsx'), 'utf8');
    const inputStylesSrc = fs.readFileSync(
      path.join(rootDir, 'src/styles/controls/input.ts'),
      'utf8',
    );

    expect(rowSrc).toContain('cartQuantityInputStyles.wrap');
    expect(rowSrc).toContain('cartQuantityInputStyles.mirror');
    expect(rowSrc).toContain('cartQuantityInputStyles.input');
    expect(rowSrc).toContain('size={1}');
    expect(rowSrc).toContain('event.currentTarget.select()');
    expect(rowSrc).toContain("event.key === 'Escape'");
    expect(rowSrc).not.toContain('u.border_default');

    expect(inputStylesSrc).toContain('export const cartQuantityInputStyles');
    expect(inputStylesSrc).toContain('display: "inline-grid"');
    expect(inputStylesSrc).toContain('minWidth: "2.25rem"');
    expect(inputStylesSrc).toContain('default: "transparent"');
    expect(inputStylesSrc).toContain('":focus": colors.primary');
  });
});

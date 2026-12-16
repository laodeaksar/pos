import { describe, expect, it } from 'vitest';
import {
  addProductToCart,
  evaluateStockViolations,
  removeCartItem,
  updateCartItemQuantity,
} from '@/features/pos/cart.logic';
import type { ProductRecord } from '@/lib/db/schema';

const sampleProduct: ProductRecord = {
  id: 'prod-1',
  sku: 'SMB-001',
  barcode: '8990001',
  name: 'Telur Ayam 1 kg',
  category_id: 'cat-1',
  price: 29000,
  stock_on_hand: 2,
  low_stock_threshold: 5,
  is_active: true,
  version: 1,
  created_at: '2026-12-16T00:00:00.000Z',
  updated_at: '2026-12-16T00:00:00.000Z',
  deleted_at: null,
};

describe('cart & stock limit rules', () => {
  it('mencegah kasir menambahkan barang melebihi stok tercatat tanpa override Admin', () => {
    const step1 = addProductToCart([], sampleProduct, false);
    expect(step1.exceededStock).toBe(false);
    expect(step1.items[0]?.quantity).toBe(1);

    const step2 = addProductToCart(step1.items, sampleProduct, false);
    expect(step2.exceededStock).toBe(false);
    expect(step2.items[0]?.quantity).toBe(2);

    const step3 = addProductToCart(step2.items, sampleProduct, false);
    expect(step3.exceededStock).toBe(true);
    expect(step3.items[0]?.quantity).toBe(2);
  });

  it('mengizinkan penambahan melebihi stok bila override Admin disetujui', () => {
    const initial = [
      {
        product_id: sampleProduct.id,
        quantity: 2,
        discount_type: 'none' as const,
        discount_value: 0,
      },
    ];
    const result = addProductToCart(initial, sampleProduct, true);
    expect(result.exceededStock).toBe(false);
    expect(result.items[0]?.quantity).toBe(3);

    const violations = evaluateStockViolations(
      result.items,
      new Map([[sampleProduct.id, sampleProduct]]),
    );
    expect(violations).toHaveLength(1);
    expect(violations[0]?.available).toBe(2);
    expect(violations[0]?.requested).toBe(3);
  });

  it('menghapus item saat jumlah dikurangi menjadi 0 atau dihapus langsung', () => {
    const items = [
      {
        product_id: sampleProduct.id,
        quantity: 1,
        discount_type: 'none' as const,
        discount_value: 0,
      },
    ];
    const decreased = updateCartItemQuantity(items, sampleProduct, 0, false);
    expect(decreased.items).toHaveLength(0);

    const removed = removeCartItem(items, sampleProduct.id);
    expect(removed).toHaveLength(0);
  });
});

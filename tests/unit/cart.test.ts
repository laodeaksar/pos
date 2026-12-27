import { describe, expect, it } from 'vitest';
import {
  addProductToCart,
  computeLiveCartTotals,
  decrementProductInCart,
  evaluateStockViolations,
  removeCartItem,
  toggleCartItemSaleUnit,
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

const packProduct: ProductRecord = {
  id: 'prod-pack',
  sku: 'MKN-010',
  barcode: '8990010',
  name: 'Mie Instan Goreng',
  category_id: 'cat-1',
  price: 3500,
  pack_size: 12,
  pack_price: 40000,
  stock_on_hand: 24,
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

  it('mengalihkan Pcs <-> Pack, menambah/mengurangi per 1 pack, dan menghitung total harga pack', () => {
    const added = addProductToCart([], packProduct, false);
    expect(added.items[0]?.quantity).toBe(1);
    expect(added.items[0]?.sale_unit).toBe('pcs');

    // Alihkan 1 pcs -> Pack = 1 pack (12 pcs)
    const toPack = toggleCartItemSaleUnit(added.items, packProduct, 'pack', false);
    expect(toPack.exceededStock).toBe(false);
    expect(toPack.items[0]?.sale_unit).toBe('pack');
    expect(toPack.items[0]?.quantity).toBe(12);

    // Tambah +1 saat mode Pack -> 2 pack (24 pcs)
    const plusOnePack = addProductToCart(toPack.items, packProduct, false);
    expect(plusOnePack.exceededStock).toBe(false);
    expect(plusOnePack.items[0]?.quantity).toBe(24);

    // Total keranjang memakai harga khusus pack Rp40.000 × 2 = Rp80.000
    const totals = computeLiveCartTotals(
      plusOnePack.items,
      new Map([[packProduct.id, packProduct]]),
      {
        transactionDiscountType: 'none',
        transactionDiscountValue: 0,
        taxEnabled: false,
        taxRatePercent: 0,
      },
    );
    expect(totals.grossSubtotal).toBe(80000);
    expect(totals.grandTotal).toBe(80000);

    // Tambah +1 lagi melebihi stok 24 pcs -> ditolak tanpa override
    const overStock = addProductToCart(plusOnePack.items, packProduct, false);
    expect(overStock.exceededStock).toBe(true);
    expect(overStock.items[0]?.quantity).toBe(24);

    // Kurangi -1 saat mode Pack -> kembali ke 1 pack (12 pcs)
    const minusOnePack = decrementProductInCart(plusOnePack.items, packProduct, false);
    expect(minusOnePack.items[0]?.quantity).toBe(12);

    // Alihkan kembali ke Pcs mempertahankan 12 pcs dan menghitung harga satuan 12 × Rp3.500 = Rp42.000
    const backToPcs = toggleCartItemSaleUnit(minusOnePack.items, packProduct, 'pcs', false);
    expect(backToPcs.items[0]?.sale_unit).toBe('pcs');
    expect(backToPcs.items[0]?.quantity).toBe(12);

    const pcsTotals = computeLiveCartTotals(
      backToPcs.items,
      new Map([[packProduct.id, packProduct]]),
      {
        transactionDiscountType: 'none',
        transactionDiscountValue: 0,
        taxEnabled: false,
        taxRatePercent: 0,
      },
    );
    expect(pcsTotals.grandTotal).toBe(42000);
  });

  it('memakai harga bawaan satuan × isi pack saat pack_price kosong dan menolak alih ke Pack jika stok kurang', () => {
    const lowStockPackProduct: ProductRecord = {
      ...packProduct,
      pack_price: null,
      stock_on_hand: 10,
    };
    const added = addProductToCart([], lowStockPackProduct, false);
    const blocked = toggleCartItemSaleUnit(added.items, lowStockPackProduct, 'pack', false);
    expect(blocked.exceededStock).toBe(true);
    expect(blocked.items[0]?.sale_unit).toBe('pcs');

    const overridden = toggleCartItemSaleUnit(added.items, lowStockPackProduct, 'pack', true);
    expect(overridden.exceededStock).toBe(false);
    expect(overridden.items[0]?.quantity).toBe(12);

    const totals = computeLiveCartTotals(
      overridden.items,
      new Map([[lowStockPackProduct.id, lowStockPackProduct]]),
      {
        transactionDiscountType: 'none',
        transactionDiscountValue: 0,
        taxEnabled: false,
        taxRatePercent: 0,
      },
    );
    expect(totals.grandTotal).toBe(42000); // 12 × 3500
  });

  it('menerapkan diskon produk hanya saat mode Pack dan menghapus diskon otomatis saat kembali ke Pcs', () => {
    const discountedPackProduct: ProductRecord = {
      ...packProduct,
      discount_percent: 10,
    };

    // Tambah ke keranjang (bawaan Pcs) -> TIDAK ada diskon
    const addedPcs = addProductToCart([], discountedPackProduct, false);
    expect(addedPcs.items[0]?.sale_unit).toBe('pcs');
    expect(addedPcs.items[0]?.discount_type).toBe('none');
    expect(addedPcs.items[0]?.discount_value).toBe(0);

    const pcsTotals = computeLiveCartTotals(
      addedPcs.items,
      new Map([[discountedPackProduct.id, discountedPackProduct]]),
      {
        transactionDiscountType: 'none',
        transactionDiscountValue: 0,
        taxEnabled: false,
        taxRatePercent: 0,
      },
    );
    expect(pcsTotals.discountTotal).toBe(0);
    expect(pcsTotals.grandTotal).toBe(3500);

    // Alihkan ke Pack -> otomatis menerapkan diskon pack 10% (Rp40.000 - Rp4.000 = Rp36.000)
    const switchedPack = toggleCartItemSaleUnit(addedPcs.items, discountedPackProduct, 'pack', false);
    expect(switchedPack.items[0]?.sale_unit).toBe('pack');
    expect(switchedPack.items[0]?.discount_type).toBe('percent');
    expect(switchedPack.items[0]?.discount_value).toBe(10);

    const packTotals = computeLiveCartTotals(
      switchedPack.items,
      new Map([[discountedPackProduct.id, discountedPackProduct]]),
      {
        transactionDiscountType: 'none',
        transactionDiscountValue: 0,
        taxEnabled: false,
        taxRatePercent: 0,
      },
    );
    expect(packTotals.grossSubtotal).toBe(40000);
    expect(packTotals.discountTotal).toBe(4000);
    expect(packTotals.grandTotal).toBe(36000);

    // Alihkan kembali ke Pcs -> diskon otomatis dicabut (12 × Rp3.500 = Rp42.000 tanpa diskon)
    const backToPcs = toggleCartItemSaleUnit(switchedPack.items, discountedPackProduct, 'pcs', false);
    expect(backToPcs.items[0]?.sale_unit).toBe('pcs');
    expect(backToPcs.items[0]?.discount_type).toBe('none');
    expect(backToPcs.items[0]?.discount_value).toBe(0);

    const backPcsTotals = computeLiveCartTotals(
      backToPcs.items,
      new Map([[discountedPackProduct.id, discountedPackProduct]]),
      {
        transactionDiscountType: 'none',
        transactionDiscountValue: 0,
        taxEnabled: false,
        taxRatePercent: 0,
      },
    );
    expect(backPcsTotals.discountTotal).toBe(0);
    expect(backPcsTotals.grandTotal).toBe(42000);
  });
});

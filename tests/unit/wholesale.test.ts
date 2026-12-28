import { describe, expect, it } from 'vitest';
import {
  addProductToCart,
  cartItemEffectivePackPricing,
  computeLiveCartTotals,
  decrementProductInCart,
  resolveCartItemEffectiveDiscount,
  toggleCartItemSaleUnit,
} from '@/features/pos/cart.logic';
import type { ProductRecord } from '@/lib/db/schema';
import {
  evaluateCartItemWholesale,
  evaluateProductWholesaleConfig,
  isWholesalePriceAbovePurchaseCost,
  normalizeAndValidateProductWholesale,
  resolvePackPurchaseCost,
} from '@/lib/wholesale';
import { processSyncPushBatch } from '@/server/sync.service';
import { InMemorySyncStore } from '@/server/sync.store';

const berasKarung: ProductRecord = {
  id: 'prod-beras',
  sku: 'BRS-025',
  barcode: '8991000025',
  name: 'Beras Pulen Premium',
  category_id: 'cat-1',
  base_unit: 'kg',
  price: 15000, // Rp15.000/kg
  pack_size: 25, // 1 karung = 25 kg
  pack_price: 365000, // Rp365.000/karung
  discount_percent: 5, // diskon kemasan 5% = Rp18.250/karung
  wholesale_price: 340000, // Rp340.000/karung
  wholesale_min_qty: 3, // minimal 3 karung (75 kg)
  last_purchase_cost: 12000, // modal Rp12.000/kg -> Rp300.000/karung
  stock_on_hand: 250,
  low_stock_threshold: 25,
  is_active: true,
  version: 1,
  created_at: '2026-12-20T00:00:00.000Z',
  updated_at: '2026-12-20T00:00:00.000Z',
  deleted_at: null,
};

describe('aturan harga grosir berbasis kemasan & batas minimum', () => {
  it('menghitung modal per kemasan dan memvalidasi harga grosir > harga beli kemasan', () => {
    expect(resolvePackPurchaseCost(12000, 25)).toBe(300000);
    expect(resolvePackPurchaseCost(null, 25)).toBeNull();
    expect(resolvePackPurchaseCost(12000, null)).toBeNull();
    expect(resolvePackPurchaseCost(12000, 1)).toBeNull();

    // Tanpa harga beli -> boleh disimpan
    expect(isWholesalePriceAbovePurchaseCost(300000, null, 25)).toBe(true);
    // Dengan harga beli: < dan === ditolak, +1 diterima
    expect(isWholesalePriceAbovePurchaseCost(299999, 12000, 25)).toBe(false);
    expect(isWholesalePriceAbovePurchaseCost(300000, 12000, 25)).toBe(false);
    expect(isWholesalePriceAbovePurchaseCost(300001, 12000, 25)).toBe(true);
  });

  it('normalizeAndValidateProductWholesale menolak batas minimum kosong atau harga grosir <= harga beli', () => {
    // Tanpa isi kemasan -> otomatis dibersihkan ke null
    expect(
      normalizeAndValidateProductWholesale({
        packSize: null,
        wholesalePrice: 340000,
        wholesaleMinQty: 3,
        lastPurchaseCost: 12000,
        baseUnit: 'kg',
      }),
    ).toEqual({ wholesale_price: null, wholesale_min_qty: null });

    // Harga grosir diisi tanpa min qty -> ditolak
    expect(() =>
      normalizeAndValidateProductWholesale({
        packSize: 25,
        wholesalePrice: 340000,
        wholesaleMinQty: null,
        lastPurchaseCost: 12000,
        baseUnit: 'kg',
      }),
    ).toThrow(/Batas minimum grosir/);

    // Harga grosir sama dengan modal karung -> ditolak
    expect(() =>
      normalizeAndValidateProductWholesale({
        packSize: 25,
        wholesalePrice: 300000,
        wholesaleMinQty: 3,
        lastPurchaseCost: 12000,
        baseUnit: 'kg',
      }),
    ).toThrow(/harus lebih besar dari harga beli per karung/);

    // Belum ada harga beli -> tetap boleh disimpan
    expect(
      normalizeAndValidateProductWholesale({
        packSize: 25,
        wholesalePrice: 300000,
        wholesaleMinQty: 3,
        lastPurchaseCost: null,
        baseUnit: 'kg',
      }),
    ).toEqual({ wholesale_price: 300000, wholesale_min_qty: 3 });
  });

  it('mode satuan dasar (kg/pcs) tidak pernah mendapat harga grosir meski jumlah besar', () => {
    const evalRetail = evaluateCartItemWholesale({
      wholesaleEnabled: true,
      saleUnit: 'pcs',
      quantity: 100, // 4 karung dalam eceran kg
      product: berasKarung,
    });
    expect(evalRetail.isPackMode).toBe(false);
    expect(evalRetail.qualifies).toBe(false);
    expect(evalRetail.remainingPacksForWholesale).toBe(0);
  });

  it('otomatis aktif saat mencapai batas minimum karung, menonaktifkan diskon kemasan otomatis, dan pulih saat turun', () => {
    const productMap = new Map([[berasKarung.id, berasKarung]]);
    const baseOpts = {
      transactionDiscountType: 'none' as const,
      transactionDiscountValue: 0,
      taxEnabled: false,
      taxRatePercent: 0,
      wholesaleEnabled: true,
    };

    // Tambah 1 kg lalu ubah ke Karung (1 karung = 25 kg, diskon pack 5% otomatis aktif)
    const step1 = addProductToCart([], berasKarung, false);
    const pack1 = toggleCartItemSaleUnit(step1.items, berasKarung, 'pack', false);
    expect(pack1.items[0]?.quantity).toBe(25);
    expect(pack1.items[0]?.discount_type).toBe('percent');
    expect(pack1.items[0]?.discount_value).toBe(5);

    const pricing1 = cartItemEffectivePackPricing(pack1.items[0]!, berasKarung, true);
    expect(pricing1.isWholesale).toBe(false);
    expect(pricing1.packPrice).toBe(365000);
    expect(pricing1.remainingPacksForWholesale).toBe(2);

    // 2 karung (< 3) masih harga karung normal + diskon 5%
    const pack2 = addProductToCart(pack1.items, berasKarung, false);
    const pricing2 = cartItemEffectivePackPricing(pack2.items[0]!, berasKarung, true);
    expect(pricing2.isWholesale).toBe(false);
    expect(pricing2.remainingPacksForWholesale).toBe(1);
    const totals2 = computeLiveCartTotals(pack2.items, productMap, baseOpts);
    expect(totals2.grossSubtotal).toBe(730000);
    expect(totals2.discountTotal).toBe(36500); // 5% dari 730.000
    expect(totals2.grandTotal).toBe(693500);

    // 3 karung (>= 3) -> grosir aktif otomatis, diskon kemasan 5% tidak digabung!
    const pack3 = addProductToCart(pack2.items, berasKarung, false);
    const pricing3 = cartItemEffectivePackPricing(pack3.items[0]!, berasKarung, true);
    expect(pricing3.isWholesale).toBe(true);
    expect(pricing3.packPrice).toBe(340000);
    expect(pricing3.remainingPacksForWholesale).toBe(0);

    const effDiscount3 = resolveCartItemEffectiveDiscount(pack3.items[0]!, berasKarung, true);
    expect(effDiscount3.suppressedByWholesale).toBe(true);
    expect(effDiscount3.discountType).toBe('none');
    expect(effDiscount3.discountValue).toBe(0);

    const totals3 = computeLiveCartTotals(pack3.items, productMap, baseOpts);
    expect(totals3.grossSubtotal).toBe(1020000); // 3 × 340.000
    expect(totals3.discountTotal).toBe(0);
    expect(totals3.grandTotal).toBe(1020000);

    // Kurangi kembali ke 2 karung -> diskon kemasan 5% dan harga karung normal aktif kembali
    const backTo2 = decrementProductInCart(pack3.items, berasKarung, false);
    const pricingBack = cartItemEffectivePackPricing(backTo2.items[0]!, berasKarung, true);
    expect(pricingBack.isWholesale).toBe(false);
    const totalsBack = computeLiveCartTotals(backTo2.items, productMap, baseOpts);
    expect(totalsBack.grandTotal).toBe(693500);
  });

  it('menonaktifkan grosir otomatis dan memunculkan peringatan jika harga beli naik >= harga grosir', () => {
    const costIncreasedProduct: ProductRecord = {
      ...berasKarung,
      last_purchase_cost: 14000, // modal karung = 350.000 > wholesale_price 340.000
    };
    const config = evaluateProductWholesaleConfig(costIncreasedProduct);
    expect(config.configured).toBe(true);
    expect(config.blockedByPurchaseCost).toBe(true);
    expect(config.isActive).toBe(false);

    const cartEval = evaluateCartItemWholesale({
      wholesaleEnabled: true,
      saleUnit: 'pack',
      quantity: 75, // 3 karung
      product: costIncreasedProduct,
    });
    expect(cartEval.meetsMinQty).toBe(true);
    expect(cartEval.qualifies).toBe(false);
    expect(cartEval.blockedByCostWarning).toBe(true);
  });

  it('server sync menolak produk dengan harga grosir <= harga beli dan menolak transaksi grosir tidak sah', async () => {
    const store = new InMemorySyncStore();
    const admin = {
      id: 'admin-1',
      email: 'admin@toko.id',
      name: 'Admin',
      role: 'admin' as const,
      storeId: 'store-1',
    };
    const cashier = {
      id: 'cashier-1',
      email: 'kasir@toko.id',
      name: 'Kasir',
      role: 'cashier' as const,
      storeId: 'store-1',
    };

    // 1) Push produk dengan harga grosir <= harga beli kemasan -> ditolak
    const badProductRes = await processSyncPushBatch(store, admin, {
      device_id: 'dev-1',
      items: [
        {
          outbox_id: 'ob-1',
          idempotency_key: 'prod-bad-1',
          entity_type: 'product',
          entity_id: berasKarung.id,
          operation: 'create',
          created_at: '2026-12-20T00:01:00.000Z',
          payload: {
            ...berasKarung,
            wholesale_price: 300000, // sama dengan 12.000 × 25
          },
        },
      ],
    });
    expect(badProductRes.results[0]?.status).toBe('rejected');

    // 2) Push produk valid -> diterima
    const okProductRes = await processSyncPushBatch(store, admin, {
      device_id: 'dev-1',
      items: [
        {
          outbox_id: 'ob-2',
          idempotency_key: 'prod-ok-1',
          entity_type: 'product',
          entity_id: berasKarung.id,
          operation: 'create',
          created_at: '2026-12-20T00:02:00.000Z',
          payload: { ...berasKarung },
        },
      ],
    });
    expect(okProductRes.results[0]?.status).toBe('accepted');

    // 3) Kasir mengirim transaksi grosir di bawah batas minimum (2 karung < 3) -> ditolak
    const underMinTxRes = await processSyncPushBatch(store, cashier, {
      device_id: 'dev-1',
      items: [
        {
          outbox_id: 'ob-3',
          idempotency_key: 'tx-under-min',
          entity_type: 'transaction',
          entity_id: 'tx-1',
          operation: 'create',
          created_at: '2026-12-20T01:00:00.000Z',
          payload: {
            transaction: {
              id: 'tx-1',
              receipt_number: 'TRX-1',
              cashier_id: cashier.id,
              device_id: 'dev-1',
              status: 'completed',
              subtotal: 680000,
              discount_total: 0,
              tax_total: 0,
              grand_total: 680000,
              payment_method: 'cash',
              amount_received: 700000,
              change_amount: 20000,
              created_at: '2026-12-20T01:00:00.000Z',
            },
            items: [
              {
                id: 'ti-1',
                transaction_id: 'tx-1',
                product_id: berasKarung.id,
                product_name_snapshot: berasKarung.name,
                sku_snapshot: berasKarung.sku,
                unit_price_snapshot: 15000,
                sale_unit: 'pack',
                base_unit_snapshot: 'kg',
                pack_size_snapshot: 25,
                pack_price_snapshot: 340000,
                price_type: 'wholesale',
                quantity: 50, // hanya 2 karung (< min 3)
                discount_amount: 0,
                line_total: 680000,
              },
            ],
            stock_movements: [
              {
                id: 'mv-1',
                product_id: berasKarung.id,
                delta: -50,
                balance_after: 200,
                reason: 'sale',
                transaction_id: 'tx-1',
                actor_id: cashier.id,
                created_at: '2026-12-20T01:00:00.000Z',
              },
            ],
          },
        },
      ],
    });
    expect(underMinTxRes.results[0]?.status).toBe('rejected');

    // 4) Kasir mengirim transaksi grosir sah (3 karung, tanpa tumpukan diskon kemasan) -> diterima
    const validTxRes = await processSyncPushBatch(store, cashier, {
      device_id: 'dev-1',
      items: [
        {
          outbox_id: 'ob-4',
          idempotency_key: 'tx-valid-wholesale',
          entity_type: 'transaction',
          entity_id: 'tx-2',
          operation: 'create',
          created_at: '2026-12-20T01:05:00.000Z',
          payload: {
            transaction: {
              id: 'tx-2',
              receipt_number: 'TRX-2',
              cashier_id: cashier.id,
              device_id: 'dev-1',
              status: 'completed',
              subtotal: 1020000,
              discount_total: 0,
              tax_total: 0,
              grand_total: 1020000,
              payment_method: 'cash',
              amount_received: 1050000,
              change_amount: 30000,
              created_at: '2026-12-20T01:05:00.000Z',
            },
            items: [
              {
                id: 'ti-2',
                transaction_id: 'tx-2',
                product_id: berasKarung.id,
                product_name_snapshot: berasKarung.name,
                sku_snapshot: berasKarung.sku,
                unit_price_snapshot: 15000,
                sale_unit: 'pack',
                base_unit_snapshot: 'kg',
                pack_size_snapshot: 25,
                pack_price_snapshot: 340000,
                price_type: 'wholesale',
                quantity: 75, // 3 karung (>= min 3)
                discount_amount: 0,
                line_total: 1020000,
              },
            ],
            stock_movements: [
              {
                id: 'mv-2',
                product_id: berasKarung.id,
                delta: -75,
                balance_after: 175,
                reason: 'sale',
                transaction_id: 'tx-2',
                actor_id: cashier.id,
                created_at: '2026-12-20T01:05:00.000Z',
              },
            ],
          },
        },
      ],
    });
    expect(validTxRes.results[0]?.status).toBe('accepted');
  });
});

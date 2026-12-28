import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { computeLiveCartTotals } from '@/features/pos/cart.logic';
import {
  createPosDatabase,
  ensureInitialLocalData,
  type PosDatabase,
} from '@/lib/db/database';
import { listProducts, updateProduct } from '@/lib/db/products.repo';
import { completeOfflineTransaction } from '@/lib/db/transactions.repo';
import { generateId } from '@/lib/ids';

describe('Gelombang A: harga grosir', () => {
  let db: PosDatabase;

  beforeEach(async () => {
    db = createPosDatabase(`pos_test_wave_a_${generateId()}`);
    await ensureInitialLocalData(db, {
      seedDemoData: true,
      demoAdminPin: '246810',
      demoCashierPin: '135790',
    });
  });

  afterEach(async () => {
    await db.delete();
  });

  async function setupWholesale(overrides?: {
    discount_percent?: number | null;
    last_purchase_cost?: number | null;
  }) {
    const products = await listProducts({ includeInactive: false }, db);
    const minyak = products.find((p) => p.sku === 'SMB-002')!; // eceran 18.500
    // Tambah stok agar cukup untuk beberapa pack (1 pack = 6 pcs, min grosir = 3 pack = 18 pcs)
    await db.products.update(minyak.id, {
      stock_on_hand: 60,
      last_purchase_cost: overrides?.last_purchase_cost ?? 15000, // modal pack = 90.000
    });
    const updated = await updateProduct(
      minyak.id,
      {
        sku: minyak.sku,
        barcode: minyak.barcode,
        name: minyak.name,
        category_id: minyak.category_id,
        price: minyak.price, // 18.500 per pcs
        pack_size: 6,
        pack_price: 108000, // 18.000/pcs dalam 1 pack
        discount_percent: overrides?.discount_percent ?? null,
        wholesale_price: 102000, // 17.000/pcs per pack (> modal pack 90.000)
        wholesale_min_qty: 3, // minimal 3 pack (18 pcs)
        low_stock_threshold: minyak.low_stock_threshold,
        is_active: true,
        actor_role: 'admin',
      },
      db,
    );
    return updated;
  }

  it('harga grosir hanya aktif otomatis pada mode kemasan saat >= batas minimum dan fitur aktif', async () => {
    const product = await setupWholesale();
    const map = new Map([[product.id, product]]);
    const base = {
      transactionDiscountType: 'none' as const,
      transactionDiscountValue: 0,
      taxEnabled: false,
      taxRatePercent: 0,
    };

    // 1) Mode eceran (pcs) 18 pcs (setara 3 pack) tetap harga eceran: 18 × 18.500 = 333.000
    const retailItems = [
      {
        product_id: product.id,
        quantity: 18,
        sale_unit: 'pcs' as const,
        discount_type: 'none' as const,
        discount_value: 0,
      },
    ];
    expect(computeLiveCartTotals(retailItems, map, { ...base, wholesaleEnabled: true }).grandTotal).toBe(333000);

    // 2) Mode pack 2 pack (< min 3 pack) pakai harga pack normal: 2 × 108.000 = 216.000
    const twoPacks = [
      {
        product_id: product.id,
        quantity: 12,
        sale_unit: 'pack' as const,
        discount_type: 'none' as const,
        discount_value: 0,
      },
    ];
    expect(computeLiveCartTotals(twoPacks, map, { ...base, wholesaleEnabled: true }).grandTotal).toBe(216000);

    // 3) Mode pack 3 pack (>= min 3 pack) otomatis pakai harga grosir: 3 × 102.000 = 306.000
    const threePacks = [
      {
        product_id: product.id,
        quantity: 18,
        sale_unit: 'pack' as const,
        discount_type: 'none' as const,
        discount_value: 0,
      },
    ];
    expect(computeLiveCartTotals(threePacks, map, { ...base, wholesaleEnabled: true }).grandTotal).toBe(306000);
    // Saat fitur grosir mati, tetap pakai harga pack normal: 3 × 108.000 = 324.000
    expect(computeLiveCartTotals(threePacks, map, { ...base, wholesaleEnabled: false }).grandTotal).toBe(324000);
  });

  it('checkout otomatis menerapkan harga grosir kemasan tanpa menggabung diskon kemasan produk', async () => {
    const product = await setupWholesale({ discount_percent: 5 });
    await db.settings.update('default', { feature_flags: { wholesale_price: true } });

    // 3 pack = 18 pcs (memenuhi min grosir 3 pack) + diskon kemasan produk 5% di keranjang
    const completed = await completeOfflineTransaction(
      {
        items: [
          {
            productId: product.id,
            quantity: 18,
            saleUnit: 'pack',
            discountType: 'percent',
            discountValue: 5,
          },
        ],
        paymentMethod: 'cash',
        amountReceived: 350000,
      },
      db,
    );
    expect(completed.transaction.subtotal).toBe(306000);
    expect(completed.transaction.discount_total).toBe(0);
    expect(completed.transaction.grand_total).toBe(306000);
    expect(completed.transaction.change_amount).toBe(44000);
    expect(completed.items[0]?.unit_price_snapshot).toBe(18500);
    expect(completed.items[0]?.pack_size_snapshot).toBe(6);
    expect(completed.items[0]?.pack_price_snapshot).toBe(102000);
    expect(completed.items[0]?.price_type).toBe('wholesale');
    expect(completed.items[0]?.discount_amount).toBe(0);
    expect(completed.items[0]?.line_total).toBe(306000);
  });

  it('harga grosir otomatis nonaktif bila harga beli naik >= harga grosir, dan penolakan saat eksplisit', async () => {
    const product = await setupWholesale();
    await db.settings.update('default', { feature_flags: { wholesale_price: true } });

    // Harga beli naik jadi 17.000/pcs -> modal 1 pack (6 pcs) = 102.000 === wholesale_price (102.000)
    await db.products.update(product.id, { last_purchase_cost: 17000 });

    // Checkout otomatis jatuh kembali ke harga pack normal (3 × 108.000 = 324.000)
    const completed = await completeOfflineTransaction(
      {
        items: [{ productId: product.id, quantity: 18, saleUnit: 'pack' }],
        paymentMethod: 'cash',
        amountReceived: 350000,
      },
      db,
    );
    expect(completed.items[0]?.price_type).toBe('retail');
    expect(completed.items[0]?.pack_price_snapshot).toBe(108000);
    expect(completed.transaction.grand_total).toBe(324000);

    // Permintaan eksplisit priceType='wholesale' ditolak
    await expect(
      completeOfflineTransaction(
        {
          items: [{ productId: product.id, quantity: 18, saleUnit: 'pack', priceType: 'wholesale' }],
          paymentMethod: 'cash',
          amountReceived: 350000,
        },
        db,
      ),
    ).rejects.toThrow(/harga beli/);
  });

  it('checkout grosir ditolak saat saklar mati atau bukan mode kemasan atau di bawah batas minimum', async () => {
    const product = await setupWholesale();
    // 1) Saklar mati
    await expect(
      completeOfflineTransaction(
        {
          items: [{ productId: product.id, quantity: 18, saleUnit: 'pack', priceType: 'wholesale' }],
          paymentMethod: 'cash',
          amountReceived: 400000,
        },
        db,
      ),
    ).rejects.toThrow(/Harga grosir/);

    await db.settings.update('default', { feature_flags: { wholesale_price: true } });
    // 2) Bukan mode kemasan (pcs)
    await expect(
      completeOfflineTransaction(
        {
          items: [{ productId: product.id, quantity: 18, saleUnit: 'pcs', priceType: 'wholesale' }],
          paymentMethod: 'cash',
          amountReceived: 400000,
        },
        db,
      ),
    ).rejects.toThrow(/pembelian per pack/);

    // 3) Di bawah batas minimum (2 pack < 3 pack)
    await expect(
      completeOfflineTransaction(
        {
          items: [{ productId: product.id, quantity: 12, saleUnit: 'pack', priceType: 'wholesale' }],
          paymentMethod: 'cash',
          amountReceived: 400000,
        },
        db,
      ),
    ).rejects.toThrow(/minimal 3 pack/);
  });

  it('menyimpan produk dengan harga grosir <= harga beli kemasan ditolak', async () => {
    const product = await setupWholesale({ last_purchase_cost: 15000 }); // modal pack = 90.000
    await expect(
      updateProduct(
        product.id,
        {
          sku: product.sku,
          barcode: product.barcode,
          name: product.name,
          category_id: product.category_id,
          price: product.price,
          pack_size: 6,
          pack_price: 108000,
          wholesale_price: 90000, // sama dengan modal pack -> wajib ditolak
          wholesale_min_qty: 3,
          low_stock_threshold: product.low_stock_threshold,
          is_active: true,
          actor_role: 'admin',
        },
        db,
      ),
    ).rejects.toThrow(/lebih besar dari harga beli/);
  });
});

import { createBundle, expandBundle } from '@/lib/db/bundles.repo';
import { runFullSyncCycle } from '@/features/sync/sync.engine';
import { processSyncPull, processSyncPushBatch } from '@/server/sync.service';
import { InMemorySyncStore } from '@/server/sync.store';
import { DEFAULT_LOCAL_ADMIN_ID, DEFAULT_LOCAL_CASHIER_ID } from '@/lib/db/database';
import { updateFeatureFlag } from '@/lib/db/auth.repo';

describe('Gelombang A: promo bundle', () => {
  let db: PosDatabase;
  beforeEach(async () => {
    db = createPosDatabase(`pos_test_wave_a_bundle_${generateId()}`);
    await ensureInitialLocalData(db, {
      seedDemoData: true,
      demoAdminPin: '246810',
      demoCashierPin: '135790',
    });
  });
  afterEach(async () => {
    await db.delete();
  });

  async function setupBundle() {
    const products = await listProducts({ includeInactive: false }, db);
    const minyak = products.find((p) => p.sku === 'SMB-002')!; // 18.500
    const gula = products.find((p) => p.sku === 'SMB-003')!; // 17.500
    const bundle = await createBundle(
      {
        name: 'Paket Dapur',
        items: [
          { product_id: minyak.id, quantity: 1 },
          { product_id: gula.id, quantity: 2 },
        ],
        package_price: 50000, // eceran 53.500, diskon paket 3.500
        actor_role: 'admin',
      },
      db,
    );
    return { minyak, gula, bundle };
  }

  it('alokasi diskon paket proporsional dan jumlah line sama harga paket', async () => {
    const { minyak, gula, bundle } = await setupBundle();
    const expansion = expandBundle(
      bundle,
      2,
      new Map([
        [minyak.id, minyak],
        [gula.id, gula],
      ]),
    );
    expect(expansion.grossTotal).toBe(107000);
    expect(expansion.packageTotal).toBe(100000);
    expect(expansion.discountTotal).toBe(7000);
    expect(expansion.lines.reduce((s, l) => s + l.lineTotal, 0)).toBe(100000);
    expect(expansion.lines.reduce((s, l) => s + l.discountAmount, 0)).toBe(7000);
  });

  it('checkout paket oleh kasir tanpa PIN diskon, stok komponen berkurang', async () => {
    const { minyak, gula, bundle } = await setupBundle();
    await db.settings.update('default', { feature_flags: { bundle_promo: true } });
    const completed = await completeOfflineTransaction(
      {
        items: [],
        bundles: [{ bundleId: bundle.id, quantity: 1 }],
        paymentMethod: 'cash',
        amountReceived: 50000,
      },
      db,
    );
    expect(completed.transaction.subtotal).toBe(53500);
    expect(completed.transaction.discount_total).toBe(3500);
    expect(completed.transaction.grand_total).toBe(50000);
    expect(completed.items).toHaveLength(2);
    expect(completed.items.every((i) => i.bundle_id === bundle.id)).toBe(true);
    expect((await db.products.get(minyak.id))?.stock_on_hand).toBe(minyak.stock_on_hand - 1);
    expect((await db.products.get(gula.id))?.stock_on_hand).toBe(gula.stock_on_hand - 2);
  });

  it('checkout paket ditolak saat saklar mati dan kasir tidak bisa membuat paket', async () => {
    const { bundle } = await setupBundle();
    await expect(
      completeOfflineTransaction(
        {
          items: [],
          bundles: [{ bundleId: bundle.id, quantity: 1 }],
          paymentMethod: 'cash',
          amountReceived: 50000,
        },
        db,
      ),
    ).rejects.toThrow(/Promo Bundle/);
    await expect(
      createBundle(
        { name: 'Paket Kasir', items: bundle.items, package_price: 1, actor_role: 'cashier' },
        db,
      ),
    ).rejects.toThrow(/Admin/);
  });

  it('sinkronisasi: paket + transaksi kasir diterima server, diskon paket terverifikasi', async () => {
    const { bundle } = await setupBundle();
    await updateFeatureFlag({ key: 'bundle_promo', enabled: true, actorRole: 'admin' }, db);
    const serverStore = new InMemorySyncStore();
    const admin = {
      id: DEFAULT_LOCAL_ADMIN_ID,
      email: 'admin@toko.local',
      name: 'Admin',
      role: 'admin' as const,
      storeId: 'store-demo-1',
    };
    const cashier = { ...admin, id: DEFAULT_LOCAL_CASHIER_ID, role: 'cashier' as const };
    // Bootstrap Admin dulu (produk/paket), baru transaksi kasir dibuat.
    await runFullSyncCycle({
      transport: {
        push: (req) => processSyncPushBatch(serverStore, admin, req),
        pull: (cursor) => processSyncPull(serverStore, admin, cursor),
      },
      database: db,
    });
    expect(serverStore.bundles.get('store-demo-1')?.has(bundle.id)).toBe(true);

    await completeOfflineTransaction(
      {
        items: [],
        bundles: [{ bundleId: bundle.id, quantity: 1 }],
        paymentMethod: 'cash',
        amountReceived: 50000,
        cashierId: DEFAULT_LOCAL_CASHIER_ID,
      },
      db,
    );
    const result = await runFullSyncCycle({
      transport: {
        push: (req) => processSyncPushBatch(serverStore, cashier, req),
        pull: (cursor) => processSyncPull(serverStore, cashier, cursor),
      },
      database: db,
    });
    expect(result.pushedRejected).toBe(0);
    const serverTxs = Array.from(serverStore.transactions.get('store-demo-1')?.values() ?? []);
    expect(serverTxs).toHaveLength(1);
    expect(serverTxs[0]?.grand_total).toBe(50000);
  });
});

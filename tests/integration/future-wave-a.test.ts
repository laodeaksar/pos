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

  async function setupWholesale() {
    const products = await listProducts({ includeInactive: false }, db);
    const minyak = products.find((p) => p.sku === 'SMB-002')!; // eceran 18.500
    const updated = await updateProduct(
      minyak.id,
      {
        sku: minyak.sku,
        barcode: minyak.barcode,
        name: minyak.name,
        category_id: minyak.category_id,
        price: minyak.price,
        wholesale_price: 17000,
        low_stock_threshold: minyak.low_stock_threshold,
        is_active: true,
        actor_role: 'admin',
      },
      db,
    );
    return updated;
  }

  it('total keranjang memakai harga grosir hanya saat fitur aktif', async () => {
    const product = await setupWholesale();
    const items = [
      {
        product_id: product.id,
        quantity: 2,
        discount_type: 'none' as const,
        discount_value: 0,
        price_type: 'wholesale' as const,
      },
    ];
    const map = new Map([[product.id, product]]);
    const base = { transactionDiscountType: 'none' as const, transactionDiscountValue: 0, taxEnabled: false, taxRatePercent: 0 };
    expect(computeLiveCartTotals(items, map, { ...base, wholesaleEnabled: true }).grandTotal).toBe(34000);
    expect(computeLiveCartTotals(items, map, { ...base, wholesaleEnabled: false }).grandTotal).toBe(37000);
  });

  it('checkout grosir menyimpan snapshot harga grosir dan total benar', async () => {
    const product = await setupWholesale();
    await db.settings.update('default', { feature_flags: { wholesale_price: true } });
    const completed = await completeOfflineTransaction(
      {
        items: [{ productId: product.id, quantity: 3, priceType: 'wholesale' }],
        paymentMethod: 'cash',
        amountReceived: 100000,
      },
      db,
    );
    expect(completed.transaction.subtotal).toBe(51000);
    expect(completed.transaction.grand_total).toBe(51000);
    expect(completed.transaction.change_amount).toBe(49000);
    expect(completed.items[0]?.unit_price_snapshot).toBe(17000);
    expect(completed.items[0]?.price_type).toBe('wholesale');
    expect(completed.items[0]?.line_total).toBe(51000);
  });

  it('checkout grosir ditolak saat saklar mati', async () => {
    const product = await setupWholesale();
    await expect(
      completeOfflineTransaction(
        {
          items: [{ productId: product.id, quantity: 1, priceType: 'wholesale' }],
          paymentMethod: 'cash',
          amountReceived: 100000,
        },
        db,
      ),
    ).rejects.toThrow(/Harga grosir/);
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

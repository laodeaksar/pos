import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { getLocalDateKey } from '@/features/reports/reports.logic';
import {
  buildAdvancedReport,
  resolveAdvancedReportPeriod,
} from '@/lib/advanced-reports';
import { updateFeatureFlag } from '@/lib/db/auth.repo';
import {
  createPosDatabase,
  DEFAULT_LOCAL_ADMIN_ID,
  DEFAULT_LOCAL_CASHIER_ID,
  ensureInitialLocalData,
  type PosDatabase,
} from '@/lib/db/database';
import { listProducts } from '@/lib/db/products.repo';
import { createOfflineRefund } from '@/lib/db/refunds.repo';
import {
  completeOfflineTransaction,
  getStoreSettings,
  listLocalHistorySnapshot,
} from '@/lib/db/transactions.repo';
import { isFeatureEnabled } from '@/lib/feature-flags';
import { generateId } from '@/lib/ids';

describe('Gelombang B: laporan lanjutan (advanced_reports)', () => {
  let db: PosDatabase;

  beforeEach(async () => {
    db = createPosDatabase(`pos_test_advanced_reports_${generateId()}`);
    await ensureInitialLocalData(db, {
      seedDemoData: true,
      demoAdminPin: '246810',
      demoCashierPin: '135790',
    });
  });

  afterEach(async () => {
    await db.delete();
  });

  async function productBySku(sku: string) {
    const products = await listProducts({ includeInactive: true }, db);
    return products.find((p) => p.sku === sku)!;
  }

  async function buildReportFromLocalData() {
    const [snapshot, products, cashiers] = await Promise.all([
      listLocalHistorySnapshot(db),
      db.products.toArray(),
      db.users_cache.toArray(),
    ]);
    return buildAdvancedReport({
      period: resolveAdvancedReportPeriod(getLocalDateKey(new Date()), 7),
      transactions: snapshot.transactions,
      items: snapshot.items,
      refunds: snapshot.refunds,
      products,
      cashiers,
    });
  }

  it('mati secara bawaan; hanya Admin yang mengaktifkan; transaksi MVP tidak berubah', async () => {
    const settings = await getStoreSettings(db);
    expect(isFeatureEnabled(settings, 'advanced_reports')).toBe(false);

    await expect(
      updateFeatureFlag(
        { key: 'advanced_reports', enabled: true, actorId: DEFAULT_LOCAL_CASHIER_ID, actorRole: 'cashier' },
        db,
      ),
    ).rejects.toThrow(/Admin/);
    expect(isFeatureEnabled(await getStoreSettings(db), 'advanced_reports')).toBe(false);

    // Transaksi berjalan seperti MVP selama saklar mati.
    const beras = await productBySku('SMB-001');
    const sale = await completeOfflineTransaction(
      {
        items: [{ productId: beras.id, quantity: 1 }],
        paymentMethod: 'cash',
        amountReceived: 100_000,
        cashierId: DEFAULT_LOCAL_CASHIER_ID,
      },
      db,
    );
    expect(sale.transaction.grand_total).toBe(72_000);

    const updated = await updateFeatureFlag(
      { key: 'advanced_reports', enabled: true, actorId: DEFAULT_LOCAL_ADMIN_ID, actorRole: 'admin' },
      db,
    );
    expect(isFeatureEnabled(updated, 'advanced_reports')).toBe(true);

    // Menonaktifkan lagi tidak menghapus data transaksi.
    const disabled = await updateFeatureFlag(
      { key: 'advanced_reports', enabled: false, actorId: DEFAULT_LOCAL_ADMIN_ID, actorRole: 'admin' },
      db,
    );
    expect(isFeatureEnabled(disabled, 'advanced_reports')).toBe(false);
    expect(await db.transactions.count()).toBe(1);
  });

  it('menghitung dari data lokal nyata: refund, margin harga beli terakhir, tanpa harga beli, prediksi', async () => {
    await updateFeatureFlag(
      { key: 'advanced_reports', enabled: true, actorId: DEFAULT_LOCAL_ADMIN_ID, actorRole: 'admin' },
      db,
    );

    const beras = await productBySku('SMB-001'); // Rp72.000, stok 24
    const air = await productBySku('MNM-001'); // Rp4.000, stok 30
    // Harga beli terakhir seolah dari pembelian supplier tercatat;
    // air sengaja dibiarkan tanpa harga beli.
    await db.products.update(beras.id, { last_purchase_cost: 60_000 });

    const sale = await completeOfflineTransaction(
      {
        items: [
          { productId: beras.id, quantity: 2 },
          { productId: air.id, quantity: 3 },
        ],
        paymentMethod: 'cash',
        amountReceived: 200_000,
        cashierId: DEFAULT_LOCAL_CASHIER_ID,
      },
      db,
    );
    expect(sale.transaction.grand_total).toBe(156_000);

    const berasItem = sale.items.find((item) => item.product_id === beras.id)!;
    await createOfflineRefund(
      {
        transactionId: sale.transaction.id,
        items: [{ transactionItemId: berasItem.id, quantity: 1 }],
        reason: 'Kemasan beras rusak',
        adminPinVerified: true,
        actorRole: 'admin',
        adminId: DEFAULT_LOCAL_ADMIN_ID,
      },
      db,
    );

    const report = await buildReportFromLocalData();
    expect(report.transactionCount).toBe(1);
    expect(report.grossSales).toBe(156_000);
    expect(report.refundTotal).toBe(72_000);
    expect(report.netSales).toBe(84_000);

    const berasRow = report.products.find((row) => row.productId === beras.id)!;
    expect(berasRow.quantitySold).toBe(1); // 2 - 1 refund
    expect(berasRow.netRevenue).toBe(72_000);
    expect(berasRow.averageUnitPrice).toBe(72_000);
    expect(berasRow.lastPurchaseCost).toBe(60_000);
    expect(berasRow.margin).toBe(12_000);

    const airRow = report.products.find((row) => row.productId === air.id)!;
    expect(airRow.quantitySold).toBe(3);
    expect(airRow.netRevenue).toBe(12_000);
    expect(airRow.margin).toBeNull(); // harga beli tidak tersedia

    // Per kasir dan per jam menjumlah ke total bersih yang sama.
    expect(report.cashiers).toHaveLength(1);
    expect(report.cashiers[0]?.cashierId).toBe(DEFAULT_LOCAL_CASHIER_ID);
    expect(report.cashiers[0]?.netTotal).toBe(84_000);
    expect(report.cashiers[0]?.itemsSold).toBe(4);
    expect(report.hourly.reduce((sum, row) => sum + row.netTotal, 0)).toBe(84_000);

    // Prediksi: beras stok kembali 23 (24 - 2 + 1 refund), terjual bersih
    // 1 dalam 7 hari; produk demo lain tanpa penjualan = tidak ada data.
    const berasForecast = report.stockForecast.find((row) => row.productId === beras.id)!;
    expect(berasForecast.stockOnHand).toBe(23);
    expect(berasForecast.quantitySold).toBe(1);
    expect(berasForecast.status).toBe('ok');
    expect(
      report.stockForecast.some(
        (row) => row.productId !== beras.id && row.productId !== air.id && row.status === 'no_sales_data',
      ),
    ).toBe(true);
  });

  it('periode tanpa transaksi menghasilkan laporan kosong dari database lokal', async () => {
    const report = await buildReportFromLocalData();
    expect(report.transactionCount).toBe(0);
    expect(report.netSales).toBe(0);
    expect(report.products).toEqual([]);
    expect(report.cashiers).toEqual([]);
    expect(report.hourly).toHaveLength(24);
    expect(report.stockForecast.length).toBeGreaterThan(0);
    expect(report.stockForecast.every((row) => row.status === 'no_sales_data')).toBe(true);
  });
});

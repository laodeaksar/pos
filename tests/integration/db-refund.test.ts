import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { computeReceiptRefundSummary } from '@/features/pos/receipt.logic';
import { buildDailyReportSummary, getLocalDateKey } from '@/features/reports/reports.logic';
import { ensureInitialLocalData, PosDatabase } from '@/lib/db/database';
import { createProduct } from '@/lib/db/products.repo';
import { createOfflineRefund } from '@/lib/db/refunds.repo';
import {
  completeOfflineTransaction,
  getTransactionDetail,
  listLocalHistorySnapshot,
} from '@/lib/db/transactions.repo';

describe('IndexedDB Refund Atomik & Persistensi Laporan Lokal', () => {
  let dbName: string;
  let db: PosDatabase;

  beforeEach(async () => {
    dbName = `pos-refund-test-${Math.random().toString(36).slice(2)}`;
    db = new PosDatabase(dbName);
    await ensureInitialLocalData(db, { seedDemoData: true, demoAdminPin: '246810', demoCashierPin: '135790' });
  });

  afterEach(async () => {
    db.close();
    await db.delete();
  });

  it('menolak refund tanpa verifikasi PIN Admin atau tanpa alasan wajib', async () => {
    const prod = await createProduct(
      {
        sku: 'RF-001',
        name: 'Teh Celup',
        category_id: null,
        price: 8_000,
        initial_stock: 10,
        low_stock_threshold: 5,
      },
      db,
    );
    const sale = await completeOfflineTransaction(
      {
        items: [{ productId: prod.id, quantity: 2 }],
        paymentMethod: 'cash',
        amountReceived: 20_000,
      },
      db,
    );

    await expect(
      createOfflineRefund(
        {
          transactionId: sale.transaction.id,
          items: [{ transactionItemId: sale.items[0]!.id, quantity: 1 }],
          reason: 'Barang rusak',
          adminPinVerified: false,
        },
        db,
      ),
    ).rejects.toThrow(/PIN Admin/i);

    await expect(
      createOfflineRefund(
        {
          transactionId: sale.transaction.id,
          items: [{ transactionItemId: sale.items[0]!.id, quantity: 1 }],
          reason: ' ',
          adminPinVerified: true,
        },
        db,
      ),
    ).rejects.toThrow(/Alasan refund wajib diisi/i);
  });

  it('memproses refund sebagian lalu penuh secara atomik, menambah stok kembali, menjaga transaksi asli utuh, dan bertahan setelah DB dibuka ulang', async () => {
    const p1 = await createProduct(
      {
        sku: 'RF-101',
        name: 'Gula Pasir 1kg',
        category_id: null,
        price: 18_000,
        initial_stock: 10,
        low_stock_threshold: 5,
      },
      db,
    );
    const p2 = await createProduct(
      {
        sku: 'RF-102',
        name: 'Kopi Sachet',
        category_id: null,
        price: 12_000,
        initial_stock: 8,
        low_stock_threshold: 5,
      },
      db,
    );

    const sale = await completeOfflineTransaction(
      {
        items: [
          { productId: p1.id, quantity: 3 }, // 54.000
          { productId: p2.id, quantity: 2 }, // 24.000
        ],
        transactionDiscountType: 'nominal',
        transactionDiscountValue: 3_000, // grand_total = 75.000
        discountAuthorizedByAdmin: true,
        discountReason: 'Promo',
        paymentMethod: 'cash',
        amountReceived: 100_000,
      },
      db,
    );

    expect(sale.transaction.grand_total).toBe(75_000);
    expect((await db.products.get(p1.id))?.stock_on_hand).toBe(7);
    expect((await db.products.get(p2.id))?.stock_on_hand).toBe(6);

    const item1 = sale.items.find((i) => i.product_id === p1.id)!;
    const item2 = sale.items.find((i) => i.product_id === p2.id)!;

    // 1. Refund sebagian: 1 unit p1
    const partial = await createOfflineRefund(
      {
        transactionId: sale.transaction.id,
        items: [{ transactionItemId: item1.id, quantity: 1 }],
        reason: 'Pembeli batal ambil 1 bungkus gula',
        adminPinVerified: true,
      },
      db,
    );

    expect(partial.updatedTransaction.status).toBe('partially_refunded');
    expect(partial.updatedTransaction.grand_total).toBe(75_000); // transaksi asli tidak diubah nilainya
    expect((await db.products.get(p1.id))?.stock_on_hand).toBe(8);
    expect(partial.movements).toHaveLength(1);
    expect(partial.movements[0]?.reason).toBe('refund');
    expect(partial.movements[0]?.delta).toBe(1);

    // Detail struk langsung memuat refund sebagian dan menghitung Total Bersih baru
    const partialReceiptDetail = await getTransactionDetail(sale.transaction.id, db);
    expect(partialReceiptDetail?.refunds).toHaveLength(1);
    const partialReceiptSummary = computeReceiptRefundSummary(partialReceiptDetail!);
    expect(partialReceiptSummary.hasRefund).toBe(true);
    expect(partialReceiptSummary.isFullRefund).toBe(false);
    expect(partialReceiptSummary.refundTotal).toBe(partial.refund.refund_total);
    expect(partialReceiptSummary.netTotal).toBe(75_000 - partial.refund.refund_total);
    expect(partialReceiptSummary.itemRefundsById[item1.id]?.refundedQty).toBe(1);

    // 2. Tolak jika mencoba refund melebihi sisa qty p1 (sisa 2, coba 3)
    await expect(
      createOfflineRefund(
        {
          transactionId: sale.transaction.id,
          items: [{ transactionItemId: item1.id, quantity: 3 }],
          reason: 'Coba lebih',
          adminPinVerified: true,
        },
        db,
      ),
    ).rejects.toThrow(/melebihi sisa/i);

    // 3. Refund seluruh sisa item (2 p1 + 2 p2) -> jadi refund penuh tepat 75.000 total
    const finalRefund = await createOfflineRefund(
      {
        transactionId: sale.transaction.id,
        items: [
          { transactionItemId: item1.id, quantity: 2 },
          { transactionItemId: item2.id, quantity: 2 },
        ],
        reason: 'Transaksi dibatalkan seluruhnya',
        adminPinVerified: true,
      },
      db,
    );

    expect(finalRefund.updatedTransaction.status).toBe('refunded');
    expect(partial.refund.refund_total + finalRefund.refund.refund_total).toBe(75_000);

    // Tutup & buka ulang IndexedDB untuk memverifikasi persistensi penuh
    db.close();
    db = new PosDatabase(dbName);

    expect((await db.products.get(p1.id))?.stock_on_hand).toBe(10);
    expect((await db.products.get(p2.id))?.stock_on_hand).toBe(8);

    const outboxRefunds = await db.outbox.where('entity_type').equals('refund').toArray();
    expect(outboxRefunds).toHaveLength(2);
    expect(new Set(outboxRefunds.map((o) => o.idempotency_key)).size).toBe(2);

    const auditRefunds = await db.audit_logs.where('action').equals('refund').toArray();
    expect(auditRefunds).toHaveLength(2);

    // Laporan harian mencerminkan penjualan bersih = 0 setelah refund penuh
    const snapshot = await listLocalHistorySnapshot(db);
    const todayKey = getLocalDateKey(sale.transaction.created_at);
    const report = buildDailyReportSummary(
      todayKey,
      snapshot.transactions,
      snapshot.items,
      snapshot.refunds,
    );
    expect(report.grossSales).toBe(75_000);
    expect(report.refundTotal).toBe(75_000);
    expect(report.netSales).toBe(0);
    expect(report.totalItemsSold).toBe(0);

    // Detail struk setelah dibuka ulang memuat kedua refund & Total Bersih = 0
    const fullReceiptDetail = await getTransactionDetail(sale.transaction.id, db);
    expect(fullReceiptDetail?.refunds).toHaveLength(2);
    const fullReceiptSummary = computeReceiptRefundSummary(fullReceiptDetail!);
    expect(fullReceiptSummary.hasRefund).toBe(true);
    expect(fullReceiptSummary.isFullRefund).toBe(true);
    expect(fullReceiptSummary.refundStatusLabel).toBe('REFUND PENUH');
    expect(fullReceiptSummary.refundTotal).toBe(75_000);
    expect(fullReceiptSummary.netTotal).toBe(0);
  });
});

import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { evaluateOfflineSession } from '@/features/auth/auth.logic';
import {
  buildDailyReportSummary,
  generateDailyReportCsv,
  getLocalDateKey,
} from '@/features/reports/reports.logic';
import { parseAndValidateBackupJson } from '@/features/settings/backup.schema';
import { runFullSyncCycle, type SyncTransport } from '@/features/sync/sync.engine';
import { exportLocalBackup, restoreLocalBackup } from '@/lib/db/backup.repo';
import {
  createPosDatabase,
  DEFAULT_LOCAL_ADMIN_ID,
  DEFAULT_LOCAL_CASHIER_ID,
  ensureInitialLocalData,
} from '@/lib/db/database';
import { adjustProductStock } from '@/lib/db/products.repo';
import { createOfflineRefund } from '@/lib/db/refunds.repo';
import {
  completeOfflineTransaction,
  getSyncStateSummary,
  listLocalHistorySnapshot,
} from '@/lib/db/transactions.repo';
import type { VerifiedServerUser } from '@/server/auth';
import { processSyncPull, processSyncPushBatch } from '@/server/sync.service';
import { InMemorySyncStore } from '@/server/sync.store';

const CASHIER_SERVER_USER: VerifiedServerUser = {
  id: DEFAULT_LOCAL_CASHIER_ID,
  email: 'kasir@toko.local',
  name: 'Kasir Utama',
  role: 'cashier',
  storeId: 'store-mvp-e2e',
};

const ADMIN_SERVER_USER: VerifiedServerUser = {
  id: DEFAULT_LOCAL_ADMIN_ID,
  email: 'admin@toko.local',
  name: 'Pemilik Toko',
  role: 'admin',
  storeId: 'store-mvp-e2e',
};

function makeTransport(store: InMemorySyncStore, user: VerifiedServerUser): SyncTransport {
  return {
    push: (req) => processSyncPushBatch(store, user, req),
    pull: (cursor) => processSyncPull(store, user, cursor),
  };
}

describe('Pengujian End-to-End Siklus MVP Offline-First (PRD §8 & ARCHITECTURE §16)', () => {
  it('memenuhi seluruh alur: transaksi offline (tunai/transfer/QRIS), buka ulang browser, hak akses, laporan harian, sinkron anti-duplikat, hingga backup & restore', async () => {
    const dbName = `test-mvp-e2e-${Math.random()}`;
    const serverStore = new InMemorySyncStore();

    // 1. Persiapan awal lokal
    let db = createPosDatabase(dbName);
    await ensureInitialLocalData(db, { seedDemoData: true, demoAdminPin: '246810', demoCashierPin: '135790' });

    const session = await db.session_meta.get('current');
    expect(evaluateOfflineSession(session).canCreateTransactions).toBe(true);

    const allProducts = await db.products.toArray();
    const beras = allProducts.find((p) => p.sku === 'SMB-001')!; // Rp 72.000, stok 24
    const minyak = allProducts.find((p) => p.sku === 'SMB-002')!; // Rp 18.500, stok 18
    const air = allProducts.find((p) => p.sku === 'MNM-001')!; // Rp 4.000, stok 30

    // 2. Transaksi offline: Tunai, Transfer Bank Manual, dan QRIS Manual
    const txCash = await completeOfflineTransaction(
      {
        items: [{ productId: beras.id, quantity: 2 }], // 144.000
        paymentMethod: 'cash',
        amountReceived: 150000,
        cashierId: DEFAULT_LOCAL_CASHIER_ID,
        deviceId: 'kasir-utama',
      },
      db,
    );
    expect(txCash.transaction.grand_total).toBe(144000);
    expect(txCash.transaction.change_amount).toBe(6000);
    expect(txCash.transaction.sync_status).toBe('pending');

    const txTransfer = await completeOfflineTransaction(
      {
        items: [{ productId: minyak.id, quantity: 3 }], // 55.500
        paymentMethod: 'bank_transfer_manual',
        paymentProofChecked: true,
        paymentReference: 'TRF-BCA-8891',
        cashierId: DEFAULT_LOCAL_CASHIER_ID,
        deviceId: 'kasir-utama',
      },
      db,
    );
    expect(txTransfer.transaction.grand_total).toBe(55500);

    const txQris = await completeOfflineTransaction(
      {
        items: [{ productId: air.id, quantity: 5 }], // 20.000
        paymentMethod: 'qris_manual',
        paymentProofChecked: true,
        paymentReference: 'QRIS-2201',
        cashierId: DEFAULT_LOCAL_CASHIER_ID,
        deviceId: 'kasir-utama',
      },
      db,
    );
    expect(txQris.transaction.grand_total).toBe(20000);

    // 3. Pembatasan hak akses Kasir: tidak boleh beri diskon tanpa Admin, tidak boleh jual melebihi stok, tidak boleh sesuaikan stok manual
    await expect(
      completeOfflineTransaction(
        {
          items: [{ productId: air.id, quantity: 1 }],
          transactionDiscountType: 'nominal',
          transactionDiscountValue: 1000,
          discountAuthorizedByAdmin: false,
          paymentMethod: 'cash',
          amountReceived: 5000,
          cashierId: DEFAULT_LOCAL_CASHIER_ID,
        },
        db,
      ),
    ).rejects.toThrow(/Diskon hanya dapat diberikan oleh Admin/i);

    await expect(
      completeOfflineTransaction(
        {
          items: [{ productId: beras.id, quantity: 999 }],
          paymentMethod: 'cash',
          amountReceived: 99999999,
          cashierId: DEFAULT_LOCAL_CASHIER_ID,
        },
        db,
      ),
    ).rejects.toThrow(/Stok tidak cukup/i);

    await expect(
      adjustProductStock(
        {
          product_id: beras.id,
          delta: 10,
          note: 'Uji tolak kasir',
          actor_id: DEFAULT_LOCAL_CASHIER_ID,
          actor_role: 'cashier',
        },
        db,
      ),
    ).rejects.toThrow(/Akses ditolak/i);

    // 4. Simulasi tutup & buka kembali browser saat masih offline
    db.close();
    db = createPosDatabase(dbName);
    await db.open();

    expect(await db.transactions.count()).toBe(3);
    expect((await db.products.get(beras.id))?.stock_on_hand).toBe(22); // 24 - 2
    expect((await db.products.get(minyak.id))?.stock_on_hand).toBe(15); // 18 - 3
    expect((await db.products.get(air.id))?.stock_on_hand).toBe(25); // 30 - 5
    expect((await getSyncStateSummary(db)).pending_count).toBe(31); // 28 bootstrap + 3 transaksi

    // 5. Laporan harian lokal & ekspor CSV cocok dengan total transaksi selesai
    const snapshotBeforeRefund = await listLocalHistorySnapshot(db);
    const todayKey = getLocalDateKey(txCash.transaction.created_at);
    const reportBeforeRefund = buildDailyReportSummary(
      todayKey,
      snapshotBeforeRefund.transactions,
      snapshotBeforeRefund.items,
      snapshotBeforeRefund.refunds,
    );
    expect(reportBeforeRefund.transactionCount).toBe(3);
    expect(reportBeforeRefund.grossSales).toBe(144000 + 55500 + 20000);
    expect(reportBeforeRefund.netSales).toBe(219500);

    const csv = generateDailyReportCsv(reportBeforeRefund, 'Toko Sembako Berkah');
    expect(csv).toContain(txCash.transaction.receipt_number);
    expect(csv).toContain('219500');

    // 6. Refund oleh Admin mengembalikan stok tanpa menghapus transaksi asli
    const qrisItem = txQris.items[0]!;
    await createOfflineRefund(
      {
        transactionId: txQris.transaction.id,
        items: [{ transactionItemId: qrisItem.id, quantity: 2 }], // refund 2 x 4000 = 8000
        reason: 'Pembeli tukar jumlah',
        adminId: DEFAULT_LOCAL_ADMIN_ID,
        adminPinVerified: true,
      },
      db,
    );

    expect((await db.products.get(air.id))?.stock_on_hand).toBe(27); // 25 + 2
    expect((await db.transactions.get(txQris.transaction.id))?.status).toBe('partially_refunded');

    const snapshotAfterRefund = await listLocalHistorySnapshot(db);
    const reportAfterRefund = buildDailyReportSummary(
      todayKey,
      snapshotAfterRefund.transactions,
      snapshotAfterRefund.items,
      snapshotAfterRefund.refunds,
    );
    expect(reportAfterRefund.refundTotal).toBe(8000);
    expect(reportAfterRefund.netSales).toBe(211500);

    // 7. Internet kembali -> sinkronisasi otomatis (Admin untuk mendukung refund + transaksi)
    const syncSummary = await runFullSyncCycle({
      transport: makeTransport(serverStore, ADMIN_SERVER_USER),
      database: db,
      deviceId: 'kasir-utama',
    });
    expect(syncSummary.ok).toBe(true);
    expect(syncSummary.pushedAccepted).toBe(33); // 28 bootstrap + 3 transaksi + 1 refund + 1 audit log
    expect((await getSyncStateSummary(db)).pending_count).toBe(0);
    expect(serverStore.transactions.get(ADMIN_SERVER_USER.storeId)?.size).toBe(3);
    expect(serverStore.refunds.get(ADMIN_SERVER_USER.storeId)?.size).toBe(1);

    // 8. Admin mengunduh cadangan JSON, simulasi reset perangkat, lalu memulihkan cadangan
    const backup = await exportLocalBackup({ actorRole: 'admin' }, db);
    const validatedBackup = parseAndValidateBackupJson(backup.jsonString);
    expect(validatedBackup.ok).toBe(true);

    // Hapus data transaksi di perangkat untuk simulasi perangkat baru/reset
    await db.transactions.clear();
    await db.transaction_items.clear();
    await db.refunds.clear();
    expect(await db.transactions.count()).toBe(0);

    // Pulihkan dari file cadangan JSON
    await restoreLocalBackup(
      {
        payload: validatedBackup.ok ? validatedBackup.payload : backup.payload,
        actorId: DEFAULT_LOCAL_ADMIN_ID,
        actorRole: 'admin',
        sourceFilename: backup.filename,
      },
      db,
    );

    // Laporan harian & stok setelah pemulihan identik 100%
    const restoredSnapshot = await listLocalHistorySnapshot(db);
    const restoredReport = buildDailyReportSummary(
      todayKey,
      restoredSnapshot.transactions,
      restoredSnapshot.items,
      restoredSnapshot.refunds,
    );
    expect(restoredReport.transactionCount).toBe(3);
    expect(restoredReport.netSales).toBe(211500);
    expect((await db.products.get(air.id))?.stock_on_hand).toBe(27);

    // Pastikan Kasir tetap tidak dapat mendorong data Admin pada server
    const cashierGuard = await processSyncPushBatch(serverStore, CASHIER_SERVER_USER, {
      device_id: 'kasir-utama',
      items: [
        {
          outbox_id: 'ob-guard',
          entity_type: 'product',
          entity_id: beras.id,
          operation: 'update',
          idempotency_key: 'guard-cashier-price',
          created_at: new Date().toISOString(),
          payload: { ...beras, price: 1000, version: 99 },
        },
      ],
    });
    expect(cashierGuard.results[0]!.status).toBe('rejected');

    await db.delete();
  });
});

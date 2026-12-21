import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { runFullSyncCycle, type SyncTransport } from '@/features/sync/sync.engine';
import {
  createPosDatabase,
  DEFAULT_LOCAL_ADMIN_ID,
  DEFAULT_LOCAL_CASHIER_ID,
  ensureInitialLocalData,
} from '@/lib/db/database';
import { createOfflineRefund } from '@/lib/db/refunds.repo';
import { completeOfflineTransaction } from '@/lib/db/transactions.repo';
import type { VerifiedServerUser } from '@/server/auth';
import { processSyncPull, processSyncPushBatch } from '@/server/sync.service';
import { InMemorySyncStore } from '@/server/sync.store';

const ADMIN_USER: VerifiedServerUser = {
  id: DEFAULT_LOCAL_ADMIN_ID,
  email: 'admin@toko.local',
  name: 'Pemilik Toko',
  role: 'admin',
  storeId: 'store-demo-1',
};

function transport(store: InMemorySyncStore): SyncTransport {
  return {
    push: (req) => processSyncPushBatch(store, ADMIN_USER, req),
    pull: (cursor) => processSyncPull(store, ADMIN_USER, cursor),
  };
}

describe('Pull riwayat & laporan (pulih setelah hapus cache)', () => {
  it('perangkat bersih mengunduh transaksi, item, dan refund tanpa duplikat', async () => {
    const db1 = createPosDatabase(`test-pull-history-1-${Math.random()}`);
    await ensureInitialLocalData(db1, {
      seedDemoData: true,
      demoAdminPin: '246810',
      demoCashierPin: '135790',
    });
    const serverStore = new InMemorySyncStore();
    const beras = (await db1.products.toArray()).find((p) => p.sku === 'SMB-001')!;

    const tx = await completeOfflineTransaction(
      {
        items: [{ productId: beras.id, quantity: 2 }],
        paymentMethod: 'cash',
        amountReceived: beras.price * 2,
        deviceId: 'device-1',
        cashierId: DEFAULT_LOCAL_CASHIER_ID,
      },
      db1,
    );
    await runFullSyncCycle({ transport: transport(serverStore), database: db1 });

    const item = (await db1.transaction_items.where('transaction_id').equals(tx.transaction.id).toArray())[0]!;
    await createOfflineRefund(
      {
        transactionId: tx.transaction.id,
        items: [{ transactionItemId: item.id, quantity: 1 }],
        reason: 'Barang rusak',
        adminPinVerified: true,
        actorRole: 'admin',
      },
      db1,
    );
    await runFullSyncCycle({ transport: transport(serverStore), database: db1 });

    // Perangkat bersih: IndexedDB kosong seperti habis hapus cache.
    const db2 = createPosDatabase(`test-pull-history-2-${Math.random()}`);
    await ensureInitialLocalData(db2);
    const summary = await runFullSyncCycle({ transport: transport(serverStore), database: db2 });

    expect(summary.ok).toBe(true);
    expect(summary.pulledTransactions).toBe(1);
    expect(summary.pulledRefunds).toBe(1);

    const restoredTx = await db2.transactions.get(tx.transaction.id);
    expect(restoredTx?.receipt_number).toBe(tx.transaction.receipt_number);
    expect(restoredTx?.status).toBe('partially_refunded');
    expect(restoredTx?.sync_status).toBe('synced');
    expect(
      await db2.transaction_items.where('transaction_id').equals(tx.transaction.id).count(),
    ).toBe(1);
    expect(await db2.refunds.count()).toBe(1);

    // Sinkron ulang tidak menggandakan riwayat.
    await runFullSyncCycle({ transport: transport(serverStore), database: db2 });
    expect(await db2.transactions.count()).toBe(1);
    expect(await db2.refunds.count()).toBe(1);

    await db1.delete();
    await db2.delete();
  });

  it('isolasi toko: riwayat toko lain tidak ikut terunduh', async () => {
    const serverStore = new InMemorySyncStore();
    const otherUser: VerifiedServerUser = { ...ADMIN_USER, storeId: 'store-lain' };
    const pull = await processSyncPull(serverStore, otherUser, null);
    expect(pull.changes.transactions).toEqual([]);
    expect(pull.changes.refunds).toEqual([]);
  });
});

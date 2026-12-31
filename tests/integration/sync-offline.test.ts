import 'fake-indexeddb/auto';
import Dexie from 'dexie';
import { describe, expect, it } from 'vitest';
import { runFullSyncCycle, type SyncTransport } from '@/features/sync/sync.engine';
import {
  createPosDatabase,
  DEFAULT_LOCAL_ADMIN_ID,
  DEFAULT_LOCAL_CASHIER_ID,
  ensureInitialLocalData,
} from '@/lib/db/database';
import { updateProduct } from '@/lib/db/products.repo';
import {
  getOutboxOverview,
  resolveSyncConflict,
  retryAllFailedOutbox,
} from '@/lib/db/sync.repo';
import { completeOfflineTransaction, getSyncStateSummary } from '@/lib/db/transactions.repo';
import type { VerifiedServerUser } from '@/server/auth';
import { processSyncPull, processSyncPushBatch } from '@/server/sync.service';
import { InMemorySyncStore } from '@/server/sync.store';

function createDirectTransport(
  store: InMemorySyncStore,
  user: VerifiedServerUser,
): SyncTransport {
  return {
    push: (req) => processSyncPushBatch(store, user, req),
    pull: (cursor) => processSyncPull(store, user, cursor),
  };
}

const ADMIN_USER: VerifiedServerUser = {
  id: DEFAULT_LOCAL_ADMIN_ID,
  email: 'admin@toko.local',
  name: 'Pemilik Toko',
  role: 'admin',
  storeId: 'store-demo-1',
};

const CASHIER_USER: VerifiedServerUser = {
  id: DEFAULT_LOCAL_CASHIER_ID,
  email: 'kasir@toko.local',
  name: 'Kasir Utama',
  role: 'cashier',
  storeId: 'store-demo-1',
};

describe('Integrasi Sinkronisasi Offline-First (Tahap 6)', () => {
  it('mendorong transaksi offline ke server dan menandai transaksi, movement, serta outbox selesai', async () => {
    const db = createPosDatabase(`test-sync-success-${Math.random()}`);
    await ensureInitialLocalData(db, { seedDemoData: true, demoAdminPin: '246810', demoCashierPin: '135790' });
    const serverStore = new InMemorySyncStore();

    const products = await db.products.toArray();
    const beras = products.find((p) => p.sku === 'SMB-001')!;

    const txResult = await completeOfflineTransaction(
      {
        items: [{ productId: beras.id, quantity: 2 }],
        paymentMethod: 'cash',
        amountReceived: beras.price * 2 + 6000,
        deviceId: 'device-kasir-1',
        cashierId: CASHIER_USER.id,
      },
      db,
    );

    expect((await getSyncStateSummary(db)).pending_count).toBe(29); // 28 bootstrap + 1 transaksi

    const summary = await runFullSyncCycle({
      transport: createDirectTransport(serverStore, ADMIN_USER),
      database: db,
      deviceId: 'device-kasir-1',
    });

    expect(summary.ok).toBe(true);
    expect(summary.pushedAccepted).toBe(29);
    expect(summary.pushedDuplicate).toBe(0);

    const syncedTx = await db.transactions.get(txResult.transaction.id);
    expect(syncedTx?.sync_status).toBe('synced');
    expect(syncedTx?.synced_at).toBeTruthy();

    const syncState = await getSyncStateSummary(db);
    expect(syncState.pending_count).toBe(0);
    expect(syncState.last_synced_at).toBeTruthy();
    expect(syncState.server_cursor).toBeTruthy();
    expect(serverStore.transactions.get(CASHIER_USER.storeId)?.size).toBe(1);

    await db.delete();
  });

  it('tidak pernah menghapus transaksi lokal saat sinkronisasi gagal dan berhasil saat dicoba ulang', async () => {
    const db = createPosDatabase(`test-sync-retry-${Math.random()}`);
    await ensureInitialLocalData(db, { seedDemoData: true, demoAdminPin: '246810', demoCashierPin: '135790' });
    const serverStore = new InMemorySyncStore();

    const product = (await db.products.toArray()).find((p) => p.sku === 'MNM-001')!;
    const txResult = await completeOfflineTransaction(
      {
        items: [{ productId: product.id, quantity: 3 }],
        paymentMethod: 'cash',
        amountReceived: 20000,
        deviceId: 'device-kasir-retry',
        cashierId: CASHIER_USER.id,
      },
      db,
    );

    const failingTransport: SyncTransport = {
      push: async () => {
        throw new Error('Koneksi internet terputus sementara.');
      },
      pull: async () => {
        throw new Error('Koneksi internet terputus sementara.');
      },
    };

    const failedCycle = await runFullSyncCycle({
      transport: failingTransport,
      database: db,
      deviceId: 'device-kasir-retry',
    });

    expect(failedCycle.ok).toBe(false);
    expect(failedCycle.error).toContain('terputus');

    // Transaksi lokal tetap utuh & outbox berstatus failed dengan attempt_count = 1
    const localTx = await db.transactions.get(txResult.transaction.id);
    expect(localTx).toBeDefined();
    expect(localTx?.sync_status).toBe('pending');

    const overviewBeforeRetry = await getOutboxOverview(10, db);
    expect(overviewBeforeRetry.failedCount).toBe(20); // batch pertama
    const failedItem = overviewBeforeRetry.recentItems.find((item) => item.status === 'failed');
    expect(failedItem?.attempt_count).toBe(1);
    expect(failedItem?.next_retry_at).toBeTruthy();

    // Pengguna menekan "Coba Sinkron Lagi" saat koneksi pulih
    const resetCount = await retryAllFailedOutbox(db);
    expect(resetCount).toBe(20);

    const recoveredCycle = await runFullSyncCycle({
      transport: createDirectTransport(serverStore, ADMIN_USER),
      database: db,
      deviceId: 'device-kasir-retry',
    });

    expect(recoveredCycle.ok).toBe(true);
    expect(recoveredCycle.pushedAccepted).toBe(29);
    expect((await db.transactions.get(txResult.transaction.id))?.sync_status).toBe('synced');
    expect((await getOutboxOverview(10, db)).failedCount).toBe(0);

    await db.delete();
  });

  it('aman terhadap pengiriman ulang (ACK hilang) tanpa membuat transaksi ganda di server', async () => {
    const db = createPosDatabase(`test-sync-idempotent-${Math.random()}`);
    await ensureInitialLocalData(db, { seedDemoData: true, demoAdminPin: '246810', demoCashierPin: '135790' });
    const serverStore = new InMemorySyncStore();

    const product = (await db.products.toArray()).find((p) => p.sku === 'MKN-001')!;
    await completeOfflineTransaction(
      {
        items: [{ productId: product.id, quantity: 4 }],
        paymentMethod: 'qris_manual',
        paymentProofChecked: true,
        paymentReference: 'QRIS-001',
        deviceId: 'device-ack-lost',
        cashierId: CASHIER_USER.id,
      },
      db,
    );

    // Simulasikan server sudah menerima push, tetapi ACK jaringan putus sebelum sampai ke perangkat
    const ackLostTransport: SyncTransport = {
      push: async (req) => {
        await processSyncPushBatch(serverStore, ADMIN_USER, req);
        throw new Error('Koneksi terputus sebelum konfirmasi diterima.');
      },
      pull: (cursor) => processSyncPull(serverStore, ADMIN_USER, cursor),
    };

    const firstAttempt = await runFullSyncCycle({
      transport: ackLostTransport,
      database: db,
      deviceId: 'device-ack-lost',
    });
    expect(firstAttempt.ok).toBe(false);
    // Batch pertama berisi data bootstrap; transaksi belum terkirim.
    expect(serverStore.transactions.get(CASHIER_USER.storeId)?.size ?? 0).toBe(0);

    // Perangkat mengirim ulang outbox yang sama
    await retryAllFailedOutbox(db);
    const secondAttempt = await runFullSyncCycle({
      transport: createDirectTransport(serverStore, ADMIN_USER),
      database: db,
      deviceId: 'device-ack-lost',
    });

    expect(secondAttempt.ok).toBe(true);
    expect(secondAttempt.pushedDuplicate).toBe(20); // batch pertama sudah diterima server
    expect(serverStore.transactions.get(CASHIER_USER.storeId)?.size).toBe(1);
    expect(serverStore.stockMovements.get(CASHIER_USER.storeId)?.size).toBe(12); // 11 stok awal + 1 penjualan
    expect((await getSyncStateSummary(db)).pending_count).toBe(0);

    await db.delete();
  });

  it('mendeteksi konflik versi produk, menolak Kasir, dan mengizinkan Admin menyelesaikan konflik beserta audit log', async () => {
    const db = createPosDatabase(`test-sync-conflict-${Math.random()}`);
    await ensureInitialLocalData(db, { seedDemoData: true, demoAdminPin: '246810', demoCashierPin: '135790' });
    const serverStore = new InMemorySyncStore();

    const minyak = (await db.products.toArray()).find((p) => p.sku === 'SMB-002')!;

    // Server sudah punya versi 2 dari perangkat lain dengan harga Rp 21.000
    await serverStore.upsertProduct(ADMIN_USER.storeId, {
      ...minyak,
      price: 21000,
      version: 2,
      updated_at: '2026-12-17T08:10:00.000Z',
    });

    // Di perangkat ini (offline), Admin mengubah harga ke Rp 19.500 (versi lokal juga naik ke 2)
    await updateProduct(
      minyak.id,
      {
        sku: minyak.sku,
        barcode: minyak.barcode,
        name: minyak.name,
        category_id: minyak.category_id,
        price: 19500,
        low_stock_threshold: minyak.low_stock_threshold,
        is_active: minyak.is_active,
      },
      db,
    );

    const firstCycle = await runFullSyncCycle({
      transport: createDirectTransport(serverStore, ADMIN_USER),
      database: db,
      deviceId: 'device-admin-1',
    });

    expect(firstCycle.pushedConflict).toBe(2); // create v1 dan update v2 sama-sama konflik
    const overview = await getOutboxOverview(10, db);
    expect(overview.openConflictCount).toBe(1);
    const conflict = overview.openConflicts[0]!;
    expect(conflict.entity_id).toBe(minyak.id);

    // Kasir tidak boleh menyelesaikan konflik
    await expect(
      resolveSyncConflict(
        {
          conflictId: conflict.id,
          resolution: 'keep_local',
          actorId: CASHIER_USER.id,
          actorRole: 'cashier',
        },
        db,
      ),
    ).rejects.toThrow(/Akses ditolak/i);

    // Admin memilih "Pakai Versi Perangkat" -> naik ke versi 3 & tercatat di audit_logs
    await resolveSyncConflict(
      {
        conflictId: conflict.id,
        resolution: 'keep_local',
        actorId: ADMIN_USER.id,
        actorRole: 'admin',
      },
      db,
    );

    const auditLogs = await db.audit_logs.where('action').equals('conflict_resolved').toArray();
    expect(auditLogs).toHaveLength(1);
    expect(auditLogs[0]?.entity_id).toBe(minyak.id);

    // Sinkronisasi ulang mendorong versi 3 ke server tanpa konflik
    const secondCycle = await runFullSyncCycle({
      transport: createDirectTransport(serverStore, ADMIN_USER),
      database: db,
      deviceId: 'device-admin-1',
    });

    expect(secondCycle.ok).toBe(true);
    expect(secondCycle.pushedAccepted).toBe(2); // versi produk + audit log resolusi konflik
    expect((await serverStore.getProduct(ADMIN_USER.storeId, minyak.id))?.price).toBe(19500);
    expect((await serverStore.getProduct(ADMIN_USER.storeId, minyak.id))?.version).toBe(3);

    await db.delete();
  });

  it('menjumlahkan perubahan stok lintas perangkat (multi-device stock movement summation) tanpa saling menimpa', async () => {
    const dbA = createPosDatabase(`test-device-a-${Math.random()}`);
    const dbB = createPosDatabase(`test-device-b-${Math.random()}`);
    await ensureInitialLocalData(dbA, { seedDemoData: true, demoAdminPin: '246810', demoCashierPin: '135790' });
    await ensureInitialLocalData(dbB, { seedDemoData: true, demoAdminPin: '246810', demoCashierPin: '135790' });

    const serverStore = new InMemorySyncStore();

    // Samakan 1 produk dengan stok awal 20 di kedua perangkat & server
    const baseProductId = 'shared-product-gula';
    const baseInitMoveId = 'shared-init-move-gula';
    const baseTime = '2026-12-17T07:00:00.000Z';

    const sharedProduct = {
      id: baseProductId,
      sku: 'SHR-001',
      barcode: '8999000111222',
      name: 'Gula Pasir Bersama 1 kg',
      category_id: null,
      price: 17000,
      stock_on_hand: 20,
      low_stock_threshold: 5,
      is_active: true,
      version: 1,
      created_at: baseTime,
      updated_at: baseTime,
      deleted_at: null,
    };

    const initMovement = {
      id: baseInitMoveId,
      product_id: baseProductId,
      delta: 20,
      balance_after: 20,
      reason: 'initial' as const,
      transaction_id: null,
      actor_id: ADMIN_USER.id,
      note: 'Stok awal bersama',
      created_at: baseTime,
      sync_status: 'synced' as const,
    };

    await dbA.products.put({ ...sharedProduct });
    await dbA.stock_movements.put({ ...initMovement });
    await dbB.products.put({ ...sharedProduct });
    await dbB.stock_movements.put({ ...initMovement });
    await serverStore.upsertProduct(ADMIN_USER.storeId, { ...sharedProduct });
    await serverStore.appendStockMovement(ADMIN_USER.storeId, { ...initMovement });

    // Perangkat A (offline) menjual 3 unit -> stok lokal A jadi 17
    await completeOfflineTransaction(
      {
        items: [{ productId: baseProductId, quantity: 3 }],
        paymentMethod: 'cash',
        amountReceived: 60000,
        deviceId: 'device-A',
        cashierId: CASHIER_USER.id,
      },
      dbA,
    );

    // Perangkat B (offline) menjual 2 unit -> stok lokal B jadi 18
    await completeOfflineTransaction(
      {
        items: [{ productId: baseProductId, quantity: 2 }],
        paymentMethod: 'cash',
        amountReceived: 50000,
        deviceId: 'device-B',
        cashierId: CASHIER_USER.id,
      },
      dbB,
    );

    expect((await dbA.products.get(baseProductId))?.stock_on_hand).toBe(17);
    expect((await dbB.products.get(baseProductId))?.stock_on_hand).toBe(18);

    // Kedua perangkat kembali online dan sinkronisasi
    await runFullSyncCycle({
      transport: createDirectTransport(serverStore, CASHIER_USER),
      database: dbA,
      deviceId: 'device-A',
    });
    await runFullSyncCycle({
      transport: createDirectTransport(serverStore, CASHIER_USER),
      database: dbB,
      deviceId: 'device-B',
    });
    // Perangkat A melakukan pull lagi untuk mengambil movement dari Perangkat B
    await runFullSyncCycle({
      transport: createDirectTransport(serverStore, CASHIER_USER),
      database: dbA,
      deviceId: 'device-A',
    });

    // Stok akhir di KEDUA perangkat harus tepat 20 - 3 - 2 = 15!
    expect((await dbA.products.get(baseProductId))?.stock_on_hand).toBe(15);
    expect((await dbB.products.get(baseProductId))?.stock_on_hand).toBe(15);

    await dbA.delete();
    await dbB.delete();
  });

  it('menjaga transaksi dan antrean outbox lama tetap utuh saat migrasi non-destruktif Dexie v2 ke v3', async () => {
    const dbName = `test-dexie-v2-to-v3-${Math.random()}`;

    // Buat database versi 2 lama berisi transaksi & outbox pending
    const legacyDb = new Dexie(dbName);
    legacyDb.version(2).stores({
      categories: 'id, name, is_active, deleted_at, updated_at',
      products: 'id, &sku, barcode, name, category_id, is_active, deleted_at, updated_at',
      stock_movements: 'id, product_id, transaction_id, reason, sync_status, created_at',
      transactions:
        'id, &receipt_number, cashier_id, status, payment_method, sync_status, created_at',
      transaction_items: 'id, transaction_id, product_id',
      refunds: 'id, transaction_id, sync_status, created_at',
      outbox: 'id, &idempotency_key, entity_type, entity_id, status, created_at',
      settings: 'id',
      users_cache: 'id, role, is_active',
      session_meta: 'id',
      sync_state: 'id',
      audit_logs: 'id, action, entity_id, created_at',
      cart_draft: 'id',
    });

    await legacyDb.open();
    await legacyDb.table('transactions').add({
      id: 'legacy-tx-1',
      receipt_number: 'TRX-LEGACY-0001',
      cashier_id: DEFAULT_LOCAL_CASHIER_ID,
      device_id: 'legacy-dev',
      status: 'completed',
      subtotal: 15000,
      discount_total: 0,
      tax_total: 0,
      grand_total: 15000,
      payment_method: 'cash',
      amount_received: 20000,
      change_amount: 5000,
      payment_reference: null,
      created_at: '2026-12-16T10:00:00.000Z',
      sync_status: 'pending',
      synced_at: null,
    });
    await legacyDb.table('outbox').add({
      id: 'legacy-ob-1',
      entity_type: 'transaction',
      entity_id: 'legacy-tx-1',
      operation: 'create',
      payload: {},
      idempotency_key: 'tx:create:legacy-tx-1',
      attempt_count: 0,
      last_error: null,
      next_retry_at: null,
      created_at: '2026-12-16T10:00:00.000Z',
      status: 'pending',
    });
    legacyDb.close();

    // Buka dengan PosDatabase v3
    const upgradedDb = createPosDatabase(dbName);
    await upgradedDb.open();

    expect(upgradedDb.verno).toBe(19);
    expect((await upgradedDb.transactions.get('legacy-tx-1'))?.receipt_number).toBe(
      'TRX-LEGACY-0001',
    );
    expect((await upgradedDb.outbox.get('legacy-ob-1'))?.status).toBe('pending');
    expect(await upgradedDb.sync_conflicts.count()).toBe(0);

    await upgradedDb.delete();
  });
});

describe('Fase 3: bootstrap data awal', () => {
  it('mengantrekan data lama yang belum pernah masuk outbox tanpa duplikat', async () => {
    const db = createPosDatabase(`test-legacy-bootstrap-${Math.random()}`);
    await ensureInitialLocalData(db);
    const now = new Date().toISOString();
    await db.categories.put({
      id: 'cat-lama', name: 'Sembako', is_active: true, version: 1,
      created_at: now, updated_at: now, deleted_at: null,
    });
    await db.products.put({
      id: 'prod-lama', sku: 'LAMA-001', barcode: null, name: 'Beras Lama',
      category_id: 'cat-lama', price: 70000, stock_on_hand: 10,
      low_stock_threshold: 5, is_active: true, version: 1,
      created_at: now, updated_at: now, deleted_at: null,
    });
    await db.stock_movements.put({
      id: 'move-lama', product_id: 'prod-lama', delta: 10, balance_after: 10,
      reason: 'initial', transaction_id: null, actor_id: DEFAULT_LOCAL_ADMIN_ID,
      note: 'Stok awal toko', created_at: now, sync_status: 'synced',
    });
    // Simulasikan database lama sebelum penanda perbaikan ada.
    await db.sync_state.update('current', { bootstrap_repair_done: false });

    await ensureInitialLocalData(db);
    const queued = await db.outbox.toArray();
    expect(queued.map((item) => item.entity_type).sort()).toEqual([
      'category', 'product', 'stock_movement',
    ]);
    expect((await db.stock_movements.get('move-lama'))?.sync_status).toBe('pending');

    await ensureInitialLocalData(db);
    expect(await db.outbox.count()).toBe(3);
    await db.delete();
  });

  it('perangkat B mengunduh bootstrap perangkat A, menjual, dan stok kedua perangkat sama', async () => {
    const serverStore = new InMemorySyncStore();
    const dbA = createPosDatabase(`test-bootstrap-a-${Math.random()}`);
    await ensureInitialLocalData(dbA, {
      seedDemoData: true, demoAdminPin: '246810', demoCashierPin: '135790',
    });
    const syncA = await runFullSyncCycle({
      transport: createDirectTransport(serverStore, ADMIN_USER),
      database: dbA,
      deviceId: 'device-a',
    });
    expect(syncA.ok).toBe(true);
    expect(syncA.pushedAccepted).toBe(28);

    const dbB = createPosDatabase(`test-bootstrap-b-${Math.random()}`);
    await ensureInitialLocalData(dbB);
    const { completeAuthenticatedLogin } = await import('@/lib/db/auth.repo');
    await completeAuthenticatedLogin(
      {
        userId: CASHIER_USER.id, name: CASHIER_USER.name, email: CASHIER_USER.email,
        role: 'cashier', authMode: 'supabase', refreshOnlineTimestamp: true,
        initialPin: '135790',
      },
      dbB,
    );
    const pullB = await runFullSyncCycle({
      transport: createDirectTransport(serverStore, CASHIER_USER),
      database: dbB,
      deviceId: 'device-b',
    });
    expect(pullB.ok).toBe(true);
    expect(await dbB.categories.count()).toBe(4);
    expect(await dbB.products.count()).toBe(12);
    expect((await dbB.settings.get('default'))?.store_name).toBe('Toko Sembako Berkah');
    const berasB = (await dbB.products.toArray()).find((p) => p.sku === 'SMB-001')!;
    expect(berasB.stock_on_hand).toBe(24);

    await completeOfflineTransaction(
      {
        items: [{ productId: berasB.id, quantity: 2 }],
        paymentMethod: 'cash',
        amountReceived: berasB.price * 2,
        deviceId: 'device-b',
        cashierId: CASHIER_USER.id,
      },
      dbB,
    );
    const syncB = await runFullSyncCycle({
      transport: createDirectTransport(serverStore, CASHIER_USER),
      database: dbB,
      deviceId: 'device-b',
    });
    expect(syncB.ok).toBe(true);

    const pullA = await runFullSyncCycle({
      transport: createDirectTransport(serverStore, ADMIN_USER),
      database: dbA,
      deviceId: 'device-a',
    });
    expect(pullA.ok).toBe(true);
    const berasA = (await dbA.products.toArray()).find((p) => p.sku === 'SMB-001')!;
    expect(berasA.stock_on_hand).toBe(22);
    expect((await dbB.products.get(berasB.id))?.stock_on_hand).toBe(22);

    await dbA.delete();
    await dbB.delete();
  });
});

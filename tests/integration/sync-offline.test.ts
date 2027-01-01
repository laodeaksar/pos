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
import {
  createProduct,
  updateProduct,
  updateProductUnitSale,
  updateProductWholesale,
} from '@/lib/db/products.repo';
import {
  applySyncPullChanges,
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

    expect(upgradedDb.verno).toBe(21);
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

describe('Sinkronisasi mode jual, kemasan, dan grosir produk', () => {
  it('mendeteksi konflik lokal saat hanya sale_mode atau harga grosir berubah dan mempertahankannya saat diselesaikan', async () => {
    const db = createPosDatabase(`test-sync-salemode-conflict-${Math.random()}`);
    await ensureInitialLocalData(db, {
      seedDemoData: true,
      demoAdminPin: '246810',
      demoCashierPin: '135790',
    });

    const beras = (await db.products.toArray()).find((p) => p.sku === 'SMB-001')!;
    // Set kemasan & harga awal agar valid untuk mode jual & grosir.
    const prepared = await updateProductUnitSale(
      {
        product_id: beras.id,
        sale_mode: 'pack_only',
        pack_size: 10,
        pack_price: beras.price * 10 - 5000,
        actor_id: DEFAULT_LOCAL_ADMIN_ID,
        actor_role: 'admin',
      },
      db,
    );

    const serverVariant = {
      ...prepared,
      sale_mode: 'unit_only' as const,
      version: prepared.version + 1,
      updated_at: new Date(Date.now() + 5000).toISOString(),
    };

    const pullSummary = await applySyncPullChanges(
      {
        ok: true,
        server_time: serverVariant.updated_at,
        next_cursor: serverVariant.updated_at,
        has_more: false,
        changes: {
          categories: [],
          products: [serverVariant],
          stock_movements: [],
          transactions: [],
          transaction_items: [],
          refunds: [],
          settings: null,
        },
      },
      db,
    );
    expect(pullSummary.detectedConflicts).toBe(1);

    const conflicts = await db.sync_conflicts.where('status').equals('open').toArray();
    expect(conflicts).toHaveLength(1);
    expect(conflicts[0]!.local_data.sale_mode).toBe('pack_only');
    expect(conflicts[0]!.server_data.sale_mode).toBe('unit_only');

    await resolveSyncConflict(
      {
        conflictId: conflicts[0]!.id,
        resolution: 'keep_local',
        actorId: DEFAULT_LOCAL_ADMIN_ID,
        actorRole: 'admin',
      },
      db,
    );
    const afterKeepLocal = await db.products.get(beras.id);
    expect(afterKeepLocal?.sale_mode).toBe('pack_only');
    expect(afterKeepLocal?.pack_size).toBe(10);

    // Ubah harga grosir lokal lalu terima perubahan grosir berbeda dari server.
    const withWholesale = await updateProductWholesale(
      {
        product_id: beras.id,
        wholesale_price: beras.price * 10 - 15000,
        wholesale_min_qty: 3,
        actor_id: DEFAULT_LOCAL_ADMIN_ID,
        actor_role: 'admin',
      },
      db,
    );
    const serverWholesale = {
      ...withWholesale,
      wholesale_price: beras.price * 10 - 20000,
      wholesale_min_qty: 5,
      version: withWholesale.version + 1,
      updated_at: new Date(Date.now() + 10000).toISOString(),
    };
    const pullWholesale = await applySyncPullChanges(
      {
        ok: true,
        server_time: serverWholesale.updated_at,
        next_cursor: serverWholesale.updated_at,
        has_more: false,
        changes: {
          categories: [],
          products: [serverWholesale],
          stock_movements: [],
          transactions: [],
          transaction_items: [],
          refunds: [],
          settings: null,
        },
      },
      db,
    );
    expect(pullWholesale.detectedConflicts).toBe(1);

    const wholesaleConflict = (await db.sync_conflicts.where('status').equals('open').toArray())[0]!;
    await resolveSyncConflict(
      {
        conflictId: wholesaleConflict.id,
        resolution: 'use_server',
        actorId: DEFAULT_LOCAL_ADMIN_ID,
        actorRole: 'admin',
      },
      db,
    );
    const afterUseServer = await db.products.get(beras.id);
    expect(afterUseServer?.wholesale_price).toBe(serverWholesale.wholesale_price);
    expect(afterUseServer?.wholesale_min_qty).toBe(5);
    expect(afterUseServer?.sale_mode).toBe('pack_only');

    await db.delete();
  });

  it('mempertahankan sale_mode lokal/server ketika perangkat atau server lama tidak mengirim kolom sale_mode', async () => {
    const serverStore = new InMemorySyncStore();
    const db = createPosDatabase(`test-sync-salemode-legacy-${Math.random()}`);
    await ensureInitialLocalData(db, {
      seedDemoData: true,
      demoAdminPin: '246810',
      demoCashierPin: '135790',
    });

    const beras = (await db.products.toArray()).find((p) => p.sku === 'SMB-001')!;
    const configured = await updateProductUnitSale(
      {
        product_id: beras.id,
        sale_mode: 'pack_only',
        pack_size: 10,
        pack_price: beras.price * 10,
        actor_id: DEFAULT_LOCAL_ADMIN_ID,
        actor_role: 'admin',
      },
      db,
    );
    await serverStore.upsertProduct(ADMIN_USER.storeId, configured);

    // Perangkat lama mendorong produk tanpa properti sale_mode.
    const { sale_mode: _omitted, ...legacyPayload } = configured;
    void _omitted;
    const pushRes = await processSyncPushBatch(serverStore, ADMIN_USER, {
      device_id: 'legacy-device',
      items: [
        {
          outbox_id: 'legacy-outbox-1',
          entity_type: 'product',
          entity_id: configured.id,
          operation: 'update',
          idempotency_key: `product:legacy:${configured.id}`,
          created_at: new Date().toISOString(),
          payload: { ...legacyPayload, version: configured.version + 1 },
        },
      ],
    });
    expect(pushRes.results[0]?.status).toBe('accepted');
    expect((await serverStore.getProduct(ADMIN_USER.storeId, configured.id))?.sale_mode).toBe(
      'pack_only',
    );

    // Server lama mengirim pull tanpa kolom sale_mode: nilai lokal tetap terjaga.
    const legacyPullProd = {
      ...legacyPayload,
      version: configured.version + 2,
      updated_at: new Date(Date.now() + 8000).toISOString(),
    };
    await applySyncPullChanges(
      {
        ok: true,
        server_time: legacyPullProd.updated_at,
        next_cursor: legacyPullProd.updated_at,
        has_more: false,
        changes: {
          categories: [],
          products: [legacyPullProd as typeof configured],
          stock_movements: [],
          transactions: [],
          transaction_items: [],
          refunds: [],
          settings: null,
        },
      },
      db,
    );
    expect((await db.products.get(beras.id))?.sale_mode).toBe('pack_only');

    await db.delete();
  });

  it('menolak transaksi yang melanggar sale_mode untuk Kasir maupun Admin namun menerima item komponen bundle', async () => {
    const serverStore = new InMemorySyncStore();
    const db = createPosDatabase(`test-sync-salemode-tx-${Math.random()}`);
    await ensureInitialLocalData(db, {
      seedDemoData: true,
      demoAdminPin: '246810',
      demoCashierPin: '135790',
    });

    const beras = (await db.products.toArray()).find((p) => p.sku === 'SMB-001')!;
    const packOnlyBeras = await updateProductUnitSale(
      {
        product_id: beras.id,
        sale_mode: 'pack_only',
        pack_size: 10,
        pack_price: beras.price * 10,
        actor_id: DEFAULT_LOCAL_ADMIN_ID,
        actor_role: 'admin',
      },
      db,
    );
    await serverStore.upsertProduct(ADMIN_USER.storeId, {
      ...packOnlyBeras,
      discount_percent: null,
    });

    const buildTxPush = (opts: {
      id: string;
      saleUnit: 'pcs' | 'pack';
      quantity: number;
      bundleId?: string | null;
      cashierId: string;
    }) => {
      const subtotal = packOnlyBeras.price * opts.quantity;
      return {
        device_id: 'device-a',
        items: [
          {
            outbox_id: `outbox-${opts.id}`,
            entity_type: 'transaction' as const,
            entity_id: opts.id,
            operation: 'create' as const,
            idempotency_key: `tx:create:${opts.id}`,
            created_at: new Date().toISOString(),
            payload: {
              transaction: {
                id: opts.id,
                receipt_number: `TRX-${opts.id.slice(0, 6)}`,
                cashier_id: opts.cashierId,
                device_id: 'device-a',
                status: 'completed',
                subtotal,
                discount_total: 0,
                tax_total: 0,
                grand_total: subtotal,
                payment_method: 'cash',
                amount_received: subtotal,
                change_amount: 0,
                payment_reference: null,
                created_at: new Date().toISOString(),
              },
              items: [
                {
                  id: `item-${opts.id}`,
                  transaction_id: opts.id,
                  product_id: packOnlyBeras.id,
                  product_name_snapshot: packOnlyBeras.name,
                  sku_snapshot: packOnlyBeras.sku,
                  unit_price_snapshot: packOnlyBeras.price,
                  sale_unit: opts.saleUnit,
                  base_unit_snapshot: packOnlyBeras.base_unit,
                  pack_size_snapshot: opts.saleUnit === 'pack' ? 10 : null,
                  pack_price_snapshot: opts.saleUnit === 'pack' ? packOnlyBeras.price * 10 : null,
                  price_type: 'retail',
                  bundle_id: opts.bundleId ?? null,
                  quantity: opts.quantity,
                  discount_amount: 0,
                  line_total: subtotal,
                },
              ],
              stock_movements: [
                {
                  id: `mov-${opts.id}`,
                  product_id: packOnlyBeras.id,
                  delta: -opts.quantity,
                  balance_after: packOnlyBeras.stock_on_hand - opts.quantity,
                  reason: 'sale',
                  transaction_id: opts.id,
                  actor_id: opts.cashierId,
                  note: 'Uji sale_mode',
                  created_at: new Date().toISOString(),
                },
              ],
            },
          },
        ],
      };
    };

    // 1. Kasir menjual satuan eceran pada produk pack_only -> ditolak.
    const cashierReject = await processSyncPushBatch(
      serverStore,
      CASHIER_USER,
      buildTxPush({
        id: '11111111-1111-4111-8111-aaaaaaaaaaa1',
        saleUnit: 'pcs',
        quantity: 2,
        cashierId: CASHIER_USER.id,
      }),
    );
    expect(cashierReject.results[0]?.status).toBe('rejected');
    expect(cashierReject.results[0]?.message).toContain('hanya dijual per');

    // 2. Admin menjual satuan eceran pada produk pack_only -> juga ditolak (selaras kasir).
    const adminReject = await processSyncPushBatch(
      serverStore,
      ADMIN_USER,
      buildTxPush({
        id: '11111111-1111-4111-8111-aaaaaaaaaaa2',
        saleUnit: 'pcs',
        quantity: 2,
        cashierId: ADMIN_USER.id,
      }),
    );
    expect(adminReject.results[0]?.status).toBe('rejected');
    expect(adminReject.results[0]?.message).toContain('hanya dijual per');

    // 3. Penjualan pack dengan jumlah bukan kelipatan isi kemasan -> ditolak.
    const nonMultipleReject = await processSyncPushBatch(
      serverStore,
      ADMIN_USER,
      buildTxPush({
        id: '11111111-1111-4111-8111-aaaaaaaaaaa3',
        saleUnit: 'pack',
        quantity: 5,
        cashierId: ADMIN_USER.id,
      }),
    );
    expect(nonMultipleReject.results[0]?.status).toBe('rejected');
    expect(nonMultipleReject.results[0]?.message).toContain('kelipatan isi per kemasan');

    // 4. Penjualan pack kelipatan isi kemasan -> diterima.
    const validPack = await processSyncPushBatch(
      serverStore,
      CASHIER_USER,
      buildTxPush({
        id: '11111111-1111-4111-8111-aaaaaaaaaaa4',
        saleUnit: 'pack',
        quantity: 10,
        cashierId: CASHIER_USER.id,
      }),
    );
    expect(validPack.results[0]?.status).toBe('accepted');

    // 5. Item komponen bundle dikecualikan dari validasi sale_mode -> diterima.
    const nowIso = new Date().toISOString();
    await serverStore.upsertBundle(ADMIN_USER.storeId, {
      id: 'bundle-promo-1',
      name: 'Paket Hemat Beras',
      items: [{ product_id: packOnlyBeras.id, quantity: 2 }],
      package_price: packOnlyBeras.price * 2,
      is_active: true,
      version: 1,
      created_at: nowIso,
      updated_at: nowIso,
      deleted_at: null,
    });
    const bundleItemAccept = await processSyncPushBatch(
      serverStore,
      CASHIER_USER,
      buildTxPush({
        id: '11111111-1111-4111-8111-aaaaaaaaaaa5',
        saleUnit: 'pcs',
        quantity: 2,
        bundleId: 'bundle-promo-1',
        cashierId: CASHIER_USER.id,
      }),
    );
    expect(bundleItemAccept.results[0]?.status).toBe('accepted');

    await db.delete();
  });

  it('sinkronisasi push & pull transaksi tunai dengan pembulatan Rp100 (bayar pas dan kembalian) serta catatan pesanan berhasil utuh', async () => {
    const db = createPosDatabase(`test_sync_cash_rounding_${Math.random()}`);
    const dbB = createPosDatabase(`test_sync_cash_rounding_b_${Math.random()}`);
    const serverStore = new InMemorySyncStore();

    await ensureInitialLocalData(db, {
      seedDemoData: true,
      demoAdminPin: '246810',
      demoCashierPin: '135790',
    });
    await ensureInitialLocalData(dbB);

    // Aktifkan saklar pembulatan tunai & catatan pesanan
    const currentSettings = (await db.settings.get('default'))!;
    await db.settings.put({
      ...currentSettings,
      feature_flags: {
        ...(currentSettings.feature_flags ?? {}),
        cash_rounding_notes: true,
      },
      version: currentSettings.version + 1,
      updated_at: new Date().toISOString(),
    });

    // Buat produk dengan harga ganjil (15.040 dan 15.060)
    const prodDown = await createProduct(
      {
        sku: 'RND-001',
        name: 'Produk Pembulatan Turun',
        category_id: null,
        price: 15040,
        initial_stock: 20,
        low_stock_threshold: 5,
        actor_id: DEFAULT_LOCAL_ADMIN_ID,
        actor_role: 'admin',
      },
      db,
    );
    const prodUp = await createProduct(
      {
        sku: 'RND-002',
        name: 'Produk Pembulatan Naik',
        category_id: null,
        price: 15060,
        initial_stock: 20,
        low_stock_threshold: 5,
        actor_id: DEFAULT_LOCAL_ADMIN_ID,
        actor_role: 'admin',
      },
      db,
    );

    // Bootstrap produk awal ke server
    const adminTransport = createDirectTransport(serverStore, ADMIN_USER);
    await runFullSyncCycle({ transport: adminTransport, database: db });

    // Transaksi 1: pembulatan turun (-40) dengan kembalian 5.000 + catatan pesanan
    const tx1 = await completeOfflineTransaction(
      {
        items: [{ productId: prodDown.id, quantity: 1 }],
        paymentMethod: 'cash',
        amountReceived: 20000,
        orderNote: 'Tanpa kantong plastik',
        cashierId: ADMIN_USER.id,
      },
      db,
    );
    expect(tx1.transaction.rounding_amount).toBe(-40);
    expect(tx1.transaction.change_amount).toBe(5000);

    // Transaksi 2: pembulatan turun (-40) dengan uang pas 15.000 (< grand_total 15.040)
    const tx2 = await completeOfflineTransaction(
      {
        items: [{ productId: prodDown.id, quantity: 1 }],
        paymentMethod: 'cash',
        amountReceived: 15000,
        cashierId: ADMIN_USER.id,
      },
      db,
    );
    expect(tx2.transaction.rounding_amount).toBe(-40);
    expect(tx2.transaction.change_amount).toBe(0);

    // Transaksi 3: pembulatan naik (+40) dengan kembalian 4.900
    const tx3 = await completeOfflineTransaction(
      {
        items: [{ productId: prodUp.id, quantity: 1 }],
        paymentMethod: 'cash',
        amountReceived: 20000,
        cashierId: ADMIN_USER.id,
      },
      db,
    );
    expect(tx3.transaction.rounding_amount).toBe(40);
    expect(tx3.transaction.change_amount).toBe(4900);

    // Sinkronisasi ke server: ketiga transaksi harus diterima tanpa error kembalian
    const syncRes = await runFullSyncCycle({ transport: adminTransport, database: db });
    expect(syncRes.ok).toBe(true);
    expect(syncRes.pushedRejected).toBe(0);
    expect(syncRes.pushedAccepted).toBeGreaterThanOrEqual(3);

    // Pull ke perangkat B: rounding_amount & order_note pulih utuh
    await runFullSyncCycle({ transport: adminTransport, database: dbB });
    const pulledTx1 = await dbB.transactions.get(tx1.transaction.id);
    const pulledTx2 = await dbB.transactions.get(tx2.transaction.id);
    const pulledTx3 = await dbB.transactions.get(tx3.transaction.id);
    expect(pulledTx1).toMatchObject({
      grand_total: 15040,
      rounding_amount: -40,
      amount_received: 20000,
      change_amount: 5000,
      order_note: 'Tanpa kantong plastik',
    });
    expect(pulledTx2).toMatchObject({
      grand_total: 15040,
      rounding_amount: -40,
      amount_received: 15000,
      change_amount: 0,
    });
    expect(pulledTx3).toMatchObject({
      grand_total: 15060,
      rounding_amount: 40,
      amount_received: 20000,
      change_amount: 4900,
    });

    await db.delete();
    await dbB.delete();
  });
});

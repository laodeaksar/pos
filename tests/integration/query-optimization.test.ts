import 'fake-indexeddb/auto';
import { describe, expect, it, vi } from 'vitest';
import {
  runFullSyncCycle,
  type SyncPullOptions,
  type SyncTransport,
} from '@/features/sync/sync.engine';
import type { SyncPullResponse } from '@/features/sync/sync.types';
import {
  createPosDatabase,
  DEFAULT_LOCAL_ADMIN_ID,
  DEFAULT_LOCAL_CASHIER_ID,
  ensureInitialLocalData,
} from '@/lib/db/database';
import {
  createProduct,
  findProductByCode,
  updateProduct,
  updateProductBarcode,
} from '@/lib/db/products.repo';
import { getSyncBadgeCounts } from '@/lib/db/sync.repo';
import { completeOfflineTransaction } from '@/lib/db/transactions.repo';
import type { VerifiedServerUser } from '@/server/auth';
import { processSyncPull, processSyncPushBatch } from '@/server/sync.service';
import { InMemorySyncStore } from '@/server/sync.store';

const ADMIN_USER: VerifiedServerUser = {
  id: DEFAULT_LOCAL_ADMIN_ID,
  email: 'admin@toko.local',
  name: 'Pemilik Toko',
  role: 'admin',
  storeId: 'store-opt-1',
};

describe('Optimasi query lokal, sinkronisasi push batch, dan pull pagination', () => {
  it('processSyncPushBatch melakukan prefetch batch untuk receipt/produk/settings dan menjaga konsistensi cache dalam batch', async () => {
    const db = createPosDatabase(`test-opt-batch-${Math.random()}`);
    await ensureInitialLocalData(db, {
      seedDemoData: true,
      demoAdminPin: '246810',
      demoCashierPin: '135790',
    });

    const store = new InMemorySyncStore();
    const categories = await db.categories.toArray();
    for (const cat of categories) {
      await store.upsertCategory(ADMIN_USER.storeId, cat);
    }
    const settings = await db.settings.get('default');
    if (settings) {
      await store.upsertSettings(ADMIN_USER.storeId, settings);
    }

    const existingProd = (await db.products.toArray()).find((p) => p.sku === 'SMB-001')!;
    await store.upsertProduct(ADMIN_USER.storeId, existingProd);

    // Buat produk baru dan dua transaksi di klien, lalu kirim dalam 1 batch push.
    const newProd = await createProduct(
      {
        sku: 'OPT-NEW-01',
        barcode: '8999999000011',
        name: 'Gula Merah 500g',
        category_id: categories[0]?.id ?? null,
        price: 12000,
        initial_stock: 20,
        low_stock_threshold: 5,
        actor_role: 'admin',
      },
      db,
    );

    const tx1 = await completeOfflineTransaction(
      {
        items: [
          { productId: existingProd.id, quantity: 1 },
          { productId: newProd.id, quantity: 2 },
        ],
        paymentMethod: 'cash',
        amountReceived: existingProd.price + newProd.price * 2,
        deviceId: 'dev-opt',
        cashierId: DEFAULT_LOCAL_CASHIER_ID,
      },
      db,
    );

    const tx2 = await completeOfflineTransaction(
      {
        items: [
          { productId: existingProd.id, quantity: 1 },
          { productId: newProd.id, quantity: 1 },
        ],
        paymentMethod: 'cash',
        amountReceived: existingProd.price + newProd.price,
        deviceId: 'dev-opt',
        cashierId: DEFAULT_LOCAL_CASHIER_ID,
      },
      db,
    );

    const outboxRows = (await db.outbox.orderBy('created_at').toArray()).filter(
      (row) =>
        row.entity_id === newProd.id ||
        row.entity_id === tx1.transaction.id ||
        row.entity_id === tx2.transaction.id,
    );
    expect(outboxRows.length).toBeGreaterThanOrEqual(3);

    const getExistingReceiptsSpy = vi.spyOn(store, 'getExistingReceipts');
    const hasReceiptSpy = vi.spyOn(store, 'hasReceipt');
    const getProductsByIdsSpy = vi.spyOn(store, 'getProductsByIds');
    const getProductSpy = vi.spyOn(store, 'getProduct');
    const getSettingsSpy = vi.spyOn(store, 'getSettings');

    const resp = await processSyncPushBatch(store, ADMIN_USER, {
      device_id: 'dev-opt',
      items: outboxRows.map((row) => ({
        outbox_id: row.id,
        entity_type: row.entity_type,
        entity_id: row.entity_id,
        operation: row.operation,
        idempotency_key: row.idempotency_key,
        created_at: row.created_at,
        payload: row.payload,
      })),
    });

    expect(resp.ok).toBe(true);
    expect(resp.results.every((r) => r.status === 'accepted')).toBe(true);

    // Receipt dicek 1x batch, tidak N+1 lewat hasReceipt.
    expect(getExistingReceiptsSpy).toHaveBeenCalledTimes(1);
    expect(hasReceiptSpy).not.toHaveBeenCalled();

    // Pengaturan toko hanya dibaca 1x untuk 2 transaksi dalam batch yang sama.
    expect(getSettingsSpy).toHaveBeenCalledTimes(1);

    // Produk diambil secara batch dan cache langsung melihat produk yang baru dibuat di batch yang sama.
    expect(getProductSpy).not.toHaveBeenCalled();
    expect(getProductsByIdsSpy.mock.calls.length).toBeLessThanOrEqual(2);

    await db.delete();
  });

  it('pullChangesSince mendukung historyOnly dan runFullSyncCycle mengirim historyOnly pada halaman ke-2 dst', async () => {
    const store = new InMemorySyncStore();
    const now = new Date().toISOString();
    await store.upsertCategory(ADMIN_USER.storeId, {
      id: 'cat-1',
      name: 'Sembako',
      is_active: true,
      version: 1,
      created_at: now,
      updated_at: now,
      deleted_at: null,
    });
    await store.upsertProduct(ADMIN_USER.storeId, {
      id: 'prod-1',
      sku: 'SKU-1',
      barcode: null,
      name: 'Beras',
      category_id: 'cat-1',
      price: 15000,
      stock_on_hand: 10,
      low_stock_threshold: 5,
      is_active: true,
      version: 1,
      created_at: now,
      updated_at: now,
      deleted_at: null,
    });
    await store.saveTransactionAtomic({
      storeId: ADMIN_USER.storeId,
      actorId: ADMIN_USER.id,
      idempotencyKey: 'tx:create:tx-1',
      payloadHash: 'hash-1',
      transaction: {
        id: 'tx-1',
        receipt_number: 'TRX-OPT-1',
        cashier_id: ADMIN_USER.id,
        device_id: 'dev-1',
        status: 'completed',
        subtotal: 15000,
        discount_total: 0,
        tax_total: 0,
        grand_total: 15000,
        payment_method: 'cash',
        amount_received: 20000,
        change_amount: 5000,
        payment_reference: null,
        created_at: now,
        sync_status: 'synced',
        synced_at: now,
      },
      items: [
        {
          id: 'item-1',
          transaction_id: 'tx-1',
          product_id: 'prod-1',
          product_name_snapshot: 'Beras',
          sku_snapshot: 'SKU-1',
          unit_price_snapshot: 15000,
          quantity: 1,
          discount_amount: 0,
          line_total: 15000,
        },
      ],
      movements: [],
    });

    const fullPull = await processSyncPull(store, ADMIN_USER, null);
    expect(fullPull.changes.categories).toHaveLength(1);
    expect(fullPull.changes.products).toHaveLength(1);
    expect(fullPull.changes.transactions).toHaveLength(1);

    const historyPull = await processSyncPull(store, ADMIN_USER, null, { historyOnly: true });
    expect(historyPull.changes.categories).toHaveLength(0);
    expect(historyPull.changes.products).toHaveLength(0);
    expect(historyPull.changes.settings).toBeNull();
    expect(historyPull.changes.transactions).toHaveLength(1);
    expect(historyPull.changes.transaction_items).toHaveLength(1);

    // Uji multi-page pull di runFullSyncCycle meneruskan historyOnly=true mulai halaman ke-2
    const db = createPosDatabase(`test-opt-pull-pages-${Math.random()}`);
    await ensureInitialLocalData(db);
    const pullCalls: Array<{ cursor: string | null; options?: SyncPullOptions }> = [];
    const mockTransport: SyncTransport = {
      async push() {
        return { ok: true, server_time: now, results: [] };
      },
      async pull(cursor, options): Promise<SyncPullResponse> {
        pullCalls.push({ cursor, options });
        const isFirst = pullCalls.length === 1;
        return {
          ok: true,
          server_time: now,
          next_cursor: isFirst ? '2026-12-31T00:00:01.000Z' : '2026-12-31T00:00:02.000Z',
          has_more: isFirst,
          changes: {
            categories: [],
            products: [],
            stock_movements: [],
            transactions: [],
            transaction_items: [],
            refunds: [],
            settings: null,
          },
        };
      },
    };

    const summary = await runFullSyncCycle({ transport: mockTransport, database: db });
    expect(summary.ok).toBe(true);
    expect(pullCalls).toHaveLength(2);
    expect(pullCalls[0]?.options).toBeUndefined();
    expect(pullCalls[1]?.options).toEqual({ historyOnly: true });

    await db.delete();
  });

  it('getSyncBadgeCounts menghitung pending/sending/failed/konflik secara akurat tanpa membaca done', async () => {
    const db = createPosDatabase(`test-opt-badge-${Math.random()}`);
    await ensureInitialLocalData(db);
    await db.outbox.clear();
    const now = new Date().toISOString();

    await db.outbox.bulkAdd([
      {
        id: 'o-1',
        entity_type: 'product',
        entity_id: 'p-1',
        operation: 'create',
        payload: {},
        idempotency_key: 'k-1',
        status: 'pending',
        attempt_count: 0,
        last_error: null,
        next_retry_at: null,
        created_at: now,
      },
      {
        id: 'o-2',
        entity_type: 'product',
        entity_id: 'p-2',
        operation: 'create',
        payload: {},
        idempotency_key: 'k-2',
        status: 'sending',
        attempt_count: 1,
        last_error: null,
        next_retry_at: null,
        created_at: now,
      },
      {
        id: 'o-3',
        entity_type: 'product',
        entity_id: 'p-3',
        operation: 'create',
        payload: {},
        idempotency_key: 'k-3',
        status: 'failed',
        attempt_count: 2,
        last_error: 'Offline',
        next_retry_at: null,
        created_at: now,
      },
      {
        id: 'o-4',
        entity_type: 'product',
        entity_id: 'p-4',
        operation: 'create',
        payload: {},
        idempotency_key: 'k-4',
        status: 'done',
        attempt_count: 1,
        last_error: null,
        next_retry_at: null,
        created_at: now,
      },
    ]);
    await db.sync_conflicts.add({
      id: 'c-1',
      entity_type: 'product',
      entity_id: 'p-1',
      entity_label: 'Produk 1',
      local_version: 1,
      server_version: 2,
      local_data: {},
      server_data: {},
      status: 'open',
      resolution: null,
      resolved_by: null,
      detected_at: now,
      resolved_at: null,
    });

    const counts = await getSyncBadgeCounts(db);
    expect(counts).toEqual({
      pendingCount: 2,
      failedCount: 1,
      openConflictCount: 1,
    });

    await db.delete();
  });

  it('findProductByCode dan cek duplikasi SKU/barcode di products.repo tetap akurat memakai indeks', async () => {
    const db = createPosDatabase(`test-opt-products-${Math.random()}`);
    await ensureInitialLocalData(db);

    const p1 = await createProduct(
      {
        sku: 'IDX-001',
        barcode: 'BC-Alpha-01',
        name: 'Kopi Tubruk',
        category_id: null,
        price: 5000,
        initial_stock: 10,
        low_stock_threshold: 5,
        actor_role: 'admin',
      },
      db,
    );

    expect((await findProductByCode('idx-001', db))?.id).toBe(p1.id);
    expect((await findProductByCode('bc-alpha-01', db))?.id).toBe(p1.id);

    await expect(
      createProduct(
        {
          sku: 'idx-001',
          name: 'Duplikat SKU',
          category_id: null,
          price: 5000,
          initial_stock: 5,
          low_stock_threshold: 5,
          actor_role: 'admin',
        },
        db,
      ),
    ).rejects.toThrow(/SKU/);

    await expect(
      createProduct(
        {
          sku: 'IDX-002',
          barcode: 'BC-Alpha-01',
          name: 'Duplikat Barcode',
          category_id: null,
          price: 5000,
          initial_stock: 5,
          low_stock_threshold: 5,
          actor_role: 'admin',
        },
        db,
      ),
    ).rejects.toThrow(/Barcode/);

    const p2 = await createProduct(
      {
        sku: 'IDX-002',
        barcode: 'BC-Beta-02',
        name: 'Teh Celup',
        category_id: null,
        price: 6000,
        initial_stock: 10,
        low_stock_threshold: 5,
        actor_role: 'admin',
      },
      db,
    );

    await expect(
      updateProduct(
        p2.id,
        {
          sku: 'IDX-001',
          name: p2.name,
          category_id: p2.category_id,
          price: p2.price,
          low_stock_threshold: p2.low_stock_threshold,
          is_active: p2.is_active,
          actor_role: 'admin',
        },
        db,
      ),
    ).rejects.toThrow(/SKU/);
    await expect(
      updateProductBarcode(
        {
          product_id: p2.id,
          barcode: 'BC-Alpha-01',
          actor_role: 'admin',
        },
        db,
      ),
    ).rejects.toThrow(/Barcode/);

    await db.delete();
  });
});

import 'fake-indexeddb/auto';
import Dexie from 'dexie';
import { describe, expect, it, vi } from 'vitest';
import {
  attachPosDatabaseLifecycle,
  createPosDatabase,
  ensureInitialLocalData,
  POS_DB_SCHEMA_VERSION,
  type PosDbLifecycleEvent,
} from '@/lib/db/database';
import { findProductByCode } from '@/lib/db/products.repo';
import {
  countUnsyncedOutboxItems,
  getNextOutboxBatch,
  getOutboxOverview,
  markOutboxBatchNetworkFailure,
  markOutboxItemsSending,
  retryAllFailedOutbox,
} from '@/lib/db/sync.repo';
import { isDatabaseClosedError, normalizeLiveQueryError } from '@/lib/db/usePosLiveQuery';
import { generateId } from '@/lib/ids';

describe('Pembaruan Dexie v4: migrasi v13, indeks komposit, bulkUpdate & lifecycle multi-tab', () => {
  it('menaikkan database v12 ke v13 secara non-destruktif sambil mengaktifkan seluruh indeks komposit baru', async () => {
    const dbName = `test_dexie_v12_to_v13_${generateId()}`;

    // Buat database versi 12 terlebih dahulu dan isi data lama
    const legacyDb = new Dexie(dbName);
    legacyDb.version(12).stores({
      categories: 'id, name, is_active, deleted_at, updated_at',
      products: 'id, &sku, barcode, name, category_id, is_active, deleted_at, updated_at',
      stock_movements:
        'id, product_id, transaction_id, purchase_id, reason, sync_status, created_at',
      transactions:
        'id, &receipt_number, cashier_id, status, payment_method, sync_status, created_at, member_id, credit_customer_id, shift_id',
      transaction_items: 'id, transaction_id, product_id',
      refunds: 'id, transaction_id, sync_status, created_at',
      outbox: 'id, &idempotency_key, entity_type, entity_id, status, created_at',
      settings: 'id',
      users_cache: 'id, role, is_active',
      session_meta: 'id',
      sync_state: 'id',
      sync_conflicts: 'id, entity_type, entity_id, status, detected_at',
      audit_logs: 'id, action, entity_id, created_at',
      cart_draft: 'id',
      bundles: 'id, name, is_active, deleted_at, updated_at',
      members: 'id, name, phone, is_active, deleted_at, updated_at',
      point_ledger: 'id, member_id, transaction_id, refund_id, reason, sync_status, created_at',
      credit_customers: 'id, name, phone, is_active, deleted_at, updated_at',
      customer_credits:
        'id, customer_id, transaction_id, source, status, deleted_at, updated_at, created_at',
      credit_payments: 'id, credit_id, customer_id, kind, refund_id, sync_status, created_at',
      suppliers: 'id, name, phone, is_active, deleted_at, updated_at',
      supplier_purchases:
        'id, supplier_id, purchase_date, status, sync_status, updated_at, created_at',
      supplier_purchase_items: 'id, purchase_id, product_id',
      supplier_payments: 'id, purchase_id, supplier_id, kind, sync_status, created_at',
      cashier_shifts: 'id, cashier_id, status, sync_status, opened_at, updated_at',
      journal_entries:
        'id, entry_date, debit_account, credit_account, reversal_of_id, sync_status, created_at',
    });

    await legacyDb.open();
    await legacyDb.table('outbox').add({
      id: 'ob-legacy-1',
      entity_type: 'transaction',
      entity_id: 'tx-legacy-1',
      operation: 'create',
      payload: {},
      idempotency_key: 'tx:create:tx-legacy-1',
      attempt_count: 0,
      last_error: null,
      next_retry_at: null,
      created_at: '2026-12-20T08:00:00.000Z',
      status: 'pending',
    });
    await legacyDb.table('cashier_shifts').add({
      id: 'shift-legacy-1',
      cashier_id: 'cashier-1',
      cashier_name_snapshot: 'Kasir A',
      status: 'open',
      opening_cash: 100000,
      opened_at: '2026-12-20T07:00:00.000Z',
      opened_by_id: 'cashier-1',
      closed_at: null,
      closed_by_id: null,
      counted_cash: null,
      expected_cash: null,
      difference_amount: null,
      cash_sales_total: 0,
      cash_received_total: 0,
      non_cash_sales_total: 0,
      transaction_count: 0,
      refund_total: 0,
      cash_refund_total: 0,
      note: null,
      version: 1,
      created_at: '2026-12-20T07:00:00.000Z',
      updated_at: '2026-12-20T07:00:00.000Z',
      sync_status: 'pending',
    });
    legacyDb.close();

    // Buka ulang memakai PosDatabase (skema v13)
    const upgraded = createPosDatabase(dbName);
    try {
      await upgraded.open();
      expect(upgraded.verno).toBe(POS_DB_SCHEMA_VERSION);
      expect(upgraded.verno).toBe(13);

      // Data lama utuh & dapat dikueri memakai indeks komposit baru
      const outboxByCompound = await upgraded.outbox
        .where('[status+created_at]')
        .between(['pending', Dexie.minKey], ['pending', Dexie.maxKey])
        .toArray();
      expect(outboxByCompound.map((o) => o.id)).toEqual(['ob-legacy-1']);

      const openShift = await upgraded.cashier_shifts
        .where('[cashier_id+status]')
        .equals(['cashier-1', 'open'])
        .first();
      expect(openShift?.id).toBe('shift-legacy-1');

      // Pastikan seluruh indeks komposit v13 terdaftar pada schema tabel
      expect(upgraded.sync_conflicts.schema.idxByName['[status+detected_at]']).toBeDefined();
      expect(upgraded.sync_conflicts.schema.idxByName['[entity_type+entity_id+status]']).toBeDefined();
      expect(upgraded.transactions.schema.idxByName['[sync_status+created_at]']).toBeDefined();
      expect(upgraded.transactions.schema.idxByName['[cashier_id+created_at]']).toBeDefined();
      expect(upgraded.stock_movements.schema.idxByName['[product_id+created_at]']).toBeDefined();
    } finally {
      upgraded.close();
      await Dexie.delete(dbName);
    }
  });

  it('mengoptimalkan antrean outbox memakai bulkUpdate & indeks status serta pencarian barcode/SKU terindeks', async () => {
    const dbName = `test_dexie_v4_bulk_${generateId()}`;
    const db = createPosDatabase(dbName);

    try {
      await ensureInitialLocalData(db, {
        seedDemoData: true,
        demoAdminPin: '246810',
        demoCashierPin: '135790',
      });
      await db.outbox.clear();

      await db.outbox.bulkAdd([
        {
          id: 'ob-done',
          entity_type: 'product',
          entity_id: 'p-0',
          operation: 'create',
          payload: {},
          idempotency_key: 'k-done',
          attempt_count: 0,
          last_error: null,
          next_retry_at: null,
          created_at: '2026-12-20T08:00:00.000Z',
          status: 'done',
        },
        {
          id: 'ob-p1',
          entity_type: 'transaction',
          entity_id: 't-1',
          operation: 'create',
          payload: {},
          idempotency_key: 'k-p1',
          attempt_count: 0,
          last_error: null,
          next_retry_at: null,
          created_at: '2026-12-20T08:01:00.000Z',
          status: 'pending',
        },
        {
          id: 'ob-p2',
          entity_type: 'transaction',
          entity_id: 't-2',
          operation: 'create',
          payload: {},
          idempotency_key: 'k-p2',
          attempt_count: 0,
          last_error: null,
          next_retry_at: null,
          created_at: '2026-12-20T08:02:00.000Z',
          status: 'pending',
        },
      ]);

      expect(await countUnsyncedOutboxItems(db)).toBe(2);

      const batch = await getNextOutboxBatch(10, Date.now(), db);
      expect(batch.map((b) => b.id)).toEqual(['ob-p1', 'ob-p2']);

      // bulkUpdate -> sending
      await markOutboxItemsSending(['ob-p1', 'ob-p2'], db);
      const sendingOverview = await getOutboxOverview(10, db);
      expect(sendingOverview.pendingCount).toBe(2);
      expect(sendingOverview.doneCount).toBe(1);

      // bulkGet + bulkUpdate -> failed (tidak menyentuh ob-done)
      await markOutboxBatchNetworkFailure(['ob-done', 'ob-p1', 'ob-p2'], 'Timeout jaringan', 1_700_000_000_000, db);
      expect((await db.outbox.get('ob-done'))?.status).toBe('done');
      expect((await db.outbox.get('ob-p1'))?.status).toBe('failed');
      expect((await db.outbox.get('ob-p2'))?.attempt_count).toBe(1);

      // primaryKeys + bulkUpdate -> reset ke pending
      const resetCount = await retryAllFailedOutbox(db);
      expect(resetCount).toBe(2);
      expect((await db.outbox.get('ob-p1'))?.status).toBe('pending');
      expect((await db.outbox.get('ob-p2'))?.next_retry_at).toBeNull();

      // Pencarian barcode & SKU case-insensitive memakai indeks Dexie
      const byBarcode = await findProductByCode('8991001000011', db);
      expect(byBarcode?.sku).toBe('SMB-001');
      const bySkuLower = await findProductByCode('smb-002', db);
      expect(bySkuLower?.name).toBe('Minyak Goreng 1 L');
    } finally {
      db.close();
      await Dexie.delete(dbName);
    }
  });

  it('menutup koneksi otomatis pada event multi-tab versionchange dan meneruskan event blocked', async () => {
    const dbName = `test_dexie_v4_lifecycle_${generateId()}`;
    const db = createPosDatabase(dbName);
    const events: PosDbLifecycleEvent[] = [];
    const listener = vi.fn((event: PosDbLifecycleEvent) => {
      events.push(event);
    });

    try {
      attachPosDatabaseLifecycle(db, listener);
      await db.open();
      expect(db.isOpen()).toBe(true);

      // Simulasikan event blocked
      db.on.blocked.fire({} as Event);
      expect(events).toEqual(['blocked']);
      expect(db.isOpen()).toBe(true);

      // Simulasikan event versionchange dari tab lain -> koneksi langsung ditutup
      db.on.versionchange.fire({} as IDBVersionChangeEvent);
      expect(db.isOpen()).toBe(false);
      expect(events).toEqual(['blocked', 'versionchange']);
    } finally {
      if (db.isOpen()) db.close();
      await Dexie.delete(dbName);
    }
  });

  it('mengenali DatabaseClosedError dan menormalisasi galat usePosLiveQuery dengan aman', () => {
    const closedErr = new Error('Database has been closed');
    closedErr.name = 'DatabaseClosedError';
    expect(isDatabaseClosedError(closedErr)).toBe(true);
    expect(isDatabaseClosedError(new Error('Network error'))).toBe(false);
    expect(isDatabaseClosedError(null)).toBe(false);

    expect(normalizeLiveQueryError('gagal baca').message).toBe('gagal baca');
    expect(normalizeLiveQueryError(null).message).toContain('Gagal membaca data lokal');
  });
});

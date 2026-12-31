import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { buildReceiptShareText } from '@/features/pos/receipt.logic';
import { formatAuditActionLabel } from '@/features/settings/audit-log.columns';
import { buildAccountingJournal } from '@/lib/accounting';
import { computeCashRounding } from '@/lib/cash-rounding';
import {
  createPosDatabase,
  ensureInitialLocalData,
  POS_DB_SCHEMA_VERSION,
  type PosDatabase,
} from '@/lib/db/database';
import { createProduct } from '@/lib/db/products.repo';
import { loadLocalAccountingSnapshot } from '@/lib/db/journal.repo';
import { recordSupplierPurchase, createSupplier } from '@/lib/db/suppliers.repo';
import { listSupplierReturnsByPurchase, recordSupplierReturn } from '@/lib/db/supplier-returns.repo';
import { completeOfflineTransaction, getStoreSettings } from '@/lib/db/transactions.repo';
import { getExpiryStatus } from '@/lib/expiry';
import { FEATURE_REGISTRY, isFeatureEnabled } from '@/lib/feature-flags';
import { computeSupplierReturnSplit } from '@/lib/supplier-returns';
import { processSyncPushBatch } from '@/server/sync.service';
import { InMemorySyncStore } from '@/server/sync.store';

describe('Tahap 2 features — pure logic & flags', () => {
  it('registers 3 promoted stable flags disabled by default', () => {
    for (const key of ['cash_rounding_notes', 'expiry_tracking', 'supplier_returns'] as const) {
      const def = FEATURE_REGISTRY.find((f) => f.key === key);
      expect(def).toBeDefined();
      expect(def?.status).toBe('stable');
      expect(def?.requiresOnline).toBe(false);
      expect(isFeatureEnabled({ feature_flags: {} }, key)).toBe(false);
      expect(isFeatureEnabled(null, key)).toBe(false);
    }
  });

  it('rounds single non-credit cash payments to nearest Rp100 only when enabled', () => {
    expect(computeCashRounding(15040, { enabled: true, paymentMethod: 'cash' })).toEqual({
      roundingAmount: -40,
      payableTotal: 15000,
    });
    expect(computeCashRounding(15050, { enabled: true, paymentMethod: 'cash' })).toEqual({
      roundingAmount: 50,
      payableTotal: 15100,
    });
    expect(computeCashRounding(15000, { enabled: true, paymentMethod: 'cash' })).toEqual({
      roundingAmount: 0,
      payableTotal: 15000,
    });
    expect(computeCashRounding(15040, { enabled: false, paymentMethod: 'cash' })).toEqual({
      roundingAmount: 0,
      payableTotal: 15040,
    });
    expect(
      computeCashRounding(15040, { enabled: true, paymentMethod: 'qris_manual' }).roundingAmount,
    ).toBe(0);
    expect(
      computeCashRounding(15040, { enabled: true, paymentMethod: 'cash', isSplitPayment: true })
        .roundingAmount,
    ).toBe(0);
    expect(
      computeCashRounding(15040, { enabled: true, paymentMethod: 'cash', creditMode: true })
        .roundingAmount,
    ).toBe(0);
  });

  it('evaluates expiry statuses with 30-day warning window', () => {
    expect(getExpiryStatus(null, '2026-12-30').state).toBe('none');
    expect(getExpiryStatus('2026-12-29', '2026-12-30')).toMatchObject({
      state: 'expired',
      daysRemaining: -1,
    });
    expect(getExpiryStatus('2026-12-30', '2026-12-30')).toMatchObject({
      state: 'expired',
      daysRemaining: 0,
    });
    expect(getExpiryStatus('2027-01-15', '2026-12-30')).toMatchObject({
      state: 'expiring_soon',
      daysRemaining: 16,
    });
    expect(getExpiryStatus('2027-01-29', '2026-12-30')).toMatchObject({
      state: 'expiring_soon',
      daysRemaining: 30,
    });
    expect(getExpiryStatus('2027-01-30', '2026-12-30')).toMatchObject({
      state: 'ok',
      daysRemaining: 31,
    });
  });

  it('splits supplier return value into debt cut first and refund excess second', () => {
    expect(computeSupplierReturnSplit(50000, 120000)).toEqual({
      debtReductionAmount: 50000,
      refundAmount: 0,
    });
    expect(computeSupplierReturnSplit(150000, 100000)).toEqual({
      debtReductionAmount: 100000,
      refundAmount: 50000,
    });
    expect(computeSupplierReturnSplit(75000, 0)).toEqual({
      debtReductionAmount: 0,
      refundAmount: 75000,
    });
  });

  it('has Indonesian audit label for supplier_return_recorded', () => {
    expect(formatAuditActionLabel('supplier_return_recorded')).toBe('Retur Barang Supplier');
  });
});

describe('Tahap 2 features — Dexie v19 integration & sync', () => {
  let db: PosDatabase;
  let dbName: string;

  beforeEach(async () => {
    dbName = `pos-tahap2-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    db = createPosDatabase(dbName);
    await ensureInitialLocalData(db, {
      seedDemoData: true,
      demoAdminPin: '246810',
      demoCashierPin: '135790',
    });
  });

  afterEach(async () => {
    await db.delete();
  });

  it('persists cash rounding and order note on checkout and receipt share text', async () => {
    const settings = await getStoreSettings(db);
    await db.settings.put({
      ...settings!,
      feature_flags: {
        cash_rounding_notes: true,
      },
    });
    const product = await createProduct(
      {
        sku: 'RND-001',
        name: 'Kopi Uji',
        category_id: null,
        price: 15040,
        initial_stock: 10,
        low_stock_threshold: 2,
        actor_role: 'admin',
      },
      db,
    );

    const detail = await completeOfflineTransaction(
      {
        items: [{ productId: product.id, quantity: 1 }],
        paymentMethod: 'cash',
        amountReceived: 20000,
        orderNote: 'Tanpa kantong plastik',
        cashierId: 'admin',
        deviceId: 'dev-1',
      },
      db,
    );

    expect(detail.transaction.grand_total).toBe(15040);
    expect(detail.transaction.rounding_amount).toBe(-40);
    expect(detail.transaction.change_amount).toBe(5000);
    expect(detail.transaction.order_note).toBe('Tanpa kantong plastik');

    const text = buildReceiptShareText(detail, await getStoreSettings(db));
    expect(text).toContain('Catatan');
    expect(text).toContain('Tanpa kantong plastik');
    expect(text).toContain('Pembulatan Tunai');
    expect(text).toContain('Total Bayar');
  });

  it('saves optional expiry_date on products', async () => {
    const product = await createProduct(
      {
        sku: 'EXP-001',
        name: 'Susu Kotak',
        category_id: null,
        price: 7000,
        initial_stock: 5,
        low_stock_threshold: 2,
        expiry_date: '2027-01-10',
        actor_role: 'admin',
      },
      db,
    );
    expect((await db.products.get(product.id))?.expiry_date).toBe('2027-01-10');
  });

  it('records supplier return atomically, keeps purchase total_amount immutable, updates accounting, and syncs', async () => {
    expect(db.verno).toBe(POS_DB_SCHEMA_VERSION);
    const settings = await getStoreSettings(db);
    await db.settings.put({
      ...settings!,
      feature_flags: {
        supplier_purchases: true,
        supplier_returns: true,
        full_accounting: true,
      },
    });

    const product = await createProduct(
      {
        sku: 'SUP-RET-1',
        name: 'Beras Uji',
        category_id: null,
        price: 15000,
        initial_stock: 0,
        low_stock_threshold: 2,
        actor_role: 'admin',
      },
      db,
    );
    const supplier = await createSupplier(
      { name: 'CV Maju', actor_role: 'admin', actor_id: 'admin' },
      db,
    );
    const purchase = await recordSupplierPurchase(
      {
        supplierId: supplier.id,
        purchaseDate: '2026-12-20',
        items: [{ productId: product.id, quantity: 10, unitCost: 10000 }],
        paidAmount: 70000,
        paymentMethod: 'cash',
        actor_role: 'admin',
        actor_id: 'admin',
      },
      db,
    );

    // Kasir ditolak
    await expect(
      recordSupplierReturn(
        {
          purchaseId: purchase.purchase.id,
          returnDate: '2026-12-21',
          items: [{ purchaseItemId: purchase.items[0]!.id, quantity: 1 }],
          reason: 'Rusak',
          actor_role: 'cashier',
          actor_id: 'cashier-1',
        },
        db,
      ),
    ).rejects.toThrow();

    // Retur 4 pcs = Rp40.000 -> potong sisa utang Rp30.000 + kembali tunai Rp10.000
    const ret = await recordSupplierReturn(
      {
        purchaseId: purchase.purchase.id,
        returnDate: '2026-12-21',
        items: [{ purchaseItemId: purchase.items[0]!.id, quantity: 4 }],
        reason: 'Kemasan bocor',
        refundMethod: 'cash',
        actor_role: 'admin',
        actor_id: 'admin',
      },
      db,
    );

    expect(ret.record.total_amount).toBe(40000);
    expect(ret.record.debt_reduction_amount).toBe(30000);
    expect(ret.record.refund_amount).toBe(10000);
    expect((await db.products.get(product.id))?.stock_on_hand).toBe(6);

    const updatedPurchase = await db.supplier_purchases.get(purchase.purchase.id);
    expect(updatedPurchase?.total_amount).toBe(100000); // tetap immutable
    expect(updatedPurchase?.outstanding_amount).toBe(0);
    expect(updatedPurchase?.status).toBe('settled');

    const storedReturns = await listSupplierReturnsByPurchase(purchase.purchase.id, db);
    expect(storedReturns).toHaveLength(1);

    // Tidak boleh retur melebihi sisa (6)
    await expect(
      recordSupplierReturn(
        {
          purchaseId: purchase.purchase.id,
          returnDate: '2026-12-22',
          items: [{ purchaseItemId: purchase.items[0]!.id, quantity: 7 }],
          reason: 'Lebih',
          refundMethod: 'cash',
          actor_role: 'admin',
          actor_id: 'admin',
        },
        db,
      ),
    ).rejects.toThrow();

    // Akuntansi otomatis seimbang untuk retur supplier
    const snapshot = await loadLocalAccountingSnapshot(db);
    const journal = buildAccountingJournal(snapshot);
    const returnEntry = journal.entries.find((e) => e.id === `auto:supplier-return:${ret.record.id}`);
    expect(returnEntry).toBeDefined();
    const debitSum = returnEntry!.lines.reduce((s, l) => s + l.debit, 0);
    const creditSum = returnEntry!.lines.reduce((s, l) => s + l.credit, 0);
    expect(debitSum).toBe(40000);
    expect(creditSum).toBe(40000);

    // Sinkronisasi server menerima supplier_return khusus Admin & menolak duplikat dengan aman
    const store = new InMemorySyncStore();
    await store.upsertSupplier('store-1', supplier);
    await store.upsertProduct('store-1', product);
    await store.saveSupplierPurchaseAtomic({
      storeId: 'store-1',
      actorId: 'admin-1',
      idempotencyKey: `sp-init-${purchase.purchase.id}`,
      payloadHash: 'hash-init',
      purchase: purchase.purchase,
      items: purchase.items,
      movements: purchase.movements,
      initialPayment: purchase.initialPayment,
    });
    const outboxRow = await db.outbox
      .where('entity_type')
      .equals('supplier_return')
      .first();
    expect(outboxRow).toBeDefined();

    const cashierSyncRes = await processSyncPushBatch(
      store,
      { id: 'cashier-1', email: 'c@b.c', storeId: 'store-1', role: 'cashier', name: 'Kasir' },
      {
        device_id: 'dev-1',
        items: [
          {
            outbox_id: outboxRow!.id,
            entity_type: 'supplier_return',
            entity_id: ret.record.id,
            operation: 'create',
            idempotency_key: outboxRow!.idempotency_key,
            created_at: outboxRow!.created_at,
            payload: outboxRow!.payload,
          },
        ],
      },
    );
    expect(cashierSyncRes.results[0]?.status).toBe('rejected');

    const syncRes = await processSyncPushBatch(
      store,
      { id: 'admin-1', email: 'a@b.c', storeId: 'store-1', role: 'admin', name: 'Admin' },
      {
        device_id: 'dev-1',
        items: [
          {
            outbox_id: outboxRow!.id,
            entity_type: 'supplier_return',
            entity_id: ret.record.id,
            operation: 'create',
            idempotency_key: outboxRow!.idempotency_key,
            created_at: outboxRow!.created_at,
            payload: outboxRow!.payload,
          },
        ],
      },
    );
    expect(syncRes.results[0]?.status).toBe('accepted');
    const serverPurchase = await store.getSupplierPurchase('store-1', purchase.purchase.id);
    expect(serverPurchase?.outstanding_amount).toBe(0);

    const dupSyncRes = await processSyncPushBatch(
      store,
      { id: 'admin-1', email: 'a@b.c', storeId: 'store-1', role: 'admin', name: 'Admin' },
      {
        device_id: 'dev-1',
        items: [
          {
            outbox_id: outboxRow!.id,
            entity_type: 'supplier_return',
            entity_id: ret.record.id,
            operation: 'create',
            idempotency_key: outboxRow!.idempotency_key,
            created_at: outboxRow!.created_at,
            payload: outboxRow!.payload,
          },
        ],
      },
    );
    expect(dupSyncRes.results[0]?.status).toBe('duplicate');
  });
});

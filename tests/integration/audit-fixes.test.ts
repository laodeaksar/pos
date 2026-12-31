import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { backupFileSchema } from '@/features/settings/backup.schema';
import { buildAccountingJournal } from '@/lib/accounting';
import { updateFeatureFlag } from '@/lib/db/auth.repo';
import { exportLocalBackup, restoreLocalBackup } from '@/lib/db/backup.repo';
import { createCategory, updateCategory } from '@/lib/db/categories.repo';
import {
  createPosDatabase,
  ensureInitialLocalData,
  type PosDatabase,
} from '@/lib/db/database';
import {
  recordDailyExpense,
  softDeleteDailyExpense,
  updateDailyExpense,
} from '@/lib/db/expenses.repo';
import { createProduct } from '@/lib/db/products.repo';
import { createOfflineRefund } from '@/lib/db/refunds.repo';
import type {
  SupplierPurchaseItemRecord,
  SupplierPurchaseRecord,
  SupplierRecord,
  TransactionItemRecord,
  TransactionPaymentRecord,
  TransactionRecord,
} from '@/lib/db/schema';
import { openCashierShift } from '@/lib/db/shifts.repo';
import { recordSupplierReturn } from '@/lib/db/supplier-returns.repo';
import { generateId, nowUtcIso } from '@/lib/ids';
import { isLoginRateLimited, pruneExpiredLoginFailures, recordLoginFailure } from '@/server/auth';
import { createApiApp } from '@/server/hono.app';
import { processSyncPushBatch } from '@/server/sync.service';
import { InMemorySyncStore } from '@/server/sync.store';

const TEST_ADMIN_PIN = '246810';
const TEST_CASHIER_PIN = '135790';

describe('Audit remediation regression tests', () => {
  let db: PosDatabase;
  let dbName: string;

  beforeEach(async () => {
    dbName = `pos_test_audit_fixes_${generateId()}`;
    db = createPosDatabase(dbName);
    await ensureInitialLocalData(db, {
      seedDemoData: true,
      demoAdminPin: TEST_ADMIN_PIN,
      demoCashierPin: TEST_CASHIER_PIN,
    });
  });

  afterEach(async () => {
    await db.delete();
  });

  async function seedSupplierPurchase(dbRef: PosDatabase) {
    await updateFeatureFlag({ key: 'supplier_purchases', enabled: true, actorRole: 'admin' }, dbRef);
    await updateFeatureFlag({ key: 'supplier_returns', enabled: true, actorRole: 'admin' }, dbRef);
    const product = await createProduct(
      {
        sku: 'RET-AUD-01',
        name: 'Gula Pasir 1 kg',
        category_id: null,
        price: 18_000,
        initial_stock: 20,
        low_stock_threshold: 3,
        actor_role: 'admin',
      },
      dbRef,
    );
    const now = nowUtcIso();
    const supplier: SupplierRecord = {
      id: generateId(),
      name: 'PT Sembako Jaya',
      phone: '081234567890',
      address: 'Jl. Gudang 1',
      is_active: true,
      version: 1,
      created_at: now,
      updated_at: now,
      deleted_at: null,
    };
    const purchase: SupplierPurchaseRecord = {
      id: generateId(),
      supplier_id: supplier.id,
      supplier_name_snapshot: supplier.name,
      purchase_date: '2026-12-30',
      total_amount: 100_000,
      paid_amount: 40_000,
      outstanding_amount: 60_000,
      status: 'partially_paid',
      due_date: '2027-01-15',
      note: null,
      created_by: 'admin-local',
      version: 1,
      created_at: now,
      updated_at: now,
      sync_status: 'synced',
    };
    const purchaseItem: SupplierPurchaseItemRecord = {
      id: generateId(),
      purchase_id: purchase.id,
      product_id: product.id,
      product_name_snapshot: product.name,
      sku_snapshot: product.sku,
      quantity: 10,
      unit_cost: 10_000,
      line_total: 100_000,
    };
    await dbRef.suppliers.add(supplier);
    await dbRef.supplier_purchases.add(purchase);
    await dbRef.supplier_purchase_items.add(purchaseItem);
    return { product, supplier, purchase, purchaseItem };
  }

  it('recordSupplierReturn tidak menaikkan product.version dan cadangan/pemulihan menyimpan retur supplier', async () => {
    const { product, purchase, purchaseItem } = await seedSupplierPurchase(db);
    const versionBefore = product.version;

    const returned = await recordSupplierReturn(
      {
        purchaseId: purchase.id,
        returnDate: '2026-12-31',
        items: [{ purchaseItemId: purchaseItem.id, quantity: 3 }],
        reason: 'Kemasan rusak',
        actor_role: 'admin',
        actor_id: 'admin-local',
      },
      db,
    );

    const productAfter = await db.products.get(product.id);
    expect(productAfter?.stock_on_hand).toBe(17);
    expect(productAfter?.version).toBe(versionBefore);

    const exported = await exportLocalBackup({ actorRole: 'admin' }, db);
    expect(exported.payload.data.supplier_returns).toHaveLength(1);
    expect(exported.payload.data.supplier_return_items).toHaveLength(1);
    expect(exported.payload.data.supplier_returns?.[0]?.id).toBe(returned.record.id);

    const restoredDb = createPosDatabase(`pos_test_audit_restore_${generateId()}`);
    try {
      await ensureInitialLocalData(restoredDb, {
        seedDemoData: false,
        demoAdminPin: TEST_ADMIN_PIN,
        demoCashierPin: TEST_CASHIER_PIN,
      });
      await restoreLocalBackup(
        {
          payload: exported.payload,
          actorId: 'admin-local',
          actorRole: 'admin',
          sourceFilename: exported.filename,
        },
        restoredDb,
      );
      const restoredReturns = await restoredDb.supplier_returns.toArray();
      const restoredItems = await restoredDb.supplier_return_items.toArray();
      expect(restoredReturns).toHaveLength(1);
      expect(restoredItems).toHaveLength(1);
      expect(restoredItems[0]?.quantity).toBe(3);
    } finally {
      await restoredDb.delete();
    }

    // Validasi mundur: cadangan lama tanpa kunci supplier_returns tetap valid.
    const legacyJson = structuredClone(exported.payload) as unknown as Record<string, unknown>;
    const legacyData = legacyJson.data as Record<string, unknown>;
    delete legacyData.supplier_returns;
    delete legacyData.supplier_return_items;
    const parsedLegacy = backupFileSchema.safeParse(legacyJson);
    expect(parsedLegacy.success).toBe(true);
    if (parsedLegacy.success) {
      expect(parsedLegacy.data.data.supplier_returns).toEqual([]);
      expect(parsedLegacy.data.data.supplier_return_items).toEqual([]);
    }
  });

  it('updateCategory melompati versi outbox lama tanpa ConstraintError', async () => {
    const category = await createCategory('Makanan Ringan', db, 'admin');
    expect(category.version).toBe(1);

    await db.outbox.add({
      id: generateId(),
      entity_type: 'category',
      entity_id: category.id,
      operation: 'update',
      payload: { id: category.id, version: 4 },
      idempotency_key: `category:update:${category.id}:v4`,
      attempt_count: 1,
      last_error: null,
      next_retry_at: null,
      created_at: nowUtcIso(),
      status: 'done',
    });

    const updated = await updateCategory(category.id, 'Snack & Biskuit', db, 'admin');
    expect(updated.version).toBe(5);
    const outboxRow = await db.outbox
      .where('idempotency_key')
      .equals(`category:update:${category.id}:v5`)
      .first();
    expect(outboxRow).toBeDefined();
  });

  it('updateDailyExpense dan softDeleteDailyExpense menyelaraskan kas laci shift terbuka secara append-only', async () => {
    await updateFeatureFlag({ key: 'cashier_shift', enabled: true, actorRole: 'admin' }, db);
    await updateFeatureFlag(
      { key: 'flexible_reports_expenses', enabled: true, actorRole: 'admin' },
      db,
    );

    const shift = await openCashierShift(
      {
        openingCash: 200_000,
        actor_id: 'admin-local',
        actor_name: 'Admin',
        actor_role: 'admin',
      },
      db,
    );

    const created = await recordDailyExpense(
      {
        expenseDate: '2026-12-31',
        category: 'Plastik & Kemasan',
        amount: 25_000,
        paymentMethod: 'cash',
        note: 'Beli kantong plastik',
        linkShiftId: shift.id,
        actor_id: 'admin-local',
        actor_role: 'admin',
        actor_name: 'Admin',
      },
      db,
    );
    expect(created.drawer_movement_id).toBeTruthy();

    // Ubah nominal dari 25.000 -> 40.000 => tambah cash_out 15.000
    await updateDailyExpense(
      {
        expenseId: created.id,
        expenseDate: '2026-12-31',
        category: 'Plastik & Kemasan',
        amount: 40_000,
        paymentMethod: 'cash',
        note: 'Beli kantong plastik ukuran besar',
        actor_id: 'admin-local',
        actor_role: 'admin',
        actor_name: 'Admin',
      },
      db,
    );

    let movements = await db.cash_drawer_movements.where('shift_id').equals(shift.id).toArray();
    expect(movements).toHaveLength(2);
    const totalOutAfterEdit = movements
      .filter((m) => m.type === 'cash_out')
      .reduce((sum, m) => sum + m.amount, 0);
    const totalInAfterEdit = movements
      .filter((m) => m.type === 'cash_in')
      .reduce((sum, m) => sum + m.amount, 0);
    expect(totalOutAfterEdit - totalInAfterEdit).toBe(40_000);

    // Hapus pengeluaran => balik kas sebesar 40.000 (cash_in 40.000)
    await softDeleteDailyExpense(
      created.id,
      'Salah catat nominal',
      {
        actor_id: 'admin-local',
        actor_role: 'admin',
        actor_name: 'Admin',
      },
      db,
    );

    movements = await db.cash_drawer_movements.where('shift_id').equals(shift.id).toArray();
    expect(movements).toHaveLength(3);
    const netOutAfterDelete =
      movements.filter((m) => m.type === 'cash_out').reduce((sum, m) => sum + m.amount, 0) -
      movements.filter((m) => m.type === 'cash_in').reduce((sum, m) => sum + m.amount, 0);
    expect(netOutAfterDelete).toBe(0);
  });

  it('buildAccountingJournal menyeimbangkan jurnal pembulatan tunai positif dan negatif', () => {
    const baseTx: TransactionRecord = {
      id: 'tx-round-neg',
      receipt_number: 'STR-1',
      cashier_id: 'admin-local',
      device_id: 'dev-1',
      status: 'completed',
      subtotal: 12_300,
      discount_total: 0,
      tax_total: 0,
      grand_total: 12_300,
      rounding_amount: -300,
      payment_method: 'cash',
      amount_received: 12_000,
      change_amount: 0,
      payment_reference: null,
      created_at: '2026-12-31T02:00:00.000Z',
      sync_status: 'synced',
      synced_at: '2026-12-31T02:00:00.000Z',
    };
    const posTx: TransactionRecord = {
      ...baseTx,
      id: 'tx-round-pos',
      receipt_number: 'STR-2',
      subtotal: 12_800,
      grand_total: 12_800,
      rounding_amount: 200,
      amount_received: 13_000,
    };

    const result = buildAccountingJournal({
      transactions: [baseTx, posTx],
      items: [],
      products: [],
      refunds: [],
      customerCredits: [],
      creditPayments: [],
      supplierPurchases: [],
      supplierPayments: [],
      manualEntries: [],
    });

    const negEntry = result.entries.find((e) => e.id.includes('tx-round-neg'));
    const posEntry = result.entries.find((e) => e.id.includes('tx-round-pos'));
    expect(negEntry).toBeDefined();
    expect(posEntry).toBeDefined();

    for (const entry of [negEntry!, posEntry!]) {
      const debit = entry.lines.reduce((s, l) => s + l.debit, 0);
      const credit = entry.lines.reduce((s, l) => s + l.credit, 0);
      expect(debit).toBe(credit);
    }
    expect(negEntry!.lines.some((l) => l.account === 'other_expense' && l.debit === 300)).toBe(true);
    expect(posEntry!.lines.some((l) => l.account === 'other_income' && l.credit === 200)).toBe(true);
  });

  it('createOfflineRefund menyimpan rincian refund_by_method pada pembayaran campuran', async () => {
    const product = await createProduct(
      {
        sku: 'SPLIT-REF-01',
        name: 'Minyak Goreng 2L',
        category_id: null,
        price: 50_000,
        initial_stock: 10,
        low_stock_threshold: 2,
        actor_role: 'admin',
      },
      db,
    );
    const now = nowUtcIso();
    const tx: TransactionRecord = {
      id: generateId(),
      receipt_number: 'STR-SPLIT-1',
      cashier_id: 'admin-local',
      device_id: 'dev-1',
      status: 'completed',
      subtotal: 100_000,
      discount_total: 0,
      tax_total: 0,
      grand_total: 100_000,
      payment_method: 'cash',
      is_split_payment: true,
      amount_received: 100_000,
      change_amount: 0,
      payment_reference: null,
      created_at: now,
      sync_status: 'synced',
      synced_at: now,
    };
    const item: TransactionItemRecord = {
      id: generateId(),
      transaction_id: tx.id,
      product_id: product.id,
      product_name_snapshot: product.name,
      sku_snapshot: product.sku,
      base_unit_snapshot: 'pcs',
      unit_price_snapshot: 50_000,
      quantity: 2,
      discount_amount: 0,
      line_total: 100_000,
    };
    const payments: TransactionPaymentRecord[] = [
      {
        id: generateId(),
        transaction_id: tx.id,
        payment_method: 'cash',
        amount_applied: 40_000,
        amount_received: 40_000,
        payment_reference: null,
        created_at: now,
      },
      {
        id: generateId(),
        transaction_id: tx.id,
        payment_method: 'qris_manual',
        amount_applied: 60_000,
        amount_received: 60_000,
        payment_reference: null,
        created_at: now,
      },
    ];
    await db.transactions.add(tx);
    await db.transaction_items.add(item);
    await db.transaction_payments.bulkAdd(payments);

    const refunded = await createOfflineRefund(
      {
        transactionId: tx.id,
        items: [{ transactionItemId: item.id, quantity: 1 }],
        reason: 'Batal beli 1',
        adminPinVerified: true,
        adminId: 'admin-local',
        actorRole: 'admin',
      },
      db,
    );

    expect(refunded.refundByMethod).toHaveLength(2);
    expect(refunded.refundByMethod).toEqual(
      expect.arrayContaining([
        { paymentMethod: 'cash', amount: 20_000 },
        { paymentMethod: 'qris_manual', amount: 30_000 },
      ]),
    );

    const logs = await db.audit_logs.where('entity_id').equals(tx.id).toArray();
    expect(logs).toHaveLength(1);
    expect(logs[0]?.metadata?.refund_by_method).toHaveLength(2);
    expect(logs[0]?.metadata?.refund_by_method).toEqual(
      expect.arrayContaining([
        { payment_method: 'cash', amount: 20_000 },
        { payment_method: 'qris_manual', amount: 30_000 },
      ]),
    );
  });

  it('pembatas login membersihkan entri kedaluwarsa, Hono menolak chunked >1 MB dan cross-site, dan server memvalidasi matematika retur supplier', async () => {
    const key = `10.0.0.1:expired-${generateId()}@toko.id`;
    const t0 = 1_700_000_000_000;
    for (let i = 0; i < 5; i += 1) recordLoginFailure(key, t0);
    expect(isLoginRateLimited(key, t0 + 1_000)).toBe(true);
    pruneExpiredLoginFailures(t0 + 20 * 60 * 1000);
    expect(isLoginRateLimited(key, t0 + 20 * 60 * 1000)).toBe(false);

    const app = createApiApp({ syncStore: new InMemorySyncStore() });

    // Permintaan chunked tanpa Content-Length melebihi 1 MB wajib ditolak 413.
    const bigStream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new Uint8Array(600_000).fill(97));
        controller.enqueue(new Uint8Array(600_000).fill(98));
        controller.close();
      },
    });
    const bigReq = new Request('https://pos.example.com/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'https://pos.example.com' },
      body: bigStream,
      duplex: 'half',
    } as RequestInit);
    const bigRes = await app.fetch(bigReq);
    expect(bigRes.status).toBe(413);

    // Sec-Fetch-Site: cross-site tanpa Origin wajib ditolak 403.
    const crossSiteReq = new Request('https://pos.example.com/api/auth/logout', {
      method: 'POST',
      headers: { 'Sec-Fetch-Site': 'cross-site' },
    });
    const crossSiteRes = await app.fetch(crossSiteReq);
    expect(crossSiteRes.status).toBe(403);

    // Validasi server untuk supplier_return: tolak total manipulatif & potongan utang berlebih.
    const serverStore = new InMemorySyncStore();
    const storeId = '11111111-1111-4111-8111-111111111111';
    const supplierId = '22222222-2222-4222-8222-222222222222';
    const purchaseId = '33333333-3333-4333-8333-333333333333';
    const returnId = '44444444-4444-4444-8444-444444444444';
    const productId = '55555555-5555-4555-8555-555555555555';
    const now = nowUtcIso();

    await serverStore.upsertSupplier(storeId, {
      id: supplierId,
      name: 'PT Test',
      phone: null,
      address: null,
      is_active: true,
      version: 1,
      created_at: now,
      updated_at: now,
      deleted_at: null,
    });
    await serverStore.upsertProduct(storeId, {
      id: productId,
      sku: 'A-1',
      barcode: null,
      name: 'Produk A',
      category_id: null,
      price: 15_000,
      stock_on_hand: 10,
      low_stock_threshold: 2,
      is_active: true,
      version: 1,
      created_at: now,
      updated_at: now,
      deleted_at: null,
    });
    await serverStore.saveSupplierPurchaseAtomic({
      storeId,
      actorId: 'admin-1',
      idempotencyKey: `purchase:seed:${purchaseId}`,
      payloadHash: 'hash',
      purchase: {
        id: purchaseId,
        supplier_id: supplierId,
        supplier_name_snapshot: 'PT Test',
        purchase_date: '2026-12-30',
        total_amount: 50_000,
        paid_amount: 40_000,
        outstanding_amount: 10_000,
        status: 'partially_paid',
        due_date: null,
        note: null,
        created_by: 'admin-1',
        version: 1,
        created_at: now,
        updated_at: now,
        sync_status: 'synced',
      },
      items: [],
      movements: [],
    });

    const user = {
      id: 'admin-1',
      email: 'admin@toko.id',
      name: 'Admin',
      role: 'admin' as const,
      storeId,
    };

    const badTotalRes = await processSyncPushBatch(serverStore, user, {
      device_id: 'dev-1',
      items: [
        {
          outbox_id: 'outbox-ret-1',
          entity_type: 'supplier_return',
          entity_id: returnId,
          operation: 'create',
          idempotency_key: `supplier_return:create:${returnId}:bad`,
          created_at: now,
          payload: {
            record: {
              id: returnId,
              purchase_id: purchaseId,
              supplier_id: supplierId,
              supplier_name_snapshot: 'PT Test',
              return_date: '2026-12-31',
              total_amount: 20_000,
              debt_reduction_amount: 10_000,
              refund_amount: 10_000,
              refund_method: 'cash',
              reason: 'Barang cacat',
              created_by: 'admin-1',
              created_at: now,
            },
            items: [
              {
                id: 'ri-1',
                return_id: returnId,
                purchase_id: purchaseId,
                purchase_item_id: 'pi-1',
                product_id: productId,
                product_name_snapshot: 'Produk A',
                sku_snapshot: 'A-1',
                quantity: 1,
                unit_cost: 5_000,
                line_total: 20_000,
              },
            ],
            movements: [
              {
                id: 'mv-1',
                product_id: productId,
                delta: -1,
                balance_after: 9,
                reason: 'supplier_return',
                transaction_id: null,
                purchase_id: purchaseId,
                return_id: returnId,
                actor_id: 'admin-1',
                created_at: now,
              },
            ],
          },
        },
      ],
    });
    expect(badTotalRes.results[0]?.status).toBe('rejected');

    const overDebtRes = await processSyncPushBatch(serverStore, user, {
      device_id: 'dev-1',
      items: [
        {
          outbox_id: 'outbox-ret-2',
          entity_type: 'supplier_return',
          entity_id: returnId,
          operation: 'create',
          idempotency_key: `supplier_return:create:${returnId}:overdebt`,
          created_at: now,
          payload: {
            record: {
              id: returnId,
              purchase_id: purchaseId,
              supplier_id: supplierId,
              supplier_name_snapshot: 'PT Test',
              return_date: '2026-12-31',
              total_amount: 20_000,
              debt_reduction_amount: 20_000, // sisa utang hanya 10.000
              refund_amount: 0,
              refund_method: null,
              reason: 'Barang cacat',
              created_by: 'admin-1',
              created_at: now,
            },
            items: [
              {
                id: 'ri-2',
                return_id: returnId,
                purchase_id: purchaseId,
                purchase_item_id: 'pi-1',
                product_id: productId,
                product_name_snapshot: 'Produk A',
                sku_snapshot: 'A-1',
                quantity: 2,
                unit_cost: 10_000,
                line_total: 20_000,
              },
            ],
            movements: [
              {
                id: 'mv-2',
                product_id: productId,
                delta: -2,
                balance_after: 8,
                reason: 'supplier_return',
                transaction_id: null,
                purchase_id: purchaseId,
                return_id: returnId,
                actor_id: 'admin-1',
                created_at: now,
              },
            ],
          },
        },
      ],
    });
    expect(overDebtRes.results[0]?.status).toBe('rejected');
  });
});

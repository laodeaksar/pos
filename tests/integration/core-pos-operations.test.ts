import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { buildReceiptShareText } from '@/features/pos/receipt.logic';
import { previewProductCsvImport } from '@/features/products/product-csv.logic';
import {
  createPosDatabase,
  ensureInitialLocalData,
  POS_DB_SCHEMA_VERSION,
  type PosDatabase,
} from '@/lib/db/database';
import { recordDailyExpense, listExpensesByDateRange } from '@/lib/db/expenses.repo';
import { applyProductCsvImport } from '@/lib/db/products-csv.repo';
import { createProduct } from '@/lib/db/products.repo';
import {
  closeCashierShift,
  getCashierShiftSummary,
  openCashierShift,
  recordCashDrawerMovement,
} from '@/lib/db/shifts.repo';
import {
  completeStockOpname,
  getStockOpnameDetail,
  saveStockOpnameDraft,
} from '@/lib/db/stock-opname.repo';
import { completeOfflineTransaction, getTransactionDetail } from '@/lib/db/transactions.repo';
import { processSyncPushBatch } from '@/server/sync.service';
import { InMemorySyncStore } from '@/server/sync.store';

describe('Core POS operations (Dexie v19 + sync)', () => {
  let db: PosDatabase;
  const adminActor = { id: 'admin-1', name: 'Admin Toko', role: 'admin' as const };
  const cashierActor = { id: 'cashier-1', name: 'Kasir Satu', role: 'cashier' as const };

  async function enableAllCoreFlags() {
    const settings = await db.settings.get('default');
    if (!settings) return;
    await db.settings.put({
      ...settings,
      feature_flags: {
        ...(settings.feature_flags ?? {}),
        product_csv_import_export: true,
        stock_opname: true,
        cash_drawer_movements: true,
        cashier_shift: true,
        split_payment: true,
        flexible_reports_expenses: true,
      },
    });
  }

  beforeEach(async () => {
    db = createPosDatabase(`pos-core-ops-${Date.now()}-${Math.random()}`);
    await ensureInitialLocalData(db, { seedDemoData: false });
    await db.session_meta.put({
      id: 'current',
      is_authenticated: true,
      last_user_id: adminActor.id,
      last_user_name: adminActor.name,
      last_user_role: 'admin',
      last_online_login_at: '2026-12-30T00:00:00.000Z',
      offline_session_max_days: 7,
      admin_pin_hash: '',
      admin_pin_salt: '',
      pin_failed_attempts: 0,
      pin_locked_until: null,
    });
  });

  afterEach(async () => {
    db.close();
    await db.delete();
  });

  it('uses schema v19 and keeps new feature workflows disabled by default', async () => {
    expect(db.verno).toBe(POS_DB_SCHEMA_VERSION);
    expect(db.verno).toBe(20);

    const preview = previewProductCsvImport(
      'sku,name,price,stock_on_hand\nCSV-1,Kopi Sachet,2000,10',
      [],
      [],
    );
    await expect(
      applyProductCsvImport(preview.items, { actor_id: adminActor.id, actor_role: 'admin' }, db),
    ).rejects.toThrow(/belum aktif/);
  });

  it('imports CSV catalog atomically and applies stock opname adjustments', async () => {
    await enableAllCoreFlags();

    const preview = previewProductCsvImport(
      [
        'sku,name,category,price,stock_on_hand,base_unit',
        'CSV-01,Teh Celup,Minuman,8000,15,pcs',
      ].join('\n'),
      [],
      [],
    );
    const importResult = await applyProductCsvImport(
      preview.items,
      { actor_id: adminActor.id, actor_role: 'admin' },
      db,
    );
    expect(importResult.createdCount).toBe(1);

    const created = await db.products.where('sku').equals('CSV-01').first();
    expect(created).toBeDefined();
    expect(created?.stock_on_hand).toBe(15);

    const draft = await saveStockOpnameDraft(
      {
        note: 'Opname sore',
        items: [{ product_id: created!.id, physical_stock: 12, note: 'Rusak 3' }],
        actor_id: adminActor.id,
        actor_name: adminActor.name,
        actor_role: 'admin',
      },
      db,
    );
    const detail = await getStockOpnameDetail(draft.session.id, db);
    expect(detail?.items).toHaveLength(1);

    const completed = await completeStockOpname(
      {
        sessionId: draft.session.id,
        reason: 'Penyesuaian hasil hitung fisik',
        actor_id: adminActor.id,
        actor_name: adminActor.name,
        actor_role: 'admin',
      },
      db,
    );
    expect(completed.session.status).toBe('completed');
    expect(completed.adjustedCount).toBe(1);
    expect((await db.products.get(created!.id))?.stock_on_hand).toBe(12);
  });

  it('records drawer movements, links daily expenses, and computes split payment checkout & sync', async () => {
    await enableAllCoreFlags();

    const prod = await createProduct(
      {
        sku: 'MNY-1',
        name: 'Minyak Goreng 1L',
        category_id: null,
        price: 20000,
        initial_stock: 10,
        low_stock_threshold: 2,
        actor_id: adminActor.id,
        actor_role: 'admin',
      },
      db,
    );

    await db.session_meta.update('current', {
      last_user_id: cashierActor.id,
      last_user_name: cashierActor.name,
      last_user_role: 'cashier',
    });

    const shift = await openCashierShift(
      {
        openingCash: 100000,
        actor_id: cashierActor.id,
        actor_name: cashierActor.name,
        actor_role: 'cashier',
      },
      db,
    );

    const checkout = await completeOfflineTransaction(
      {
        items: [{ productId: prod.id, quantity: 5 }],
        paymentMethod: 'cash',
        splitPayments: [
          { paymentMethod: 'cash', amountApplied: 40000, amountReceived: 50000 },
          {
            paymentMethod: 'qris_manual',
            amountApplied: 60000,
            proofChecked: true,
            paymentReference: 'QR-99',
          },
        ],
        cashierId: cashierActor.id,
      },
      db,
    );

    expect(checkout.transaction.is_split_payment).toBe(true);
    expect(checkout.transaction.amount_received).toBe(110000);
    expect(checkout.transaction.change_amount).toBe(10000);

    const loaded = await getTransactionDetail(checkout.transaction.id, db);
    expect(loaded?.payments).toHaveLength(2);
    const currentSettings = await db.settings.get('default');
    const shareText = buildReceiptShareText(loaded!, currentSettings, cashierActor.name);
    expect(shareText).toContain('Bayar: Campuran');
    expect(shareText).toContain('QRIS (Manual)');

    await recordCashDrawerMovement(
      {
        shiftId: shift.id,
        type: 'cash_in',
        amount: 25000,
        category: 'modal_tambahan',
        note: 'Tambahan receh',
        actor_id: cashierActor.id,
        actor_name: cashierActor.name,
        actor_role: 'cashier',
      },
      db,
    );

    await recordDailyExpense(
      {
        expenseDate: '2026-12-30',
        category: 'operasional',
        amount: 15000,
        paymentMethod: 'cash',
        note: 'Beli kantong kresek',
        linkShiftId: shift.id,
        actor_id: adminActor.id,
        actor_name: adminActor.name,
        actor_role: 'admin',
      },
      db,
    );
    const expenses = await listExpensesByDateRange('2026-12-30', '2026-12-30', db);
    expect(expenses).toHaveLength(1);
    expect(expenses[0]?.drawer_movement_id).toBeTruthy();

    // Expected cash = 100k opening + 40k cash split leg + 25k cash in - 15k linked expense = 150k
    const liveSummary = await getCashierShiftSummary(
      shift.id,
      { actor_id: cashierActor.id, actor_name: cashierActor.name, actor_role: 'cashier' },
      db,
    );
    expect(liveSummary.summary.expectedCash).toBe(150000);

    const closed = await closeCashierShift(
      {
        shiftId: shift.id,
        countedCash: 150000,
        actor_id: cashierActor.id,
        actor_name: cashierActor.name,
        actor_role: 'cashier',
      },
      db,
    );
    expect(closed.shift.expected_cash).toBe(150000);
    expect(closed.shift.difference_amount).toBe(0);

    // Push through InMemorySyncStore
    const serverStore = new InMemorySyncStore();
    await serverStore.upsertProduct('store-1', { ...prod, stock_on_hand: 10 });
    await serverStore.upsertCashierShift('store-1', closed.shift);
    const pushResp = await processSyncPushBatch(
      serverStore,
      { id: cashierActor.id, email: 'k@t.id', name: 'Kasir', role: 'cashier', storeId: 'store-1' },
      {
        device_id: 'dev-1',
        items: [
          {
            outbox_id: 'ob-tx-1',
            entity_type: 'transaction',
            entity_id: checkout.transaction.id,
            operation: 'create',
            idempotency_key: checkout.transaction.id,
            created_at: checkout.transaction.created_at,
            payload: {
              transaction: checkout.transaction,
              items: checkout.items,
              payments: checkout.payments,
              stock_movements: checkout.movements,
            },
          },
        ],
      },
    );
    expect(pushResp.results[0]?.status).toBe('accepted');
    expect(serverStore.transactionPayments.get(checkout.transaction.id)).toHaveLength(2);
  });
});

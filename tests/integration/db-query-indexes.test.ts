import 'fake-indexeddb/auto';
import Dexie from 'dexie';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildDailyReportSummary, getLocalDateKey } from '@/features/reports/reports.logic';
import {
  buildAccountingJournal,
  buildAccountBalances,
  buildBalanceSheet,
  buildProfitLoss,
} from '@/lib/accounting';
import { buildAdvancedReport, resolveAdvancedReportPeriod } from '@/lib/advanced-reports';
import { getLocalDatabaseCounts } from '@/lib/db/backup.repo';
import {
  createPosDatabase,
  ensureInitialLocalData,
  POS_DB_SCHEMA_VERSION,
  type PosDatabase,
} from '@/lib/db/database';
import { loadLocalAccountingSnapshot } from '@/lib/db/journal.repo';
import type {
  CreditPaymentRecord,
  CustomerCreditRecord,
  JournalEntryRecord,
  RefundRecord,
  SupplierPaymentRecord,
  SupplierPurchaseRecord,
  TransactionItemRecord,
  TransactionRecord,
} from '@/lib/db/schema';
import {
  closeCashierShift,
  getCashierShiftSummary,
  getOpenCashierShift,
  listCashierShiftWorkspace,
  openCashierShift,
} from '@/lib/db/shifts.repo';
import { enqueueUnsyncedAuditLogs } from '@/lib/db/sync.repo';
import {
  getSyncStateSummary,
  listHistorySnapshotByDateRange,
  listHistorySnapshotByTransactionIds,
  listLocalHistorySnapshot,
} from '@/lib/db/transactions.repo';
import { generateId } from '@/lib/ids';
import { InMemorySyncStore, SupabaseSyncStore } from '@/server/sync.store';

function localIso(dateKey: string, hour: number, minute = 0): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  return new Date(y!, m! - 1, d!, hour, minute, 0, 0).toISOString();
}

function makeTx(
  overrides: Partial<TransactionRecord> & { id: string; receipt_number: string; created_at: string },
): TransactionRecord {
  return {
    cashier_id: 'cashier-1',
    device_id: 'dev-1',
    status: 'completed',
    subtotal: 20000,
    discount_total: 0,
    tax_total: 0,
    grand_total: 20000,
    payment_method: 'cash',
    amount_received: 20000,
    change_amount: 0,
    payment_reference: null,
    sync_status: 'synced',
    synced_at: overrides.created_at,
    shift_id: null,
    ...overrides,
  };
}

function makeItem(
  overrides: Partial<TransactionItemRecord> & {
    id: string;
    transaction_id: string;
    product_id: string;
  },
): TransactionItemRecord {
  return {
    product_name_snapshot: 'Beras 5kg',
    sku_snapshot: 'BRS-001',
    unit_price_snapshot: 20000,
    quantity: 1,
    discount_amount: 0,
    line_total: 20000,
    ...overrides,
  };
}

function makeRefund(
  overrides: Partial<RefundRecord> & { id: string; transaction_id: string; created_at: string },
): RefundRecord {
  return {
    admin_id: 'admin-1',
    reason: 'Barang rusak',
    refund_total: 10000,
    items: [
      {
        transaction_item_id: 'it-1',
        product_id: 'prod-1',
        product_name_snapshot: 'Beras 5kg',
        sku_snapshot: 'BRS-001',
        quantity: 1,
        refund_amount: 10000,
      },
    ],
    sync_status: 'synced',
    ...overrides,
  };
}

describe('Integrasi query terindeks Dexie v17 & Supabase pull', () => {
  let db: PosDatabase;
  let dbName: string;

  beforeEach(async () => {
    dbName = `test_query_idx_${generateId()}`;
    db = createPosDatabase(dbName);
    await db.open();
    await ensureInitialLocalData(db);
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    db.close();
    await Dexie.delete(dbName);
  });

  it('migrasi non-destruktif Dexie v16 ke v17 mempertahankan data lama, mengisi audit_logs.sync_status, dan mengaktifkan semua indeks v17', async () => {
    const legacyName = `test_v16_to_v17_${generateId()}`;
    const legacy = new Dexie(legacyName);
    legacy.version(16).stores({
      categories: 'id, name, is_active, deleted_at, updated_at, *search_terms',
      products:
        'id, &sku, barcode, name, category_id, is_active, deleted_at, updated_at, *search_terms',
      stock_movements:
        'id, product_id, transaction_id, purchase_id, reason, sync_status, created_at, [product_id+created_at]',
      transactions:
        'id, &receipt_number, cashier_id, status, payment_method, payment_reference, sync_status, created_at, member_id, credit_customer_id, shift_id, [sync_status+created_at], [cashier_id+created_at], *search_terms',
      transaction_items:
        'id, transaction_id, product_id, product_name_snapshot, sku_snapshot, *search_terms',
      refunds: 'id, transaction_id, sync_status, created_at',
      outbox: 'id, &idempotency_key, entity_type, entity_id, status, created_at, [status+created_at]',
      settings: 'id',
      users_cache: 'id, role, is_active',
      session_meta: 'id',
      sync_state: 'id',
      sync_conflicts:
        'id, entity_type, entity_id, status, detected_at, [status+detected_at], [entity_type+entity_id+status]',
      audit_logs: 'id, action, entity_id, created_at',
      cart_draft: 'id',
      bundles: 'id, name, is_active, deleted_at, updated_at, *search_terms',
      members: 'id, name, phone, is_active, deleted_at, updated_at, *search_terms',
      point_ledger: 'id, member_id, transaction_id, refund_id, reason, sync_status, created_at',
      credit_customers: 'id, name, phone, is_active, deleted_at, updated_at, *search_terms',
      customer_credits:
        'id, customer_id, customer_name_snapshot, transaction_id, source, status, deleted_at, updated_at, created_at, *search_terms',
      credit_payments: 'id, credit_id, customer_id, kind, refund_id, sync_status, created_at',
      suppliers: 'id, name, phone, is_active, deleted_at, updated_at, *search_terms',
      supplier_purchases:
        'id, supplier_id, supplier_name_snapshot, purchase_date, status, sync_status, updated_at, created_at, *search_terms',
      supplier_purchase_items: 'id, purchase_id, product_id',
      supplier_payments: 'id, purchase_id, supplier_id, kind, sync_status, created_at',
      cashier_shifts:
        'id, cashier_id, status, sync_status, opened_at, updated_at, [cashier_id+status]',
      journal_entries:
        'id, entry_date, debit_account, credit_account, reversal_of_id, sync_status, created_at, *search_terms',
    });

    await legacy.open();
    await legacy.table('transactions').add(
      makeTx({
        id: 'tx-v16',
        receipt_number: 'TRX-V16-001',
        created_at: localIso('2026-12-20', 9, 15),
        payment_method: 'qris_manual',
      }),
    );
    await legacy.table('outbox').add({
      id: 'ob-v16',
      entity_type: 'transaction',
      entity_id: 'tx-v16',
      operation: 'create',
      payload: {},
      idempotency_key: 'tx:create:tx-v16',
      attempt_count: 0,
      last_error: null,
      next_retry_at: null,
      created_at: localIso('2026-12-20', 9, 15),
      status: 'pending',
    });
    await legacy.table('audit_logs').bulkAdd([
      {
        id: 'aud-synced',
        action: 'settings_updated',
        actor_id: 'admin-1',
        entity_type: 'settings',
        entity_id: 'default',
        reason: 'Sudah terkirim',
        metadata: {},
        created_at: localIso('2026-12-19', 10),
        sync_enqueued: true,
      },
      {
        id: 'aud-pending-false',
        action: 'refund',
        actor_id: 'admin-1',
        entity_type: 'transaction',
        entity_id: 'tx-v16',
        reason: 'Belum diantre (false)',
        metadata: {},
        created_at: localIso('2026-12-20', 10),
        sync_enqueued: false,
      },
      {
        id: 'aud-pending-undef',
        action: 'manual_stock_adjustment',
        actor_id: 'admin-1',
        entity_type: 'product',
        entity_id: 'p-1',
        reason: 'Belum diantre (undefined)',
        metadata: {},
        created_at: localIso('2026-12-20', 11),
      },
    ]);
    legacy.close();

    const upgraded = createPosDatabase(legacyName);
    try {
      await upgraded.open();
      expect(upgraded.verno).toBe(POS_DB_SCHEMA_VERSION);
      expect(upgraded.verno).toBe(20);

      // Data lama utuh
      expect((await upgraded.transactions.get('tx-v16'))?.receipt_number).toBe('TRX-V16-001');
      expect((await upgraded.outbox.get('ob-v16'))?.status).toBe('pending');

      // Audit logs terisi sync_status dengan tepat dan bisa dikueri lewat indeks komposit
      expect((await upgraded.audit_logs.get('aud-synced'))?.sync_status).toBe('synced');
      expect((await upgraded.audit_logs.get('aud-pending-false'))?.sync_status).toBe('pending');
      expect((await upgraded.audit_logs.get('aud-pending-undef'))?.sync_status).toBe('pending');

      const pendingAudits = await upgraded.audit_logs
        .where('[sync_status+created_at]')
        .between(['pending', Dexie.minKey], ['pending', Dexie.maxKey])
        .toArray();
      expect(pendingAudits.map((a) => a.id)).toEqual(['aud-pending-false', 'aud-pending-undef']);

      // Verifikasi seluruh indeks komposit baru v17 terdaftar di skema Dexie
      expect(upgraded.transactions.schema.idxByName['[payment_method+created_at]']).toBeDefined();
      expect(upgraded.transactions.schema.idxByName['[status+created_at]']).toBeDefined();
      expect(upgraded.audit_logs.schema.idxByName['[sync_status+created_at]']).toBeDefined();
      expect(upgraded.customer_credits.schema.idxByName['[status+due_date]']).toBeDefined();
      expect(upgraded.customer_credits.schema.idxByName['[source+created_at]']).toBeDefined();
      expect(upgraded.credit_payments.schema.idxByName['[kind+created_at]']).toBeDefined();
      expect(upgraded.supplier_purchases.schema.idxByName['[status+due_date]']).toBeDefined();
      expect(upgraded.supplier_purchases.schema.idxByName['[supplier_id+purchase_date]']).toBeDefined();
      expect(upgraded.supplier_payments.schema.idxByName['[kind+created_at]']).toBeDefined();
      expect(upgraded.cashier_shifts.schema.idxByName['[cashier_id+opened_at]']).toBeDefined();
    } finally {
      upgraded.close();
      await Dexie.delete(legacyName);
    }
  });

  it('listHistorySnapshotByDateRange & listHistorySnapshotByTransactionIds setara 100% dengan full scan tanpa pernah memanggil table.toArray()', async () => {
    // Seed 3 hari transaksi + refund lintas hari (tx hari 1 direfund pada hari 3)
    const txDay1Cash = makeTx({
      id: 'tx-d1-cash',
      receipt_number: 'TRX-D1-001',
      created_at: localIso('2026-12-10', 0, 5), // tepat sesudah tengah malam lokal
      payment_method: 'cash',
      status: 'partially_refunded',
      subtotal: 40000,
      grand_total: 40000,
      amount_received: 50000,
      change_amount: 10000,
    });
    const txDay1Qris = makeTx({
      id: 'tx-d1-qris',
      receipt_number: 'TRX-D1-002',
      created_at: localIso('2026-12-10', 23, 55), // menjelang tengah malam lokal
      payment_method: 'qris_manual',
      status: 'completed',
      subtotal: 30000,
      grand_total: 30000,
      amount_received: 30000,
    });
    const txDay2 = makeTx({
      id: 'tx-d2-bank',
      receipt_number: 'TRX-D2-001',
      created_at: localIso('2026-12-11', 12, 0),
      payment_method: 'bank_transfer_manual',
      status: 'completed',
      subtotal: 50000,
      grand_total: 50000,
      amount_received: 50000,
    });
    const txDay3 = makeTx({
      id: 'tx-d3-cash',
      receipt_number: 'TRX-D3-001',
      created_at: localIso('2026-12-12', 14, 0),
      payment_method: 'cash',
      status: 'completed',
      subtotal: 15000,
      grand_total: 15000,
      amount_received: 15000,
    });

    await db.transactions.bulkAdd([txDay1Cash, txDay1Qris, txDay2, txDay3]);
    await db.transaction_items.bulkAdd([
      makeItem({ id: 'it-1', transaction_id: 'tx-d1-cash', product_id: 'p-1', quantity: 2, line_total: 40000 }),
      makeItem({ id: 'it-2', transaction_id: 'tx-d1-qris', product_id: 'p-2', product_name_snapshot: 'Minyak 1L', sku_snapshot: 'MNY-001', unit_price_snapshot: 15000, quantity: 2, line_total: 30000 }),
      makeItem({ id: 'it-3', transaction_id: 'tx-d2-bank', product_id: 'p-1', quantity: 1, unit_price_snapshot: 50000, line_total: 50000 }),
      makeItem({ id: 'it-4', transaction_id: 'tx-d3-cash', product_id: 'p-2', unit_price_snapshot: 15000, quantity: 1, line_total: 15000 }),
    ]);
    // Refund lintas hari: dibuat 12 Desember untuk transaksi 10 Desember
    await db.refunds.add(
      makeRefund({
        id: 'rf-cross-day',
        transaction_id: 'tx-d1-cash',
        created_at: localIso('2026-12-12', 10, 0),
        refund_total: 20000,
        items: [
          {
            transaction_item_id: 'it-1',
            product_id: 'p-1',
            product_name_snapshot: 'Beras 5kg',
            sku_snapshot: 'BRS-001',
            quantity: 1,
            refund_amount: 20000,
          },
        ],
      }),
    );

    const fullSnapshot = await listLocalHistorySnapshot(db);

    const txToArraySpy = vi.spyOn(db.transactions, 'toArray');
    const itemsToArraySpy = vi.spyOn(db.transaction_items, 'toArray');
    const refundsToArraySpy = vi.spyOn(db.refunds, 'toArray');

    // 1. Laporan harian 1 hari (termasuk refund lintas hari!)
    const day1Snapshot = await listHistorySnapshotByDateRange(
      { startDateKey: '2026-12-10', endDateKey: '2026-12-10' },
      db,
    );
    expect(day1Snapshot.transactions.map((t) => t.id)).toEqual(['tx-d1-qris', 'tx-d1-cash']);
    expect(day1Snapshot.refunds.map((r) => r.id)).toEqual(['rf-cross-day']);

    const dailyFromIndexed = buildDailyReportSummary(
      '2026-12-10',
      day1Snapshot.transactions,
      day1Snapshot.items,
      day1Snapshot.refunds,
    );
    const dailyFromFull = buildDailyReportSummary(
      '2026-12-10',
      fullSnapshot.transactions,
      fullSnapshot.items,
      fullSnapshot.refunds,
    );
    expect(dailyFromIndexed).toEqual(dailyFromFull);

    // 2. Laporan lanjutan 7 hari
    const period = resolveAdvancedReportPeriod('2026-12-12', 7);
    const weekSnapshot = await listHistorySnapshotByDateRange(
      { startDateKey: period.startDateKey, endDateKey: period.endDateKey },
      db,
    );
    const advIndexed = buildAdvancedReport({
      period,
      transactions: weekSnapshot.transactions,
      items: weekSnapshot.items,
      refunds: weekSnapshot.refunds,
      products: [],
      cashiers: [],
    });
    const advFull = buildAdvancedReport({
      period,
      transactions: fullSnapshot.transactions,
      items: fullSnapshot.items,
      refunds: fullSnapshot.refunds,
      products: [],
      cashiers: [],
    });
    expect(advIndexed).toEqual(advFull);

    // 3. Filter metode bayar & status lewat indeks komposit
    const qrisOnly = await listHistorySnapshotByDateRange(
      { startDateKey: '2026-12-10', endDateKey: '2026-12-10', paymentMethod: 'qris_manual' },
      db,
    );
    expect(qrisOnly.transactions.map((t) => t.id)).toEqual(['tx-d1-qris']);

    const refundedOnly = await listHistorySnapshotByDateRange(
      { startDateKey: '2026-12-10', endDateKey: '2026-12-12', status: 'partially_refunded' },
      db,
    );
    expect(refundedOnly.transactions.map((t) => t.id)).toEqual(['tx-d1-cash']);

    // 4. Hari kosong langsung berhenti tanpa menyentuh tabel item/refund
    const emptyDay = await listHistorySnapshotByDateRange(
      { startDateKey: '2026-12-01', endDateKey: '2026-12-01' },
      db,
    );
    expect(emptyDay).toEqual({ transactions: [], items: [], refunds: [] });

    // 5. Pencarian ID terindeks untuk mode "Semua Hari"
    const byIds = await listHistorySnapshotByTransactionIds(['tx-d1-qris', 'tx-d3-cash'], {
      paymentMethod: 'qris_manual',
    }, db);
    expect(byIds.transactions.map((t) => t.id)).toEqual(['tx-d1-qris']);
    expect(byIds.items.map((i) => i.id)).toEqual(['it-2']);

    // Tidak ada satu pun full-table .toArray() yang terpanggil!
    expect(txToArraySpy).not.toHaveBeenCalled();
    expect(itemsToArraySpy).not.toHaveBeenCalled();
    expect(refundsToArraySpy).not.toHaveBeenCalled();
  });

  it('loadLocalAccountingSnapshot memakai batas atas terindeks, menyaring cicilan di indeks, dan menghasilkan neraca/laba rugi identik tanpa full scan', async () => {
    const now = localIso('2025-12-15', 10);
    await db.products.add({
      id: 'p-1',
      sku: 'BRS-001',
      barcode: null,
      name: 'Beras 5kg',
      category_id: null,
      price: 20000,
      last_purchase_cost: 15000,
      stock_on_hand: 20,
      low_stock_threshold: 5,
      is_active: true,
      version: 1,
      created_at: now,
      updated_at: now,
      deleted_at: null,
    });

    // Transaksi 2025 (masuk) dan 2026 (harus tidak dibaca saat upToDateKey = 2025-12-31)
    await db.transactions.bulkAdd([
      makeTx({
        id: 'tx-2025',
        receipt_number: 'TRX-2025-001',
        created_at: localIso('2025-12-20', 11),
        subtotal: 40000,
        grand_total: 40000,
        amount_received: 20000,
        credit_amount: 20000,
        credit_customer_id: 'cust-1',
        credit_customer_name_snapshot: 'Pak Budi',
      }),
      makeTx({
        id: 'tx-2026-future',
        receipt_number: 'TRX-2026-001',
        created_at: localIso('2026-01-05', 9),
        subtotal: 100000,
        grand_total: 100000,
        amount_received: 100000,
      }),
    ]);
    await db.transaction_items.bulkAdd([
      makeItem({ id: 'it-2025', transaction_id: 'tx-2025', product_id: 'p-1', quantity: 2, line_total: 40000 }),
      makeItem({ id: 'it-2026', transaction_id: 'tx-2026-future', product_id: 'p-1', quantity: 5, line_total: 100000 }),
    ]);

    const credit2025: CustomerCreditRecord = {
      id: 'cr-2025',
      customer_id: 'cust-1',
      customer_name_snapshot: 'Pak Budi',
      transaction_id: 'tx-2025',
      source: 'transaction',
      principal_amount: 20000,
      outstanding_amount: 10000,
      status: 'partially_paid',
      due_date: '2026-01-10',
      note: null,
      created_by: 'admin-1',
      version: 1,
      created_at: localIso('2025-12-20', 11),
      updated_at: localIso('2025-12-20', 11),
      deleted_at: null,
    };
    await db.customer_credits.add(credit2025);

    const cpInstallment: CreditPaymentRecord = {
      id: 'cp-inst-2025',
      credit_id: 'cr-2025',
      customer_id: 'cust-1',
      kind: 'installment',
      amount: 10000,
      excess_amount: 0,
      outstanding_after: 10000,
      payment_method: 'cash',
      refund_id: null,
      actor_id: 'admin-1',
      note: null,
      created_at: localIso('2025-12-22', 10),
      sync_status: 'synced',
    };
    const cpRefundAdj: CreditPaymentRecord = {
      ...cpInstallment,
      id: 'cp-rfadj-2025',
      kind: 'refund_adjustment',
      amount: 5000,
      created_at: localIso('2025-12-23', 10),
    };
    await db.credit_payments.bulkAdd([cpInstallment, cpRefundAdj]);

    const sp2025: SupplierPurchaseRecord = {
      id: 'sp-2025',
      supplier_id: 'sup-1',
      supplier_name_snapshot: 'CV Makmur',
      purchase_date: '2025-12-18',
      total_amount: 150000,
      paid_amount: 50000,
      outstanding_amount: 100000,
      status: 'partially_paid',
      due_date: '2026-01-18',
      note: null,
      created_by: 'admin-1',
      version: 1,
      created_at: localIso('2025-12-18', 8),
      updated_at: localIso('2025-12-18', 8),
      sync_status: 'synced',
    };
    const sp2026: SupplierPurchaseRecord = {
      ...sp2025,
      id: 'sp-2026',
      purchase_date: '2026-01-03',
      created_at: localIso('2026-01-03', 8),
      updated_at: localIso('2026-01-03', 8),
    };
    await db.supplier_purchases.bulkAdd([sp2025, sp2026]);

    const supPayInitial: SupplierPaymentRecord = {
      id: 'suppay-init-2025',
      purchase_id: 'sp-2025',
      supplier_id: 'sup-1',
      kind: 'initial',
      amount: 50000,
      outstanding_after: 100000,
      payment_method: 'bank_transfer_manual',
      actor_id: 'admin-1',
      note: null,
      created_at: localIso('2025-12-18', 8),
      sync_status: 'synced',
    };
    const supPayInst: SupplierPaymentRecord = {
      ...supPayInitial,
      id: 'suppay-inst-2025',
      kind: 'installment',
      amount: 25000,
      outstanding_after: 75000,
      payment_method: 'cash',
      created_at: localIso('2025-12-25', 9),
    };
    await db.supplier_payments.bulkAdd([supPayInitial, supPayInst]);

    const je2025: JournalEntryRecord = {
      id: 'je-2025',
      entry_date: '2025-12-01',
      debit_account: 'cash',
      credit_account: 'capital',
      amount: 500000,
      description: 'Modal awal',
      reversal_of_id: null,
      created_by: 'admin-1',
      created_at: localIso('2025-12-01', 8),
      sync_status: 'synced',
    };
    const je2026: JournalEntryRecord = {
      ...je2025,
      id: 'je-2026',
      entry_date: '2026-01-02',
      created_at: localIso('2026-01-02', 8),
    };
    await db.journal_entries.bulkAdd([je2025, je2026]);

    const fullTables = {
      transactions: await db.transactions.toArray(),
      items: await db.transaction_items.toArray(),
      refunds: await db.refunds.toArray(),
      products: await db.products.toArray(),
      customerCredits: await db.customer_credits.toArray(),
      creditPayments: await db.credit_payments.toArray(),
      supplierPurchases: await db.supplier_purchases.toArray(),
      supplierPayments: await db.supplier_payments.toArray(),
      manualEntries: await db.journal_entries.toArray(),
    };

    const spies = [
      vi.spyOn(db.transactions, 'toArray'),
      vi.spyOn(db.transaction_items, 'toArray'),
      vi.spyOn(db.refunds, 'toArray'),
      vi.spyOn(db.customer_credits, 'toArray'),
      vi.spyOn(db.credit_payments, 'toArray'),
      vi.spyOn(db.supplier_purchases, 'toArray'),
      vi.spyOn(db.supplier_payments, 'toArray'),
      vi.spyOn(db.journal_entries, 'toArray'),
    ];

    const bounded = await loadLocalAccountingSnapshot(db, { upToDateKey: '2025-12-31' });

    for (const spy of spies) {
      expect(spy).not.toHaveBeenCalled();
    }

    // Record tahun 2026 tidak terbaca; refund_adjustment dilewati di level indeks
    expect(bounded.transactions.map((t) => t.id)).toEqual(['tx-2025']);
    expect(bounded.items.map((i) => i.id)).toEqual(['it-2025']);
    expect(bounded.creditPayments.map((c) => c.id)).toEqual(['cp-inst-2025']);
    expect(bounded.supplierPurchases.map((s) => s.id)).toEqual(['sp-2025']);
    expect(bounded.manualEntries.map((j) => j.id)).toEqual(['je-2025']);

    // Neraca dan Laba Rugi untuk periode 2025 identik 100% dengan perhitungan full scan
    const period2025 = { startDateKey: '2025-12-01', endDateKey: '2025-12-31' };
    const boundedJournal = buildAccountingJournal(bounded);
    const fullJournal = buildAccountingJournal(fullTables);
    expect(buildProfitLoss(boundedJournal.entries, period2025)).toEqual(
      buildProfitLoss(fullJournal.entries, period2025),
    );
    expect(buildBalanceSheet(buildAccountBalances(boundedJournal.entries, period2025))).toEqual(
      buildBalanceSheet(buildAccountBalances(fullJournal.entries, period2025)),
    );
  });

  it('outbox count, enqueue audit log, dan shift kasir tidak memanggil full-table .toArray()', async () => {
    await db.settings.update('default', { feature_flags: { cashier_shift: true } });

    // Seed outbox campuran (done, pending, failed) + audit logs
    await db.outbox.bulkAdd([
      {
        id: 'ob-done',
        entity_type: 'product',
        entity_id: 'p-1',
        operation: 'create',
        payload: {},
        idempotency_key: 'k-done',
        attempt_count: 1,
        last_error: null,
        next_retry_at: null,
        created_at: localIso('2026-12-20', 8),
        status: 'done',
      },
      {
        id: 'ob-pending',
        entity_type: 'product',
        entity_id: 'p-2',
        operation: 'create',
        payload: {},
        idempotency_key: 'k-pending',
        attempt_count: 0,
        last_error: null,
        next_retry_at: null,
        created_at: localIso('2026-12-20', 9),
        status: 'pending',
      },
      {
        id: 'ob-failed',
        entity_type: 'product',
        entity_id: 'p-3',
        operation: 'create',
        payload: {},
        idempotency_key: 'k-failed',
        attempt_count: 1,
        last_error: 'Timeout',
        next_retry_at: null,
        created_at: localIso('2026-12-20', 10),
        status: 'failed',
      },
    ]);

    await db.audit_logs.bulkAdd([
      {
        id: 'aud-already',
        action: 'settings_updated',
        actor_id: 'admin-1',
        entity_type: 'settings',
        entity_id: 'default',
        reason: 'Sudah sinkron',
        metadata: {},
        created_at: localIso('2026-12-20', 8),
        sync_enqueued: true,
      },
      {
        id: 'aud-new',
        action: 'manual_stock_adjustment',
        actor_id: 'admin-1',
        entity_type: 'product',
        entity_id: 'p-1',
        reason: 'Baru dibuat',
        metadata: {},
        created_at: localIso('2026-12-20', 9),
      },
    ]);

    const outboxToArraySpy = vi.spyOn(db.outbox, 'toArray');
    const auditToArraySpy = vi.spyOn(db.audit_logs, 'toArray');
    const txToArraySpy = vi.spyOn(db.transactions, 'toArray');
    const refundToArraySpy = vi.spyOn(db.refunds, 'toArray');
    const shiftToArraySpy = vi.spyOn(db.cashier_shifts, 'toArray');

    const syncSummary = await getSyncStateSummary(db);
    expect(syncSummary.pending_count).toBe(2);

    const dbCounts = await getLocalDatabaseCounts(db);
    expect(dbCounts.unsyncedOutboxCount).toBe(2);

    const enqueuedCount = await enqueueUnsyncedAuditLogs(db);
    expect(enqueuedCount).toBe(1);
    const outboxAudit = await db.outbox.where('entity_id').equals('aud-new').first();
    expect(outboxAudit?.payload).not.toHaveProperty('sync_status');
    expect(outboxAudit?.payload).not.toHaveProperty('sync_enqueued');

    // Shift kasir: buka -> transaksi -> refund atas transaksi shift sebelumnya -> tutup
    const priorTx = makeTx({
      id: 'tx-prior',
      receipt_number: 'TRX-PRIOR-001',
      cashier_id: 'cashier-1',
      created_at: '2026-12-10T01:00:00.000Z',
      payment_method: 'cash',
      grand_total: 25000,
      amount_received: 25000,
    });
    await db.transactions.add(priorTx);

    const shift = await openCashierShift(
      { openingCash: 100000, actor_id: 'cashier-1', actor_role: 'cashier', actor_name: 'Kasir A' },
      db,
    );
    const openFound = await getOpenCashierShift(
      { actor_id: 'cashier-1', actor_role: 'cashier' },
      db,
    );
    expect(openFound?.id).toBe(shift.id);

    await db.transactions.add(
      makeTx({
        id: 'tx-in-shift',
        receipt_number: 'TRX-SHIFT-001',
        cashier_id: 'cashier-1',
        shift_id: shift.id,
        created_at: new Date(Date.parse(shift.opened_at) + 1000).toISOString(),
        payment_method: 'cash',
        grand_total: 50000,
        amount_received: 50000,
      }),
    );
    // Refund saat shift terbuka atas transaksi lama (priorTx) harus tetap terhitung
    await db.refunds.add(
      makeRefund({
        id: 'rf-in-shift',
        transaction_id: 'tx-prior',
        created_at: new Date(Date.parse(shift.opened_at) + 2000).toISOString(),
        refund_total: 10000,
      }),
    );

    const liveSummary = await getCashierShiftSummary(
      shift.id,
      { actor_id: 'cashier-1', actor_role: 'cashier' },
      db,
    );
    expect(liveSummary.summary.expectedCash).toBe(100000 + 50000 - 10000);

    await closeCashierShift(
      { shiftId: shift.id, countedCash: 140000, actor_id: 'cashier-1', actor_role: 'cashier' },
      db,
    );

    // Setelah semua shift tertutup, workspace tidak perlu memuat transaksi atau refund
    const closedWorkspace = await listCashierShiftWorkspace(
      { actor_id: 'cashier-1', actor_role: 'cashier' },
      db,
    );
    expect(closedWorkspace.shifts).toHaveLength(1);
    expect(closedWorkspace.transactions).toEqual([]);
    expect(closedWorkspace.refunds).toEqual([]);

    expect(outboxToArraySpy).not.toHaveBeenCalled();
    expect(auditToArraySpy).not.toHaveBeenCalled();
    expect(txToArraySpy).not.toHaveBeenCalled();
    expect(refundToArraySpy).not.toHaveBeenCalled();
    expect(shiftToArraySpy).not.toHaveBeenCalled();
  });

  it('pull server menyaring audit_logs dengan kursor waktu dan menarik batch transaction_items paralel', async () => {
    // 1. InMemorySyncStore audit_logs menghormati cursor
    const memStore = new InMemorySyncStore();
    await memStore.appendAuditLogRecord('store-1', {
      id: 'aud-1',
      action: 'refund',
      actor_id: 'admin-1',
      entity_type: 'transaction',
      entity_id: 'tx-1',
      reason: 'Audit lama',
      metadata: {},
      created_at: '2026-12-20T08:00:00.000Z',
    });
    await memStore.appendAuditLogRecord('store-1', {
      id: 'aud-2',
      action: 'refund',
      actor_id: 'admin-1',
      entity_type: 'transaction',
      entity_id: 'tx-2',
      reason: 'Audit baru',
      metadata: {},
      created_at: '2026-12-20T10:00:00.000Z',
    });

    const initialPull = await memStore.pullChangesSince('store-1', null);
    expect(initialPull.audit_logs?.map((a) => a.id)).toEqual(['aud-2', 'aud-1']);

    const incrementalPull = await memStore.pullChangesSince('store-1', '2026-12-20T09:00:00.000Z');
    expect(incrementalPull.audit_logs?.map((a) => a.id)).toEqual(['aud-2']);

    const upToDatePull = await memStore.pullChangesSince('store-1', '2026-12-20T10:00:00.000Z');
    expect(upToDatePull.audit_logs).toEqual([]);

    // 2. SupabaseSyncStore mengirim created_at=gt. pada audit_logs & menarik >100 tx_items secara paralel
    const requestedUrls: string[] = [];
    const mockFetch = vi.fn(async (input: string | URL | Request) => {
      const url = String(input);
      requestedUrls.push(url);
      if (url.includes('/rest/v1/transactions?')) {
        const rows = Array.from({ length: 120 }, (_, idx) => ({
          ...makeTx({
            id: `tx-${idx}`,
            receipt_number: `TRX-${idx}`,
            created_at: '2026-12-20T10:00:00.000Z',
          }),
          updated_at: '2026-12-20T10:00:00.000Z',
        }));
        return new Response(JSON.stringify(rows), { status: 200 });
      }
      if (url.includes('/rest/v1/stores?')) {
        return new Response(JSON.stringify([]), { status: 200 });
      }
      return new Response(JSON.stringify([]), { status: 200 });
    });
    vi.stubGlobal('fetch', mockFetch);

    const supabaseStore = new SupabaseSyncStore({
      url: 'https://example.supabase.co',
      anonKey: 'anon-key',
      serviceRoleKey: 'service-key',
    });
    await supabaseStore.pullChangesSince('store-1', '2026-12-20T09:00:00.000Z');

    const auditUrl = requestedUrls.find((u) => u.includes('/rest/v1/audit_logs?'));
    expect(auditUrl).toContain('created_at=gt.');

    const txItemUrls = requestedUrls.filter((u) => u.includes('/rest/v1/transaction_items?'));
    expect(txItemUrls).toHaveLength(2); // 100 + 20 IDs
    expect(getLocalDateKey('2026-12-20T10:00:00.000Z')).toBeTruthy();
  });
});

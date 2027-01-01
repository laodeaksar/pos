import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { runFullSyncCycle } from '@/features/sync/sync.engine';
import { parseAndValidateBackupJson } from '@/features/settings/backup.schema';
import { computeShiftSummary } from '@/lib/cashier-shift';
import { updateFeatureFlag } from '@/lib/db/auth.repo';
import { exportLocalBackup, restoreLocalBackup } from '@/lib/db/backup.repo';
import {
  createPosDatabase,
  DEFAULT_LOCAL_ADMIN_ID,
  DEFAULT_LOCAL_CASHIER_ID,
  ensureInitialLocalData,
  type PosDatabase,
} from '@/lib/db/database';
import { listProducts } from '@/lib/db/products.repo';
import { createOfflineRefund } from '@/lib/db/refunds.repo';
import type { RefundRecord, TransactionRecord } from '@/lib/db/schema';
import {
  closeCashierShift,
  getCashierShiftSummary,
  getOpenCashierShift,
  listCashierShifts,
  openCashierShift,
} from '@/lib/db/shifts.repo';
import {
  applySyncPushResults,
  getNextOutboxBatch,
  resolveSyncConflict,
} from '@/lib/db/sync.repo';
import { completeOfflineTransaction } from '@/lib/db/transactions.repo';
import { generateId } from '@/lib/ids';
import { processSyncPull, processSyncPushBatch } from '@/server/sync.service';
import { InMemorySyncStore } from '@/server/sync.store';

const ADMIN = {
  id: DEFAULT_LOCAL_ADMIN_ID,
  email: 'admin@toko.local',
  name: 'Admin',
  role: 'admin' as const,
  storeId: 'store-shift-1',
};
const CASHIER = { ...ADMIN, id: DEFAULT_LOCAL_CASHIER_ID, name: 'Kasir', role: 'cashier' as const };
const CASHIER_ACTOR = {
  actor_role: 'cashier' as const,
  actor_id: DEFAULT_LOCAL_CASHIER_ID,
  actor_name: 'Kasir Utama',
};
const ADMIN_ACTOR = {
  actor_role: 'admin' as const,
  actor_id: DEFAULT_LOCAL_ADMIN_ID,
  actor_name: 'Pemilik Toko',
};

describe('Gelombang B: shift kasir (cashier_shift)', () => {
  let db: PosDatabase;

  beforeEach(async () => {
    db = createPosDatabase(`pos_test_shift_${generateId()}`);
    await ensureInitialLocalData(db, {
      seedDemoData: true,
      demoAdminPin: '246810',
      demoCashierPin: '135790',
    });
  });

  afterEach(async () => {
    await db.delete();
  });

  async function enableShift() {
    await db.settings.update('default', { feature_flags: { cashier_shift: true } });
  }

  async function productBySku(sku: string) {
    const products = await listProducts({ includeInactive: true }, db);
    return products.find((p) => p.sku === sku)!;
  }

  it('selama saklar mati: logika shift ditolak, transaksi MVP tanpa shift tetap jalan', async () => {
    expect(db.verno).toBe(21);
    await expect(openCashierShift({ openingCash: 100000, ...CASHIER_ACTOR }, db)).rejects.toThrow(
      /Shift Kasir belum aktif/,
    );
    await expect(listCashierShifts(CASHIER_ACTOR, db)).rejects.toThrow(/Shift Kasir belum aktif/);
    await expect(
      closeCashierShift({ shiftId: 'apa-saja', countedCash: 0, ...CASHIER_ACTOR }, db),
    ).rejects.toThrow(/Shift Kasir belum aktif/);

    const beras = await productBySku('SMB-001');
    const completed = await completeOfflineTransaction(
      {
        items: [{ productId: beras.id, quantity: 1 }],
        paymentMethod: 'cash',
        amountReceived: 100000,
        cashierId: DEFAULT_LOCAL_CASHIER_ID,
      },
      db,
    );
    expect(completed.transaction.grand_total).toBe(72000);
    expect(completed.transaction.shift_id ?? null).toBeNull();
    expect(await db.cashier_shifts.count()).toBe(0);

    // Saklar aktif tetapi belum buka shift: transaksi tetap tidak terblokir.
    await enableShift();
    const air = await productBySku('MNM-001');
    const withoutShift = await completeOfflineTransaction(
      {
        items: [{ productId: air.id, quantity: 1 }],
        paymentMethod: 'cash',
        amountReceived: 4000,
        cashierId: DEFAULT_LOCAL_CASHIER_ID,
      },
      db,
    );
    expect(withoutShift.transaction.shift_id ?? null).toBeNull();
  });

  it('buka dobel ditolak; ringkasan dan selisih benar termasuk refund tunai', async () => {
    await enableShift();
    const shift = await openCashierShift({ openingCash: 100000, ...CASHIER_ACTOR }, db);
    expect(shift).toMatchObject({ status: 'open', opening_cash: 100000 });
    await expect(openCashierShift({ openingCash: 50000, ...CASHIER_ACTOR }, db)).rejects.toThrow(
      /masih terbuka/,
    );
    // Kasir lain (Admin sebagai kasir) boleh punya shift terbukanya sendiri.
    const adminShift = await openCashierShift({ openingCash: 50000, ...ADMIN_ACTOR }, db);
    expect(adminShift.cashier_id).toBe(DEFAULT_LOCAL_ADMIN_ID);
    expect((await getOpenCashierShift(CASHIER_ACTOR, db))?.id).toBe(shift.id);

    const beras = await productBySku('SMB-001'); // 72.000
    const air = await productBySku('MNM-001'); // 4.000
    const mie = await productBySku('MKN-001'); // 3.500
    const cashSale = await completeOfflineTransaction(
      {
        items: [{ productId: beras.id, quantity: 1 }],
        paymentMethod: 'cash',
        amountReceived: 100000,
        cashierId: DEFAULT_LOCAL_CASHIER_ID,
      },
      db,
    );
    expect(cashSale.transaction.shift_id).toBe(shift.id);
    const qrisSale = await completeOfflineTransaction(
      {
        items: [{ productId: air.id, quantity: 1 }],
        paymentMethod: 'qris_manual',
        paymentProofChecked: true,
        cashierId: DEFAULT_LOCAL_CASHIER_ID,
      },
      db,
    );
    expect(qrisSale.transaction.shift_id).toBe(shift.id);
    // Transaksi Admin terikat shift Admin, bukan shift kasir.
    const adminSale = await completeOfflineTransaction(
      {
        items: [{ productId: mie.id, quantity: 1 }],
        paymentMethod: 'cash',
        amountReceived: 3500,
        cashierId: DEFAULT_LOCAL_ADMIN_ID,
      },
      db,
    );
    expect(adminSale.transaction.shift_id).toBe(adminShift.id);

    // Transaksi tanpa shift_id milik kasir dalam rentang shift ikut dihitung
    // (mis. hasil pull perangkat lain yang tidak mengenal shift ini).
    await db.transactions.add({
      id: generateId(),
      receipt_number: 'TRX-MANUAL-SHIFT-1',
      cashier_id: DEFAULT_LOCAL_CASHIER_ID,
      device_id: 'dev-lain',
      status: 'completed',
      subtotal: 10000,
      discount_total: 0,
      tax_total: 0,
      grand_total: 10000,
      payment_method: 'cash',
      amount_received: 10000,
      change_amount: 0,
      payment_reference: null,
      shift_id: null,
      sync_status: 'synced',
      created_at: new Date().toISOString(),
      synced_at: new Date().toISOString(),
    });

    // Refund penuh transaksi tunai selama shift: kas keluar 72.000.
    await createOfflineRefund(
      {
        transactionId: cashSale.transaction.id,
        items: [{ transactionItemId: cashSale.items[0]!.id, quantity: 1 }],
        reason: 'Barang dikembalikan',
        adminPinVerified: true,
        adminId: DEFAULT_LOCAL_ADMIN_ID,
        actorRole: 'admin',
      },
      db,
    );

    const live = await getCashierShiftSummary(shift.id, CASHIER_ACTOR, db);
    expect(live.summary).toEqual({
      cashSalesTotal: 82000,
      cashReceivedTotal: 82000,
      nonCashSalesTotal: 4000,
      transactionCount: 3,
      refundTotal: 72000,
      cashRefundTotal: 72000,
      cashInTotal: 0,
      cashOutTotal: 0,
      // 100.000 modal + 82.000 tunai masuk - 72.000 refund tunai.
      expectedCash: 110000,
    });

    const closed = await closeCashierShift(
      { shiftId: shift.id, countedCash: 109000, note: 'Kurang 1.000', ...CASHIER_ACTOR },
      db,
    );
    expect(closed.shift).toMatchObject({
      status: 'closed',
      closed_by_id: DEFAULT_LOCAL_CASHIER_ID,
      counted_cash: 109000,
      expected_cash: 110000,
      difference_amount: -1000,
      cash_sales_total: 82000,
      cash_received_total: 82000,
      non_cash_sales_total: 4000,
      transaction_count: 3,
      refund_total: 72000,
      cash_refund_total: 72000,
      note: 'Kurang 1.000',
    });
    await expect(
      closeCashierShift({ shiftId: shift.id, countedCash: 109000, ...CASHIER_ACTOR }, db),
    ).rejects.toThrow(/sudah ditutup/);
    // Snapshot tertutup tidak berubah walau dihitung ulang dari data kini.
    const snapshot = await getCashierShiftSummary(shift.id, CASHIER_ACTOR, db);
    expect(snapshot.summary.expectedCash).toBe(110000);
  });

  it('definisi kas: utang sebagian hanya tunai diterima, refund non-tunai tidak mengurangi laci', () => {
    const openedAt = '2026-12-22T01:00:00.000Z';
    const shift = {
      id: 'shift-1',
      cashier_id: 'kasir-1',
      opening_cash: 50000,
      opened_at: openedAt,
      closed_at: '2026-12-22T09:00:00.000Z',
    };
    const baseTx: TransactionRecord = {
      id: 'tx-credit',
      receipt_number: 'TRX-1',
      cashier_id: 'kasir-1',
      device_id: 'dev',
      status: 'completed',
      subtotal: 100000,
      discount_total: 0,
      tax_total: 0,
      grand_total: 100000,
      payment_method: 'cash',
      amount_received: 40000,
      change_amount: 0,
      payment_reference: null,
      credit_amount: 60000,
      shift_id: 'shift-1',
      sync_status: 'pending',
      created_at: '2026-12-22T02:00:00.000Z',
      synced_at: null,
    };
    const qrisTx: TransactionRecord = {
      ...baseTx,
      id: 'tx-qris',
      receipt_number: 'TRX-2',
      grand_total: 30000,
      subtotal: 30000,
      payment_method: 'qris_manual',
      amount_received: 30000,
      credit_amount: 0,
      created_at: '2026-12-22T03:00:00.000Z',
    };
    const refunds: RefundRecord[] = [
      {
        // Refund transaksi berutang: 50.000 mengurangi utang, 0 tunai keluar
        // sebelum sisa utang habis (kelebihan tercatat 0).
        id: 'refund-credit',
        transaction_id: 'tx-credit',
        admin_id: 'admin-1',
        reason: 'Kembali sebagian',
        refund_total: 50000,
        credit_adjustment_amount: 50000,
        credit_excess_amount: 0,
        created_at: '2026-12-22T04:00:00.000Z',
        sync_status: 'pending',
      },
      {
        id: 'refund-qris',
        transaction_id: 'tx-qris',
        admin_id: 'admin-1',
        reason: 'Kembali',
        refund_total: 30000,
        created_at: '2026-12-22T05:00:00.000Z',
        sync_status: 'pending',
      },
      {
        // Refund setelah shift tutup tidak diatribusikan.
        id: 'refund-late',
        transaction_id: 'tx-credit',
        admin_id: 'admin-1',
        reason: 'Terlambat',
        refund_total: 10000,
        credit_excess_amount: 10000,
        created_at: '2026-12-22T10:00:00.000Z',
        sync_status: 'pending',
      },
    ];
    expect(computeShiftSummary(shift, [baseTx, qrisTx], refunds)).toEqual({
      cashSalesTotal: 100000,
      cashReceivedTotal: 40000,
      nonCashSalesTotal: 30000,
      transactionCount: 2,
      refundTotal: 80000,
      cashRefundTotal: 0,
      cashInTotal: 0,
      cashOutTotal: 0,
      expectedCash: 90000,
    });
  });

  it('kas masuk laci shift memperhitungkan pembulatan tunai (turun maupun naik) sementara omzet tetap grand_total', () => {
    const shift = {
      id: 'shift-round',
      cashier_id: 'kasir-1',
      opening_cash: 100000,
      opened_at: '2026-12-31T01:00:00.000Z',
      closed_at: '2026-12-31T09:00:00.000Z',
    };
    const txRoundDown: TransactionRecord = {
      id: 'tx-rd',
      receipt_number: 'TRX-RD',
      cashier_id: 'kasir-1',
      device_id: 'dev-1',
      status: 'completed',
      subtotal: 15040,
      discount_total: 0,
      tax_total: 0,
      grand_total: 15040,
      rounding_amount: -40,
      payment_method: 'cash',
      amount_received: 20000,
      change_amount: 5000,
      payment_reference: null,
      shift_id: 'shift-round',
      sync_status: 'pending',
      created_at: '2026-12-31T02:00:00.000Z',
      synced_at: null,
    };
    const txRoundUp: TransactionRecord = {
      ...txRoundDown,
      id: 'tx-ru',
      receipt_number: 'TRX-RU',
      subtotal: 15060,
      grand_total: 15060,
      rounding_amount: 40,
      amount_received: 20000,
      change_amount: 4900,
      created_at: '2026-12-31T03:00:00.000Z',
    };
    const txRoundDownExact: TransactionRecord = {
      ...txRoundDown,
      id: 'tx-rde',
      receipt_number: 'TRX-RDE',
      amount_received: 15000,
      change_amount: 0,
      created_at: '2026-12-31T04:00:00.000Z',
    };

    const summary = computeShiftSummary(shift, [txRoundDown, txRoundUp, txRoundDownExact], []);
    // Omzet = 15.040 + 15.060 + 15.040 = 45.140
    expect(summary.cashSalesTotal).toBe(45140);
    // Kas fisik masuk laci = 15.000 + 15.100 + 15.000 = 45.100
    expect(summary.cashReceivedTotal).toBe(45100);
    expect(summary.expectedCash).toBe(145100);
  });

  it('kasir hanya shift miliknya; Admin lihat semua dan dapat menutupkan shift kasir', async () => {
    await enableShift();
    const shift = await openCashierShift({ openingCash: 75000, ...CASHIER_ACTOR }, db);
    const otherCashier = {
      actor_role: 'cashier' as const,
      actor_id: 'kasir-lain-001',
      actor_name: 'Kasir Lain',
    };
    expect(await listCashierShifts(otherCashier, db)).toHaveLength(0);
    await expect(getCashierShiftSummary(shift.id, otherCashier, db)).rejects.toThrow(
      /hanya dapat melihat shift miliknya/,
    );
    await expect(
      closeCashierShift({ shiftId: shift.id, countedCash: 75000, ...otherCashier }, db),
    ).rejects.toThrow(/hanya dapat menutup shift miliknya/);
    expect((await db.cashier_shifts.get(shift.id))?.status).toBe('open');

    const adminList = await listCashierShifts(ADMIN_ACTOR, db);
    expect(adminList.map((row) => row.id)).toContain(shift.id);
    const closedByAdmin = await closeCashierShift(
      { shiftId: shift.id, countedCash: 75000, ...ADMIN_ACTOR },
      db,
    );
    expect(closedByAdmin.shift).toMatchObject({
      status: 'closed',
      cashier_id: DEFAULT_LOCAL_CASHIER_ID,
      closed_by_id: DEFAULT_LOCAL_ADMIN_ID,
      difference_amount: 0,
    });
    const audit = await db.audit_logs.where('entity_id').equals(shift.id).toArray();
    expect(audit.map((row) => row.action).sort()).toEqual(['shift_closed', 'shift_opened']);
  });

  it('sinkronisasi kasir diterima, server menolak shift orang lain/dobel, pull dan cadangan utuh', async () => {
    await updateFeatureFlag({ key: 'cashier_shift', enabled: true, actorRole: 'admin' }, db);
    const serverStore = new InMemorySyncStore();
    const syncAs = (user: typeof ADMIN | typeof CASHIER, database: PosDatabase = db) =>
      runFullSyncCycle({
        transport: {
          push: (req) => processSyncPushBatch(serverStore, user, req),
          pull: (cursor) => processSyncPull(serverStore, user, cursor),
        },
        database,
      });
    await syncAs(ADMIN);

    const shift = await openCashierShift({ openingCash: 100000, ...CASHIER_ACTOR }, db);
    const beras = await productBySku('SMB-001');
    const sale = await completeOfflineTransaction(
      {
        items: [{ productId: beras.id, quantity: 1 }],
        paymentMethod: 'cash',
        amountReceived: 72000,
        cashierId: DEFAULT_LOCAL_CASHIER_ID,
      },
      db,
    );
    expect(sale.transaction.shift_id).toBe(shift.id);
    await closeCashierShift({ shiftId: shift.id, countedCash: 172000, ...CASHIER_ACTOR }, db);

    const cashierSync = await syncAs(CASHIER);
    expect(cashierSync.pushedRejected).toBe(0);
    expect(serverStore.cashierShifts.get(ADMIN.storeId)?.get(shift.id)).toMatchObject({
      status: 'closed',
      counted_cash: 172000,
      expected_cash: 172000,
      difference_amount: 0,
      cash_sales_total: 72000,
      transaction_count: 1,
    });
    expect(
      serverStore.transactions.get(ADMIN.storeId)?.get(sale.transaction.id)?.shift_id,
    ).toBe(shift.id);
    expect((await db.cashier_shifts.get(shift.id))?.sync_status).toBe('synced');

    // Shift terbuka baru kasir diterima; shift terbuka kedua untuk kasir
    // yang sama dan shift atas nama orang lain ditolak server.
    const secondShift = await openCashierShift({ openingCash: 50000, ...CASHIER_ACTOR }, db);
    await syncAs(CASHIER);
    const craftOpen = (cashierId: string) => ({
      outbox_id: generateId(),
      entity_type: 'cashier_shift' as const,
      entity_id: generateId(),
      operation: 'create' as const,
      idempotency_key: generateId(),
      created_at: new Date().toISOString(),
      payload: {
        id: generateId(),
        cashier_id: cashierId,
        cashier_name_snapshot: 'Penyusup',
        status: 'open',
        opening_cash: 1000,
        opened_at: new Date().toISOString(),
        opened_by_id: cashierId,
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
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      },
    });
    const doubleOpen = craftOpen(DEFAULT_LOCAL_CASHIER_ID);
    doubleOpen.entity_id = doubleOpen.payload.id;
    const doublePush = await processSyncPushBatch(serverStore, CASHIER, {
      device_id: 'dev-test',
      items: [doubleOpen],
    });
    expect(doublePush.results[0]?.status).toBe('rejected');
    expect(doublePush.results[0]?.message).toMatch(/shift terbuka lain/);

    const foreign = craftOpen(DEFAULT_LOCAL_ADMIN_ID);
    foreign.entity_id = foreign.payload.id;
    const foreignPush = await processSyncPushBatch(serverStore, CASHIER, {
      device_id: 'dev-test',
      items: [foreign],
    });
    expect(foreignPush.results[0]?.status).toBe('rejected');
    expect(foreignPush.results[0]?.message).toMatch(/pemiliknya sendiri/);

    // Aritmetika selisih yang dimanipulasi ditolak server.
    const serverSecond = serverStore.cashierShifts.get(ADMIN.storeId)!.get(secondShift.id)!;
    const tamperedClose = {
      outbox_id: generateId(),
      entity_type: 'cashier_shift' as const,
      entity_id: secondShift.id,
      operation: 'update' as const,
      idempotency_key: generateId(),
      created_at: new Date().toISOString(),
      payload: {
        ...serverSecond,
        status: 'closed',
        closed_at: new Date().toISOString(),
        closed_by_id: DEFAULT_LOCAL_CASHIER_ID,
        counted_cash: 999999,
        expected_cash: 50000,
        difference_amount: 0,
        version: 2,
        updated_at: new Date().toISOString(),
      },
    };
    const tamperedPush = await processSyncPushBatch(serverStore, CASHIER, {
      device_id: 'dev-test',
      items: [tamperedClose],
    });
    expect(tamperedPush.results[0]?.status).toBe('rejected');
    expect(
      serverStore.cashierShifts.get(ADMIN.storeId)?.get(secondShift.id)?.status,
    ).toBe('open');

    // Perangkat baru menarik shift dan kaitan transaksi.
    const db2 = createPosDatabase(`pos_test_shift_pull_${generateId()}`);
    try {
      await ensureInitialLocalData(db2);
      await syncAs(ADMIN, db2);
      expect(await db2.cashier_shifts.get(shift.id)).toMatchObject({
        status: 'closed',
        difference_amount: 0,
      });
      expect((await db2.transactions.get(sale.transaction.id))?.shift_id).toBe(shift.id);
    } finally {
      await db2.delete();
    }

    // Cadangan memuat shift dan kaitan transaksi; pemulihan utuh.
    const exported = await exportLocalBackup({ actorRole: 'admin' }, db);
    const parsed = parseAndValidateBackupJson(exported.jsonString);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.payload.data.cashier_shifts).toHaveLength(2);
      const db3 = createPosDatabase(`pos_test_shift_restore_${generateId()}`);
      try {
        await ensureInitialLocalData(db3, {
          seedDemoData: true,
          demoAdminPin: '246810',
          demoCashierPin: '135790',
        });
        await restoreLocalBackup({ payload: parsed.payload, actorRole: 'admin' }, db3);
        expect(await db3.cashier_shifts.count()).toBe(2);
        expect((await db3.transactions.get(sale.transaction.id))?.shift_id).toBe(shift.id);
      } finally {
        await db3.delete();
      }
    }
  });

  it('konflik penutupan dua perangkat terdeteksi dan dapat diselesaikan Admin', async () => {
    await updateFeatureFlag({ key: 'cashier_shift', enabled: true, actorRole: 'admin' }, db);
    const serverStore = new InMemorySyncStore();
    const syncAs = (user: typeof ADMIN | typeof CASHIER) =>
      runFullSyncCycle({
        transport: {
          push: (req) => processSyncPushBatch(serverStore, user, req),
          pull: (cursor) => processSyncPull(serverStore, user, cursor),
        },
        database: db,
      });
    await syncAs(ADMIN);
    const shift = await openCashierShift({ openingCash: 100000, ...CASHIER_ACTOR }, db);
    await syncAs(CASHIER);

    // Perangkat lain menutup shift di server (versi 2, kas sesuai).
    const serverShift = serverStore.cashierShifts.get(ADMIN.storeId)!.get(shift.id)!;
    serverStore.cashierShifts.get(ADMIN.storeId)!.set(shift.id, {
      ...serverShift,
      status: 'closed',
      closed_at: new Date().toISOString(),
      closed_by_id: DEFAULT_LOCAL_CASHIER_ID,
      counted_cash: 100000,
      expected_cash: 100000,
      difference_amount: 0,
      version: 2,
      updated_at: new Date().toISOString(),
    });
    // Perangkat ini menutup offline dengan kas berbeda (versi 2).
    await closeCashierShift({ shiftId: shift.id, countedCash: 99000, ...CASHIER_ACTOR }, db);

    const batch = await getNextOutboxBatch(50, Date.now(), db);
    const closeRow = batch.find(
      (row) => row.entity_type === 'cashier_shift' && row.operation === 'update',
    )!;
    const push = await processSyncPushBatch(serverStore, CASHIER, {
      device_id: 'dev-test',
      items: [
        {
          outbox_id: closeRow.id,
          entity_type: closeRow.entity_type,
          entity_id: closeRow.entity_id,
          operation: closeRow.operation,
          idempotency_key: closeRow.idempotency_key,
          created_at: closeRow.created_at,
          payload: closeRow.payload,
        },
      ],
    });
    expect(push.results[0]?.status).toBe('conflict');
    await applySyncPushResults(push.results, push.server_time, Date.now(), db);
    const conflicts = await db.sync_conflicts.where('status').equals('open').toArray();
    expect(conflicts).toHaveLength(1);
    expect(conflicts[0]?.entity_type).toBe('cashier_shift');

    // Admin mempertahankan versi perangkat (kas 99.000); penutupan yang
    // dicatat pemilik shift diteruskan Admin dan diterima server.
    await resolveSyncConflict(
      { conflictId: conflicts[0]!.id, resolution: 'keep_local', actorRole: 'admin' },
      db,
    );
    const resolveBatch = await getNextOutboxBatch(50, Date.now(), db);
    const resolveRow = resolveBatch.find(
      (row) => row.entity_type === 'cashier_shift' && row.operation === 'update',
    )!;
    const resolvePush = await processSyncPushBatch(serverStore, ADMIN, {
      device_id: 'dev-test',
      items: [
        {
          outbox_id: resolveRow.id,
          entity_type: resolveRow.entity_type,
          entity_id: resolveRow.entity_id,
          operation: resolveRow.operation,
          idempotency_key: resolveRow.idempotency_key,
          created_at: resolveRow.created_at,
          payload: resolveRow.payload,
        },
      ],
    });
    expect(resolvePush.results[0]?.status).toBe('accepted');
    await applySyncPushResults(resolvePush.results, resolvePush.server_time, Date.now(), db);
    expect(await db.cashier_shifts.get(shift.id)).toMatchObject({
      status: 'closed',
      counted_cash: 99000,
      difference_amount: -1000,
      sync_status: 'synced',
    });
    expect(serverStore.cashierShifts.get(ADMIN.storeId)?.get(shift.id)).toMatchObject({
      counted_cash: 99000,
      difference_amount: -1000,
    });
  });
});

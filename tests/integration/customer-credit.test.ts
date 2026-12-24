import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { runFullSyncCycle } from '@/features/sync/sync.engine';
import { buildCreditReportSummary } from '@/lib/customer-credit';
import { updateFeatureFlag } from '@/lib/db/auth.repo';
import { exportLocalBackup, restoreLocalBackup } from '@/lib/db/backup.repo';
import {
  correctCustomerCredit,
  createCreditCustomer,
  createManualCredit,
  listCreditPaymentsForCredit,
  listCustomerCredits,
  recordCreditPayment,
  softDeleteCustomerCredit,
} from '@/lib/db/credits.repo';
import {
  createPosDatabase,
  DEFAULT_LOCAL_ADMIN_ID,
  DEFAULT_LOCAL_CASHIER_ID,
  ensureInitialLocalData,
  type PosDatabase,
} from '@/lib/db/database';
import { listProducts } from '@/lib/db/products.repo';
import { createOfflineRefund } from '@/lib/db/refunds.repo';
import { applySyncPushResults, resolveSyncConflict } from '@/lib/db/sync.repo';
import { completeOfflineTransaction } from '@/lib/db/transactions.repo';
import { generateId } from '@/lib/ids';
import { processSyncPull, processSyncPushBatch } from '@/server/sync.service';
import { InMemorySyncStore } from '@/server/sync.store';

const ADMIN = {
  id: DEFAULT_LOCAL_ADMIN_ID,
  email: 'admin@toko.local',
  name: 'Admin',
  role: 'admin' as const,
  storeId: 'store-credit-1',
};
const CASHIER = { ...ADMIN, id: DEFAULT_LOCAL_CASHIER_ID, role: 'cashier' as const };

describe('Gelombang B: utang pelanggan (customer_credit)', () => {
  let db: PosDatabase;

  beforeEach(async () => {
    db = createPosDatabase(`pos_test_credit_${generateId()}`);
    await ensureInitialLocalData(db, {
      seedDemoData: true,
      demoAdminPin: '246810',
      demoCashierPin: '135790',
    });
  });

  afterEach(async () => {
    await db.delete();
  });

  async function enableCredit() {
    await db.settings.update('default', { feature_flags: { customer_credit: true } });
  }

  async function productBySku(sku: string) {
    const products = await listProducts({ includeInactive: false }, db);
    return products.find((p) => p.sku === sku)!;
  }

  it('selama saklar mati: logika utang ditolak, MVP tidak berubah', async () => {
    expect(db.verno).toBe(13);
    await expect(
      createCreditCustomer({ name: 'Ibu Sari', actor_role: 'cashier' }, db),
    ).rejects.toThrow(/Utang Pelanggan belum aktif/);
    await expect(
      createManualCredit(
        { newCustomer: { name: 'Ibu Sari' }, amount: 10000, actor_role: 'admin' },
        db,
      ),
    ).rejects.toThrow(/Utang Pelanggan belum aktif/);

    const beras = await productBySku('SMB-001'); // Rp72.000
    await expect(
      completeOfflineTransaction(
        {
          items: [{ productId: beras.id, quantity: 1 }],
          paymentMethod: 'cash',
          amountReceived: 50000,
          credit: { newCustomer: { name: 'Ibu Sari' } },
        },
        db,
      ),
    ).rejects.toThrow(/Utang Pelanggan belum aktif/);
    // Pembayaran kurang tanpa mode utang tetap ditolak seperti MVP.
    await expect(
      completeOfflineTransaction(
        {
          items: [{ productId: beras.id, quantity: 1 }],
          paymentMethod: 'cash',
          amountReceived: 50000,
        },
        db,
      ),
    ).rejects.toThrow();

    const completed = await completeOfflineTransaction(
      {
        items: [{ productId: beras.id, quantity: 1 }],
        paymentMethod: 'cash',
        amountReceived: 100000,
      },
      db,
    );
    expect(completed.transaction.grand_total).toBe(72000);
    expect(completed.transaction.change_amount).toBe(28000);
    expect(completed.transaction.credit_amount).toBe(0);
    expect(completed.credit).toBeNull();
    expect(await db.customer_credits.count()).toBe(0);
    expect(await db.credit_customers.count()).toBe(0);
  });

  it('utang dari transaksi: bayar sebagian, pelanggan baru, sisa tercatat', async () => {
    await enableCredit();
    const beras = await productBySku('SMB-001');
    const completed = await completeOfflineTransaction(
      {
        items: [{ productId: beras.id, quantity: 1 }],
        paymentMethod: 'cash',
        amountReceived: 50000,
        credit: { newCustomer: { name: 'Ibu Sari', phone: '0812-3456-7890' } },
        cashierId: DEFAULT_LOCAL_CASHIER_ID,
      },
      db,
    );
    expect(completed.transaction.amount_received).toBe(50000);
    expect(completed.transaction.change_amount).toBe(0);
    expect(completed.transaction.credit_amount).toBe(22000);
    expect(completed.transaction.credit_customer_name_snapshot).toBe('Ibu Sari');
    expect(completed.credit).toMatchObject({
      source: 'transaction',
      transaction_id: completed.transaction.id,
      principal_amount: 22000,
      outstanding_amount: 22000,
      status: 'unpaid',
    });
    const outboxTypes = (await db.outbox.toArray()).map((row) => row.entity_type);
    expect(outboxTypes).toContain('credit_customer');
    expect(outboxTypes).toContain('transaction');
    const txOutbox = (await db.outbox.toArray()).find((row) => row.entity_type === 'transaction');
    expect(
      (txOutbox?.payload.credit as { principal_amount: number } | undefined)?.principal_amount,
    ).toBe(22000);

    // Uang mencapai total dalam mode utang ditolak; tanpa pelanggan ditolak.
    await expect(
      completeOfflineTransaction(
        {
          items: [{ productId: beras.id, quantity: 1 }],
          paymentMethod: 'cash',
          amountReceived: 72000,
          credit: { customerId: completed.creditCustomer!.id },
        },
        db,
      ),
    ).rejects.toThrow(/lunas tanpa utang/);
    await expect(
      completeOfflineTransaction(
        {
          items: [{ productId: beras.id, quantity: 1 }],
          paymentMethod: 'bank_transfer_manual',
          amountReceived: 10000,
          paymentProofChecked: true,
          credit: {},
        },
        db,
      ),
    ).rejects.toThrow(/Pilih pelanggan/);
    expect(await db.transactions.count()).toBe(1);
  });

  it('cicilan kasir mengurangi sisa sampai lunas; overpay ditolak', async () => {
    await enableCredit();
    const customer = await createCreditCustomer(
      { name: 'Pak Budi', actor_role: 'cashier', actor_id: DEFAULT_LOCAL_CASHIER_ID },
      db,
    );
    const beras = await productBySku('SMB-001');
    const completed = await completeOfflineTransaction(
      {
        items: [{ productId: beras.id, quantity: 1 }],
        paymentMethod: 'qris_manual',
        amountReceived: 20000,
        paymentProofChecked: true,
        credit: { customerId: customer.id },
        cashierId: DEFAULT_LOCAL_CASHIER_ID,
      },
      db,
    );
    const creditId = completed.credit!.id;
    expect(completed.credit?.outstanding_amount).toBe(52000);

    await expect(
      recordCreditPayment(
        {
          creditId,
          amount: 52001,
          paymentMethod: 'cash',
          actor_role: 'cashier',
          actor_id: DEFAULT_LOCAL_CASHIER_ID,
        },
        db,
      ),
    ).rejects.toThrow(/melebihi sisa utang/);

    const first = await recordCreditPayment(
      {
        creditId,
        amount: 20000,
        paymentMethod: 'cash',
        actor_role: 'cashier',
        actor_id: DEFAULT_LOCAL_CASHIER_ID,
      },
      db,
    );
    expect(first).toMatchObject({ kind: 'installment', outstanding_after: 32000 });
    let credit = await db.customer_credits.get(creditId);
    expect(credit).toMatchObject({ outstanding_amount: 32000, status: 'partially_paid' });

    await recordCreditPayment(
      {
        creditId,
        amount: 32000,
        paymentMethod: 'bank_transfer_manual',
        actor_role: 'cashier',
        actor_id: DEFAULT_LOCAL_CASHIER_ID,
      },
      db,
    );
    credit = await db.customer_credits.get(creditId);
    expect(credit).toMatchObject({ outstanding_amount: 0, status: 'settled' });
    const payments = await listCreditPaymentsForCredit(creditId, db);
    expect(payments.map((p) => [p.amount, p.payment_method, p.actor_id])).toEqual([
      [20000, 'cash', DEFAULT_LOCAL_CASHIER_ID],
      [32000, 'bank_transfer_manual', DEFAULT_LOCAL_CASHIER_ID],
    ]);
    await expect(
      recordCreditPayment(
        { creditId, amount: 1000, paymentMethod: 'cash', actor_role: 'cashier' },
        db,
      ),
    ).rejects.toThrow(/sudah lunas/);

    const summary = buildCreditReportSummary(await listCustomerCredits({}, db));
    expect(summary.totalOutstanding).toBe(0);
    expect(summary.settledCount).toBe(1);
    expect(summary.perCustomer[0]).toMatchObject({
      customerName: 'Pak Budi',
      outstandingTotal: 0,
      settledCount: 1,
    });
  });

  it('manual/koreksi/hapus khusus Admin dan tercatat audit', async () => {
    await enableCredit();
    await expect(
      createManualCredit(
        { newCustomer: { name: 'Mbak Rina' }, amount: 30000, actor_role: 'cashier' },
        db,
      ),
    ).rejects.toThrow(/Admin/);

    const credit = await createManualCredit(
      {
        newCustomer: { name: 'Mbak Rina', phone: '0813-1111-2222' },
        amount: 30000,
        note: 'Utang warung',
        actor_role: 'admin',
        actor_id: DEFAULT_LOCAL_ADMIN_ID,
      },
      db,
    );
    expect(credit).toMatchObject({ source: 'manual', transaction_id: null, status: 'unpaid' });

    await recordCreditPayment(
      { creditId: credit.id, amount: 10000, paymentMethod: 'cash', actor_role: 'cashier' },
      db,
    );
    await expect(
      correctCustomerCredit(
        { creditId: credit.id, principalAmount: 25000, reason: 'Salah catat', actor_role: 'cashier' },
        db,
      ),
    ).rejects.toThrow(/Admin/);
    await expect(
      correctCustomerCredit(
        { creditId: credit.id, principalAmount: 5000, reason: 'Salah catat', actor_role: 'admin' },
        db,
      ),
    ).rejects.toThrow(/lebih kecil dari yang sudah dibayar/);

    const corrected = await correctCustomerCredit(
      {
        creditId: credit.id,
        principalAmount: 25000,
        reason: 'Salah catat nominal awal',
        actor_role: 'admin',
        actor_id: DEFAULT_LOCAL_ADMIN_ID,
      },
      db,
    );
    expect(corrected).toMatchObject({
      principal_amount: 25000,
      outstanding_amount: 15000,
      status: 'partially_paid',
      version: 2,
    });

    await expect(
      softDeleteCustomerCredit(credit.id, { reason: 'Duplikat', actor_role: 'cashier' }, db),
    ).rejects.toThrow(/Admin/);
    await softDeleteCustomerCredit(
      credit.id,
      { reason: 'Catatan duplikat', actor_role: 'admin', actor_id: DEFAULT_LOCAL_ADMIN_ID },
      db,
    );
    expect(await listCustomerCredits({}, db)).toHaveLength(0);
    expect((await db.customer_credits.get(credit.id))?.deleted_at).not.toBeNull();
    // Riwayat pembayaran tetap ada setelah soft delete.
    expect(await listCreditPaymentsForCredit(credit.id, db)).toHaveLength(1);

    const auditActions = (await db.audit_logs.toArray()).map((log) => log.action);
    expect(auditActions).toContain('credit_recorded');
    expect(auditActions).toContain('credit_payment');
    expect(auditActions).toContain('credit_corrected');
    expect(auditActions).toContain('credit_deleted');
  });

  it('refund menyesuaikan sisa utang, kelebihan tercatat, transaksi asli utuh', async () => {
    await enableCredit();
    const beras = await productBySku('SMB-001'); // 72.000
    const completed = await completeOfflineTransaction(
      {
        items: [{ productId: beras.id, quantity: 1 }],
        paymentMethod: 'cash',
        amountReceived: 20000,
        credit: { newCustomer: { name: 'Ibu Ani' } },
        cashierId: DEFAULT_LOCAL_CASHIER_ID,
      },
      db,
    );
    const creditId = completed.credit!.id;
    expect(completed.credit?.outstanding_amount).toBe(52000);

    // Cicilan dulu 40.000 -> sisa 12.000, lalu refund penuh 72.000:
    // sisa berkurang 12.000 (tidak negatif), kelebihan 60.000 tercatat.
    await recordCreditPayment(
      { creditId, amount: 40000, paymentMethod: 'cash', actor_role: 'cashier' },
      db,
    );
    const refund = await createOfflineRefund(
      {
        transactionId: completed.transaction.id,
        items: [{ transactionItemId: completed.items[0]!.id, quantity: 1 }],
        reason: 'Barang dikembalikan',
        adminPinVerified: true,
        actorRole: 'admin',
      },
      db,
    );
    expect(refund.refund.refund_total).toBe(72000);
    expect(refund.refund.credit_adjustment_amount).toBe(12000);
    expect(refund.refund.credit_excess_amount).toBe(60000);
    expect(refund.creditAdjustments).toHaveLength(1);
    expect(refund.creditAdjustments![0]).toMatchObject({
      kind: 'refund_adjustment',
      amount: 12000,
      excess_amount: 60000,
      outstanding_after: 0,
    });
    expect(refund.creditAdjustments![0]!.note).toMatch(/dikembalikan tunai/);
    const credit = await db.customer_credits.get(creditId);
    expect(credit).toMatchObject({ outstanding_amount: 0, status: 'settled' });

    const stored = await db.transactions.get(completed.transaction.id);
    expect(stored?.grand_total).toBe(72000);
    expect(stored?.amount_received).toBe(20000);
    expect(stored?.credit_amount).toBe(52000);
    expect(stored?.status).toBe('refunded');
  });

  it('sinkronisasi: utang transaksi kasir + cicilan diterima, pull perangkat baru', async () => {
    await updateFeatureFlag({ key: 'customer_credit', enabled: true, actorRole: 'admin' }, db);
    const serverStore = new InMemorySyncStore();
    await runFullSyncCycle({
      transport: {
        push: (req) => processSyncPushBatch(serverStore, ADMIN, req),
        pull: (cursor) => processSyncPull(serverStore, ADMIN, cursor),
      },
      database: db,
    });

    const beras = await productBySku('SMB-001');
    const completed = await completeOfflineTransaction(
      {
        items: [{ productId: beras.id, quantity: 1 }],
        paymentMethod: 'cash',
        amountReceived: 50000,
        credit: { newCustomer: { name: 'Pak Dedi', phone: '0813-9999-0000' } },
        cashierId: DEFAULT_LOCAL_CASHIER_ID,
      },
      db,
    );
    const creditId = completed.credit!.id;
    const customerId = completed.creditCustomer!.id;

    // Transaksi kasir bayar-sebagian-utang resmi tidak tertahan server.
    const result = await runFullSyncCycle({
      transport: {
        push: (req) => processSyncPushBatch(serverStore, CASHIER, req),
        pull: (cursor) => processSyncPull(serverStore, CASHIER, cursor),
      },
      database: db,
    });
    expect(result.pushedRejected).toBe(0);
    expect(serverStore.creditCustomers.get(ADMIN.storeId)?.get(customerId)?.name).toBe('Pak Dedi');
    expect(serverStore.customerCredits.get(ADMIN.storeId)?.get(creditId)).toMatchObject({
      principal_amount: 22000,
      outstanding_amount: 22000,
      status: 'unpaid',
    });
    const serverTx = Array.from(serverStore.transactions.get(ADMIN.storeId)?.values() ?? [])[0];
    expect(serverTx).toMatchObject({ amount_received: 50000, credit_amount: 22000 });

    await recordCreditPayment(
      {
        creditId,
        amount: 22000,
        paymentMethod: 'cash',
        actor_role: 'cashier',
        actor_id: DEFAULT_LOCAL_CASHIER_ID,
      },
      db,
    );
    const payResult = await runFullSyncCycle({
      transport: {
        push: (req) => processSyncPushBatch(serverStore, CASHIER, req),
        pull: (cursor) => processSyncPull(serverStore, CASHIER, cursor),
      },
      database: db,
    });
    expect(payResult.pushedRejected).toBe(0);
    expect(serverStore.customerCredits.get(ADMIN.storeId)?.get(creditId)).toMatchObject({
      outstanding_amount: 0,
      status: 'settled',
    });
    expect(serverStore.creditPayments.get(ADMIN.storeId)?.size).toBe(1);

    const db2 = createPosDatabase(`pos_test_credit_pull_${generateId()}`);
    try {
      await ensureInitialLocalData(db2);
      await runFullSyncCycle({
        transport: {
          push: (req) => processSyncPushBatch(serverStore, ADMIN, req),
          pull: (cursor) => processSyncPull(serverStore, ADMIN, cursor),
        },
        database: db2,
      });
      expect((await db2.credit_customers.get(customerId))?.name).toBe('Pak Dedi');
      expect(await db2.customer_credits.get(creditId)).toMatchObject({
        outstanding_amount: 0,
        status: 'settled',
      });
      expect(await db2.credit_payments.count()).toBe(1);
      const pulledTx = (await db2.transactions.toArray())[0];
      expect(pulledTx?.credit_amount).toBe(22000);
      expect(pulledTx?.credit_customer_name_snapshot).toBe('Pak Dedi');
    } finally {
      await db2.delete();
    }
  });

  it('server menolak kurang tanpa utang, overpay, dan manual/ubah kasir', async () => {
    await updateFeatureFlag({ key: 'customer_credit', enabled: true, actorRole: 'admin' }, db);
    const manual = await createManualCredit(
      { newCustomer: { name: 'Ibu Tini' }, amount: 30000, actor_role: 'admin' },
      db,
    );
    const serverStore = new InMemorySyncStore();
    await runFullSyncCycle({
      transport: {
        push: (req) => processSyncPushBatch(serverStore, ADMIN, req),
        pull: (cursor) => processSyncPull(serverStore, ADMIN, cursor),
      },
      database: db,
    });
    expect(serverStore.customerCredits.get(ADMIN.storeId)?.get(manual.id)?.outstanding_amount).toBe(30000);
    const beras = await productBySku('SMB-001');
    const now = new Date().toISOString();

    // Pembayaran kurang tanpa utang resmi ditolak server.
    const txId = generateId();
    const underpaid = await processSyncPushBatch(serverStore, CASHIER, {
      device_id: 'dev-test',
      items: [
        {
          outbox_id: generateId(),
          entity_type: 'transaction',
          entity_id: txId,
          operation: 'create',
          idempotency_key: txId,
          created_at: now,
          payload: {
            transaction: {
              id: txId,
              receipt_number: `TRX-${txId.slice(0, 8)}`,
              cashier_id: DEFAULT_LOCAL_CASHIER_ID,
              device_id: 'dev-test',
              status: 'completed',
              subtotal: 72000,
              discount_total: 0,
              tax_total: 0,
              grand_total: 72000,
              payment_method: 'cash',
              amount_received: 50000,
              change_amount: 0,
              payment_reference: null,
              credit_customer_id: null,
              credit_customer_name_snapshot: null,
              credit_amount: 0,
              created_at: now,
            },
            items: [
              {
                id: generateId(),
                transaction_id: txId,
                product_id: beras.id,
                product_name_snapshot: beras.name,
                sku_snapshot: beras.sku,
                unit_price_snapshot: 72000,
                quantity: 1,
                discount_amount: 0,
                line_total: 72000,
              },
            ],
            stock_movements: [
              {
                id: generateId(),
                product_id: beras.id,
                delta: -1,
                balance_after: beras.stock_on_hand - 1,
                reason: 'sale',
                transaction_id: txId,
                actor_id: DEFAULT_LOCAL_CASHIER_ID,
                note: null,
                created_at: now,
              },
            ],
            credit: null,
          },
        },
      ],
    });
    expect(underpaid.results[0]?.status).toBe('rejected');
    expect(underpaid.results[0]?.message).toMatch(/kurang/);

    // Cicilan melebihi sisa ditolak server walau lolos klien lain.
    const overpay = await processSyncPushBatch(serverStore, CASHIER, {
      device_id: 'dev-test',
      items: [
        {
          outbox_id: generateId(),
          entity_type: 'credit_payment',
          entity_id: 'pay-over',
          operation: 'create',
          idempotency_key: 'pay-over',
          created_at: now,
          payload: {
            id: 'pay-over',
            credit_id: manual.id,
            customer_id: manual.customer_id,
            kind: 'installment',
            amount: 30001,
            excess_amount: 0,
            outstanding_after: 0,
            payment_method: 'cash',
            refund_id: null,
            actor_id: DEFAULT_LOCAL_CASHIER_ID,
            note: null,
            created_at: now,
          },
        },
      ],
    });
    expect(overpay.results[0]?.status).toBe('rejected');
    expect(overpay.results[0]?.message).toMatch(/melebihi sisa/);
    expect(serverStore.customerCredits.get(ADMIN.storeId)?.get(manual.id)?.outstanding_amount).toBe(30000);

    // Utang manual dan ubah pelanggan oleh kasir ditolak server.
    const cashierManual = await processSyncPushBatch(serverStore, CASHIER, {
      device_id: 'dev-test',
      items: [
        {
          outbox_id: generateId(),
          entity_type: 'customer_credit',
          entity_id: 'credit-kasir',
          operation: 'create',
          idempotency_key: 'customer_credit:create:credit-kasir:v1',
          created_at: now,
          payload: { ...manual, id: 'credit-kasir' },
        },
        {
          outbox_id: generateId(),
          entity_type: 'credit_customer',
          entity_id: manual.customer_id,
          operation: 'update',
          idempotency_key: `credit_customer:update:${manual.customer_id}:v99`,
          created_at: now,
          payload: {
            id: manual.customer_id,
            name: 'Nama Diubah Kasir',
            phone: null,
            is_active: true,
            version: 99,
            created_at: now,
            updated_at: now,
            deleted_at: null,
          },
        },
      ],
    });
    expect(cashierManual.results.map((r) => r.status)).toEqual(['rejected', 'rejected']);
  });

  it('refund berutang tersinkron dan konflik pelanggan dapat diselesaikan', async () => {
    await updateFeatureFlag({ key: 'customer_credit', enabled: true, actorRole: 'admin' }, db);
    const serverStore = new InMemorySyncStore();
    const adminTransport = {
      push: (req: Parameters<typeof processSyncPushBatch>[2]) =>
        processSyncPushBatch(serverStore, ADMIN, req),
      pull: (cursor: string | null) => processSyncPull(serverStore, ADMIN, cursor),
    };
    await runFullSyncCycle({ transport: adminTransport, database: db });

    const beras = await productBySku('SMB-001');
    const completed = await completeOfflineTransaction(
      {
        items: [{ productId: beras.id, quantity: 1 }],
        paymentMethod: 'cash',
        amountReceived: 20000,
        credit: { newCustomer: { name: 'Pak Eko' } },
        cashierId: DEFAULT_LOCAL_CASHIER_ID,
      },
      db,
    );
    await runFullSyncCycle({
      transport: {
        push: (req) => processSyncPushBatch(serverStore, CASHIER, req),
        pull: (cursor) => processSyncPull(serverStore, CASHIER, cursor),
      },
      database: db,
    });
    const creditId = completed.credit!.id;
    expect(serverStore.customerCredits.get(ADMIN.storeId)?.get(creditId)?.outstanding_amount).toBe(52000);

    await createOfflineRefund(
      {
        transactionId: completed.transaction.id,
        items: [{ transactionItemId: completed.items[0]!.id, quantity: 1 }],
        reason: 'Salah beli',
        adminPinVerified: true,
        actorRole: 'admin',
      },
      db,
    );
    const refundSync = await runFullSyncCycle({ transport: adminTransport, database: db });
    expect(refundSync.pushedRejected).toBe(0);
    expect(serverStore.customerCredits.get(ADMIN.storeId)?.get(creditId)).toMatchObject({
      outstanding_amount: 0,
      status: 'settled',
    });
    const serverPayments = Array.from(
      serverStore.creditPayments.get(ADMIN.storeId)?.values() ?? [],
    );
    expect(serverPayments).toHaveLength(1);
    expect(serverPayments[0]).toMatchObject({
      kind: 'refund_adjustment',
      amount: 52000,
      excess_amount: 20000,
    });

    // Konflik versi pelanggan utang.
    const customer = await createCreditCustomer({ name: 'Pak Fajar', actor_role: 'admin' }, db);
    await runFullSyncCycle({ transport: adminTransport, database: db });
    await serverStore.upsertCreditCustomer(ADMIN.storeId, {
      ...customer,
      name: 'Pak Fajar Server',
      version: 5,
      updated_at: new Date().toISOString(),
    });
    const { updateCreditCustomer } = await import('@/lib/db/credits.repo');
    await updateCreditCustomer(
      customer.id,
      { name: 'Pak Fajar Lokal', actor_role: 'admin' },
      db,
    );
    const pending = (await db.outbox.toArray()).filter((row) => row.status === 'pending');
    const response = await processSyncPushBatch(serverStore, ADMIN, {
      device_id: 'dev-test',
      items: pending.map((row) => ({
        outbox_id: row.id,
        entity_type: row.entity_type,
        entity_id: row.entity_id,
        operation: row.operation,
        idempotency_key: row.idempotency_key,
        created_at: row.created_at,
        payload: row.payload,
      })),
    });
    const conflictResult = response.results.find((r) => r.status === 'conflict');
    expect(conflictResult?.conflict?.entity_type).toBe('credit_customer');
    await applySyncPushResults(response.results, new Date().toISOString(), Date.now(), db);
    const conflict = (await db.sync_conflicts.toArray()).find((row) => row.status === 'open');
    await resolveSyncConflict(
      { conflictId: conflict!.id, resolution: 'keep_local', actorRole: 'admin' },
      db,
    );
    expect((await db.credit_customers.get(customer.id))?.version).toBe(6);
    expect((await db.credit_customers.get(customer.id))?.name).toBe('Pak Fajar Lokal');
  });

  it('cadangan JSON memuat pelanggan, utang, dan pembayaran lalu dipulihkan', async () => {
    await enableCredit();
    const credit = await createManualCredit(
      { newCustomer: { name: 'Ibu Fitri', phone: '0812-9999-0000' }, amount: 45000, actor_role: 'admin' },
      db,
    );
    await recordCreditPayment(
      { creditId: credit.id, amount: 15000, paymentMethod: 'cash', actor_role: 'cashier' },
      db,
    );
    const exported = await exportLocalBackup({ actorRole: 'admin' }, db);
    expect(exported.payload.data.credit_customers).toHaveLength(1);
    expect(exported.payload.data.customer_credits).toHaveLength(1);
    expect(exported.payload.data.credit_payments).toHaveLength(1);
    expect(exported.payload.data.customer_credits?.[0]?.outstanding_amount).toBe(30000);

    const db2 = createPosDatabase(`pos_test_credit_backup_${generateId()}`);
    try {
      await ensureInitialLocalData(db2);
      await restoreLocalBackup({ payload: exported.payload, actorRole: 'admin' }, db2);
      expect((await db2.customer_credits.get(credit.id))?.outstanding_amount).toBe(30000);
      expect(await db2.credit_customers.count()).toBe(1);
      expect(await db2.credit_payments.count()).toBe(1);
    } finally {
      await db2.delete();
    }
  });
});

import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { runFullSyncCycle } from '@/features/sync/sync.engine';
import { parseAndValidateBackupJson } from '@/features/settings/backup.schema';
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
import {
  createSupplier,
  listSupplierPaymentsForPurchase,
  listSupplierPurchases,
  recordSupplierPayment,
  recordSupplierPurchase,
  softDeleteSupplier,
  updateSupplier,
} from '@/lib/db/suppliers.repo';
import {
  applySyncPushResults,
  getNextOutboxBatch,
  resolveSyncConflict,
} from '@/lib/db/sync.repo';
import { completeOfflineTransaction } from '@/lib/db/transactions.repo';
import { generateId } from '@/lib/ids';
import { buildSupplierPurchaseSummary } from '@/lib/supplier-purchases';
import { processSyncPull, processSyncPushBatch } from '@/server/sync.service';
import { InMemorySyncStore } from '@/server/sync.store';

const ADMIN = {
  id: DEFAULT_LOCAL_ADMIN_ID,
  email: 'admin@toko.local',
  name: 'Admin',
  role: 'admin' as const,
  storeId: 'store-supplier-1',
};
const CASHIER = { ...ADMIN, id: DEFAULT_LOCAL_CASHIER_ID, role: 'cashier' as const };

describe('Gelombang B: pembelian supplier (supplier_purchases)', () => {
  let db: PosDatabase;

  beforeEach(async () => {
    db = createPosDatabase(`pos_test_supplier_${generateId()}`);
    await ensureInitialLocalData(db, {
      seedDemoData: true,
      demoAdminPin: '246810',
      demoCashierPin: '135790',
    });
  });

  afterEach(async () => {
    await db.delete();
  });

  async function enableSupplier() {
    await db.settings.update('default', { feature_flags: { supplier_purchases: true } });
  }

  async function productBySku(sku: string) {
    const products = await listProducts({ includeInactive: true }, db);
    return products.find((p) => p.sku === sku)!;
  }

  async function makeSupplier() {
    return createSupplier(
      {
        name: 'CV Sembako Makmur',
        phone: '0812-3456-7890',
        address: 'Jl. Pasar Baru No. 1',
        actor_role: 'admin',
        actor_id: DEFAULT_LOCAL_ADMIN_ID,
      },
      db,
    );
  }

  it('selama saklar mati: logika supplier ditolak, MVP tidak berubah; kasir selalu ditolak', async () => {
    expect(db.verno).toBe(11);
    await expect(
      createSupplier({ name: 'CV Sembako Makmur', actor_role: 'admin' }, db),
    ).rejects.toThrow(/Pembelian Supplier belum aktif/);

    const beras = await productBySku('SMB-001');
    const completed = await completeOfflineTransaction(
      {
        items: [{ productId: beras.id, quantity: 1 }],
        paymentMethod: 'cash',
        amountReceived: 100000,
      },
      db,
    );
    expect(completed.transaction.grand_total).toBe(72000);
    expect(await db.suppliers.count()).toBe(0);
    expect(await db.supplier_purchases.count()).toBe(0);

    await enableSupplier();
    await expect(
      createSupplier({ name: 'CV Sembako Makmur', actor_role: 'cashier' }, db),
    ).rejects.toThrow(/Hanya Admin/);
    const supplier = await makeSupplier();
    await expect(
      recordSupplierPurchase(
        {
          supplierId: supplier.id,
          purchaseDate: '2026-12-22',
          items: [{ productId: beras.id, quantity: 1, unitCost: 60000 }],
          actor_role: 'cashier',
        },
        db,
      ),
    ).rejects.toThrow(/Hanya Admin/);
    expect(await db.supplier_purchases.count()).toBe(0);
  });

  it('pembelian menambah stok + harga beli, sisa menjadi utang, cicilan sampai lunas', async () => {
    await enableSupplier();
    const supplier = await makeSupplier();
    const beras = await productBySku('SMB-001'); // stok 24, harga jual 72.000
    const minyak = await productBySku('SMB-002'); // stok 18
    expect(beras.stock_on_hand).toBe(24);
    expect(beras.last_purchase_cost ?? null).toBeNull();

    // Dibayar melebihi total ditolak sebelum apa pun tercatat.
    await expect(
      recordSupplierPurchase(
        {
          supplierId: supplier.id,
          purchaseDate: '2026-12-22',
          items: [{ productId: beras.id, quantity: 10, unitCost: 60000 }],
          paidAmount: 600001,
          actor_role: 'admin',
        },
        db,
      ),
    ).rejects.toThrow(/melebihi total pembelian/);
    expect(await db.supplier_purchases.count()).toBe(0);
    expect((await productBySku('SMB-001')).stock_on_hand).toBe(24);

    const result = await recordSupplierPurchase(
      {
        supplierId: supplier.id,
        purchaseDate: '2026-12-22',
        items: [
          { productId: beras.id, quantity: 10, unitCost: 60000 },
          { productId: minyak.id, quantity: 5, unitCost: 15000 },
        ],
        paidAmount: 200000,
        paymentMethod: 'bank_transfer_manual',
        note: 'Nota 123',
        actor_role: 'admin',
        actor_id: DEFAULT_LOCAL_ADMIN_ID,
      },
      db,
    );
    // Total 600.000 + 75.000 = 675.000; dibayar 200.000; sisa 475.000.
    expect(result.purchase).toMatchObject({
      supplier_name_snapshot: 'CV Sembako Makmur',
      purchase_date: '2026-12-22',
      total_amount: 675000,
      paid_amount: 200000,
      outstanding_amount: 475000,
      status: 'partially_paid',
    });
    expect(result.items).toHaveLength(2);
    expect(result.items[0]).toMatchObject({ quantity: 10, unit_cost: 60000, line_total: 600000 });
    expect(result.movements).toHaveLength(2);
    expect(result.movements.every((m) => m.reason === 'purchase')).toBe(true);
    expect(result.initialPayment).toMatchObject({ kind: 'initial', amount: 200000 });

    const berasAfter = await productBySku('SMB-001');
    expect(berasAfter.stock_on_hand).toBe(34);
    expect(berasAfter.last_purchase_cost).toBe(60000);
    const minyakAfter = await productBySku('SMB-002');
    expect(minyakAfter.stock_on_hand).toBe(23);
    expect(minyakAfter.last_purchase_cost).toBe(15000);

    const outboxTypes = (await db.outbox.toArray()).map((row) => row.entity_type);
    expect(outboxTypes).toContain('supplier');
    expect(outboxTypes).toContain('supplier_purchase');
    const audit = await db.audit_logs.where('action').equals('supplier_purchase_recorded').toArray();
    expect(audit).toHaveLength(1);

    // Supplier berutang tidak dapat dihapus.
    await expect(softDeleteSupplier(supplier.id, db, 'admin')).rejects.toThrow(/masih memiliki utang/);

    // Kasir tidak dapat membayar utang supplier; overpay ditolak.
    await expect(
      recordSupplierPayment(
        {
          purchaseId: result.purchase.id,
          amount: 100000,
          paymentMethod: 'cash',
          actor_role: 'cashier',
        },
        db,
      ),
    ).rejects.toThrow(/Hanya Admin/);
    await expect(
      recordSupplierPayment(
        {
          purchaseId: result.purchase.id,
          amount: 475001,
          paymentMethod: 'cash',
          actor_role: 'admin',
        },
        db,
      ),
    ).rejects.toThrow(/melebihi sisa utang supplier/);

    await recordSupplierPayment(
      {
        purchaseId: result.purchase.id,
        amount: 175000,
        paymentMethod: 'cash',
        actor_role: 'admin',
        actor_id: DEFAULT_LOCAL_ADMIN_ID,
      },
      db,
    );
    let purchase = (await listSupplierPurchases(db))[0]!;
    expect(purchase).toMatchObject({
      paid_amount: 375000,
      outstanding_amount: 300000,
      status: 'partially_paid',
    });

    await recordSupplierPayment(
      {
        purchaseId: result.purchase.id,
        amount: 300000,
        paymentMethod: 'bank_transfer_manual',
        actor_role: 'admin',
        actor_id: DEFAULT_LOCAL_ADMIN_ID,
      },
      db,
    );
    purchase = (await listSupplierPurchases(db))[0]!;
    expect(purchase).toMatchObject({
      paid_amount: 675000,
      outstanding_amount: 0,
      status: 'settled',
    });
    const payments = await listSupplierPaymentsForPurchase(result.purchase.id, db);
    expect(payments.map((p) => p.kind)).toEqual(['initial', 'installment', 'installment']);
    expect(payments.at(-1)?.outstanding_after).toBe(0);

    await expect(
      recordSupplierPayment(
        {
          purchaseId: result.purchase.id,
          amount: 1000,
          paymentMethod: 'cash',
          actor_role: 'admin',
        },
        db,
      ),
    ).rejects.toThrow(/sudah lunas/);

    const summary = buildSupplierPurchaseSummary(await listSupplierPurchases(db));
    expect(summary.totalOutstanding).toBe(0);
    expect(summary.settledCount).toBe(1);

    // Setelah lunas supplier boleh dihapus (soft delete, riwayat utuh).
    await softDeleteSupplier(supplier.id, db, 'admin');
    expect((await db.suppliers.get(supplier.id))?.deleted_at).not.toBeNull();
    expect(await db.supplier_purchases.count()).toBe(1);
  });

  it('pembelian lunas penuh dan supplier nonaktif ditolak untuk pembelian baru', async () => {
    await enableSupplier();
    const supplier = await makeSupplier();
    const gula = await productBySku('SMB-003');
    const result = await recordSupplierPurchase(
      {
        supplierId: supplier.id,
        purchaseDate: '2026-12-20',
        items: [{ productId: gula.id, quantity: 4, unitCost: 14000 }],
        paidAmount: 56000,
        actor_role: 'admin',
      },
      db,
    );
    expect(result.purchase).toMatchObject({ outstanding_amount: 0, status: 'settled' });

    await updateSupplier(
      supplier.id,
      { name: supplier.name, phone: supplier.phone, address: supplier.address, is_active: false, actor_role: 'admin' },
      db,
    );
    await expect(
      recordSupplierPurchase(
        {
          supplierId: supplier.id,
          purchaseDate: '2026-12-21',
          items: [{ productId: gula.id, quantity: 1, unitCost: 14000 }],
          actor_role: 'admin',
        },
        db,
      ),
    ).rejects.toThrow(/nonaktif/);
  });

  it('sinkronisasi diterima Admin, pull perangkat baru utuh; kasir ditolak server', async () => {
    await updateFeatureFlag({ key: 'supplier_purchases', enabled: true, actorRole: 'admin' }, db);
    const serverStore = new InMemorySyncStore();
    const syncAdmin = () =>
      runFullSyncCycle({
        transport: {
          push: (req) => processSyncPushBatch(serverStore, ADMIN, req),
          pull: (cursor) => processSyncPull(serverStore, ADMIN, cursor),
        },
        database: db,
      });
    await syncAdmin();

    const supplier = await makeSupplier();
    const beras = await productBySku('SMB-001');
    const result = await recordSupplierPurchase(
      {
        supplierId: supplier.id,
        purchaseDate: '2026-12-22',
        items: [{ productId: beras.id, quantity: 10, unitCost: 60000 }],
        paidAmount: 200000,
        paymentMethod: 'bank_transfer_manual',
        actor_role: 'admin',
        actor_id: DEFAULT_LOCAL_ADMIN_ID,
      },
      db,
    );
    await recordSupplierPayment(
      {
        purchaseId: result.purchase.id,
        amount: 400000,
        paymentMethod: 'cash',
        actor_role: 'admin',
        actor_id: DEFAULT_LOCAL_ADMIN_ID,
      },
      db,
    );

    // Kasir yang mencoba menyinkronkan data supplier ditolak server.
    const cashierResult = await runFullSyncCycle({
      transport: {
        push: (req) => processSyncPushBatch(serverStore, CASHIER, req),
        pull: (cursor) => processSyncPull(serverStore, CASHIER, cursor),
      },
      database: db,
    });
    expect(cashierResult.pushedRejected).toBeGreaterThan(0);
    expect(serverStore.suppliers.get(ADMIN.storeId)?.size ?? 0).toBe(0);
    expect(serverStore.supplierPurchases.get(ADMIN.storeId)?.size ?? 0).toBe(0);

    // Item gagal kembali pending setelah jeda; paksa siap kirim ulang.
    for (const row of await db.outbox.toArray()) {
      if (row.status === 'failed') {
        await db.outbox.update(row.id, { status: 'pending', next_retry_at: null });
      }
    }
    const adminResult = await syncAdmin();
    expect(adminResult.pushedRejected).toBe(0);
    expect(serverStore.suppliers.get(ADMIN.storeId)?.get(supplier.id)?.name).toBe(
      'CV Sembako Makmur',
    );
    expect(serverStore.supplierPurchases.get(ADMIN.storeId)?.get(result.purchase.id)).toMatchObject({
      total_amount: 600000,
      paid_amount: 600000,
      outstanding_amount: 0,
      status: 'settled',
    });
    expect(serverStore.supplierPayments.get(ADMIN.storeId)?.size).toBe(2);
    const serverMoves = Array.from(
      serverStore.stockMovements.get(ADMIN.storeId)?.values() ?? [],
    ).filter((m) => m.reason === 'purchase');
    expect(serverMoves).toHaveLength(1);
    expect(serverMoves[0]).toMatchObject({ delta: 10, purchase_id: result.purchase.id });
    expect(serverStore.products.get(ADMIN.storeId)?.get(beras.id)).toMatchObject({
      last_purchase_cost: 60000,
    });
    expect((await db.supplier_purchases.get(result.purchase.id))?.sync_status).toBe('synced');

    // Perangkat baru menarik supplier, pembelian, item, pembayaran, stok.
    const db2 = createPosDatabase(`pos_test_supplier_pull_${generateId()}`);
    try {
      await ensureInitialLocalData(db2);
      await runFullSyncCycle({
        transport: {
          push: (req) => processSyncPushBatch(serverStore, ADMIN, req),
          pull: (cursor) => processSyncPull(serverStore, ADMIN, cursor),
        },
        database: db2,
      });
      expect((await db2.suppliers.get(supplier.id))?.name).toBe('CV Sembako Makmur');
      expect(await db2.supplier_purchases.get(result.purchase.id)).toMatchObject({
        total_amount: 600000,
        outstanding_amount: 0,
        status: 'settled',
      });
      expect(await db2.supplier_purchase_items.count()).toBe(1);
      expect(await db2.supplier_payments.count()).toBe(2);
      const pulledBeras = await db2.products.get(beras.id);
      expect(pulledBeras?.stock_on_hand).toBe(34);
      expect(pulledBeras?.last_purchase_cost).toBe(60000);
    } finally {
      await db2.delete();
    }
  });

  it('sinkronisasi ditolak: total dimanipulasi, movement pembelian terpisah, overpay server', async () => {
    await updateFeatureFlag({ key: 'supplier_purchases', enabled: true, actorRole: 'admin' }, db);
    const serverStore = new InMemorySyncStore();
    await runFullSyncCycle({
      transport: {
        push: (req) => processSyncPushBatch(serverStore, ADMIN, req),
        pull: (cursor) => processSyncPull(serverStore, ADMIN, cursor),
      },
      database: db,
    });
    const supplier = await makeSupplier();
    const beras = await productBySku('SMB-001');
    const result = await recordSupplierPurchase(
      {
        supplierId: supplier.id,
        purchaseDate: '2026-12-22',
        items: [{ productId: beras.id, quantity: 2, unitCost: 60000 }],
        paidAmount: 20000,
        actor_role: 'admin',
        actor_id: DEFAULT_LOCAL_ADMIN_ID,
      },
      db,
    );

    const batch = await getNextOutboxBatch(50, Date.now(), db);
    const toPushItem = (row: (typeof batch)[number]) => ({
      outbox_id: row.id,
      entity_type: row.entity_type,
      entity_id: row.entity_id,
      operation: row.operation,
      idempotency_key: row.idempotency_key,
      created_at: row.created_at,
      payload: row.payload,
    });

    // Supplier sah diterima dulu agar pembelian dapat diverifikasi.
    const supplierRow = batch.find((row) => row.entity_type === 'supplier')!;
    const supplierPush = await processSyncPushBatch(serverStore, ADMIN, {
      device_id: 'dev-test',
      items: [toPushItem(supplierRow)],
    });
    expect(supplierPush.results[0]?.status).toBe('accepted');

    // Total pembelian dimanipulasi -> ditolak, stok server tidak berubah.
    const purchaseRow = batch.find((row) => row.entity_type === 'supplier_purchase')!;
    const tampered = structuredClone(purchaseRow.payload) as {
      purchase: { total_amount: number; outstanding_amount: number };
    };
    tampered.purchase.total_amount = 999999;
    tampered.purchase.outstanding_amount = 979999;
    const tamperedPush = await processSyncPushBatch(serverStore, ADMIN, {
      device_id: 'dev-test',
      items: [{ ...toPushItem(purchaseRow), payload: tampered }],
    });
    expect(tamperedPush.results[0]?.status).toBe('rejected');
    expect(serverStore.supplierPurchases.get(ADMIN.storeId)?.size ?? 0).toBe(0);

    // Movement alasan purchase yang dikirim terpisah ditolak.
    const movePush = await processSyncPushBatch(serverStore, ADMIN, {
      device_id: 'dev-test',
      items: [
        {
          outbox_id: generateId(),
          entity_type: 'stock_movement',
          entity_id: result.movements[0]!.id,
          operation: 'create',
          idempotency_key: result.movements[0]!.id,
          created_at: result.movements[0]!.created_at,
          payload: { ...result.movements[0] },
        },
      ],
    });
    expect(movePush.results[0]?.status).toBe('rejected');

    // Pembelian sah diterima; cicilan melebihi sisa server ditolak.
    const purchasePush = await processSyncPushBatch(serverStore, ADMIN, {
      device_id: 'dev-test',
      items: [toPushItem(purchaseRow)],
    });
    expect(purchasePush.results[0]?.status).toBe('accepted');
    const overpayPush = await processSyncPushBatch(serverStore, ADMIN, {
      device_id: 'dev-test',
      items: [
        {
          outbox_id: generateId(),
          entity_type: 'supplier_payment',
          entity_id: generateId(),
          operation: 'create',
          idempotency_key: generateId(),
          created_at: new Date().toISOString(),
          payload: {
            id: generateId(),
            purchase_id: result.purchase.id,
            supplier_id: supplier.id,
            kind: 'installment',
            amount: 100001,
            outstanding_after: 0,
            payment_method: 'cash',
            actor_id: DEFAULT_LOCAL_ADMIN_ID,
            note: null,
            created_at: new Date().toISOString(),
          },
        },
      ],
    });
    expect(overpayPush.results[0]?.status).toBe('rejected');
    expect(
      serverStore.supplierPurchases.get(ADMIN.storeId)?.get(result.purchase.id)
        ?.outstanding_amount,
    ).toBe(100000);
  });

  it('konflik versi supplier terdeteksi dan dapat diselesaikan Admin', async () => {
    await updateFeatureFlag({ key: 'supplier_purchases', enabled: true, actorRole: 'admin' }, db);
    const serverStore = new InMemorySyncStore();
    await runFullSyncCycle({
      transport: {
        push: (req) => processSyncPushBatch(serverStore, ADMIN, req),
        pull: (cursor) => processSyncPull(serverStore, ADMIN, cursor),
      },
      database: db,
    });
    const supplier = await makeSupplier();
    await runFullSyncCycle({
      transport: {
        push: (req) => processSyncPushBatch(serverStore, ADMIN, req),
        pull: (cursor) => processSyncPull(serverStore, ADMIN, cursor),
      },
      database: db,
    });

    // Perangkat lain mengubah supplier di server (versi 2), perangkat ini
    // juga mengubahnya offline (versi 2) -> konflik, bukan timpa diam-diam.
    const serverSupplier = serverStore.suppliers.get(ADMIN.storeId)!.get(supplier.id)!;
    serverStore.suppliers.get(ADMIN.storeId)!.set(supplier.id, {
      ...serverSupplier,
      name: 'CV Makmur Server',
      version: 2,
      updated_at: new Date().toISOString(),
    });
    await updateSupplier(
      supplier.id,
      { name: 'CV Makmur Perangkat', phone: supplier.phone, address: supplier.address, actor_role: 'admin' },
      db,
    );
    const batch = await getNextOutboxBatch(50, Date.now(), db);
    const supplierRow = batch.find(
      (row) => row.entity_type === 'supplier' && row.entity_id === supplier.id,
    )!;
    const push = await processSyncPushBatch(serverStore, ADMIN, {
      device_id: 'dev-test',
      items: [
        {
          outbox_id: supplierRow.id,
          entity_type: supplierRow.entity_type,
          entity_id: supplierRow.entity_id,
          operation: supplierRow.operation,
          idempotency_key: supplierRow.idempotency_key,
          created_at: supplierRow.created_at,
          payload: supplierRow.payload,
        },
      ],
    });
    expect(push.results[0]?.status).toBe('conflict');
    await applySyncPushResults(push.results, new Date().toISOString(), Date.now(), db);
    const conflict = (await db.sync_conflicts.toArray()).find(
      (row) => row.entity_type === 'supplier' && row.status === 'open',
    );
    expect(conflict).toBeTruthy();

    await resolveSyncConflict(
      { conflictId: conflict!.id, resolution: 'keep_local', actorRole: 'admin' },
      db,
    );
    const resolvedBatch = await getNextOutboxBatch(50, Date.now(), db);
    const resolvedRow = resolvedBatch.find(
      (row) => row.entity_type === 'supplier' && row.entity_id === supplier.id,
    )!;
    const resolvedPush = await processSyncPushBatch(serverStore, ADMIN, {
      device_id: 'dev-test',
      items: [
        {
          outbox_id: resolvedRow.id,
          entity_type: resolvedRow.entity_type,
          entity_id: resolvedRow.entity_id,
          operation: resolvedRow.operation,
          idempotency_key: resolvedRow.idempotency_key,
          created_at: resolvedRow.created_at,
          payload: resolvedRow.payload,
        },
      ],
    });
    expect(resolvedPush.results[0]?.status).toBe('accepted');
    expect(serverStore.suppliers.get(ADMIN.storeId)?.get(supplier.id)?.name).toBe(
      'CV Makmur Perangkat',
    );
  });

  it('cadangan JSON memuat supplier/pembelian/pembayaran dan dapat dipulihkan', async () => {
    await enableSupplier();
    const supplier = await makeSupplier();
    const beras = await productBySku('SMB-001');
    const result = await recordSupplierPurchase(
      {
        supplierId: supplier.id,
        purchaseDate: '2026-12-22',
        items: [{ productId: beras.id, quantity: 3, unitCost: 61000 }],
        paidAmount: 83000,
        actor_role: 'admin',
        actor_id: DEFAULT_LOCAL_ADMIN_ID,
      },
      db,
    );
    await recordSupplierPayment(
      {
        purchaseId: result.purchase.id,
        amount: 100000,
        paymentMethod: 'cash',
        actor_role: 'admin',
        actor_id: DEFAULT_LOCAL_ADMIN_ID,
      },
      db,
    );

    const exported = await exportLocalBackup({ actorRole: 'admin' }, db);
    expect(exported.payload.data.suppliers).toHaveLength(1);
    expect(exported.payload.data.supplier_purchases).toHaveLength(1);
    expect(exported.payload.data.supplier_purchase_items).toHaveLength(1);
    expect(exported.payload.data.supplier_payments).toHaveLength(2);
    expect(
      exported.payload.data.stock_movements.some((m) => m.reason === 'purchase'),
    ).toBe(true);
    expect(
      exported.payload.data.products.find((p) => p.id === beras.id)?.last_purchase_cost,
    ).toBe(61000);

    // Cadangan lama tanpa field supplier tetap valid.
    const legacy = structuredClone(exported.payload) as unknown as {
      data: Record<string, unknown>;
    };
    delete legacy.data.suppliers;
    delete legacy.data.supplier_purchases;
    delete legacy.data.supplier_purchase_items;
    delete legacy.data.supplier_payments;
    expect(parseAndValidateBackupJson(JSON.stringify(legacy)).ok).toBe(true);

    const db2 = createPosDatabase(`pos_test_supplier_backup_${generateId()}`);
    try {
      await ensureInitialLocalData(db2);
      await restoreLocalBackup(
        { payload: exported.payload, actorRole: 'admin', actorId: DEFAULT_LOCAL_ADMIN_ID },
        db2,
      );
      expect((await db2.suppliers.get(supplier.id))?.name).toBe('CV Sembako Makmur');
      expect(await db2.supplier_purchases.get(result.purchase.id)).toMatchObject({
        total_amount: 183000,
        outstanding_amount: 0,
        status: 'settled',
      });
      expect(await db2.supplier_purchase_items.count()).toBe(1);
      expect(await db2.supplier_payments.count()).toBe(2);
      expect((await db2.products.get(beras.id))?.last_purchase_cost).toBe(61000);
      expect((await db2.products.get(beras.id))?.stock_on_hand).toBe(27);
    } finally {
      await db2.delete();
    }
  });
});

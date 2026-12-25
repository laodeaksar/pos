import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { runFullSyncCycle } from '@/features/sync/sync.engine';
import { updateFeatureFlag } from '@/lib/db/auth.repo';
import { exportLocalBackup, restoreLocalBackup } from '@/lib/db/backup.repo';
import {
  createPosDatabase,
  DEFAULT_LOCAL_ADMIN_ID,
  DEFAULT_LOCAL_CASHIER_ID,
  ensureInitialLocalData,
  type PosDatabase,
} from '@/lib/db/database';
import {
  createMember,
  listMembers,
  listPointLedgerForMember,
  softDeleteMember,
  updateMember,
} from '@/lib/db/members.repo';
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
  storeId: 'store-loyalty-1',
};
const CASHIER = { ...ADMIN, id: DEFAULT_LOCAL_CASHIER_ID, role: 'cashier' as const };

describe('Gelombang B: member & poin loyalitas', () => {
  let db: PosDatabase;

  beforeEach(async () => {
    db = createPosDatabase(`pos_test_loyalty_${generateId()}`);
    await ensureInitialLocalData(db, {
      seedDemoData: true,
      demoAdminPin: '246810',
      demoCashierPin: '135790',
    });
  });

  afterEach(async () => {
    await db.delete();
  });

  async function enableLoyalty() {
    await db.settings.update('default', { feature_flags: { loyalty: true } });
  }

  async function productBySku(sku: string) {
    const products = await listProducts({ includeInactive: false }, db);
    return products.find((p) => p.sku === sku)!;
  }

  it('selama saklar mati: CRUD member dan logika poin ditolak, MVP tidak berubah', async () => {
    await expect(
      createMember({ name: 'Ibu Sari', points: 10, actor_role: 'admin' }, db),
    ).rejects.toThrow(/Member & Poin belum aktif/);

    const beras = await productBySku('SMB-001');
    await expect(
      completeOfflineTransaction(
        {
          items: [{ productId: beras.id, quantity: 1 }],
          memberId: 'member-apa-pun',
          paymentMethod: 'cash',
          amountReceived: 100000,
        },
        db,
      ),
    ).rejects.toThrow(/Member & Poin belum aktif/);
    await expect(
      completeOfflineTransaction(
        {
          items: [{ productId: beras.id, quantity: 1 }],
          pointsRedeemed: 5,
          paymentMethod: 'cash',
          amountReceived: 100000,
        },
        db,
      ),
    ).rejects.toThrow(/Pilih member|Member & Poin/);

    const completed = await completeOfflineTransaction(
      {
        items: [{ productId: beras.id, quantity: 1 }],
        paymentMethod: 'cash',
        amountReceived: 100000,
      },
      db,
    );
    expect(completed.transaction.grand_total).toBe(72000);
    expect(completed.transaction.member_id).toBeNull();
    expect(completed.transaction.points_earned).toBe(0);
    expect(completed.pointEntries).toEqual([]);
    expect(await db.point_ledger.count()).toBe(0);
  });

  it('CRUD member khusus Admin, penyesuaian poin tercatat di riwayat dan outbox', async () => {
    await enableLoyalty();
    await expect(
      createMember({ name: 'Ibu Sari', points: 50, actor_role: 'cashier' }, db),
    ).rejects.toThrow(/Admin/);
    await expect(
      createMember({ name: 'Ibu Sari', phone: 'bukan-nomor', actor_role: 'admin' }, db),
    ).rejects.toThrow(/telepon/);

    const member = await createMember(
      { name: 'Ibu Sari', phone: '0812-3456-7890', points: 50, actor_role: 'admin' },
      db,
    );
    expect(member.points).toBe(50);
    let ledger = await listPointLedgerForMember(member.id, db);
    expect(ledger).toHaveLength(1);
    expect(ledger[0]).toMatchObject({ delta: 50, balance_after: 50, reason: 'manual_adjustment' });
    const outboxTypes = (await db.outbox.toArray()).map((row) => row.entity_type);
    expect(outboxTypes).toContain('member');
    expect(outboxTypes).toContain('point_ledger');

    const updated = await updateMember(
      member.id,
      {
        name: 'Ibu Sari Wati',
        phone: null,
        points: 80,
        point_adjustment_reason: 'Bonus pembukaan cabang baru',
        actor_role: 'admin',
      },
      db,
    );
    expect(updated.version).toBe(2);
    ledger = await listPointLedgerForMember(member.id, db);
    expect(ledger.reduce((sum, entry) => sum + entry.delta, 0)).toBe(80);
    expect(ledger[0]?.note).toBe('Bonus pembukaan cabang baru');

    await softDeleteMember(member.id, db, 'admin');
    expect(await listMembers({ includeInactive: true }, db)).toHaveLength(0);
    expect((await db.members.get(member.id))?.deleted_at).not.toBeNull();
  });

  it('menolak saldo negatif, mewajibkan alasan ubah poin, mencegah duplikat telepon, dan mencatat audit log', async () => {
    await enableLoyalty();

    await expect(
      createMember({ name: 'Minus Awal', points: -5, actor_role: 'admin' }, db),
    ).rejects.toThrow(/negatif/);

    const first = await createMember(
      {
        name: 'Bu Rina',
        phone: '0812-3456-7890',
        points: 20,
        actor_role: 'admin',
        actor_id: 'admin-1',
      },
      db,
    );

    // Nomor sama dengan format berbeda ditolak
    await expect(
      createMember({ name: 'Bu Rina Duplikat', phone: '081234567890', actor_role: 'admin' }, db),
    ).rejects.toThrow(/Bu Rina/);
    await expect(
      createMember({ name: 'Bu Rina Plus62', phone: '+62 812 3456 7890', actor_role: 'admin' }, db),
    ).rejects.toThrow(/Bu Rina/);

    // Saldo negatif saat edit ditolak
    await expect(
      updateMember(
        first.id,
        {
          name: first.name,
          phone: first.phone,
          points: -1,
          point_adjustment_reason: 'Koreksi minus',
          actor_role: 'admin',
        },
        db,
      ),
    ).rejects.toThrow(/negatif/);

    // Mengubah saldo poin tanpa alasan wajib ditolak
    await expect(
      updateMember(
        first.id,
        { name: first.name, phone: first.phone, points: 35, actor_role: 'admin' },
        db,
      ),
    ).rejects.toThrow(/Alasan penyesuaian poin/);
    await expect(
      updateMember(
        first.id,
        {
          name: first.name,
          phone: first.phone,
          points: 35,
          point_adjustment_reason: 'ok',
          actor_role: 'admin',
        },
        db,
      ),
    ).rejects.toThrow(/Alasan penyesuaian poin/);

    // Mengubah saldo poin dengan alasan sah berhasil dan tercatat di audit log
    await updateMember(
      first.id,
      {
        name: 'Bu Rina Wijaya',
        phone: first.phone,
        points: 35,
        point_adjustment_reason: 'Koreksi salah catat struk lama',
        actor_role: 'admin',
        actor_id: 'admin-1',
      },
      db,
    );

    // Menghapus lunak membebaskan nomor telepon untuk member baru
    await softDeleteMember(first.id, db, 'admin', 'admin-1');
    const reused = await createMember(
      { name: 'Pak Dodi', phone: '+62 812 3456 7890', points: 0, actor_role: 'admin' },
      db,
    );
    expect(reused.phone).toBe('0812-3456-7890');

    const auditActions = (await db.audit_logs.toArray()).map((log) => log.action);
    expect(auditActions).toContain('member_created');
    expect(auditActions).toContain('member_updated');
    expect(auditActions).toContain('member_points_adjusted');
    expect(auditActions).toContain('member_deleted');

    const adjustLog = (await db.audit_logs.toArray()).find(
      (log) => log.action === 'member_points_adjusted',
    );
    expect(adjustLog?.reason).toBe('Koreksi salah catat struk lama');
    expect(adjustLog?.metadata).toMatchObject({ old_points: 20, new_points: 35, delta: 15 });
  });

  it('earn dan redeem: 1 poin per Rp10.000 total bersih, 1 poin = Rp100', async () => {
    await enableLoyalty();
    const member = await createMember(
      { name: 'Pak Budi', points: 100, actor_role: 'admin' },
      db,
    );
    const beras = await productBySku('SMB-001'); // Rp72.000
    const completed = await completeOfflineTransaction(
      {
        items: [{ productId: beras.id, quantity: 1 }],
        memberId: member.id,
        pointsRedeemed: 20,
        paymentMethod: 'cash',
        amountReceived: 100000,
        cashierId: DEFAULT_LOCAL_CASHIER_ID,
      },
      db,
    );
    // Total sebelum poin 72.000 - potongan 2.000 = 70.000 -> dapat 7 poin.
    expect(completed.transaction.discount_total).toBe(2000);
    expect(completed.transaction.points_discount_amount).toBe(2000);
    expect(completed.transaction.points_redeemed).toBe(20);
    expect(completed.transaction.grand_total).toBe(70000);
    expect(completed.transaction.change_amount).toBe(30000);
    expect(completed.transaction.points_earned).toBe(7);
    expect(completed.transaction.member_name_snapshot).toBe('Pak Budi');
    expect((await db.members.get(member.id))?.points).toBe(87);
    expect(completed.pointEntries?.map((e) => [e.reason, e.delta, e.balance_after])).toEqual([
      ['redeem', -20, 80],
      ['earn', 7, 87],
    ]);
    const txOutbox = (await db.outbox.toArray()).find(
      (row) => row.entity_type === 'transaction',
    );
    expect(
      (txOutbox?.payload.point_entries as unknown[] | undefined)?.length,
    ).toBe(2);

    // Belanja kecil di bawah Rp10.000 tidak mendapat poin.
    const mie = await productBySku('MKN-001'); // Rp3.500
    const small = await completeOfflineTransaction(
      {
        items: [{ productId: mie.id, quantity: 1 }],
        memberId: member.id,
        paymentMethod: 'cash',
        amountReceived: 10000,
      },
      db,
    );
    expect(small.transaction.points_earned).toBe(0);
    expect((await db.members.get(member.id))?.points).toBe(87);
  });

  it('redeem melebihi saldo/total dan member nonaktif ditolak tanpa transaksi', async () => {
    await enableLoyalty();
    const member = await createMember(
      { name: 'Mbak Rina', points: 10, actor_role: 'admin' },
      db,
    );
    const beras = await productBySku('SMB-001');
    await expect(
      completeOfflineTransaction(
        {
          items: [{ productId: beras.id, quantity: 1 }],
          memberId: member.id,
          pointsRedeemed: 11,
          paymentMethod: 'cash',
          amountReceived: 100000,
        },
        db,
      ),
    ).rejects.toThrow(/tidak cukup/);

    const rich = await createMember(
      { name: 'Pak Kaya', points: 10000, actor_role: 'admin' },
      db,
    );
    const mie = await productBySku('MKN-001'); // Rp3.500, maks tukar 35 poin
    await expect(
      completeOfflineTransaction(
        {
          items: [{ productId: mie.id, quantity: 1 }],
          memberId: rich.id,
          pointsRedeemed: 36,
          paymentMethod: 'cash',
          amountReceived: 10000,
        },
        db,
      ),
    ).rejects.toThrow(/melebihi total/);

    await updateMember(
      member.id,
      { name: member.name, points: member.points, is_active: false, actor_role: 'admin' },
      db,
    );
    await expect(
      completeOfflineTransaction(
        {
          items: [{ productId: beras.id, quantity: 1 }],
          memberId: member.id,
          paymentMethod: 'cash',
          amountReceived: 100000,
        },
        db,
      ),
    ).rejects.toThrow(/dinonaktifkan/);

    expect(await db.transactions.count()).toBe(0);
    expect((await db.products.get(beras.id))?.stock_on_hand).toBe(beras.stock_on_hand);
  });

  it('refund sebagian lalu penuh menyesuaikan poin proporsional dan tercatat', async () => {
    await enableLoyalty();
    const member = await createMember(
      { name: 'Ibu Ani', points: 100, actor_role: 'admin' },
      db,
    );
    const beras = await productBySku('SMB-001'); // 2 x 72.000 = 144.000
    const completed = await completeOfflineTransaction(
      {
        items: [{ productId: beras.id, quantity: 2 }],
        memberId: member.id,
        pointsRedeemed: 40,
        paymentMethod: 'cash',
        amountReceived: 200000,
      },
      db,
    );
    // 144.000 - 4.000 = 140.000 -> 14 poin; saldo 100 - 40 + 14 = 74.
    expect(completed.transaction.grand_total).toBe(140000);
    expect(completed.transaction.points_earned).toBe(14);
    expect((await db.members.get(member.id))?.points).toBe(74);
    const itemId = completed.items[0]!.id;

    const partial = await createOfflineRefund(
      {
        transactionId: completed.transaction.id,
        items: [{ transactionItemId: itemId, quantity: 1 }],
        reason: 'Salah beli satu',
        adminPinVerified: true,
        actorRole: 'admin',
      },
      db,
    );
    expect(partial.refund.refund_total).toBe(70000);
    expect(partial.refund.points_earned_reversed).toBe(7);
    expect(partial.refund.points_redeemed_returned).toBe(20);
    expect((await db.members.get(member.id))?.points).toBe(87);

    const full = await createOfflineRefund(
      {
        transactionId: completed.transaction.id,
        items: [{ transactionItemId: itemId, quantity: 1 }],
        reason: 'Salah beli sisanya',
        adminPinVerified: true,
        actorRole: 'admin',
      },
      db,
    );
    expect(full.refund.points_earned_reversed).toBe(7);
    expect(full.refund.points_redeemed_returned).toBe(20);
    expect((await db.members.get(member.id))?.points).toBe(100);

    // Transaksi asli tidak diubah nilainya.
    const stored = await db.transactions.get(completed.transaction.id);
    expect(stored?.grand_total).toBe(140000);
    expect(stored?.points_earned).toBe(14);
    expect(stored?.status).toBe('refunded');
    const reasons = (await listPointLedgerForMember(member.id, db)).map((e) => e.reason);
    expect(reasons).toContain('refund_earn_reversal');
    expect(reasons).toContain('refund_redeem_return');
  });

  it('sinkronisasi: member Admin + transaksi kasir berpoin diterima, pull ke perangkat baru', async () => {
    await updateFeatureFlag({ key: 'loyalty', enabled: true, actorRole: 'admin' }, db);
    const member = await createMember(
      { name: 'Pak Dedi', phone: '0813-1111-2222', points: 100, actor_role: 'admin' },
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
    expect(serverStore.members.get(ADMIN.storeId)?.get(member.id)?.points).toBe(100);

    const beras = await productBySku('SMB-001');
    await completeOfflineTransaction(
      {
        items: [{ productId: beras.id, quantity: 1 }],
        memberId: member.id,
        pointsRedeemed: 20,
        paymentMethod: 'cash',
        amountReceived: 100000,
        cashierId: DEFAULT_LOCAL_CASHIER_ID,
      },
      db,
    );
    const result = await runFullSyncCycle({
      transport: {
        push: (req) => processSyncPushBatch(serverStore, CASHIER, req),
        pull: (cursor) => processSyncPull(serverStore, CASHIER, cursor),
      },
      database: db,
    });
    // Potongan poin resmi tidak tertahan aturan diskon Admin.
    expect(result.pushedRejected).toBe(0);
    expect(serverStore.members.get(ADMIN.storeId)?.get(member.id)?.points).toBe(87);
    const serverTx = Array.from(serverStore.transactions.get(ADMIN.storeId)?.values() ?? [])[0];
    expect(serverTx?.member_id).toBe(member.id);
    expect(serverTx?.points_discount_amount).toBe(2000);
    expect(serverTx?.points_earned).toBe(7);
    expect(serverStore.pointLedger.get(ADMIN.storeId)?.size).toBe(3);

    // Perangkat baru menarik member, riwayat poin, dan transaksi.
    const db2 = createPosDatabase(`pos_test_loyalty_pull_${generateId()}`);
    try {
      await ensureInitialLocalData(db2);
      await runFullSyncCycle({
        transport: {
          push: (req) => processSyncPushBatch(serverStore, ADMIN, req),
          pull: (cursor) => processSyncPull(serverStore, ADMIN, cursor),
        },
        database: db2,
      });
      expect((await db2.members.get(member.id))?.points).toBe(87);
      expect(await db2.point_ledger.count()).toBe(3);
      const pulledTx = (await db2.transactions.toArray())[0];
      expect(pulledTx?.member_name_snapshot).toBe('Pak Dedi');
      expect(pulledTx?.points_redeemed).toBe(20);
    } finally {
      await db2.delete();
    }
  });

  it('server menolak potongan melebihi saldo/total, earn salah, dan CRUD member kasir', async () => {
    await updateFeatureFlag({ key: 'loyalty', enabled: true, actorRole: 'admin' }, db);
    const member = await createMember(
      { name: 'Ibu Tini', points: 50, actor_role: 'admin' },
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
    const beras = await productBySku('SMB-001');

    async function pushCraftedTx(input: {
      redeemed: number;
      discountTotal: number;
      pointsDiscount: number;
      grandTotal: number;
      earned: number;
    }) {
      const txId = generateId();
      const now = new Date().toISOString();
      const entries = [
        ...(input.redeemed > 0
          ? [
              {
                id: generateId(),
                member_id: member.id,
                delta: -input.redeemed,
                balance_after: 0,
                reason: 'redeem',
                transaction_id: txId,
                refund_id: null,
                actor_id: DEFAULT_LOCAL_CASHIER_ID,
                note: null,
                created_at: now,
              },
            ]
          : []),
        ...(input.earned > 0
          ? [
              {
                id: generateId(),
                member_id: member.id,
                delta: input.earned,
                balance_after: 0,
                reason: 'earn',
                transaction_id: txId,
                refund_id: null,
                actor_id: DEFAULT_LOCAL_CASHIER_ID,
                note: null,
                created_at: now,
              },
            ]
          : []),
      ];
      const response = await processSyncPushBatch(serverStore, CASHIER, {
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
                discount_total: input.discountTotal,
                tax_total: 0,
                grand_total: input.grandTotal,
                payment_method: 'cash',
                amount_received: 100000,
                change_amount: 100000 - input.grandTotal,
                payment_reference: null,
                member_id: member.id,
                member_name_snapshot: member.name,
                points_redeemed: input.redeemed,
                points_discount_amount: input.pointsDiscount,
                points_earned: input.earned,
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
              point_entries: entries,
            },
          },
        ],
      });
      return response.results[0]!;
    }

    const overSaldo = await pushCraftedTx({
      redeemed: 200,
      discountTotal: 20000,
      pointsDiscount: 20000,
      grandTotal: 52000,
      earned: 5,
    });
    expect(overSaldo.status).toBe('rejected');
    expect(overSaldo.message).toMatch(/melebihi saldo/);

    const overTotal = await pushCraftedTx({
      redeemed: 50,
      discountTotal: 1000,
      pointsDiscount: 5000,
      grandTotal: 71000,
      earned: 7,
    });
    expect(overTotal.status).toBe('rejected');

    const wrongEarn = await pushCraftedTx({
      redeemed: 0,
      discountTotal: 0,
      pointsDiscount: 0,
      grandTotal: 72000,
      earned: 99,
    });
    expect(wrongEarn.status).toBe('rejected');
    expect(wrongEarn.message).toMatch(/1 poin per Rp10\.000/);
    expect(serverStore.members.get(ADMIN.storeId)?.get(member.id)?.points).toBe(50);

    const cashierMemberPush = await processSyncPushBatch(serverStore, CASHIER, {
      device_id: 'dev-test',
      items: [
        {
          outbox_id: generateId(),
          entity_type: 'member',
          entity_id: member.id,
          operation: 'update',
          idempotency_key: `member:update:${member.id}:v99`,
          created_at: new Date().toISOString(),
          payload: { ...member, points: 9999, version: 99 },
        },
      ],
    });
    expect(cashierMemberPush.results[0]?.status).toBe('rejected');
    expect(serverStore.members.get(ADMIN.storeId)?.get(member.id)?.points).toBe(50);
  });

  it('konflik versi member terdeteksi dan dapat diselesaikan Admin', async () => {
    await updateFeatureFlag({ key: 'loyalty', enabled: true, actorRole: 'admin' }, db);
    const member = await createMember(
      { name: 'Pak Eko', points: 10, actor_role: 'admin' },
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
    // Perangkat lain mengubah member di server lebih dulu.
    await serverStore.upsertMember(ADMIN.storeId, {
      ...member,
      name: 'Pak Eko Server',
      points: 999,
      version: 5,
      updated_at: new Date().toISOString(),
    });
    await updateMember(
      member.id,
      { name: 'Pak Eko Lokal', points: 10, actor_role: 'admin' },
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
    expect(conflictResult?.conflict?.entity_type).toBe('member');
    await applySyncPushResults(response.results, new Date().toISOString(), Date.now(), db);
    const conflict = (await db.sync_conflicts.toArray()).find((row) => row.status === 'open');
    expect(conflict?.entity_type).toBe('member');
    await resolveSyncConflict(
      { conflictId: conflict!.id, resolution: 'keep_local', actorRole: 'admin' },
      db,
    );
    expect((await db.members.get(member.id))?.version).toBe(6);
    expect((await db.members.get(member.id))?.name).toBe('Pak Eko Lokal');
  });

  it('edit member saat transaksi berpoin belum tersinkron tidak menggandakan saldo', async () => {
    await updateFeatureFlag({ key: 'loyalty', enabled: true, actorRole: 'admin' }, db);
    const member = await createMember(
      { name: 'Pak Gani', points: 100, actor_role: 'admin' },
      db,
    );
    const serverStore = new InMemorySyncStore();
    const transport = {
      push: (req: Parameters<typeof processSyncPushBatch>[2]) =>
        processSyncPushBatch(serverStore, ADMIN, req),
      pull: (cursor: string | null) => processSyncPull(serverStore, ADMIN, cursor),
    };
    await runFullSyncCycle({ transport, database: db });

    const beras = await productBySku('SMB-001');
    await completeOfflineTransaction(
      {
        items: [{ productId: beras.id, quantity: 1 }],
        memberId: member.id,
        pointsRedeemed: 20,
        paymentMethod: 'cash',
        amountReceived: 100000,
        cashierId: DEFAULT_LOCAL_CASHIER_ID,
      },
      db,
    );
    // Saldo lokal 87 (transaksi belum tersinkron); Admin mengganti nama
    // member dengan saldo tampil 87 sebelum sinkronisasi berikutnya.
    await updateMember(
      member.id,
      { name: 'Pak Gani Baru', points: 87, actor_role: 'admin' },
      db,
    );
    const result = await runFullSyncCycle({ transport, database: db });
    expect(result.pushedRejected).toBe(0);
    const serverMember = serverStore.members.get(ADMIN.storeId)?.get(member.id);
    expect(serverMember?.name).toBe('Pak Gani Baru');
    expect(serverMember?.points).toBe(87);
    expect((await db.members.get(member.id))?.points).toBe(87);
  });

  it('cadangan JSON memuat member dan riwayat poin lalu dapat dipulihkan', async () => {
    await enableLoyalty();
    const member = await createMember(
      { name: 'Ibu Fitri', phone: '0812-9999-0000', points: 33, actor_role: 'admin' },
      db,
    );
    const exported = await exportLocalBackup({ actorRole: 'admin' }, db);
    expect(exported.payload.data.members).toHaveLength(1);
    expect(exported.payload.data.point_ledger).toHaveLength(1);

    const db2 = createPosDatabase(`pos_test_loyalty_backup_${generateId()}`);
    try {
      await ensureInitialLocalData(db2);
      await restoreLocalBackup({ payload: exported.payload, actorRole: 'admin' }, db2);
      expect((await db2.members.get(member.id))?.points).toBe(33);
      expect(await db2.point_ledger.count()).toBe(1);
    } finally {
      await db2.delete();
    }
  });
});

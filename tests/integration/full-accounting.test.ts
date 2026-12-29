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
import {
  approveYearEndClosing,
  createJournalEntry,
  reverseJournalEntry,
} from '@/lib/db/journal.repo';
import { generateId } from '@/lib/ids';
import { processSyncPull, processSyncPushBatch } from '@/server/sync.service';
import { InMemorySyncStore } from '@/server/sync.store';

const ADMIN = {
  id: DEFAULT_LOCAL_ADMIN_ID,
  email: 'admin@toko.local',
  name: 'Admin',
  role: 'admin' as const,
  storeId: 'store-accounting-1',
};
const CASHIER = { ...ADMIN, id: DEFAULT_LOCAL_CASHIER_ID, name: 'Kasir', role: 'cashier' as const };
const ADMIN_ACTOR = { actor_role: 'admin' as const, actor_id: DEFAULT_LOCAL_ADMIN_ID };
const CASHIER_ACTOR = { actor_role: 'cashier' as const, actor_id: DEFAULT_LOCAL_CASHIER_ID };

describe('Gelombang C: akuntansi lengkap (full_accounting)', () => {
  let db: PosDatabase;

  beforeEach(async () => {
    db = createPosDatabase(`pos_test_accounting_${generateId()}`);
    await ensureInitialLocalData(db, {
      seedDemoData: true,
      demoAdminPin: '246810',
      demoCashierPin: '135790',
    });
  });

  afterEach(async () => {
    await db.delete();
  });

  async function enableAccounting() {
    await db.settings.update('default', { feature_flags: { full_accounting: true } });
  }

  it('selama saklar mati jurnal ditolak; kasir tidak dapat mencatat jurnal', async () => {
    expect(db.verno).toBe(16);
    await expect(
      createJournalEntry(
        {
          entryDate: '2026-12-01',
          debitAccount: 'operating_expense',
          creditAccount: 'cash',
          amount: 7_000,
          description: 'Bayar listrik',
          ...ADMIN_ACTOR,
        },
        db,
      ),
    ).rejects.toThrow(/Akuntansi Lengkap belum aktif/);
    expect(await db.journal_entries.count()).toBe(0);

    await enableAccounting();
    await expect(
      createJournalEntry(
        {
          entryDate: '2026-12-01',
          debitAccount: 'operating_expense',
          creditAccount: 'cash',
          amount: 7_000,
          description: 'Bayar listrik',
          ...CASHIER_ACTOR,
        },
        db,
      ),
    ).rejects.toThrow(/hanya dapat dicatat oleh Admin/);
    await expect(
      createJournalEntry(
        {
          entryDate: '2026-12-01',
          debitAccount: 'cash',
          creditAccount: 'cash',
          amount: 7_000,
          description: 'Akun sama',
          ...ADMIN_ACTOR,
        },
        db,
      ),
    ).rejects.toThrow(/tidak boleh sama/);
  });

  it('jurnal manual append-only: pembalik sekali, audit, outbox', async () => {
    await enableAccounting();
    const entry = await createJournalEntry(
      {
        entryDate: '2026-12-01',
        debitAccount: 'inventory',
        creditAccount: 'capital',
        amount: 100_000,
        description: 'Persediaan awal',
        ...ADMIN_ACTOR,
      },
      db,
    );
    const reversal = await reverseJournalEntry(
      {
        entryId: entry.id,
        entryDate: '2026-12-02',
        reason: 'Salah nominal saldo awal',
        ...ADMIN_ACTOR,
      },
      db,
    );
    expect(reversal).toMatchObject({
      debit_account: 'capital',
      credit_account: 'inventory',
      amount: 100_000,
      reversal_of_id: entry.id,
    });
    // Jurnal asal tetap utuh apa adanya.
    expect(await db.journal_entries.get(entry.id)).toMatchObject({
      debit_account: 'inventory',
      amount: 100_000,
      reversal_of_id: null,
    });
    await expect(
      reverseJournalEntry(
        { entryId: entry.id, reason: 'Batalkan lagi', ...ADMIN_ACTOR },
        db,
      ),
    ).rejects.toThrow(/sudah dibatalkan/);
    await expect(
      reverseJournalEntry(
        { entryId: reversal.id, reason: 'Batalkan pembalik', ...ADMIN_ACTOR },
        db,
      ),
    ).rejects.toThrow(/tidak dapat dibatalkan lagi/);

    const audit = await db.audit_logs.where('entity_id').equals(entry.id).toArray();
    expect(audit.map((row) => row.action).sort()).toEqual([
      'journal_created',
      'journal_reversed',
    ]);
    const outbox = await db.outbox.where('entity_type').equals('journal_entry').toArray();
    expect(outbox).toHaveLength(2);
    expect(outbox.every((row) => row.operation === 'create')).toBe(true);
  });

  it('sinkronisasi Admin diterima, kasir dan pembalik ganda ditolak server, pull dan cadangan utuh', async () => {
    await updateFeatureFlag({ key: 'full_accounting', enabled: true, actorRole: 'admin' }, db);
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

    const entry = await createJournalEntry(
      {
        entryDate: '2026-12-01',
        debitAccount: 'operating_expense',
        creditAccount: 'cash',
        amount: 7_000,
        description: 'Bayar listrik',
        ...ADMIN_ACTOR,
      },
      db,
    );
    const reversal = await reverseJournalEntry(
      {
        entryId: entry.id,
        entryDate: '2026-12-02',
        reason: 'Salah catat',
        ...ADMIN_ACTOR,
      },
      db,
    );
    const adminSync = await syncAs(ADMIN);
    expect(adminSync.pushedRejected).toBe(0);
    expect(serverStore.journalEntries.get(ADMIN.storeId)?.size).toBe(2);
    expect((await db.journal_entries.get(entry.id))?.sync_status).toBe('synced');
    expect((await db.journal_entries.get(reversal.id))?.sync_status).toBe('synced');
    expect(
      serverStore.auditLogs.some((row) => row.action === 'journal_created'),
    ).toBe(true);
    expect(
      serverStore.auditLogs.some((row) => row.action === 'journal_reversed'),
    ).toBe(true);

    const craftJournal = (overrides: Record<string, unknown>) => {
      const id = generateId();
      return {
        outbox_id: generateId(),
        entity_type: 'journal_entry' as const,
        entity_id: id,
        operation: 'create' as const,
        idempotency_key: generateId(),
        created_at: new Date().toISOString(),
        payload: {
          id,
          entry_date: '2026-12-03',
          debit_account: 'cash',
          credit_account: 'other_income',
          amount: 1_000,
          description: 'Jurnal suntikan',
          reversal_of_id: null,
          created_by: DEFAULT_LOCAL_ADMIN_ID,
          created_at: new Date().toISOString(),
          ...overrides,
        },
      };
    };

    // Kasir tidak dapat mengirim jurnal walau mengaku Admin di payload.
    const cashierPush = await processSyncPushBatch(serverStore, CASHIER, {
      device_id: 'dev-test',
      items: [craftJournal({})],
    });
    expect(cashierPush.results[0]?.status).toBe('rejected');

    // Pembalik kedua untuk jurnal yang sama ditolak server.
    const doubleReversal = await processSyncPushBatch(serverStore, ADMIN, {
      device_id: 'dev-test',
      items: [
        craftJournal({
          debit_account: 'cash',
          credit_account: 'operating_expense',
          amount: 7_000,
          reversal_of_id: entry.id,
        }),
      ],
    });
    expect(doubleReversal.results[0]?.status).toBe('rejected');
    expect(doubleReversal.results[0]?.message).toMatch(/sudah dibatalkan/);

    // Akun di luar bagan ditolak server.
    const badAccount = await processSyncPushBatch(serverStore, ADMIN, {
      device_id: 'dev-test',
      items: [craftJournal({ debit_account: 'akun_ngawur' })],
    });
    expect(badAccount.results[0]?.status).toBe('rejected');

    // Perangkat baru menarik jurnal manual + pembaliknya.
    const db2 = createPosDatabase(`pos_test_accounting_pull_${generateId()}`);
    try {
      await ensureInitialLocalData(db2);
      await syncAs(ADMIN, db2);
      expect(await db2.journal_entries.count()).toBe(2);
      expect(await db2.journal_entries.get(reversal.id)).toMatchObject({
        reversal_of_id: entry.id,
      });
    } finally {
      await db2.delete();
    }

    // Cadangan memuat jurnal; pemulihan utuh.
    const exported = await exportLocalBackup({ actorRole: 'admin' }, db);
    const parsed = parseAndValidateBackupJson(exported.jsonString);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.payload.data.journal_entries).toHaveLength(2);
      const db3 = createPosDatabase(`pos_test_accounting_restore_${generateId()}`);
      try {
        await ensureInitialLocalData(db3, {
          seedDemoData: true,
          demoAdminPin: '246810',
          demoCashierPin: '135790',
        });
        await restoreLocalBackup({ payload: parsed.payload, actorRole: 'admin' }, db3);
        expect(await db3.journal_entries.count()).toBe(2);
        expect(await db3.journal_entries.get(entry.id)).toMatchObject({
          description: 'Bayar listrik',
        });
      } finally {
        await db3.delete();
      }
    }
  });
  it('tutup buku: persetujuan Admin mengunci periode 2026, jurnal lama tidak berubah', async () => {
    await enableAccounting();
    const opening = await createJournalEntry(
      {
        entryDate: '2026-12-01',
        debitAccount: 'cash',
        creditAccount: 'capital',
        amount: 1_000_000,
        description: 'Modal awal toko',
        ...ADMIN_ACTOR,
      },
      db,
    );

    await expect(
      approveYearEndClosing({ year: 2026, ...CASHIER_ACTOR }, db),
    ).rejects.toThrow(/hanya dapat dicatat oleh Admin/);
    expect((await db.settings.get('default'))?.accounting_locked_through ?? null).toBeNull();

    const preview = await approveYearEndClosing({ year: 2026, ...ADMIN_ACTOR }, db);
    expect(preview.balanced).toBe(true);
    expect(preview.closingDateKey).toBe('2026-12-31');
    expect(preview.openingDateKey).toBe('2027-01-01');
    expect(
      preview.rows.find((row) => row.account.code === 'cash')?.openingBalance,
    ).toBeGreaterThan(0);
    expect((await db.settings.get('default'))?.accounting_locked_through).toBe('2026-12-31');
    // Jurnal lama utuh, saldo awal tidak dijurnal ulang.
    expect(await db.journal_entries.get(opening.id)).toMatchObject({
      amount: 1_000_000,
      entry_date: '2026-12-01',
    });
    const audits = await db.audit_logs.toArray();
    expect(
      audits.some(
        (log) => log.entity_type === 'accounting_closing' && log.metadata.year === 2026,
      ),
    ).toBe(true);

    await expect(
      approveYearEndClosing({ year: 2026, ...ADMIN_ACTOR }, db),
    ).rejects.toThrow(/sudah dikunci/);
    await expect(
      createJournalEntry(
        {
          entryDate: '2026-12-15',
          debitAccount: 'operating_expense',
          creditAccount: 'cash',
          amount: 5_000,
          description: 'Beban susulan 2026',
          ...ADMIN_ACTOR,
        },
        db,
      ),
    ).rejects.toThrow(/sudah dikunci lewat tutup buku/);
    const nextYear = await createJournalEntry(
      {
        entryDate: '2027-01-05',
        debitAccount: 'operating_expense',
        creditAccount: 'cash',
        amount: 5_000,
        description: 'Beban Januari 2027',
        ...ADMIN_ACTOR,
      },
      db,
    );
    expect(nextYear.entry_date).toBe('2027-01-05');
  });
  it('tutup buku ditolak selama HPP tahun itu belum lengkap, lalu lolos setelah dilengkapi', async () => {
    await enableAccounting();
    const product = (await db.products.toArray())[0]!;
    await db.products.update(product.id, { last_purchase_cost: null });
    const txId = generateId();
    await db.transactions.add({
      id: txId,
      receipt_number: 'TRX-UJI-HPP-2026',
      cashier_id: ADMIN_ACTOR.actor_id,
      device_id: 'dev-uji',
      status: 'completed',
      subtotal: 10_000,
      discount_total: 0,
      tax_total: 0,
      grand_total: 10_000,
      payment_method: 'cash',
      amount_received: 10_000,
      change_amount: 0,
      payment_reference: null,
      shift_id: null,
      sync_status: 'synced',
      created_at: '2026-06-01T03:00:00.000Z',
      synced_at: '2026-06-01T03:00:00.000Z',
    });
    await db.transaction_items.add({
      id: generateId(),
      transaction_id: txId,
      product_id: product.id,
      product_name_snapshot: product.name,
      sku_snapshot: product.sku,
      unit_price_snapshot: 10_000,
      quantity: 1,
      discount_amount: 0,
      line_total: 10_000,
    });

    await expect(
      approveYearEndClosing({ year: 2026, ...ADMIN_ACTOR }, db),
    ).rejects.toThrow(/HPP 2026 belum lengkap/);
    expect((await db.settings.get('default'))?.accounting_locked_through ?? null).toBeNull();

    await db.products.update(product.id, { last_purchase_cost: 6_000 });
    const preview = await approveYearEndClosing({ year: 2026, ...ADMIN_ACTOR }, db);
    expect(preview.balanced).toBe(true);
    expect((await db.settings.get('default'))?.accounting_locked_through).toBe('2026-12-31');
  });
});

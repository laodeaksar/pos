import Dexie from 'dexie';
import { assertRolePermission } from '@/features/auth/auth.logic';
import {
  computeShiftSummary,
  snapshotShiftSummary,
  type CashierShiftSummary,
} from '@/lib/cashier-shift';
import { isFeatureEnabled } from '@/lib/feature-flags';
import { generateId, nowUtcIso } from '@/lib/ids';
import { getPosDatabase, type PosDatabase } from './database';
import type {
  CashierShiftRecord,
  RefundRecord,
  TransactionRecord,
  UserRole,
} from './schema';

export interface ShiftActorInput {
  actor_role?: UserRole;
  actor_id?: string;
  actor_name?: string;
}

export interface OpenCashierShiftInput extends ShiftActorInput {
  /** Modal awal laci, integer Rupiah (>= 0). */
  openingCash: number;
}

export interface CloseCashierShiftInput extends ShiftActorInput {
  shiftId: string;
  /** Kas fisik hasil hitung, integer Rupiah (>= 0). */
  countedCash: number;
  note?: string | null;
}

export interface CashierShiftWithSummary {
  shift: CashierShiftRecord;
  /** Berjalan untuk shift terbuka; snapshot resmi untuk shift tertutup. */
  summary: CashierShiftSummary;
}

async function resolveActor(
  input: ShiftActorInput,
  database: PosDatabase,
): Promise<{ role: UserRole; actorId: string; actorName: string }> {
  const session = await database.session_meta.get('current');
  const actorId = input.actor_id ?? session?.last_user_id ?? '';
  let actorName = input.actor_name?.trim() || '';
  if (!actorName && actorId) {
    const cached = await database.users_cache.get(actorId);
    actorName =
      cached?.name ??
      (session && session.last_user_id === actorId ? session.last_user_name : '');
  }
  return {
    role: input.actor_role ?? (session?.is_authenticated ? session.last_user_role : 'cashier'),
    actorId,
    actorName: actorName || 'Kasir',
  };
}

/**
 * Shift kasir hanya berjalan saat saklar aktif. Selama mati logika
 * ditolak di repository (bukan hanya UI disembunyikan), transaksi
 * tidak dikaitkan ke shift, dan kasir tetap bertransaksi tanpa shift
 * seperti MVP. Menonaktifkan saklar tidak menghapus shift yang sudah
 * ada; shift terbuka dapat ditutup setelah saklar diaktifkan kembali.
 */
async function assertShiftUsable(
  input: ShiftActorInput,
  database: PosDatabase,
): Promise<{ role: UserRole; actorId: string; actorName: string }> {
  const actor = await resolveActor(input, database);
  assertRolePermission(actor.role, 'shifts:use', 'Shift kasir tidak tersedia untuk peran ini.');
  if (!actor.actorId) {
    throw new Error('Silakan masuk terlebih dahulu untuk memakai shift kasir.');
  }
  const settings = await database.settings.get('default');
  if (!isFeatureEnabled(settings, 'cashier_shift')) {
    throw new Error('Fitur Shift Kasir belum aktif di Pengaturan > Fitur.');
  }
  return actor;
}

function assertMoney(value: number, label: string): void {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new Error(`${label} harus bilangan bulat Rupiah minimal 0.`);
  }
}

async function enqueueShiftOutbox(
  database: PosDatabase,
  record: CashierShiftRecord,
  operation: 'create' | 'update',
  now: string,
): Promise<void> {
  await database.outbox.add({
    id: generateId(),
    entity_type: 'cashier_shift',
    entity_id: record.id,
    operation,
    payload: { ...record },
    idempotency_key: `cashier_shift:${operation}:${record.id}:v${record.version}`,
    attempt_count: 0,
    last_error: null,
    next_retry_at: null,
    created_at: now,
    status: 'pending',
  });
}

async function refreshPendingCount(database: PosDatabase): Promise<void> {
  const pendingCount = await database.outbox.where('status').equals('pending').count();
  await database.sync_state.update('current', { pending_count: pendingCount });
}

/**
 * Membuka shift untuk diri sendiri dengan modal awal. Satu shift
 * terbuka per kasir: membuka shift kedua selama shift sebelumnya
 * masih terbuka ditolak. Admin juga membuka shiftnya sendiri, bukan
 * atas nama kasir lain.
 */
export async function openCashierShift(
  input: OpenCashierShiftInput,
  database: PosDatabase = getPosDatabase(),
): Promise<CashierShiftRecord> {
  const actor = await assertShiftUsable(input, database);
  assertMoney(input.openingCash, 'Modal awal');
  const now = nowUtcIso();
  const record: CashierShiftRecord = {
    id: generateId(),
    cashier_id: actor.actorId,
    cashier_name_snapshot: actor.actorName,
    status: 'open',
    opening_cash: input.openingCash,
    opened_at: now,
    opened_by_id: actor.actorId,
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
    created_at: now,
    updated_at: now,
    sync_status: 'pending',
  };
  await database.transaction(
    'rw',
    [database.cashier_shifts, database.outbox, database.audit_logs, database.sync_state],
    async () => {
      const existingOpen = await database.cashier_shifts
        .where('[cashier_id+status]')
        .equals([actor.actorId, 'open'])
        .first();
      if (existingOpen) {
        throw new Error(
          'Shift Anda masih terbuka. Tutup shift sebelumnya sebelum membuka shift baru.',
        );
      }
      await database.cashier_shifts.add(record);
      await enqueueShiftOutbox(database, record, 'create', now);
      await database.audit_logs.add({
        id: generateId(),
        action: 'shift_opened',
        actor_id: actor.actorId,
        entity_type: 'cashier_shift',
        entity_id: record.id,
        reason: `Shift dibuka ${actor.actorName} dengan modal awal Rp${input.openingCash.toLocaleString('id-ID')}`,
        metadata: { cashier_id: actor.actorId, opening_cash: input.openingCash },
        created_at: now,
      });
      await refreshPendingCount(database);
    },
  );
  return record;
}

/**
 * Menutup shift dengan kas hasil hitung. Pemilik shift menutup
 * shiftnya sendiri; Admin dapat menutup shift kasir bila perlu
 * (tercatat `closed_by_id`). Kasir tidak dapat menutup shift orang
 * lain. Ringkasan penjualan/refund dan selisih kas dihitung dari
 * transaksi/refund yang ada lalu disimpan sebagai snapshot resmi.
 */
export async function closeCashierShift(
  input: CloseCashierShiftInput,
  database: PosDatabase = getPosDatabase(),
): Promise<CashierShiftWithSummary> {
  const actor = await assertShiftUsable(input, database);
  assertMoney(input.countedCash, 'Kas dihitung');
  const note = input.note?.trim() ? input.note.trim() : null;
  if (note && note.length > 400) throw new Error('Catatan shift maksimal 400 karakter.');
  const now = nowUtcIso();
  let closed!: CashierShiftRecord;
  let summary!: CashierShiftSummary;
  await database.transaction(
    'rw',
    [
      database.cashier_shifts,
      database.transactions,
      database.refunds,
      database.outbox,
      database.audit_logs,
      database.sync_state,
    ],
    async () => {
      const shift = await database.cashier_shifts.get(input.shiftId);
      if (!shift) throw new Error('Shift tidak ditemukan.');
      if (shift.status !== 'open') throw new Error('Shift ini sudah ditutup.');
      if (actor.role !== 'admin' && shift.cashier_id !== actor.actorId) {
        throw new Error('Kasir hanya dapat menutup shift miliknya sendiri.');
      }
      const { transactions, refunds } = await loadShiftWindowTransactionsAndRefunds(
        [{ ...shift, closed_at: now }],
        database,
      );
      summary = computeShiftSummary({ ...shift, closed_at: now }, transactions, refunds);
      closed = {
        ...shift,
        status: 'closed',
        closed_at: now,
        closed_by_id: actor.actorId,
        counted_cash: input.countedCash,
        expected_cash: summary.expectedCash,
        difference_amount: input.countedCash - summary.expectedCash,
        cash_sales_total: summary.cashSalesTotal,
        cash_received_total: summary.cashReceivedTotal,
        non_cash_sales_total: summary.nonCashSalesTotal,
        transaction_count: summary.transactionCount,
        refund_total: summary.refundTotal,
        cash_refund_total: summary.cashRefundTotal,
        note,
        version: shift.version + 1,
        updated_at: now,
        sync_status: 'pending',
      };
      await database.cashier_shifts.put(closed);
      await enqueueShiftOutbox(database, closed, 'update', now);
      await database.audit_logs.add({
        id: generateId(),
        action: 'shift_closed',
        actor_id: actor.actorId,
        entity_type: 'cashier_shift',
        entity_id: closed.id,
        reason:
          shift.cashier_id === actor.actorId
            ? `Shift ditutup ${shift.cashier_name_snapshot}, selisih Rp${(closed.difference_amount ?? 0).toLocaleString('id-ID')}`
            : `Shift ${shift.cashier_name_snapshot} ditutupkan Admin, selisih Rp${(closed.difference_amount ?? 0).toLocaleString('id-ID')}`,
        metadata: {
          cashier_id: shift.cashier_id,
          closed_by_id: actor.actorId,
          opening_cash: shift.opening_cash,
          counted_cash: input.countedCash,
          expected_cash: summary.expectedCash,
          difference_amount: closed.difference_amount,
          transaction_count: summary.transactionCount,
        },
        created_at: now,
      });
      await refreshPendingCount(database);
    },
  );
  return { shift: closed, summary };
}

/**
 * Mengambil transaksi dan refund yang relevan untuk satu atau beberapa shift
 * memakai indeks (`shift_id`, `[cashier_id+created_at]`, dan `refunds.created_at`)
 * tanpa full-table scan. Bila refund dalam jendela shift merujuk transaksi dari
 * shift sebelumnya, transaksi asal ditarik tepat sasaran lewat `bulkGet`.
 */
async function loadShiftWindowTransactionsAndRefunds(
  targetShifts: ReadonlyArray<
    Pick<CashierShiftRecord, 'id' | 'cashier_id' | 'opened_at' | 'closed_at'>
  >,
  database: PosDatabase,
): Promise<{ transactions: TransactionRecord[]; refunds: RefundRecord[] }> {
  if (targetShifts.length === 0) {
    return { transactions: [], refunds: [] };
  }

  let minOpenedAt = targetShifts[0]!.opened_at;
  let hasOpenEnd = false;
  let maxClosedAt = targetShifts[0]!.closed_at ?? '';
  for (const shift of targetShifts) {
    if (shift.opened_at < minOpenedAt) minOpenedAt = shift.opened_at;
    if (shift.closed_at === null) {
      hasOpenEnd = true;
    } else if (!hasOpenEnd && shift.closed_at > maxClosedAt) {
      maxClosedAt = shift.closed_at;
    }
  }

  const [txBatches, refunds] = await Promise.all([
    Promise.all(
      targetShifts.flatMap((shift) => [
        database.transactions.where('shift_id').equals(shift.id).toArray(),
        database.transactions
          .where('[cashier_id+created_at]')
          .between(
            [shift.cashier_id, shift.opened_at],
            [shift.cashier_id, shift.closed_at ?? Dexie.maxKey],
            true,
            true,
          )
          .toArray(),
      ]),
    ),
    database.refunds
      .where('created_at')
      .between(minOpenedAt, hasOpenEnd ? Dexie.maxKey : maxClosedAt, true, true)
      .toArray(),
  ]);

  const txById = new Map<string, TransactionRecord>();
  for (const batch of txBatches) {
    for (const tx of batch) {
      txById.set(tx.id, tx);
    }
  }

  const missingRefundTxIds = Array.from(
    new Set(
      refunds
        .map((refund) => refund.transaction_id)
        .filter((txId) => !txById.has(txId)),
    ),
  );
  if (missingRefundTxIds.length > 0) {
    const missingTxs = await database.transactions.bulkGet(missingRefundTxIds);
    for (const tx of missingTxs) {
      if (tx) txById.set(tx.id, tx);
    }
  }

  return {
    transactions: Array.from(txById.values()),
    refunds,
  };
}

/**
 * Riwayat shift: kasir hanya melihat shift miliknya, Admin melihat
 * semua shift. Terbaru lebih dulu (terindeks).
 */
export async function listCashierShifts(
  input: ShiftActorInput = {},
  database: PosDatabase = getPosDatabase(),
): Promise<CashierShiftRecord[]> {
  const actor = await assertShiftUsable(input, database);
  if (actor.role === 'admin') {
    return database.cashier_shifts.orderBy('opened_at').reverse().toArray();
  }
  return database.cashier_shifts
    .where('[cashier_id+opened_at]')
    .between([actor.actorId, Dexie.minKey], [actor.actorId, Dexie.maxKey])
    .reverse()
    .toArray();
}

export async function listCashierShiftWorkspace(
  input: ShiftActorInput = {},
  database: PosDatabase = getPosDatabase(),
) {
  const shifts = await listCashierShifts(input, database);
  // Hanya shift terbuka yang membutuhkan ringkasan berjalan; shift tertutup memakai snapshot resmi.
  const openShifts = shifts.filter((shift) => shift.status === 'open');
  const { transactions, refunds } = await loadShiftWindowTransactionsAndRefunds(
    openShifts,
    database,
  );
  return { shifts, transactions, refunds };
}

/** Shift terbuka milik aktor saat ini, bila ada (memakai indeks komposit `[cashier_id+status]`). */
export async function getOpenCashierShift(
  input: ShiftActorInput = {},
  database: PosDatabase = getPosDatabase(),
): Promise<CashierShiftRecord | null> {
  const actor = await assertShiftUsable(input, database);
  const open = await database.cashier_shifts
    .where('[cashier_id+status]')
    .equals([actor.actorId, 'open'])
    .toArray();
  open.sort((a, b) => b.opened_at.localeCompare(a.opened_at));
  return open[0] ?? null;
}

/**
 * Ringkasan satu shift. Kasir hanya untuk shift miliknya; Admin untuk
 * semua. Shift terbuka dihitung berjalan dari transaksi/refund saat
 * ini, shift tertutup memakai snapshot resmi saat penutupan.
 */
export async function getCashierShiftSummary(
  shiftId: string,
  input: ShiftActorInput = {},
  database: PosDatabase = getPosDatabase(),
): Promise<CashierShiftWithSummary> {
  const actor = await assertShiftUsable(input, database);
  const shift = await database.cashier_shifts.get(shiftId);
  if (!shift) throw new Error('Shift tidak ditemukan.');
  if (actor.role !== 'admin' && shift.cashier_id !== actor.actorId) {
    throw new Error('Kasir hanya dapat melihat shift miliknya sendiri.');
  }
  if (shift.status === 'closed') {
    return { shift, summary: snapshotShiftSummary(shift) };
  }
  const { transactions, refunds } = await loadShiftWindowTransactionsAndRefunds(
    [shift],
    database,
  );
  return { shift, summary: computeShiftSummary(shift, transactions, refunds) };
}

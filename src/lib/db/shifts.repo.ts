import { assertRolePermission } from '@/features/auth/auth.logic';
import {
  computeShiftSummary,
  snapshotShiftSummary,
  type CashierShiftSummary,
} from '@/lib/cashier-shift';
import { isFeatureEnabled } from '@/lib/feature-flags';
import { generateId, nowUtcIso } from '@/lib/ids';
import { getPosDatabase, type PosDatabase } from './database';
import type { CashierShiftRecord, UserRole } from './schema';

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
      const [transactions, refunds] = await Promise.all([
        database.transactions.toArray(),
        database.refunds.toArray(),
      ]);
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
 * Riwayat shift: kasir hanya melihat shift miliknya, Admin melihat
 * semua shift. Terbaru lebih dulu.
 */
export async function listCashierShifts(
  input: ShiftActorInput = {},
  database: PosDatabase = getPosDatabase(),
): Promise<CashierShiftRecord[]> {
  const actor = await assertShiftUsable(input, database);
  const all = await database.cashier_shifts.toArray();
  return all
    .filter((shift) => actor.role === 'admin' || shift.cashier_id === actor.actorId)
    .sort((a, b) => b.opened_at.localeCompare(a.opened_at));
}

export async function listCashierShiftWorkspace(
  input: ShiftActorInput = {},
  database: PosDatabase = getPosDatabase(),
) {
  const [shifts, transactions, refunds] = await Promise.all([
    listCashierShifts(input, database),
    database.transactions.toArray(),
    database.refunds.toArray(),
  ]);
  return { shifts, transactions, refunds };
}

/** Shift terbuka milik aktor saat ini, bila ada. */
export async function getOpenCashierShift(
  input: ShiftActorInput = {},
  database: PosDatabase = getPosDatabase(),
): Promise<CashierShiftRecord | null> {
  const actor = await assertShiftUsable(input, database);
  const open = await database.cashier_shifts
    .where('cashier_id')
    .equals(actor.actorId)
    .filter((shift) => shift.status === 'open')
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
  const [transactions, refunds] = await Promise.all([
    database.transactions.toArray(),
    database.refunds.toArray(),
  ]);
  return { shift, summary: computeShiftSummary(shift, transactions, refunds) };
}

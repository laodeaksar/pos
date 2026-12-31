import { assertRolePermission } from '@/features/auth/auth.logic';
import { isValidDateKey } from '@/lib/date-range';
import { isFeatureEnabled } from '@/lib/feature-flags';
import { generateId, nowUtcIso } from '@/lib/ids';
import { DEFAULT_LOCAL_ADMIN_ID, getPosDatabase, type PosDatabase } from './database';
import { resolveNextEntityVersion, resolveUniqueIdempotencyKey } from './outbox.helper';
import type {
  CashDrawerMovementRecord,
  DailyExpenseRecord,
  PaymentMethod,
  UserRole,
} from './schema';

export const DAILY_EXPENSE_CATEGORIES = [
  'Listrik / Air / Internet',
  'Plastik & Kemasan',
  'Gaji / Upah Harian',
  'Ongkir & Transport',
  'Perawatan Toko',
  'Konsumsi / Operasional',
  'Lainnya',
] as const;

export interface ExpenseActorInput {
  actor_id?: string;
  actor_role?: UserRole;
  actor_name?: string;
}

export interface RecordDailyExpenseInput extends ExpenseActorInput {
  expenseDate: string;
  category: string;
  amount: number;
  paymentMethod: PaymentMethod;
  note: string;
  /** Bila diisi, sekaligus mencatat kas keluar laci shift terkait agar tidak hitung ganda. */
  linkShiftId?: string | null;
}

export interface UpdateDailyExpenseInput extends ExpenseActorInput {
  expenseId: string;
  expenseDate: string;
  category: string;
  amount: number;
  paymentMethod: PaymentMethod;
  note: string;
}

async function assertExpenseAccess(
  input: ExpenseActorInput,
  database: PosDatabase,
): Promise<{ actorId: string; actorName: string; role: UserRole }> {
  const session = await database.session_meta.get('current');
  const role: UserRole =
    input.actor_role ?? (session?.is_authenticated ? session.last_user_role : 'cashier');
  assertRolePermission(
    role,
    'expenses:manage',
    'Akses ditolak: pengelolaan pengeluaran harian hanya untuk Admin.',
  );
  const settings = await database.settings.get('default');
  if (!isFeatureEnabled(settings, 'flexible_reports_expenses')) {
    throw new Error(
      'Fitur Laporan Rentang Tanggal & Pengeluaran belum aktif di Pengaturan > Fitur.',
    );
  }
  const actorId = input.actor_id ?? session?.last_user_id ?? DEFAULT_LOCAL_ADMIN_ID;
  const actorName = input.actor_name?.trim() || session?.last_user_name || 'Admin';
  return { actorId, actorName, role };
}

function validateExpenseFields(input: {
  expenseDate: string;
  category: string;
  amount: number;
  note: string;
}) {
  if (!isValidDateKey(input.expenseDate)) {
    throw new Error('Tanggal pengeluaran harus berformat YYYY-MM-DD yang valid.');
  }
  if (!Number.isSafeInteger(input.amount) || input.amount <= 0) {
    throw new Error('Nominal pengeluaran harus bilangan bulat Rupiah lebih dari 0.');
  }
  const category = input.category.trim();
  const note = input.note.trim();
  if (!category) throw new Error('Kategori pengeluaran wajib dipilih.');
  if (note.length < 3) throw new Error('Keterangan pengeluaran wajib diisi minimal 3 karakter.');
  return { category: category.slice(0, 80), note: note.slice(0, 300) };
}

async function refreshPendingCount(database: PosDatabase): Promise<void> {
  const pendingCount = await database.outbox.where('status').equals('pending').count();
  await database.sync_state.update('current', { pending_count: pendingCount });
}

async function appendDrawerAdjustment(
  database: PosDatabase,
  params: {
    linkedMovementId: string;
    expenseId: string;
    category: string;
    note: string;
    type: 'cash_in' | 'cash_out';
    amount: number;
    actorId: string;
    actorName: string;
    now: string;
  },
): Promise<{ adjusted: boolean; shiftClosed: boolean; movementId: string | null }> {
  if (params.amount <= 0) {
    return { adjusted: false, shiftClosed: false, movementId: null };
  }
  const originalMovement = await database.cash_drawer_movements.get(params.linkedMovementId);
  if (!originalMovement) {
    return { adjusted: false, shiftClosed: false, movementId: null };
  }
  const shift = await database.cashier_shifts.get(originalMovement.shift_id);
  if (!shift || shift.status !== 'open') {
    return { adjusted: false, shiftClosed: true, movementId: null };
  }
  const movementId = generateId();
  const movement: CashDrawerMovementRecord = {
    id: movementId,
    shift_id: shift.id,
    cashier_id: shift.cashier_id,
    type: params.type,
    amount: params.amount,
    category: params.category.slice(0, 80),
    note: params.note.slice(0, 400),
    expense_id: params.expenseId,
    actor_id: params.actorId,
    actor_name_snapshot: params.actorName,
    created_at: params.now,
    sync_status: 'pending',
  };
  await database.cash_drawer_movements.add(movement);
  await database.outbox.add({
    id: generateId(),
    entity_type: 'cash_drawer_movement',
    entity_id: movementId,
    operation: 'create',
    payload: { ...movement },
    idempotency_key: `cash_drawer_movement:create:${movementId}`,
    attempt_count: 0,
    last_error: null,
    next_retry_at: null,
    created_at: params.now,
    status: 'pending',
  });
  return { adjusted: true, shiftClosed: false, movementId };
}

export async function listExpensesByDateRange(
  startDateKey: string,
  endDateKey: string,
  database: PosDatabase = getPosDatabase(),
): Promise<DailyExpenseRecord[]> {
  if (!isValidDateKey(startDateKey) || !isValidDateKey(endDateKey)) return [];
  const low = startDateKey <= endDateKey ? startDateKey : endDateKey;
  const high = startDateKey <= endDateKey ? endDateKey : startDateKey;
  const rows = await database.daily_expenses
    .where('expense_date')
    .between(low, high, true, true)
    .toArray();
  return rows
    .filter((row) => row.deleted_at === null)
    .sort((a, b) => b.expense_date.localeCompare(a.expense_date) || b.created_at.localeCompare(a.created_at));
}

export async function recordDailyExpense(
  input: RecordDailyExpenseInput,
  database: PosDatabase = getPosDatabase(),
): Promise<DailyExpenseRecord> {
  const actor = await assertExpenseAccess(input, database);
  const { category, note } = validateExpenseFields(input);
  const now = nowUtcIso();
  const expenseId = generateId();
  let record!: DailyExpenseRecord;

  await database.transaction(
    'rw',
    [
      database.daily_expenses,
      database.cashier_shifts,
      database.cash_drawer_movements,
      database.outbox,
      database.audit_logs,
      database.sync_state,
    ],
    async () => {
      let drawerMovementId: string | null = null;
      if (input.linkShiftId && input.paymentMethod === 'cash') {
        const shift = await database.cashier_shifts.get(input.linkShiftId);
        if (shift && shift.status === 'open') {
          const movementId = generateId();
          const movement: CashDrawerMovementRecord = {
            id: movementId,
            shift_id: shift.id,
            cashier_id: shift.cashier_id,
            type: 'cash_out',
            amount: input.amount,
            category,
            note: `Pengeluaran: ${note}`,
            expense_id: expenseId,
            actor_id: actor.actorId,
            actor_name_snapshot: actor.actorName,
            created_at: now,
            sync_status: 'pending',
          };
          await database.cash_drawer_movements.add(movement);
          await database.outbox.add({
            id: generateId(),
            entity_type: 'cash_drawer_movement',
            entity_id: movementId,
            operation: 'create',
            payload: { ...movement },
            idempotency_key: `cash_drawer_movement:create:${movementId}`,
            attempt_count: 0,
            last_error: null,
            next_retry_at: null,
            created_at: now,
            status: 'pending',
          });
          drawerMovementId = movementId;
        }
      }

      record = {
        id: expenseId,
        expense_date: input.expenseDate,
        category,
        amount: input.amount,
        payment_method: input.paymentMethod,
        note,
        drawer_movement_id: drawerMovementId,
        created_by: actor.actorId,
        created_by_name_snapshot: actor.actorName,
        version: 1,
        created_at: now,
        updated_at: now,
        deleted_at: null,
        sync_status: 'pending',
      };
      await database.daily_expenses.add(record);
      const outboxId = generateId();
      const idempotencyKey = await resolveUniqueIdempotencyKey(
        database,
        `daily_expense:create:${record.id}:v1`,
        outboxId,
      );
      await database.outbox.add({
        id: outboxId,
        entity_type: 'daily_expense',
        entity_id: record.id,
        operation: 'create',
        payload: { ...record },
        idempotency_key: idempotencyKey,
        attempt_count: 0,
        last_error: null,
        next_retry_at: null,
        created_at: now,
        status: 'pending',
      });
      await database.audit_logs.add({
        id: generateId(),
        action: 'expense_recorded',
        actor_id: actor.actorId,
        entity_type: 'daily_expense',
        entity_id: record.id,
        reason: `Pengeluaran Rp${record.amount.toLocaleString('id-ID')} (${record.category}): ${record.note}`,
        metadata: {
          expense_date: record.expense_date,
          category: record.category,
          amount: record.amount,
          payment_method: record.payment_method,
          drawer_movement_id: drawerMovementId,
        },
        created_at: now,
      });
      await refreshPendingCount(database);
    },
  );

  return record;
}

export async function updateDailyExpense(
  input: UpdateDailyExpenseInput,
  database: PosDatabase = getPosDatabase(),
): Promise<DailyExpenseRecord> {
  const actor = await assertExpenseAccess(input, database);
  const { category, note } = validateExpenseFields(input);
  const now = nowUtcIso();
  let updated!: DailyExpenseRecord;

  await database.transaction(
    'rw',
    [
      database.daily_expenses,
      database.cashier_shifts,
      database.cash_drawer_movements,
      database.outbox,
      database.audit_logs,
      database.sync_state,
    ],
    async () => {
      const existing = await database.daily_expenses.get(input.expenseId);
      if (!existing || existing.deleted_at !== null) {
        throw new Error('Data pengeluaran tidak ditemukan.');
      }
      const nextVersion = await resolveNextEntityVersion(
        database,
        'daily_expense',
        existing.id,
        existing.version,
      );
      updated = {
        ...existing,
        expense_date: input.expenseDate,
        category,
        amount: input.amount,
        payment_method: input.paymentMethod,
        note,
        version: nextVersion,
        updated_at: now,
        sync_status: 'pending',
      };
      await database.daily_expenses.put(updated);

      let drawerAdjustmentId: string | null = null;
      let shiftClosedDuringEdit = false;
      if (existing.drawer_movement_id) {
        const previousCashAmount = existing.payment_method === 'cash' ? existing.amount : 0;
        const nextCashAmount = updated.payment_method === 'cash' ? updated.amount : 0;
        const delta = nextCashAmount - previousCashAmount;
        if (delta !== 0) {
          const adj = await appendDrawerAdjustment(database, {
            linkedMovementId: existing.drawer_movement_id,
            expenseId: existing.id,
            category: updated.category,
            note: `Koreksi pengeluaran: ${updated.note}`,
            type: delta > 0 ? 'cash_out' : 'cash_in',
            amount: Math.abs(delta),
            actorId: actor.actorId,
            actorName: actor.actorName,
            now,
          });
          drawerAdjustmentId = adj.movementId;
          shiftClosedDuringEdit = adj.shiftClosed;
        }
      }

      const outboxId = generateId();
      const idempotencyKey = await resolveUniqueIdempotencyKey(
        database,
        `daily_expense:update:${updated.id}:v${updated.version}`,
        outboxId,
      );
      await database.outbox.add({
        id: outboxId,
        entity_type: 'daily_expense',
        entity_id: updated.id,
        operation: 'update',
        payload: { ...updated },
        idempotency_key: idempotencyKey,
        attempt_count: 0,
        last_error: null,
        next_retry_at: null,
        created_at: now,
        status: 'pending',
      });
      await database.audit_logs.add({
        id: generateId(),
        action: 'expense_updated',
        actor_id: actor.actorId,
        entity_type: 'daily_expense',
        entity_id: updated.id,
        reason: `Perubahan pengeluaran Rp${existing.amount.toLocaleString('id-ID')} -> Rp${updated.amount.toLocaleString('id-ID')} (${updated.category})`,
        metadata: {
          previous_amount: existing.amount,
          new_amount: updated.amount,
          previous_payment_method: existing.payment_method,
          new_payment_method: updated.payment_method,
          drawer_adjustment_movement_id: drawerAdjustmentId,
          shift_already_closed: shiftClosedDuringEdit,
        },
        created_at: now,
      });
      await refreshPendingCount(database);
    },
  );

  return updated;
}

export async function softDeleteDailyExpense(
  expenseId: string,
  reason: string,
  input: ExpenseActorInput = {},
  database: PosDatabase = getPosDatabase(),
): Promise<DailyExpenseRecord> {
  const actor = await assertExpenseAccess(input, database);
  const trimmedReason = reason.trim();
  if (trimmedReason.length < 3) {
    throw new Error('Alasan penghapusan pengeluaran wajib diisi minimal 3 karakter.');
  }
  const now = nowUtcIso();
  let deleted!: DailyExpenseRecord;

  await database.transaction(
    'rw',
    [
      database.daily_expenses,
      database.cashier_shifts,
      database.cash_drawer_movements,
      database.outbox,
      database.audit_logs,
      database.sync_state,
    ],
    async () => {
      const existing = await database.daily_expenses.get(expenseId);
      if (!existing || existing.deleted_at !== null) {
        throw new Error('Data pengeluaran tidak ditemukan.');
      }
      const nextVersion = await resolveNextEntityVersion(
        database,
        'daily_expense',
        existing.id,
        existing.version,
      );
      deleted = {
        ...existing,
        deleted_at: now,
        version: nextVersion,
        updated_at: now,
        sync_status: 'pending',
      };
      await database.daily_expenses.put(deleted);

      let drawerReversalId: string | null = null;
      let shiftClosedDuringDelete = false;
      if (existing.drawer_movement_id && existing.payment_method === 'cash') {
        const rev = await appendDrawerAdjustment(database, {
          linkedMovementId: existing.drawer_movement_id,
          expenseId: existing.id,
          category: existing.category,
          note: `Pembatalan pengeluaran (${trimmedReason}): ${existing.note}`,
          type: 'cash_in',
          amount: existing.amount,
          actorId: actor.actorId,
          actorName: actor.actorName,
          now,
        });
        drawerReversalId = rev.movementId;
        shiftClosedDuringDelete = rev.shiftClosed;
      }

      const outboxId = generateId();
      const idempotencyKey = await resolveUniqueIdempotencyKey(
        database,
        `daily_expense:delete:${deleted.id}:v${deleted.version}`,
        outboxId,
      );
      await database.outbox.add({
        id: outboxId,
        entity_type: 'daily_expense',
        entity_id: deleted.id,
        operation: 'delete',
        payload: { ...deleted },
        idempotency_key: idempotencyKey,
        attempt_count: 0,
        last_error: null,
        next_retry_at: null,
        created_at: now,
        status: 'pending',
      });
      await database.audit_logs.add({
        id: generateId(),
        action: 'expense_deleted',
        actor_id: actor.actorId,
        entity_type: 'daily_expense',
        entity_id: deleted.id,
        reason: `Pengeluaran dihapus (${trimmedReason}): Rp${existing.amount.toLocaleString('id-ID')} ${existing.note}`,
        metadata: {
          amount: existing.amount,
          category: existing.category,
          drawer_reversal_movement_id: drawerReversalId,
          shift_already_closed: shiftClosedDuringDelete,
        },
        created_at: now,
      });
      await refreshPendingCount(database);
    },
  );

  return deleted;
}

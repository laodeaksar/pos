import { assertRolePermission } from '@/features/auth/auth.logic';
import { creditStatusFor } from '@/lib/customer-credit';
import { isFeatureEnabled } from '@/lib/feature-flags';
import { generateId, nowUtcIso } from '@/lib/ids';
import { defaultCreditDueDate } from '@/lib/due-date';
import {
  PHONE_ERROR_MESSAGE,
  isValidIndonesianPhone,
  normalizeStoredPhone,
} from '@/lib/phone';
import { getPosDatabase, type PosDatabase } from './database';
import { resolveNextEntityVersion, resolveUniqueIdempotencyKey } from './outbox.helper';
import type {
  CreditCustomerRecord,
  CreditPaymentRecord,
  CustomerCreditRecord,
  PaymentMethod,
  UserRole,
} from './schema';

export interface CreditCustomerInput {
  name: string;
  phone?: string | null;
  is_active?: boolean;
  actor_role?: UserRole;
  actor_id?: string;
}

async function resolveActor(
  input: { actor_role?: UserRole; actor_id?: string },
  database: PosDatabase,
): Promise<{ role: UserRole; actorId: string }> {
  const session = await database.session_meta.get('current');
  return {
    role: input.actor_role ?? (session?.is_authenticated ? session.last_user_role : 'cashier'),
    actorId: input.actor_id ?? session?.last_user_id ?? 'admin',
  };
}

/**
 * Selama saklar Utang Pelanggan mati seluruh logika utang ditolak di
 * repository (bukan hanya UI disembunyikan); data utang lama tidak dihapus.
 * Satu-satunya pengecualian adalah penyesuaian refund atas utang yang
 * sudah tercatat (lihat refunds.repo), agar riwayat tidak tertinggal.
 */
async function assertCreditEnabled(database: PosDatabase): Promise<void> {
  const settings = await database.settings.get('default');
  if (!isFeatureEnabled(settings, 'customer_credit')) {
    throw new Error('Fitur Utang Pelanggan belum aktif di Pengaturan > Fitur.');
  }
}

/** Kasir/Admin boleh mencatat pelanggan, utang transaksi, dan cicilan. */
async function assertCreditRecordable(
  input: { actor_role?: UserRole; actor_id?: string },
  database: PosDatabase,
): Promise<{ actorId: string; role: UserRole }> {
  const { role, actorId } = await resolveActor(input, database);
  assertRolePermission(
    role,
    'credits:record',
    'Akses ditolak: pencatatan utang hanya untuk Admin/Kasir yang masuk.',
  );
  await assertCreditEnabled(database);
  return { actorId, role };
}

/** Utang manual, koreksi, dan hapus utang/pelanggan khusus Admin. */
async function assertCreditManageable(
  input: { actor_role?: UserRole; actor_id?: string },
  database: PosDatabase,
): Promise<{ actorId: string }> {
  const { role, actorId } = await resolveActor(input, database);
  assertRolePermission(
    role,
    'credits:manage',
    'Hanya Admin yang dapat mencatat utang manual, mengoreksi, atau menghapus utang.',
  );
  await assertCreditEnabled(database);
  return { actorId };
}

export function validateCreditCustomerInput(input: CreditCustomerInput): {
  name: string;
  phone: string | null;
} {
  const name = input.name.trim();
  if (name.length < 2) throw new Error('Nama pelanggan utang minimal 2 karakter.');
  if (name.length > 120) throw new Error('Nama pelanggan utang maksimal 120 karakter.');
  const rawPhone = input.phone?.trim() ?? '';
  if (rawPhone && !isValidIndonesianPhone(rawPhone)) {
    throw new Error(PHONE_ERROR_MESSAGE);
  }
  const phone = normalizeStoredPhone(rawPhone);
  return { name, phone };
}

export async function listCreditCustomers(
  options?: { includeInactive?: boolean },
  database: PosDatabase = getPosDatabase(),
): Promise<CreditCustomerRecord[]> {
  const all = await database.credit_customers.toArray();
  return all
    .filter((c) => c.deleted_at === null && (options?.includeInactive ? true : c.is_active))
    .sort((a, b) => a.name.localeCompare(b.name, 'id'));
}

export async function listCustomerCredits(
  options?: { includeDeleted?: boolean },
  database: PosDatabase = getPosDatabase(),
): Promise<CustomerCreditRecord[]> {
  const all = await database.customer_credits.toArray();
  return all
    .filter((credit) => options?.includeDeleted || credit.deleted_at === null)
    .sort((a, b) => b.created_at.localeCompare(a.created_at));
}

export async function getActiveCreditByTransactionId(
  transactionId: string,
  database: PosDatabase = getPosDatabase(),
): Promise<CustomerCreditRecord | null> {
  const rows = await database.customer_credits
    .where('transaction_id')
    .equals(transactionId)
    .toArray();
  return rows.find((row) => row.deleted_at === null) ?? null;
}

export async function listCreditPaymentsForCredit(
  creditId: string,
  database: PosDatabase = getPosDatabase(),
): Promise<CreditPaymentRecord[]> {
  const rows = await database.credit_payments.where('credit_id').equals(creditId).toArray();
  return rows.sort((a, b) => a.created_at.localeCompare(b.created_at));
}

export async function listAllCreditPayments(
  database: PosDatabase = getPosDatabase(),
): Promise<CreditPaymentRecord[]> {
  return database.credit_payments.orderBy('created_at').toArray();
}

async function refreshPendingCount(database: PosDatabase): Promise<void> {
  const pendingCount = await database.outbox.where('status').equals('pending').count();
  await database.sync_state.update('current', { pending_count: pendingCount });
}

export async function enqueueCreditCustomerOutbox(
  database: PosDatabase,
  record: CreditCustomerRecord,
  operation: 'create' | 'update' | 'delete',
  now: string,
): Promise<void> {
  const outboxId = generateId();
  const idempotencyKey = await resolveUniqueIdempotencyKey(
    database,
    `credit_customer:${operation}:${record.id}:v${record.version}`,
    outboxId,
  );
  await database.outbox.add({
    id: outboxId,
    entity_type: 'credit_customer',
    entity_id: record.id,
    operation,
    payload: { ...record },
    idempotency_key: idempotencyKey,
    attempt_count: 0,
    last_error: null,
    next_retry_at: null,
    created_at: now,
    status: 'pending',
  });
}

async function enqueueCreditOutbox(
  database: PosDatabase,
  record: CustomerCreditRecord,
  operation: 'create' | 'update' | 'delete',
  now: string,
): Promise<void> {
  const outboxId = generateId();
  const idempotencyKey = await resolveUniqueIdempotencyKey(
    database,
    `customer_credit:${operation}:${record.id}:v${record.version}`,
    outboxId,
  );
  await database.outbox.add({
    id: outboxId,
    entity_type: 'customer_credit',
    entity_id: record.id,
    operation,
    payload: { ...record },
    idempotency_key: idempotencyKey,
    attempt_count: 0,
    last_error: null,
    next_retry_at: null,
    created_at: now,
    status: 'pending',
  });
}

export function buildCreditCustomerRecord(
  input: CreditCustomerInput,
  now: string,
): CreditCustomerRecord {
  const { name, phone } = validateCreditCustomerInput(input);
  return {
    id: generateId(),
    name,
    phone,
    is_active: input.is_active ?? true,
    version: 1,
    created_at: now,
    updated_at: now,
    deleted_at: null,
  };
}

/** Buat pelanggan utang (Kasir boleh, mis. di pembayaran Kasir). */
export async function createCreditCustomer(
  input: CreditCustomerInput,
  database: PosDatabase = getPosDatabase(),
): Promise<CreditCustomerRecord> {
  await assertCreditRecordable(input, database);
  const now = nowUtcIso();
  const record = buildCreditCustomerRecord(input, now);
  await database.transaction(
    'rw',
    [database.credit_customers, database.outbox, database.sync_state],
    async () => {
      await database.credit_customers.add(record);
      await enqueueCreditCustomerOutbox(database, record, 'create', now);
      await refreshPendingCount(database);
    },
  );
  return record;
}

export async function updateCreditCustomer(
  id: string,
  input: CreditCustomerInput,
  database: PosDatabase = getPosDatabase(),
): Promise<CreditCustomerRecord> {
  await assertCreditManageable(input, database);
  const { name, phone } = validateCreditCustomerInput(input);
  const now = nowUtcIso();
  let updated!: CreditCustomerRecord;
  await database.transaction(
    'rw',
    [database.credit_customers, database.outbox, database.sync_state],
    async () => {
      const current = await database.credit_customers.get(id);
      if (!current || current.deleted_at !== null) {
        throw new Error('Pelanggan utang tidak ditemukan.');
      }
      const nextVersion = await resolveNextEntityVersion(
        database,
        'credit_customer',
        id,
        current.version,
      );
      updated = {
        ...current,
        name,
        phone,
        is_active: input.is_active ?? current.is_active,
        version: nextVersion,
        updated_at: now,
      };
      await database.credit_customers.put(updated);
      await enqueueCreditCustomerOutbox(database, updated, 'update', now);
      await refreshPendingCount(database);
    },
  );
  return updated;
}

export async function softDeleteCreditCustomer(
  id: string,
  database: PosDatabase = getPosDatabase(),
  actorRole?: UserRole,
): Promise<void> {
  await assertCreditManageable({ actor_role: actorRole }, database);
  const now = nowUtcIso();
  await database.transaction(
    'rw',
    [database.credit_customers, database.outbox, database.sync_state],
    async () => {
      const current = await database.credit_customers.get(id);
      if (!current || current.deleted_at !== null) {
        throw new Error('Pelanggan utang tidak ditemukan.');
      }
      const nextVersion = await resolveNextEntityVersion(
        database,
        'credit_customer',
        id,
        current.version,
      );
      const next: CreditCustomerRecord = {
        ...current,
        is_active: false,
        version: nextVersion,
        updated_at: now,
        deleted_at: now,
      };
      await database.credit_customers.put(next);
      await enqueueCreditCustomerOutbox(database, next, 'delete', now);
      await refreshPendingCount(database);
    },
  );
}

export interface ManualCreditInput {
  customerId?: string | null;
  newCustomer?: { name: string; phone?: string | null } | null;
  amount: number;
  /** Jatuh tempo `YYYY-MM-DD`; kosong = 7 hari dari sekarang. */
  dueDate?: string | null;
  note?: string;
  actor_role?: UserRole;
  actor_id?: string;
}

/** Catat utang manual khusus Admin (tanpa transaksi penjualan). */
export async function createManualCredit(
  input: ManualCreditInput,
  database: PosDatabase = getPosDatabase(),
): Promise<CustomerCreditRecord> {
  const { actorId } = await assertCreditManageable(input, database);
  if (!Number.isSafeInteger(input.amount) || input.amount <= 0) {
    throw new Error('Nominal utang manual harus bilangan bulat lebih dari 0.');
  }
  if (!input.customerId && !input.newCustomer?.name?.trim()) {
    throw new Error('Pilih pelanggan atau isi nama pelanggan baru untuk utang manual.');
  }
  const now = nowUtcIso();
  let saved!: CustomerCreditRecord;
  await database.transaction(
    'rw',
    [
      database.credit_customers,
      database.customer_credits,
      database.outbox,
      database.audit_logs,
      database.sync_state,
    ],
    async () => {
      let customer: CreditCustomerRecord;
      if (input.customerId) {
        const found = await database.credit_customers.get(input.customerId);
        if (!found || found.deleted_at !== null || !found.is_active) {
          throw new Error('Pelanggan utang yang dipilih sudah tidak tersedia.');
        }
        customer = found;
      } else {
        customer = buildCreditCustomerRecord(input.newCustomer!, now);
        await database.credit_customers.add(customer);
        await enqueueCreditCustomerOutbox(database, customer, 'create', now);
      }
      saved = {
        id: generateId(),
        customer_id: customer.id,
        customer_name_snapshot: customer.name,
        transaction_id: null,
        source: 'manual',
        principal_amount: input.amount,
        outstanding_amount: input.amount,
        status: 'unpaid',
        due_date: input.dueDate ?? defaultCreditDueDate(),
        note: input.note?.trim() || null,
        created_by: actorId,
        version: 1,
        created_at: now,
        updated_at: now,
        deleted_at: null,
      };
      await database.customer_credits.add(saved);
      await enqueueCreditOutbox(database, saved, 'create', now);
      await database.audit_logs.add({
        id: generateId(),
        action: 'credit_recorded',
        actor_id: actorId,
        entity_type: 'customer_credit',
        entity_id: saved.id,
        reason: `Utang manual ${customer.name}`,
        metadata: { customer_id: customer.id, principal_amount: input.amount, source: 'manual' },
        created_at: now,
      });
      await refreshPendingCount(database);
    },
  );
  return saved;
}

/** Admin mengatur/mengubah jatuh tempo utang pelanggan (null = tanpa tempo). */
export async function updateCreditDueDate(
  input: { creditId: string; dueDate: string | null; actor_role?: UserRole; actor_id?: string },
  database: PosDatabase = getPosDatabase(),
): Promise<CustomerCreditRecord> {
  const { actorId } = await assertCreditManageable(input, database);
  if (input.dueDate !== null && !/^\d{4}-\d{2}-\d{2}$/.test(input.dueDate)) {
    throw new Error('Jatuh tempo harus berupa tanggal yang valid.');
  }
  const now = nowUtcIso();
  let saved!: CustomerCreditRecord;
  await database.transaction(
    'rw',
    [database.customer_credits, database.outbox, database.audit_logs, database.sync_state],
    async () => {
      const current = await database.customer_credits.get(input.creditId);
      if (!current || current.deleted_at !== null) {
        throw new Error('Utang pelanggan tidak ditemukan.');
      }
      const nextVersion = await resolveNextEntityVersion(
        database,
        'customer_credit',
        current.id,
        current.version,
      );
      saved = {
        ...current,
        due_date: input.dueDate,
        version: nextVersion,
        updated_at: now,
      };
      await database.customer_credits.put(saved);
      await enqueueCreditOutbox(database, saved, 'update', now);
      await database.audit_logs.add({
        id: generateId(),
        action: 'credit_recorded',
        actor_id: actorId,
        entity_type: 'customer_credit',
        entity_id: saved.id,
        reason: `Jatuh tempo utang ${saved.customer_name_snapshot} diubah`,
        metadata: { due_date: input.dueDate },
        created_at: now,
      });
      await refreshPendingCount(database);
    },
  );
  return saved;
}

export interface CreditPaymentInput {
  creditId: string;
  amount: number;
  paymentMethod: PaymentMethod;
  note?: string;
  actor_role?: UserRole;
  actor_id?: string;
}

/**
 * Catat pembayaran cicilan (Kasir/Admin). Nominal melebihi sisa ditolak;
 * sisa nol berarti lunas. Pembayaran adalah riwayat append-only dan
 * entitas outbox tersendiri; server memverifikasi ulang sisanya.
 */
export async function recordCreditPayment(
  input: CreditPaymentInput,
  database: PosDatabase = getPosDatabase(),
): Promise<CreditPaymentRecord> {
  const { actorId } = await assertCreditRecordable(input, database);
  if (!Number.isSafeInteger(input.amount) || input.amount <= 0) {
    throw new Error('Nominal pembayaran cicilan harus bilangan bulat lebih dari 0.');
  }
  const now = nowUtcIso();
  let saved!: CreditPaymentRecord;
  await database.transaction(
    'rw',
    [
      database.customer_credits,
      database.credit_payments,
      database.outbox,
      database.audit_logs,
      database.sync_state,
    ],
    async () => {
      const credit = await database.customer_credits.get(input.creditId);
      if (!credit || credit.deleted_at !== null) {
        throw new Error('Utang tidak ditemukan atau sudah dihapus Admin.');
      }
      if (credit.outstanding_amount <= 0) {
        throw new Error('Utang ini sudah lunas.');
      }
      if (input.amount > credit.outstanding_amount) {
        throw new Error(
          `Pembayaran melebihi sisa utang. Sisa utang ${credit.customer_name_snapshot} adalah Rp${credit.outstanding_amount.toLocaleString('id-ID')}.`,
        );
      }
      const outstandingAfter = credit.outstanding_amount - input.amount;
      saved = {
        id: generateId(),
        credit_id: credit.id,
        customer_id: credit.customer_id,
        kind: 'installment',
        amount: input.amount,
        excess_amount: 0,
        outstanding_after: outstandingAfter,
        payment_method: input.paymentMethod,
        refund_id: null,
        actor_id: actorId,
        note: input.note?.trim() || null,
        created_at: now,
        sync_status: 'pending',
      };
      await database.credit_payments.add(saved);
      // Sisa berubah tanpa menaikkan version definisi utang (version khusus
      // koreksi/hapus Admin, seperti saldo poin pada member).
      await database.customer_credits.update(credit.id, {
        outstanding_amount: outstandingAfter,
        status: creditStatusFor(credit.principal_amount, outstandingAfter),
        updated_at: now,
      });
      await database.outbox.add({
        id: generateId(),
        entity_type: 'credit_payment',
        entity_id: saved.id,
        operation: 'create',
        payload: { ...saved },
        idempotency_key: saved.id,
        attempt_count: 0,
        last_error: null,
        next_retry_at: null,
        created_at: now,
        status: 'pending',
      });
      await database.audit_logs.add({
        id: generateId(),
        action: 'credit_payment',
        actor_id: actorId,
        entity_type: 'customer_credit',
        entity_id: credit.id,
        reason: `Cicilan utang ${credit.customer_name_snapshot}`,
        metadata: {
          payment_id: saved.id,
          amount: input.amount,
          outstanding_after: outstandingAfter,
          payment_method: input.paymentMethod,
        },
        created_at: now,
      });
      await refreshPendingCount(database);
    },
  );
  return saved;
}

export interface CorrectCreditInput {
  creditId: string;
  /** Pokok utang hasil koreksi; sisa dihitung ulang dari pembayaran tercatat. */
  principalAmount: number;
  reason: string;
  actor_role?: UserRole;
  actor_id?: string;
}

/**
 * Koreksi pokok utang khusus Admin dengan alasan wajib, tercatat audit.
 * Pokok hasil koreksi tidak boleh lebih kecil dari yang sudah dibayar/
 * disesuaikan refund, agar sisa tidak pernah negatif.
 */
export async function correctCustomerCredit(
  input: CorrectCreditInput,
  database: PosDatabase = getPosDatabase(),
): Promise<CustomerCreditRecord> {
  const { actorId } = await assertCreditManageable(input, database);
  if (!Number.isSafeInteger(input.principalAmount) || input.principalAmount < 0) {
    throw new Error('Pokok utang hasil koreksi harus bilangan bulat minimal 0.');
  }
  const reason = input.reason.trim();
  if (reason.length < 3) throw new Error('Alasan koreksi utang wajib diisi (minimal 3 karakter).');
  const now = nowUtcIso();
  let updated!: CustomerCreditRecord;
  await database.transaction(
    'rw',
    [
      database.customer_credits,
      database.credit_payments,
      database.outbox,
      database.audit_logs,
      database.sync_state,
    ],
    async () => {
      const credit = await database.customer_credits.get(input.creditId);
      if (!credit || credit.deleted_at !== null) {
        throw new Error('Utang tidak ditemukan atau sudah dihapus Admin.');
      }
      const payments = await database.credit_payments
        .where('credit_id')
        .equals(credit.id)
        .toArray();
      const alreadyApplied = payments.reduce((sum, payment) => sum + payment.amount, 0);
      if (input.principalAmount < alreadyApplied) {
        throw new Error(
          `Pokok koreksi tidak boleh lebih kecil dari yang sudah dibayar/disesuaikan (Rp${alreadyApplied.toLocaleString('id-ID')}).`,
        );
      }
      const outstanding = input.principalAmount - alreadyApplied;
      const nextVersion = await resolveNextEntityVersion(
        database,
        'customer_credit',
        credit.id,
        credit.version,
      );
      updated = {
        ...credit,
        principal_amount: input.principalAmount,
        outstanding_amount: outstanding,
        status: creditStatusFor(input.principalAmount, outstanding),
        version: nextVersion,
        updated_at: now,
      };
      await database.customer_credits.put(updated);
      await enqueueCreditOutbox(database, updated, 'update', now);
      await database.audit_logs.add({
        id: generateId(),
        action: 'credit_corrected',
        actor_id: actorId,
        entity_type: 'customer_credit',
        entity_id: credit.id,
        reason,
        metadata: {
          customer_id: credit.customer_id,
          principal_before: credit.principal_amount,
          principal_after: input.principalAmount,
          outstanding_after: outstanding,
        },
        created_at: now,
      });
      await refreshPendingCount(database);
    },
  );
  return updated;
}

/** Hapus utang khusus Admin (soft delete, tercatat audit, riwayat tetap). */
export async function softDeleteCustomerCredit(
  creditId: string,
  input: { reason: string; actor_role?: UserRole; actor_id?: string },
  database: PosDatabase = getPosDatabase(),
): Promise<void> {
  const { actorId } = await assertCreditManageable(input, database);
  const reason = input.reason.trim();
  if (reason.length < 3) throw new Error('Alasan menghapus utang wajib diisi (minimal 3 karakter).');
  const now = nowUtcIso();
  await database.transaction(
    'rw',
    [database.customer_credits, database.outbox, database.audit_logs, database.sync_state],
    async () => {
      const credit = await database.customer_credits.get(creditId);
      if (!credit || credit.deleted_at !== null) {
        throw new Error('Utang tidak ditemukan atau sudah dihapus Admin.');
      }
      const nextVersion = await resolveNextEntityVersion(
        database,
        'customer_credit',
        credit.id,
        credit.version,
      );
      const next: CustomerCreditRecord = {
        ...credit,
        version: nextVersion,
        updated_at: now,
        deleted_at: now,
      };
      await database.customer_credits.put(next);
      await enqueueCreditOutbox(database, next, 'delete', now);
      await database.audit_logs.add({
        id: generateId(),
        action: 'credit_deleted',
        actor_id: actorId,
        entity_type: 'customer_credit',
        entity_id: credit.id,
        reason,
        metadata: {
          customer_id: credit.customer_id,
          principal_amount: credit.principal_amount,
          outstanding_amount: credit.outstanding_amount,
        },
        created_at: now,
      });
      await refreshPendingCount(database);
    },
  );
}

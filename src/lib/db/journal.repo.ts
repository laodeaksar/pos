import { assertRolePermission } from '@/features/auth/auth.logic';
import { getAccount, validateManualJournalInput } from '@/lib/accounting';
import { isFeatureEnabled } from '@/lib/feature-flags';
import { generateId, nowUtcIso } from '@/lib/ids';
import { getPosDatabase, type PosDatabase } from './database';
import type {
  CreditPaymentRecord,
  CustomerCreditRecord,
  JournalEntryRecord,
  ProductRecord,
  RefundRecord,
  SupplierPaymentRecord,
  SupplierPurchaseRecord,
  TransactionItemRecord,
  TransactionRecord,
  UserRole,
} from './schema';
import { listLocalHistorySnapshot } from './transactions.repo';

export interface JournalActorInput {
  actor_role?: UserRole;
  actor_id?: string;
}

export interface CreateJournalEntryInput extends JournalActorInput {
  entryDate: string;
  debitAccount: string;
  creditAccount: string;
  amount: number;
  description: string;
}

export interface ReverseJournalEntryInput extends JournalActorInput {
  entryId: string;
  /** Tanggal entri pembalik `YYYY-MM-DD`; bawaan tanggal hari ini. */
  entryDate?: string;
  reason: string;
}

async function assertAccountingManageable(
  input: JournalActorInput,
  database: PosDatabase,
): Promise<{ actorId: string }> {
  const session = await database.session_meta.get('current');
  const role: UserRole =
    input.actor_role ?? (session?.is_authenticated ? session.last_user_role : 'cashier');
  assertRolePermission(
    role,
    'accounting:manage',
    'Jurnal akuntansi hanya dapat dicatat oleh Admin.',
  );
  const actorId = input.actor_id ?? session?.last_user_id ?? '';
  if (!actorId) {
    throw new Error('Silakan masuk terlebih dahulu untuk mencatat jurnal akuntansi.');
  }
  const settings = await database.settings.get('default');
  if (!isFeatureEnabled(settings, 'full_accounting')) {
    throw new Error('Fitur Akuntansi Lengkap belum aktif di Pengaturan > Fitur.');
  }
  return { actorId };
}

async function enqueueJournalOutbox(
  database: PosDatabase,
  record: JournalEntryRecord,
  now: string,
): Promise<void> {
  await database.outbox.add({
    id: generateId(),
    entity_type: 'journal_entry',
    entity_id: record.id,
    operation: 'create',
    payload: { ...record },
    idempotency_key: `journal_entry:create:${record.id}`,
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
 * Mencatat jurnal manual Admin (append-only). Jurnal tersimpan tidak
 * dapat diedit/dihapus; koreksi memakai entri pembalik lalu jurnal
 * baru yang benar. Selama saklar mati repository menolak, bukan hanya
 * UI yang disembunyikan.
 */
export async function createJournalEntry(
  input: CreateJournalEntryInput,
  database: PosDatabase = getPosDatabase(),
): Promise<JournalEntryRecord> {
  const { actorId } = await assertAccountingManageable(input, database);
  const validation = validateManualJournalInput({
    entryDate: input.entryDate,
    debitAccount: input.debitAccount,
    creditAccount: input.creditAccount,
    amount: input.amount,
    description: input.description,
  });
  if (!validation.ok) throw new Error(validation.message);
  const now = nowUtcIso();
  const record: JournalEntryRecord = {
    id: generateId(),
    entry_date: input.entryDate,
    debit_account: input.debitAccount,
    credit_account: input.creditAccount,
    amount: input.amount,
    description: input.description.trim(),
    reversal_of_id: null,
    created_by: actorId,
    created_at: now,
    sync_status: 'pending',
  };
  await database.transaction(
    'rw',
    [database.journal_entries, database.outbox, database.audit_logs, database.sync_state],
    async () => {
      await database.journal_entries.add(record);
      await enqueueJournalOutbox(database, record, now);
      await database.audit_logs.add({
        id: generateId(),
        action: 'journal_created',
        actor_id: actorId,
        entity_type: 'journal_entry',
        entity_id: record.id,
        reason: `Jurnal manual ${record.entry_date}: Debit ${getAccount(record.debit_account)?.label ?? record.debit_account}, Kredit ${getAccount(record.credit_account)?.label ?? record.credit_account}, Rp${record.amount.toLocaleString('id-ID')}`,
        metadata: {
          entry_date: record.entry_date,
          debit_account: record.debit_account,
          credit_account: record.credit_account,
          amount: record.amount,
        },
        created_at: now,
      });
      await refreshPendingCount(database);
    },
  );
  return record;
}

/**
 * Membatalkan jurnal manual dengan entri pembalik (akun debit/kredit
 * tertukar, nominal sama). Jurnal asal tetap tampil apa adanya dan
 * ditandai sudah dibatalkan; entri pembalik sendiri tidak dapat
 * dibatalkan lagi dan satu jurnal hanya dapat dibatalkan sekali.
 */
export async function reverseJournalEntry(
  input: ReverseJournalEntryInput,
  database: PosDatabase = getPosDatabase(),
): Promise<JournalEntryRecord> {
  const { actorId } = await assertAccountingManageable(input, database);
  const reason = input.reason.trim();
  if (reason.length < 3) {
    throw new Error('Alasan pembatalan jurnal wajib diisi (minimal 3 karakter).');
  }
  if (reason.length > 400) {
    throw new Error('Alasan pembatalan jurnal maksimal 400 karakter.');
  }
  const now = nowUtcIso();
  const entryDate = input.entryDate ?? now.slice(0, 10);
  let reversal!: JournalEntryRecord;
  await database.transaction(
    'rw',
    [database.journal_entries, database.outbox, database.audit_logs, database.sync_state],
    async () => {
      const original = await database.journal_entries.get(input.entryId);
      if (!original) throw new Error('Jurnal manual tidak ditemukan.');
      if (original.reversal_of_id) {
        throw new Error('Entri pembalik tidak dapat dibatalkan lagi.');
      }
      const existingReversal = await database.journal_entries
        .where('reversal_of_id')
        .equals(original.id)
        .first();
      if (existingReversal) {
        throw new Error('Jurnal ini sudah dibatalkan dengan entri pembalik.');
      }
      const validation = validateManualJournalInput({
        entryDate,
        debitAccount: original.credit_account,
        creditAccount: original.debit_account,
        amount: original.amount,
        description: reason,
      });
      if (!validation.ok) throw new Error(validation.message);
      reversal = {
        id: generateId(),
        entry_date: entryDate,
        debit_account: original.credit_account,
        credit_account: original.debit_account,
        amount: original.amount,
        description: `Pembalik jurnal ${original.entry_date}: ${reason}`,
        reversal_of_id: original.id,
        created_by: actorId,
        created_at: now,
        sync_status: 'pending',
      };
      await database.journal_entries.add(reversal);
      await enqueueJournalOutbox(database, reversal, now);
      await database.audit_logs.add({
        id: generateId(),
        action: 'journal_reversed',
        actor_id: actorId,
        entity_type: 'journal_entry',
        entity_id: original.id,
        reason: `Jurnal manual ${original.entry_date} dibatalkan: ${reason}`,
        metadata: {
          reversal_entry_id: reversal.id,
          amount: original.amount,
          debit_account: original.debit_account,
          credit_account: original.credit_account,
        },
        created_at: now,
      });
      await refreshPendingCount(database);
    },
  );
  return reversal;
}

export interface LocalAccountingSnapshot {
  transactions: TransactionRecord[];
  items: TransactionItemRecord[];
  refunds: RefundRecord[];
  products: ProductRecord[];
  customerCredits: CustomerCreditRecord[];
  creditPayments: CreditPaymentRecord[];
  supplierPurchases: SupplierPurchaseRecord[];
  supplierPayments: SupplierPaymentRecord[];
  manualEntries: JournalEntryRecord[];
}

export async function loadLocalAccountingSnapshot(
  database: PosDatabase = getPosDatabase(),
): Promise<LocalAccountingSnapshot> {
  const [
    snapshot,
    products,
    customerCredits,
    creditPayments,
    supplierPurchases,
    supplierPayments,
    manualEntries,
  ] = await Promise.all([
    listLocalHistorySnapshot(database),
    database.products.toArray(),
    database.customer_credits.toArray(),
    database.credit_payments.toArray(),
    database.supplier_purchases.toArray(),
    database.supplier_payments.toArray(),
    database.journal_entries.toArray(),
  ]);
  return {
    ...snapshot,
    products,
    customerCredits,
    creditPayments,
    supplierPurchases,
    supplierPayments,
    manualEntries,
  };
}

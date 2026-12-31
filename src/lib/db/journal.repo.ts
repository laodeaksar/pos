import Dexie from 'dexie';
import { assertRolePermission } from '@/features/auth/auth.logic';
import {
  buildAccountingJournal,
  buildCogsCompleteness,
  buildYearEndClosingPreview,
  getAccount,
  validateManualJournalInput,
  type YearEndClosingPreview,
} from '@/lib/accounting';
import { localDateUpperBoundUtcIso } from '@/lib/date-range';
import { isFeatureEnabled } from '@/lib/feature-flags';
import { generateId, nowUtcIso } from '@/lib/ids';
import { getPosDatabase, type PosDatabase } from './database';
import { resolveNextEntityVersion, resolveUniqueIdempotencyKey } from './outbox.helper';
import type {
  CreditPaymentRecord,
  CustomerCreditRecord,
  DailyExpenseRecord,
  JournalEntryRecord,
  ProductRecord,
  RefundRecord,
  SupplierPaymentRecord,
  SupplierPurchaseRecord,
  SupplierReturnRecord,
  TransactionItemRecord,
  TransactionPaymentRecord,
  TransactionRecord,
  UserRole,
} from './schema';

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

async function assertPeriodNotLocked(
  entryDate: string,
  database: PosDatabase,
): Promise<void> {
  const settings = await database.settings.get('default');
  const lockedThrough = settings?.accounting_locked_through ?? null;
  if (lockedThrough && entryDate <= lockedThrough) {
    throw new Error(
      `Periode akuntansi s.d. ${lockedThrough} sudah dikunci lewat tutup buku. Jurnal bertanggal ${entryDate} tidak dapat dicatat; catat koreksi di periode berjalan.`,
    );
  }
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
  await assertPeriodNotLocked(input.entryDate, database);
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
  await assertPeriodNotLocked(entryDate, database);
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

export interface ApproveYearEndClosingInput extends JournalActorInput {
  year: number;
}

/**
 * Menyetujui pratinjau tutup buku: mengunci periode s.d. 31 Desember
 * tahun tersebut dan mencatat snapshotnya di audit log. Saldo awal
 * tahun berikutnya tidak dijurnal ulang karena saldo kumulatif jurnal
 * lama sudah membawanya; jurnal lama tidak diubah. Hanya Admin dan
 * hanya saat saklar Akuntansi Lengkap aktif. Pratinjau yang tidak
 * seimbang ditolak agar periode tidak terkunci di atas angka salah.
 */
export async function approveYearEndClosing(
  input: ApproveYearEndClosingInput,
  database: PosDatabase = getPosDatabase(),
): Promise<YearEndClosingPreview> {
  const { actorId } = await assertAccountingManageable(input, database);
  if (!Number.isSafeInteger(input.year) || input.year < 2000 || input.year > 2100) {
    throw new Error('Tahun tutup buku tidak valid.');
  }
  const settings = await database.settings.get('default');
  const closingDateKey = `${input.year}-12-31`;
  if (
    settings?.accounting_locked_through &&
    settings.accounting_locked_through >= closingDateKey
  ) {
    throw new Error(
      `Periode s.d. ${settings.accounting_locked_through} sudah dikunci sebelumnya.`,
    );
  }
  const snapshot = await loadLocalAccountingSnapshot(database, {
    upToDateKey: closingDateKey,
  });
  // HPP dihitung ulang dari harga beli terakhir saat dibaca, jadi
  // mengunci periode yang HPP-nya belum lengkap akan membiarkan
  // snapshot bergeser begitu harga beli diisi sesudahnya.
  const cogs = buildCogsCompleteness({
    products: snapshot.products,
    transactions: snapshot.transactions,
    items: snapshot.items,
    refunds: snapshot.refunds,
    period: { startDateKey: `${input.year}-01-01`, endDateKey: closingDateKey },
  });
  if (cogs.periodIncomplete) {
    const names = cogs.productsWithoutCost
      .filter((row) => row.soldQuantityInPeriod + row.refundedQuantityInPeriod > 0)
      .map((row) => row.product.name);
    throw new Error(
      `HPP ${input.year} belum lengkap: ${cogs.periodUnavailableQuantity} item dari ${cogs.periodProductCount} produk (${names.join(', ')}) terjual/direfund tanpa harga beli. Lengkapi dulu di kartu Kelengkapan HPP, baru kunci periode.`,
    );
  }
  const { entries } = buildAccountingJournal(snapshot);
  const preview = buildYearEndClosingPreview(entries, input.year);
  if (!preview.balanced) {
    throw new Error(
      'Snapshot tutup buku belum seimbang, jadi periode belum dapat dikunci. Periksa jurnal saldo awal dan data yang belum tersinkron.',
    );
  }
  const now = nowUtcIso();
  await database.transaction(
    'rw',
    [database.settings, database.audit_logs, database.outbox, database.sync_state],
    async () => {
    const current = await database.settings.get('default');
    if (!current) throw new Error('Pengaturan toko belum tersedia di perangkat ini.');
    const nextVersion = await resolveNextEntityVersion(
      database,
      'settings',
      'default',
      current.version,
    );
    const updated = {
      ...current,
      accounting_locked_through: closingDateKey,
      version: nextVersion,
      updated_at: now,
    };
    await database.settings.put(updated);
    const outboxId = generateId();
    const idempotencyKey = await resolveUniqueIdempotencyKey(
      database,
      `settings:update:default:v${updated.version}`,
      outboxId,
    );
    await database.outbox.add({
      id: outboxId,
      entity_type: 'settings',
      entity_id: 'default',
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
      action: 'settings_updated',
      actor_id: actorId,
      entity_type: 'accounting_closing',
      entity_id: closingDateKey,
      reason: `Tutup buku ${input.year} disetujui: periode s.d. ${closingDateKey} dikunci, saldo awal ${input.year + 1} diteruskan dari snapshot Neraca`,
      metadata: {
        kind: 'year_end_closing',
        year: input.year,
        closing_date: closingDateKey,
        opening_date: preview.openingDateKey,
        total_assets: preview.balanceSheet.totalAssets,
        total_liabilities_and_equity: preview.balanceSheet.totalLiabilitiesAndEquity,
        retained_earnings: preview.retainedEarnings,
        total_opening_debit: preview.totalOpeningDebit,
        total_opening_credit: preview.totalOpeningCredit,
        opening_balances: preview.rows
          .filter((row) => row.openingBalance !== 0)
          .map((row) => ({
            account: row.account.code,
            opening_balance: row.openingBalance,
            source_entry_count: row.sourceEntryCount,
          })),
      },
      created_at: now,
    });
    await refreshPendingCount(database);
    },
  );
  return preview;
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
  supplierReturns: SupplierReturnRecord[];
  manualEntries: JournalEntryRecord[];
  dailyExpenses: DailyExpenseRecord[];
  transactionPayments: TransactionPaymentRecord[];
}

export interface LocalAccountingSnapshotOptions {
  /**
   * Batas atas tanggal lokal inklusif (`YYYY-MM-DD`). Transaksi, refund,
   * pembayaran, pembelian, dan jurnal sesudah tanggal ini tidak perlu dibaca.
   */
  upToDateKey?: string;
}

export async function loadLocalAccountingSnapshot(
  database: PosDatabase = getPosDatabase(),
  options: LocalAccountingSnapshotOptions = {},
): Promise<LocalAccountingSnapshot> {
  const upToDateKey = options.upToDateKey;
  const upperIsoExclusive = upToDateKey ? localDateUpperBoundUtcIso(upToDateKey) : null;

  const [
    transactions,
    refunds,
    products,
    customerCredits,
    creditPayments,
    supplierPurchases,
    installmentSupplierPayments,
    manualEntries,
    rawDailyExpenses,
    supplierReturns,
  ] = await Promise.all([
    upperIsoExclusive
      ? database.transactions.where('created_at').below(upperIsoExclusive).reverse().toArray()
      : database.transactions.orderBy('created_at').reverse().toArray(),
    upperIsoExclusive
      ? database.refunds.where('created_at').below(upperIsoExclusive).reverse().toArray()
      : database.refunds.orderBy('created_at').reverse().toArray(),
    database.products.toArray(),
    upperIsoExclusive
      ? database.customer_credits.where('created_at').below(upperIsoExclusive).toArray()
      : database.customer_credits.orderBy('created_at').toArray(),
    database.credit_payments
      .where('[kind+created_at]')
      .between(
        ['installment', Dexie.minKey],
        ['installment', upperIsoExclusive ?? Dexie.maxKey],
        true,
        !upperIsoExclusive,
      )
      .toArray(),
    upToDateKey
      ? database.supplier_purchases.where('purchase_date').belowOrEqual(upToDateKey).toArray()
      : database.supplier_purchases.orderBy('purchase_date').toArray(),
    database.supplier_payments
      .where('[kind+created_at]')
      .between(
        ['installment', Dexie.minKey],
        ['installment', upperIsoExclusive ?? Dexie.maxKey],
        true,
        !upperIsoExclusive,
      )
      .toArray(),
    upToDateKey
      ? database.journal_entries.where('entry_date').belowOrEqual(upToDateKey).toArray()
      : database.journal_entries.orderBy('entry_date').toArray(),
    upToDateKey
      ? database.daily_expenses.where('expense_date').belowOrEqual(upToDateKey).toArray()
      : database.daily_expenses.orderBy('expense_date').toArray(),
    upToDateKey
      ? database.supplier_returns.where('return_date').belowOrEqual(upToDateKey).toArray()
      : database.supplier_returns.orderBy('return_date').toArray(),
  ]);

  const txIds = transactions.map((tx) => tx.id);
  const splitTxIds = transactions.filter((tx) => tx.is_split_payment).map((tx) => tx.id);
  const purchaseIds = supplierPurchases.map((purchase) => purchase.id);

  const [items, transactionPayments, purchasePaymentsForLoaded] = await Promise.all([
    txIds.length === 0
      ? Promise.resolve<TransactionItemRecord[]>([])
      : database.transaction_items.where('transaction_id').anyOf(txIds).toArray(),
    splitTxIds.length === 0
      ? Promise.resolve<TransactionPaymentRecord[]>([])
      : database.transaction_payments.where('transaction_id').anyOf(splitTxIds).toArray(),
    purchaseIds.length === 0
      ? Promise.resolve<SupplierPaymentRecord[]>([])
      : database.supplier_payments.where('purchase_id').anyOf(purchaseIds).toArray(),
  ]);

  const dailyExpenses = rawDailyExpenses.filter((expense) => expense.deleted_at === null);

  // Gabungkan pembayaran awal pembelian dalam periode (untuk metode kas/bank) + cicilan terindeks
  const supplierPaymentMap = new Map<string, SupplierPaymentRecord>();
  for (const payment of purchasePaymentsForLoaded) {
    if (payment.kind === 'initial') {
      supplierPaymentMap.set(payment.id, payment);
    }
  }
  for (const payment of installmentSupplierPayments) {
    supplierPaymentMap.set(payment.id, payment);
  }
  const supplierPayments = Array.from(supplierPaymentMap.values());

  return {
    transactions,
    items,
    refunds,
    products,
    customerCredits,
    creditPayments,
    supplierPurchases,
    supplierPayments,
    supplierReturns,
    manualEntries,
    dailyExpenses,
    transactionPayments,
  };
}

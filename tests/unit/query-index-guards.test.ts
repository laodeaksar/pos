import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { getLocalDateKey } from '@/features/reports/reports.logic';
import {
  isValidDateKey,
  localDateKeyToUtcIsoRange,
  localDateLowerBoundUtcIso,
  localDateUpperBoundUtcIso,
} from '@/lib/date-range';

const ROOT = process.cwd();

function readProjectFile(relPath: string): string {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

describe('Utilitas batas tanggal lokal-ke-UTC untuk kueri indeks B-tree', () => {
  it('memvalidasi format YYYY-MM-DD dan menolak tanggal kalender tidak valid', () => {
    expect(isValidDateKey('2026-12-30')).toBe(true);
    expect(isValidDateKey('2024-02-29')).toBe(true);
    expect(isValidDateKey('2026-02-29')).toBe(false);
    expect(isValidDateKey('2026-13-01')).toBe(false);
    expect(isValidDateKey('2026-12-32')).toBe(false);
    expect(isValidDateKey('30-12-2026')).toBe(false);
  });

  it('menghasilkan rentang setengah-terbuka [startUtcIso, endUtcExclusiveIso) yang persis sama dengan getLocalDateKey', () => {
    const dayKey = '2026-12-31';
    const { startUtcIso, endUtcExclusiveIso } = localDateKeyToUtcIsoRange(dayKey, dayKey);

    expect(startUtcIso).toBe(localDateLowerBoundUtcIso(dayKey));
    expect(endUtcExclusiveIso).toBe(localDateUpperBoundUtcIso(dayKey));
    expect(startUtcIso < endUtcExclusiveIso).toBe(true);

    // Tepat di 00:00:00.000 lokal masuk hari ini; 1 ms sebelumnya milik hari sebelumnya.
    const startMs = Date.parse(startUtcIso);
    const endMs = Date.parse(endUtcExclusiveIso);
    expect(getLocalDateKey(new Date(startMs))).toBe('2026-12-31');
    expect(getLocalDateKey(new Date(startMs - 1))).toBe('2026-12-30');
    expect(getLocalDateKey(new Date(endMs - 1))).toBe('2026-12-31');
    expect(getLocalDateKey(new Date(endMs))).toBe('2027-01-01');
  });

  it('menormalkan urutan terbalik bila startDateKey > endDateKey', () => {
    const forward = localDateKeyToUtcIsoRange('2026-12-01', '2026-12-07');
    const reversed = localDateKeyToUtcIsoRange('2026-12-07', '2026-12-01');
    expect(reversed).toEqual(forward);
  });
});

describe('Penjaga arsitektur query & indeks (anti full-table scan)', () => {
  it('halaman Riwayat, Laporan, dan Akuntansi tidak memakai listLocalHistorySnapshot full-table scan', () => {
    const transactionsPage = readProjectFile('src/features/transactions/TransactionsPage.tsx');
    const reportsPage = readProjectFile('src/features/reports/ReportsPage.tsx');
    const accountingPage = readProjectFile('src/features/accounting/AccountingPage.tsx');

    expect(transactionsPage).not.toContain('listLocalHistorySnapshot');
    expect(transactionsPage).toContain('listHistorySnapshotByDateRange');
    expect(transactionsPage).toContain('listHistorySnapshotByTransactionIds');

    expect(reportsPage).not.toContain('listLocalHistorySnapshot');
    expect(reportsPage).toContain('listHistorySnapshotByDateRange');

    expect(accountingPage).not.toContain('listLocalHistorySnapshot');
    expect(accountingPage).toContain('upToDateKey');
  });

  it('ringkasan outbox, backup counts, antrean audit log, dan shift kasir bebas full-table scan', () => {
    const txRepo = readProjectFile('src/lib/db/transactions.repo.ts');
    const backupRepo = readProjectFile('src/lib/db/backup.repo.ts');
    const syncRepo = readProjectFile('src/lib/db/sync.repo.ts');
    const shiftsRepo = readProjectFile('src/lib/db/shifts.repo.ts');
    const accountingLib = readProjectFile('src/lib/accounting.ts');

    // getSyncStateSummary & getLocalDatabaseCounts memakai index status count, bukan outbox.toArray()
    const syncSummaryBlock = txRepo.slice(
      txRepo.indexOf('export async function getSyncStateSummary'),
      txRepo.indexOf('export interface LocalHistorySnapshot'),
    );
    expect(syncSummaryBlock).not.toContain('outbox.toArray()');
    expect(syncSummaryBlock).toContain(".where('status')");

    const backupCountsBlock = backupRepo.slice(
      backupRepo.indexOf('export async function getLocalDatabaseCounts'),
      backupRepo.indexOf('export async function exportLocalBackup'),
    );
    expect(backupCountsBlock).not.toContain('outbox.toArray()');
    expect(backupCountsBlock).toContain(".where('status')");

    // enqueueUnsyncedAuditLogs memakai indeks komposit [sync_status+created_at]
    const enqueueAuditBlock = syncRepo.slice(
      syncRepo.indexOf('export async function enqueueUnsyncedAuditLogs'),
      syncRepo.indexOf('export async function getNextOutboxBatch'),
    );
    expect(enqueueAuditBlock).toContain("[sync_status+created_at]");
    expect(enqueueAuditBlock).not.toContain("orderBy('created_at').toArray()");

    // shifts.repo tidak lagi memanggil transactions.toArray(), refunds.toArray(), cashier_shifts.toArray()
    expect(shiftsRepo).not.toContain('database.transactions.toArray()');
    expect(shiftsRepo).not.toContain('database.refunds.toArray()');
    expect(shiftsRepo).not.toContain('database.cashier_shifts.toArray()');
    expect(shiftsRepo).toContain("where('[cashier_id+status]')");
    expect(shiftsRepo).toContain("where('[cashier_id+opened_at]')");

    // buildAccountingJournal memakai Map O(1), bukan linear .find() di dalam loop supplier
    expect(accountingLib).toContain('initialPaymentByPurchaseId');
    expect(accountingLib).toContain('purchaseById');
  });

  it('migrasi Supabase 0024 lengkap, idempoten (if not exists), dan non-destruktif', () => {
    const sql = readProjectFile('supabase/migrations/0024_query_performance_indexes.sql');
    const lower = sql.toLowerCase();

    const expectedIndexes = [
      'idx_tx_items_store_tx',
      'idx_transactions_store_payment_created',
      'idx_transactions_store_status_created',
      'idx_transactions_store_cashier_created',
      'idx_refunds_store_created',
      'idx_stock_movements_store_product_created',
      'idx_customer_credits_store_status_due',
      'idx_supplier_purchases_store_status_due',
      'idx_supplier_purchases_store_date',
      'idx_credit_payments_store_kind_created',
      'idx_supplier_payments_store_kind_created',
    ];
    for (const indexName of expectedIndexes) {
      expect(sql).toContain(`create index if not exists ${indexName}`);
    }

    // Pastikan tidak ada DDL destruktif
    expect(lower).not.toMatch(/\bdrop\s+(table|index|column)\b/);
    expect(lower).not.toMatch(/\btruncate\b/);
    expect(lower).not.toMatch(/\bdelete\s+from\b/);
  });

  it('SupabaseSyncStore menyaring audit_logs dengan kursor waktu dan menarik batch item secara paralel', () => {
    const syncStore = readProjectFile('src/server/sync.store.ts');
    expect(syncStore).toContain('created_at=gt.');
    expect(syncStore).toContain('audit_logs?${storeFilter}${createdFilter}');
    expect(syncStore).toContain('txIdChunks.map');
    expect(syncStore).toContain('purchaseIdChunks.map');
    expect(syncStore).toContain('options?.historyOnly');
    expect(syncStore).toContain('getExistingReceipts');
    expect(syncStore).toContain('getProductsByIds');
    expect(syncStore).toContain('getBundlesByIds');
  });

  it('products.repo memakai kueri berindeks untuk SKU/barcode, bukan full-table scan toArray()', () => {
    const productsRepo = readProjectFile('src/lib/db/products.repo.ts');
    const lookupAndWriteSlice = productsRepo.slice(
      productsRepo.indexOf('export async function findProductByCode'),
    );
    expect(lookupAndWriteSlice).not.toContain('database.products.toArray()');
    expect(lookupAndWriteSlice).toContain(".where('sku').equalsIgnoreCase");
    expect(lookupAndWriteSlice).toMatch(/\.where\('barcode'\)\s*\.equalsIgnoreCase/);
  });

  it('SyncProvider memakai getSyncBadgeCounts ringan dan sync.queries memakai kunci stabil + AbortSignal', () => {
    const syncProvider = readProjectFile('src/features/sync/SyncProvider.tsx');
    const syncQueries = readProjectFile('src/features/sync/sync.queries.ts');
    expect(syncProvider).toContain('getSyncBadgeCounts');
    expect(syncProvider).not.toContain('getOutboxOverview');
    expect(syncProvider).not.toContain('onSettled');
    expect(syncQueries).toContain('queryKey: queryKeys.syncStatus');
    expect(syncQueries).toContain('({ signal }) => fetchSyncServerStatus(signal)');
  });

  it('migrasi Supabase 0029 lengkap, idempoten (if not exists), dan non-destruktif', () => {
    const sql = readProjectFile('supabase/migrations/0029_query_optimization_indexes.sql');
    const lower = sql.toLowerCase();

    const expectedIndexes = [
      'idx_supplier_returns_store_synced',
      'idx_tx_items_store_tx',
      'idx_supplier_purchase_items_store_purchase',
      'idx_supplier_payments_store_purchase',
      'idx_supplier_return_items_store_product',
      'idx_stock_movements_store_tx',
      'idx_stock_movements_store_return',
      'idx_customer_credits_store_tx',
      'idx_point_ledger_store_tx',
    ];
    for (const indexName of expectedIndexes) {
      expect(sql).toContain(`create index if not exists ${indexName}`);
    }
    expect(lower).not.toMatch(/\bdrop\s+(table|index|column)\b/);
    expect(lower).not.toMatch(/\btruncate\b/);
    expect(lower).not.toMatch(/\bdelete\s+from\b/);
  });
});

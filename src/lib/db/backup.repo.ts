import { assertRolePermission } from '@/features/auth/auth.logic';
import {
  BACKUP_SCHEMA_VERSION,
  backupFileSchema,
  buildBackupFilename,
  summarizeBackupPayload,
  type BackupPayload,
  type BackupPreviewSummary,
} from '@/features/settings/backup.schema';
import { generateId, nowUtcIso } from '@/lib/ids';
import { hasPackUnit, normalizeProductSaleMode, resolveProductSaleMode } from '@/lib/pack';
import { stripSearchTermsDeep, stripSearchTermsList } from '@/lib/search-index';
import { normalizeBaseUnit } from '@/lib/unit';
import { APP_VERSION } from '@/lib/version';
import { DEFAULT_LOCAL_ADMIN_ID, getPosDatabase, type PosDatabase } from './database';
import type { AuditLogRecord, OutboxRecord, UserRole } from './schema';

export interface LocalDatabaseCounts {
  categoriesCount: number;
  productsCount: number;
  stockMovementsCount: number;
  transactionsCount: number;
  refundsCount: number;
  unsyncedOutboxCount: number;
  openConflictCount: number;
  auditLogsCount: number;
}

export interface ExportedBackupResult {
  payload: BackupPayload;
  jsonString: string;
  filename: string;
  summary: BackupPreviewSummary;
}

export interface BackupRestoreResult {
  restoredAt: string;
  summary: BackupPreviewSummary;
  pendingSyncCount: number;
}

const SENSITIVE_KEY_PATTERN = /password|token|secret|service_role|pin_hash|pin_salt/i;

function sanitizeRecordMetadata(obj: Record<string, unknown>): Record<string, unknown> {
  const clean: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(obj)) {
    if (SENSITIVE_KEY_PATTERN.test(key)) continue;
    clean[key] = value;
  }
  return clean;
}

export async function getLocalDatabaseCounts(
  database: PosDatabase = getPosDatabase(),
): Promise<LocalDatabaseCounts> {
  const [
    categoriesCount,
    productsCount,
    stockMovementsCount,
    transactionsCount,
    refundsCount,
    unsyncedOutboxCount,
    openConflictCount,
    auditLogsCount,
  ] = await Promise.all([
    database.categories.count(),
    database.products.count(),
    database.stock_movements.count(),
    database.transactions.count(),
    database.refunds.count(),
    database.outbox.where('status').anyOf(['pending', 'sending', 'failed']).count(),
    database.sync_conflicts.where('status').equals('open').count(),
    database.audit_logs.count(),
  ]);

  return {
    categoriesCount,
    productsCount,
    stockMovementsCount,
    transactionsCount,
    refundsCount,
    unsyncedOutboxCount,
    openConflictCount,
    auditLogsCount,
  };
}

/**
 * Mengekspor seluruh data usaha lokal ke format cadangan JSON (khusus Admin).
 * TIDAK pernah menyertakan kata sandi, token, kunci server, maupun hash PIN pengguna.
 */
export async function exportLocalBackup(
  input: {
    actorRole?: UserRole;
  } = {},
  database: PosDatabase = getPosDatabase(),
): Promise<ExportedBackupResult> {
  const session = await database.session_meta.get('current');
  const effectiveRole: UserRole = input.actorRole ?? (session?.is_authenticated ? session.last_user_role : 'cashier');
  assertRolePermission(
    effectiveRole,
    'backup:manage',
    'Akses ditolak: hanya Admin yang dapat mengunduh cadangan data toko.',
  );

  const exportedAt = nowUtcIso();

  const [
    categories,
    products,
    bundles,
    members,
    point_ledger,
    credit_customers,
    customer_credits,
    credit_payments,
    suppliers,
    supplier_purchases,
    supplier_purchase_items,
    supplier_payments,
    supplier_returns,
    supplier_return_items,
    cashier_shifts,
    stock_opname_sessions,
    stock_opname_items,
    cash_drawer_movements,
    transaction_payments,
    daily_expenses,
    journal_entries,
    stock_movements,
    transactions,
    transaction_items,
    refunds,
    settings,
    allOutbox,
    rawAuditLogs,
  ] = await Promise.all([
    database.categories.toArray(),
    database.products.toArray(),
    database.bundles.toArray(),
    database.members.toArray(),
    database.point_ledger.toArray(),
    database.credit_customers.toArray(),
    database.customer_credits.toArray(),
    database.credit_payments.toArray(),
    database.suppliers.toArray(),
    database.supplier_purchases.toArray(),
    database.supplier_purchase_items.toArray(),
    database.supplier_payments.toArray(),
    database.supplier_returns.toArray(),
    database.supplier_return_items.toArray(),
    database.cashier_shifts.toArray(),
    database.stock_opname_sessions.toArray(),
    database.stock_opname_items.toArray(),
    database.cash_drawer_movements.toArray(),
    database.transaction_payments.toArray(),
    database.daily_expenses.toArray(),
    database.journal_entries.toArray(),
    database.stock_movements.toArray(),
    database.transactions.toArray(),
    database.transaction_items.toArray(),
    database.refunds.toArray(),
    database.settings.get('default'),
    database.outbox.toArray(),
    database.audit_logs.toArray(),
  ]);

  // Sertakan antrean outbox yang belum tersinkron agar tidak hilang saat dipulihkan
  const unsyncedOutbox: OutboxRecord[] = allOutbox
    .filter((row) => row.status !== 'done')
    .map((row) => ({
      ...row,
      payload: stripSearchTermsDeep(row.payload),
      // Pastikan item yang sedang 'sending' saat backup dibuat kembali ke 'pending'
      status: row.status === 'sending' ? 'pending' : row.status,
    }));

  const safeAuditLogs: AuditLogRecord[] = rawAuditLogs.map((log) => {
    const { sync_status: _localSyncStatus, ...rest } = log;
    return {
      ...rest,
      metadata: sanitizeRecordMetadata(log.metadata ?? {}),
    };
  });

  const storeName = settings?.store_name ?? 'Toko Sembako';

  const payload: BackupPayload = {
    format: 'pos-kasir-offline-backup',
    schema_version: BACKUP_SCHEMA_VERSION,
    app_version: APP_VERSION,
    db_version: database.verno || 3,
    exported_at: exportedAt,
    store_name: storeName,
    data: {
      categories: stripSearchTermsList(categories),
      products: stripSearchTermsList(products),
      bundles: stripSearchTermsList(bundles),
      members: stripSearchTermsList(members),
      point_ledger,
      credit_customers: stripSearchTermsList(credit_customers),
      customer_credits: stripSearchTermsList(customer_credits),
      credit_payments,
      suppliers: stripSearchTermsList(suppliers),
      supplier_purchases: stripSearchTermsList(supplier_purchases),
      supplier_purchase_items,
      supplier_payments,
      supplier_returns,
      supplier_return_items,
      cashier_shifts,
      stock_opname_sessions,
      stock_opname_items,
      cash_drawer_movements,
      transaction_payments,
      daily_expenses,
      journal_entries: stripSearchTermsList(journal_entries),
      stock_movements,
      transactions: stripSearchTermsList(transactions),
      transaction_items: stripSearchTermsList(transaction_items),
      refunds,
      settings: settings ?? null,
      outbox: unsyncedOutbox,
      audit_logs: safeAuditLogs,
    },
  };

  const summary = summarizeBackupPayload(payload);
  const filename = buildBackupFilename(storeName, exportedAt);
  const jsonString = JSON.stringify(payload, null, 2);

  return {
    payload,
    jsonString,
    filename,
    summary,
  };
}

/**
 * Memulihkan data lokal dari file cadangan JSON secara atomik (khusus Admin).
 * - Memvalidasi skema sebelum menulis.
 * - Mengganti data usaha dalam satu transaksi IndexedDB agar tidak rusak sebagian bila gagal.
 * - Menjaga `users_cache` dan `session_meta` perangkat tetap utuh agar Admin tetap login dan PIN aman.
 * - Mencatat audit log `backup_restored`.
 */
export async function restoreLocalBackup(
  input: {
    payload: BackupPayload;
    actorId?: string;
    actorRole?: UserRole;
    sourceFilename?: string;
  },
  database: PosDatabase = getPosDatabase(),
): Promise<BackupRestoreResult> {
  const session = await database.session_meta.get('current');
  const effectiveRole: UserRole = input.actorRole ?? (session?.is_authenticated ? session.last_user_role : 'cashier');
  assertRolePermission(
    effectiveRole,
    'backup:manage',
    'Akses ditolak: hanya Admin yang dapat memulihkan cadangan data toko.',
  );

  const parsed = backupFileSchema.safeParse(input.payload);
  if (!parsed.success || parsed.data.schema_version !== BACKUP_SCHEMA_VERSION) {
    throw new Error('Data cadangan gagal divalidasi. Pemulihan dibatalkan agar data lama tetap aman.');
  }

  const validPayload = parsed.data as BackupPayload;
  const restoredAt = nowUtcIso();
  const actorId = input.actorId ?? session?.last_user_id ?? DEFAULT_LOCAL_ADMIN_ID;
  const summary = summarizeBackupPayload(validPayload);

  const normalizedOutbox: OutboxRecord[] = validPayload.data.outbox
    .filter((row) => row.status !== 'done')
    .map((row) => ({
      ...row,
      status: row.status === 'sending' ? 'pending' : row.status,
    }));

  const pendingSyncCount = normalizedOutbox.length;

  await database.transaction(
    'rw',
    [
      database.categories,
      database.products,
      database.bundles,
      database.members,
      database.point_ledger,
      database.credit_customers,
      database.customer_credits,
      database.credit_payments,
      database.suppliers,
      database.supplier_purchases,
      database.supplier_purchase_items,
      database.supplier_payments,
      database.supplier_returns,
      database.supplier_return_items,
      database.cashier_shifts,
      database.stock_opname_sessions,
      database.stock_opname_items,
      database.cash_drawer_movements,
      database.transaction_payments,
      database.daily_expenses,
      database.journal_entries,
      database.stock_movements,
      database.transactions,
      database.transaction_items,
      database.refunds,
      database.outbox,
      database.settings,
      database.sync_conflicts,
      database.sync_state,
      database.cart_draft,
      database.audit_logs,
    ],
    async () => {
      await database.categories.clear();
      await database.products.clear();
      await database.bundles.clear();
      await database.members.clear();
      await database.point_ledger.clear();
      await database.credit_customers.clear();
      await database.customer_credits.clear();
      await database.credit_payments.clear();
      await database.suppliers.clear();
      await database.supplier_purchases.clear();
      await database.supplier_purchase_items.clear();
      await database.supplier_payments.clear();
      await database.supplier_returns.clear();
      await database.supplier_return_items.clear();
      await database.cashier_shifts.clear();
      await database.stock_opname_sessions.clear();
      await database.stock_opname_items.clear();
      await database.cash_drawer_movements.clear();
      await database.transaction_payments.clear();
      await database.daily_expenses.clear();
      await database.journal_entries.clear();
      await database.stock_movements.clear();
      await database.transactions.clear();
      await database.transaction_items.clear();
      await database.refunds.clear();
      await database.outbox.clear();
      await database.sync_conflicts.clear();
      await database.cart_draft.clear();

      if (validPayload.data.categories.length > 0) {
        await database.categories.bulkPut(validPayload.data.categories);
      }
      if (validPayload.data.products.length > 0) {
        const normalizedProducts = validPayload.data.products.map((product) => {
          const validPack = hasPackUnit(product.pack_size);
          return {
            ...product,
            base_unit: normalizeBaseUnit(product.base_unit),
            pack_size: validPack ? product.pack_size : null,
            pack_price: validPack ? (product.pack_price ?? null) : null,
            discount_percent: validPack ? (product.discount_percent ?? null) : null,
            sale_mode: resolveProductSaleMode({
              pack_size: validPack ? product.pack_size : null,
              sale_mode: normalizeProductSaleMode(product.sale_mode),
            }),
          };
        });
        await database.products.bulkPut(normalizedProducts);
      }
      if ((validPayload.data.bundles?.length ?? 0) > 0) {
        await database.bundles.bulkPut(validPayload.data.bundles ?? [] );
      }
      if ((validPayload.data.members?.length ?? 0) > 0) {
        await database.members.bulkPut(validPayload.data.members ?? []);
      }
      if ((validPayload.data.point_ledger?.length ?? 0) > 0) {
        await database.point_ledger.bulkPut(validPayload.data.point_ledger ?? []);
      }
      if ((validPayload.data.credit_customers?.length ?? 0) > 0) {
        await database.credit_customers.bulkPut(validPayload.data.credit_customers ?? []);
      }
      if ((validPayload.data.customer_credits?.length ?? 0) > 0) {
        await database.customer_credits.bulkPut(validPayload.data.customer_credits ?? []);
      }
      if ((validPayload.data.credit_payments?.length ?? 0) > 0) {
        await database.credit_payments.bulkPut(validPayload.data.credit_payments ?? []);
      }
      if ((validPayload.data.suppliers?.length ?? 0) > 0) {
        await database.suppliers.bulkPut(validPayload.data.suppliers ?? []);
      }
      if ((validPayload.data.supplier_purchases?.length ?? 0) > 0) {
        await database.supplier_purchases.bulkPut(validPayload.data.supplier_purchases ?? []);
      }
      if ((validPayload.data.supplier_purchase_items?.length ?? 0) > 0) {
        await database.supplier_purchase_items.bulkPut(
          validPayload.data.supplier_purchase_items ?? [],
        );
      }
      if ((validPayload.data.supplier_payments?.length ?? 0) > 0) {
        await database.supplier_payments.bulkPut(validPayload.data.supplier_payments ?? []);
      }
      if ((validPayload.data.supplier_returns?.length ?? 0) > 0) {
        await database.supplier_returns.bulkPut(validPayload.data.supplier_returns ?? []);
      }
      if ((validPayload.data.supplier_return_items?.length ?? 0) > 0) {
        await database.supplier_return_items.bulkPut(
          validPayload.data.supplier_return_items ?? [],
        );
      }
      if ((validPayload.data.cashier_shifts?.length ?? 0) > 0) {
        await database.cashier_shifts.bulkPut(validPayload.data.cashier_shifts ?? []);
      }
      if ((validPayload.data.stock_opname_sessions?.length ?? 0) > 0) {
        await database.stock_opname_sessions.bulkPut(validPayload.data.stock_opname_sessions ?? []);
      }
      if ((validPayload.data.stock_opname_items?.length ?? 0) > 0) {
        await database.stock_opname_items.bulkPut(validPayload.data.stock_opname_items ?? []);
      }
      if ((validPayload.data.cash_drawer_movements?.length ?? 0) > 0) {
        await database.cash_drawer_movements.bulkPut(validPayload.data.cash_drawer_movements ?? []);
      }
      if ((validPayload.data.transaction_payments?.length ?? 0) > 0) {
        await database.transaction_payments.bulkPut(validPayload.data.transaction_payments ?? []);
      }
      if ((validPayload.data.daily_expenses?.length ?? 0) > 0) {
        await database.daily_expenses.bulkPut(validPayload.data.daily_expenses ?? []);
      }
      if ((validPayload.data.journal_entries?.length ?? 0) > 0) {
        await database.journal_entries.bulkPut(validPayload.data.journal_entries ?? []);
      }
      if (validPayload.data.stock_movements.length > 0) {
        await database.stock_movements.bulkPut(validPayload.data.stock_movements);
      }
      if (validPayload.data.transactions.length > 0) {
        await database.transactions.bulkPut(validPayload.data.transactions);
      }
      if (validPayload.data.transaction_items.length > 0) {
        await database.transaction_items.bulkPut(validPayload.data.transaction_items);
      }
      if (validPayload.data.refunds.length > 0) {
        await database.refunds.bulkPut(validPayload.data.refunds);
      }
      if (normalizedOutbox.length > 0) {
        await database.outbox.bulkPut(normalizedOutbox);
      }
      if (validPayload.data.settings) {
        await database.settings.put(validPayload.data.settings);
      }

      // Gabungkan audit log lama dari cadangan tanpa duplikasi ID, lalu tambahkan catatan pemulihan ini
      if (validPayload.data.audit_logs.length > 0) {
        await database.audit_logs.bulkPut(validPayload.data.audit_logs);
      }

      await database.audit_logs.add({
        id: generateId(),
        action: 'backup_restored',
        actor_id: actorId,
        entity_type: 'backup',
        entity_id: `schema-v${validPayload.schema_version}`,
        reason: `Memulihkan cadangan "${validPayload.store_name}" (${summary.productsCount} produk, ${summary.transactionsCount} transaksi, ${pendingSyncCount} menunggu sinkronisasi)`,
        metadata: {
          source_filename: input.sourceFilename ?? null,
          exported_at: validPayload.exported_at,
          schema_version: validPayload.schema_version,
          products_count: summary.productsCount,
          transactions_count: summary.transactionsCount,
          unsynced_outbox_count: pendingSyncCount,
        },
        created_at: restoredAt,
      });

      // Reset kursor pull agar sinkronisasi berikutnya menarik seluruh pembaruan server dengan aman
      await database.sync_state.put({
        id: 'current',
        last_synced_at: null,
        server_cursor: null,
        pending_count: pendingSyncCount,
        last_error: null,
      });
    },
  );

  return {
    restoredAt,
    summary,
    pendingSyncCount,
  };
}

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
    allOutbox,
    openConflictCount,
    auditLogsCount,
  ] = await Promise.all([
    database.categories.count(),
    database.products.count(),
    database.stock_movements.count(),
    database.transactions.count(),
    database.refunds.count(),
    database.outbox.toArray(),
    database.sync_conflicts.where('status').equals('open').count(),
    database.audit_logs.count(),
  ]);

  return {
    categoriesCount,
    productsCount,
    stockMovementsCount,
    transactionsCount,
    refundsCount,
    unsyncedOutboxCount: allOutbox.filter((item) => item.status !== 'done').length,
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
      // Pastikan item yang sedang 'sending' saat backup dibuat kembali ke 'pending'
      status: row.status === 'sending' ? 'pending' : row.status,
    }));

  const safeAuditLogs: AuditLogRecord[] = rawAuditLogs.map((log) => ({
    ...log,
    metadata: sanitizeRecordMetadata(log.metadata ?? {}),
  }));

  const storeName = settings?.store_name ?? 'Toko Sembako';

  const payload: BackupPayload = {
    format: 'pos-kasir-offline-backup',
    schema_version: BACKUP_SCHEMA_VERSION,
    app_version: APP_VERSION,
    db_version: database.verno || 3,
    exported_at: exportedAt,
    store_name: storeName,
    data: {
      categories,
      products,
      stock_movements,
      transactions,
      transaction_items,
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
        await database.products.bulkPut(validPayload.data.products);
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

import Dexie from 'dexie';
import { assertRolePermission } from '@/features/auth/auth.logic';
import {
  computeNextRetryAt,
  isOutboxReadyForRetry,
  type SyncPullResponse,
  type SyncPushItemResult,
} from '@/features/sync/sync.types';
import { generateId, nowUtcIso } from '@/lib/ids';
import { DEFAULT_LOCAL_ADMIN_ID, getPosDatabase, type PosDatabase } from './database';
import { resolveNextEntityVersion, resolveUniqueIdempotencyKey } from './outbox.helper';
import { computeCreditOutstanding, creditStatusFor } from '@/lib/customer-credit';
import {
  computeSupplierOutstanding,
  supplierPurchaseStatusFor,
} from '@/lib/supplier-purchases';
import {
  hasPackUnit,
  normalizeProductSaleMode,
  resolveProductSaleMode,
} from '@/lib/pack';
import { normalizeBaseUnit } from '@/lib/unit';
import type {
  BundleRecord,
  CashierShiftRecord,
  CategoryRecord,
  CreditCustomerRecord,
  CustomerCreditRecord,
  MemberRecord,
  OutboxRecord,
  ProductRecord,
  StoreSettingsRecord,
  SupplierRecord,
  SyncConflictEntityType,
  SyncConflictRecord,
  SyncConflictResolution,
  UserRole,
} from './schema';

export interface OutboxOverview {
  pendingCount: number;
  failedCount: number;
  doneCount: number;
  openConflictCount: number;
  recentItems: OutboxRecord[];
  openConflicts: SyncConflictRecord[];
}

export async function countUnsyncedOutboxItems(
  database: PosDatabase = getPosDatabase(),
): Promise<number> {
  return database.outbox.where('status').anyOf(['pending', 'sending', 'failed']).count();
}

export async function getOutboxOverview(
  limit = 25,
  database: PosDatabase = getPosDatabase(),
): Promise<OutboxOverview> {
  const [pendingOnlyCount, sendingCount, failedCount, doneCount, recentItems, openConflicts] =
    await Promise.all([
      database.outbox.where('status').equals('pending').count(),
      database.outbox.where('status').equals('sending').count(),
      database.outbox.where('status').equals('failed').count(),
      database.outbox.where('status').equals('done').count(),
      database.outbox.orderBy('created_at').reverse().limit(limit).toArray(),
      database.sync_conflicts
        .where('[status+detected_at]')
        .between(['open', Dexie.minKey], ['open', Dexie.maxKey])
        .reverse()
        .toArray(),
    ]);

  return {
    pendingCount: pendingOnlyCount + sendingCount,
    failedCount,
    doneCount,
    openConflictCount: openConflicts.length,
    recentItems,
    openConflicts,
  };
}

export async function listOpenSyncConflicts(
  database: PosDatabase = getPosDatabase(),
): Promise<SyncConflictRecord[]> {
  const rows = await database.sync_conflicts.where('status').equals('open').toArray();
  return rows.sort((a, b) => b.detected_at.localeCompare(a.detected_at));
}

/**
 * Audit log ditulis lokal di banyak tempat; antrekan yang belum pernah
 * diantrekan ke outbox agar ikut tersinkron (append-only, idempoten).
 */
export async function enqueueUnsyncedAuditLogs(
  database: PosDatabase = getPosDatabase(),
): Promise<number> {
  let enqueuedCount = 0;
  await database.transaction('rw', [database.audit_logs, database.outbox], async () => {
    const pending = await database.audit_logs
      .where('[sync_status+created_at]')
      .between(['pending', Dexie.minKey], ['pending', Dexie.maxKey])
      .limit(100)
      .toArray();
    if (pending.length === 0) return;

    for (const entry of pending) {
      const idempotencyKey = `audit_log:create:${entry.id}`;
      const existingOutbox = await database.outbox
        .where('idempotency_key')
        .equals(idempotencyKey)
        .first();
      if (!existingOutbox) {
        const { sync_enqueued: _enqueued, sync_status: _syncStatus, ...payload } = entry;
        await database.outbox.add({
          id: generateId(),
          entity_type: 'audit_log',
          entity_id: entry.id,
          operation: 'create',
          payload: { ...payload },
          idempotency_key: idempotencyKey,
          attempt_count: 0,
          last_error: null,
          next_retry_at: null,
          created_at: entry.created_at,
          status: 'pending',
        });
        enqueuedCount += 1;
      }
      await database.audit_logs.update(entry.id, {
        sync_enqueued: true,
        sync_status: 'synced',
      });
    }
  });
  return enqueuedCount;
}

/**
 * Mengambil batch outbox tertua yang siap dikirim (`pending`, atau `failed` yang jeda retry-nya sudah tiba).
 */
export async function getNextOutboxBatch(
  limit = 20,
  nowMs = Date.now(),
  database: PosDatabase = getPosDatabase(),
): Promise<OutboxRecord[]> {
  await enqueueUnsyncedAuditLogs(database);
  const candidates = await database.outbox.where('status').anyOf(['pending', 'failed']).toArray();
  const ready = candidates.filter((item) => isOutboxReadyForRetry(item, nowMs));
  // Urutan ketergantungan: pengaturan/kategori -> produk -> stok awal -> transaksi -> refund.
  // Buka shift mendahului transaksi yang merujuknya; tutup shift
  // menyusul setelah transaksi/refund shift itu agar snapshot ringkasan
  // tidak mendahului data yang diringkasnya.
  const priority: Record<OutboxRecord['entity_type'], number> = {
    settings: 0,
    category: 1,
    product: 2,
    bundle: 3,
    member: 4,
    point_ledger: 5,
    credit_customer: 6,
    customer_credit: 7,
    supplier: 8,
    supplier_purchase: 9,
    cashier_shift: 10,
    stock_opname_session: 10,
    stock_movement: 11,
    transaction: 12,
    credit_payment: 13,
    supplier_payment: 14,
    supplier_return: 14,
    cash_drawer_movement: 14,
    daily_expense: 14,
    refund: 15,
    journal_entry: 17,
    audit_log: 18,
  };
  const priorityFor = (item: OutboxRecord): number =>
    item.entity_type === 'cashier_shift' && item.operation !== 'create'
      ? 16
      : priority[item.entity_type];
  ready.sort(
    (a, b) => priorityFor(a) - priorityFor(b) || a.created_at.localeCompare(b.created_at),
  );
  return ready.slice(0, limit);
}

export async function markOutboxItemsSending(
  outboxIds: string[],
  database: PosDatabase = getPosDatabase(),
): Promise<void> {
  if (outboxIds.length === 0) return;
  await database.transaction('rw', [database.outbox], async () => {
    await database.outbox.bulkUpdate(
      outboxIds.map((key) => ({ key, changes: { status: 'sending' as const } })),
    );
  });
}

/**
 * Menandai kegagalan jaringan saat pengiriman batch tanpa menghapus transaksi/data lokal.
 */
export async function markOutboxBatchNetworkFailure(
  outboxIds: string[],
  errorMessage: string,
  nowMs = Date.now(),
  database: PosDatabase = getPosDatabase(),
): Promise<void> {
  await database.transaction('rw', [database.outbox, database.sync_state], async () => {
    const existingRows = await database.outbox.bulkGet(outboxIds);
    const updates: Array<{ key: string; changes: Partial<OutboxRecord> }> = [];
    for (const existing of existingRows) {
      if (!existing || existing.status === 'done') continue;
      const nextAttempts = existing.attempt_count + 1;
      updates.push({
        key: existing.id,
        changes: {
          status: 'failed',
          attempt_count: nextAttempts,
          last_error: errorMessage,
          next_retry_at: computeNextRetryAt(nextAttempts, nowMs),
        },
      });
    }
    if (updates.length > 0) {
      await database.outbox.bulkUpdate(updates);
    }

    const unsyncedCount = await countUnsyncedOutboxItems(database);
    await database.sync_state.update('current', {
      pending_count: unsyncedCount,
      last_error: errorMessage,
    });
  });
}

/**
 * Reset seluruh item `failed` menjadi `pending` agar tombol "Coba Sinkron Lagi" langsung mengirim ulang.
 */
export async function retryAllFailedOutbox(
  database: PosDatabase = getPosDatabase(),
): Promise<number> {
  let resetCount = 0;
  await database.transaction('rw', [database.outbox, database.sync_state], async () => {
    const failedIds = await database.outbox.where('status').equals('failed').primaryKeys();
    resetCount = failedIds.length;
    if (failedIds.length > 0) {
      await database.outbox.bulkUpdate(
        failedIds.map((key) => ({
          key,
          changes: { status: 'pending' as const, next_retry_at: null },
        })),
      );
    }

    const unsyncedCount = await countUnsyncedOutboxItems(database);
    await database.sync_state.update('current', {
      pending_count: unsyncedCount,
      last_error: null,
    });
  });
  return resetCount;
}

async function upsertOpenConflict(
  database: PosDatabase,
  conflictInput: {
    entity_type: SyncConflictEntityType;
    entity_id: string;
    entity_label: string;
    local_version: number;
    server_version: number;
    local_data: Record<string, unknown>;
    server_data: Record<string, unknown>;
  },
  detectedAt: string,
): Promise<void> {
  const match = await database.sync_conflicts
    .where('[entity_type+entity_id+status]')
    .equals([conflictInput.entity_type, conflictInput.entity_id, 'open'])
    .first();

  if (match) {
    await database.sync_conflicts.update(match.id, {
      entity_label: conflictInput.entity_label,
      local_version: conflictInput.local_version,
      server_version: conflictInput.server_version,
      local_data: conflictInput.local_data,
      server_data: conflictInput.server_data,
      detected_at: detectedAt,
    });
    return;
  }

  await database.sync_conflicts.add({
    id: generateId(),
    ...conflictInput,
    detected_at: detectedAt,
    status: 'open',
    resolution: null,
    resolved_at: null,
    resolved_by: null,
  });
}

/**
 * Menerapkan hasil push dari server ke IndexedDB secara atomik.
 * Data hanya ditandai `synced`/`done` setelah server mengonfirmasi penerimaan (atau duplikat aman).
 */
export async function applySyncPushResults(
  results: SyncPushItemResult[],
  syncedAt: string,
  nowMs = Date.now(),
  database: PosDatabase = getPosDatabase(),
): Promise<{
  acceptedCount: number;
  duplicateCount: number;
  conflictCount: number;
  rejectedCount: number;
  lastError: string | null;
}> {
  let acceptedCount = 0;
  let duplicateCount = 0;
  let conflictCount = 0;
  let rejectedCount = 0;
  let lastError: string | null = null;

  await database.transaction(
    'rw',
    [
      database.outbox,
      database.transactions,
      database.stock_movements,
      database.refunds,
      database.point_ledger,
      database.customer_credits,
      database.credit_payments,
      database.supplier_purchases,
      database.supplier_payments,
      database.supplier_returns,
      database.cashier_shifts,
      database.cash_drawer_movements,
      database.stock_opname_sessions,
      database.daily_expenses,
      database.journal_entries,
      database.sync_conflicts,
      database.sync_state,
    ],
    async () => {
      for (const res of results) {
        const outboxRow = await database.outbox.get(res.outbox_id);
        if (!outboxRow) continue;

        if (res.status === 'accepted' || res.status === 'duplicate') {
          if (res.status === 'accepted') acceptedCount += 1;
          else duplicateCount += 1;

          await database.outbox.update(outboxRow.id, {
            status: 'done',
            last_error: null,
            next_retry_at: null,
          });

          if (res.entity_type === 'transaction') {
            await database.transactions.update(res.entity_id, {
              sync_status: 'synced',
              synced_at: syncedAt,
            });
            const relatedMoves = await database.stock_movements
              .where('transaction_id')
              .equals(res.entity_id)
              .toArray();
            const unsyncedMoveUpdates = relatedMoves
              .filter((move) => move.sync_status !== 'synced')
              .map((move) => ({ key: move.id, changes: { sync_status: 'synced' as const } }));
            if (unsyncedMoveUpdates.length > 0) {
              await database.stock_movements.bulkUpdate(unsyncedMoveUpdates);
            }
            const relatedPoints = await database.point_ledger
              .where('transaction_id')
              .equals(res.entity_id)
              .toArray();
            const unsyncedPointUpdates = relatedPoints
              .filter((entry) => entry.sync_status !== 'synced')
              .map((entry) => ({ key: entry.id, changes: { sync_status: 'synced' as const } }));
            if (unsyncedPointUpdates.length > 0) {
              await database.point_ledger.bulkUpdate(unsyncedPointUpdates);
            }
          } else if (res.entity_type === 'supplier_purchase') {
            await database.supplier_purchases.update(res.entity_id, {
              sync_status: 'synced',
            });
            const payloadMoves = Array.isArray(outboxRow.payload.stock_movements)
              ? (outboxRow.payload.stock_movements as Array<{ id?: string }>)
              : [];
            const moveIds = payloadMoves
              .map((move) => move.id)
              .filter((id): id is string => typeof id === 'string');
            if (moveIds.length > 0) {
              await database.stock_movements.bulkUpdate(
                moveIds.map((key) => ({ key, changes: { sync_status: 'synced' as const } })),
              );
            }
            const initialPayment = outboxRow.payload.initial_payment as
              | { id?: string }
              | null
              | undefined;
            if (initialPayment && typeof initialPayment.id === 'string') {
              await database.supplier_payments.update(initialPayment.id, {
                sync_status: 'synced',
              });
            }
          } else if (res.entity_type === 'cashier_shift') {
            await database.cashier_shifts.update(res.entity_id, { sync_status: 'synced' });
          } else if (res.entity_type === 'cash_drawer_movement') {
            await database.cash_drawer_movements.update(res.entity_id, { sync_status: 'synced' });
          } else if (res.entity_type === 'stock_opname_session') {
            await database.stock_opname_sessions.update(res.entity_id, { sync_status: 'synced' });
          } else if (res.entity_type === 'daily_expense') {
            await database.daily_expenses.update(res.entity_id, { sync_status: 'synced' });
          } else if (res.entity_type === 'journal_entry') {
            await database.journal_entries.update(res.entity_id, { sync_status: 'synced' });
          } else if (res.entity_type === 'supplier_payment') {
            await database.supplier_payments.update(res.entity_id, { sync_status: 'synced' });
          } else if (res.entity_type === 'supplier_return') {
            await database.supplier_returns.update(res.entity_id, { sync_status: 'synced' });
            const payloadMoves = Array.isArray(outboxRow.payload.movements)
              ? (outboxRow.payload.movements as Array<{ id?: string }>)
              : [];
            const retMoveIds = payloadMoves
              .map((move) => move.id)
              .filter((id): id is string => typeof id === 'string');
            if (retMoveIds.length > 0) {
              await database.stock_movements.bulkUpdate(
                retMoveIds.map((key) => ({ key, changes: { sync_status: 'synced' as const } })),
              );
            }
          } else if (res.entity_type === 'credit_payment') {
            await database.credit_payments.update(res.entity_id, { sync_status: 'synced' });
          } else if (res.entity_type === 'stock_movement') {
            await database.stock_movements.update(res.entity_id, { sync_status: 'synced' });
          } else if (res.entity_type === 'refund') {
            await database.refunds.update(res.entity_id, { sync_status: 'synced' });
            const payloadMoves = Array.isArray(outboxRow.payload.stock_movements)
              ? (outboxRow.payload.stock_movements as Array<{ id?: string }>)
              : [];
            const refundMoveIds = payloadMoves
              .map((move) => move.id)
              .filter((id): id is string => typeof id === 'string');
            if (refundMoveIds.length > 0) {
              await database.stock_movements.bulkUpdate(
                refundMoveIds.map((key) => ({ key, changes: { sync_status: 'synced' as const } })),
              );
            }
            const refundPoints = await database.point_ledger
              .where('refund_id')
              .equals(res.entity_id)
              .toArray();
            const refundPointUpdates = refundPoints
              .filter((entry) => entry.sync_status !== 'synced')
              .map((entry) => ({ key: entry.id, changes: { sync_status: 'synced' as const } }));
            if (refundPointUpdates.length > 0) {
              await database.point_ledger.bulkUpdate(refundPointUpdates);
            }
            const refundCreditAdjustments = await database.credit_payments
              .where('refund_id')
              .equals(res.entity_id)
              .toArray();
            const refundCreditUpdates = refundCreditAdjustments
              .filter((entry) => entry.sync_status !== 'synced')
              .map((entry) => ({ key: entry.id, changes: { sync_status: 'synced' as const } }));
            if (refundCreditUpdates.length > 0) {
              await database.credit_payments.bulkUpdate(refundCreditUpdates);
            }
          } else if (res.entity_type === 'point_ledger') {
            await database.point_ledger.update(res.entity_id, { sync_status: 'synced' });
          }
        } else if (res.status === 'conflict') {
          conflictCount += 1;
          const msg =
            res.message ?? 'Terdapat perbedaan versi data dengan server. Perlu pilihan Admin.';
          lastError = msg;

          await database.outbox.update(outboxRow.id, {
            status: 'failed',
            attempt_count: outboxRow.attempt_count + 1,
            last_error: msg,
            next_retry_at: computeNextRetryAt(outboxRow.attempt_count + 2, nowMs),
          });

          if (res.conflict) {
            await upsertOpenConflict(database, res.conflict, syncedAt);
          }
        } else {
          rejectedCount += 1;
          const msg = res.message ?? 'Perubahan gagal diterima server. Coba sinkron lagi nanti.';
          lastError = msg;
          const nextAttempts = outboxRow.attempt_count + 1;

          await database.outbox.update(outboxRow.id, {
            status: 'failed',
            attempt_count: nextAttempts,
            last_error: msg,
            next_retry_at: computeNextRetryAt(nextAttempts, nowMs),
          });
        }
      }

      const unsyncedCount = await countUnsyncedOutboxItems(database);
      await database.sync_state.update('current', {
        pending_count: unsyncedCount,
        last_error: lastError,
        ...(acceptedCount + duplicateCount > 0 ? { last_synced_at: syncedAt } : {}),
      });
    },
  );

  return {
    acceptedCount,
    duplicateCount,
    conflictCount,
    rejectedCount,
    lastError,
  };
}

/**
 * Menerapkan perubahan hasil pull dari server ke IndexedDB:
 * - Kategori/produk/pengaturan: deteksi konflik versi jika ada perubahan lokal belum tersinkron (tidak menimpa diam-diam).
 * - Movement stok: digabung berdasarkan UUID lalu dijumlahkan ulang ke `products.stock_on_hand` agar penjualan offline lintas perangkat tidak saling menimpa.
 * - Kursor `server_cursor` hanya maju setelah transaksi IndexedDB selesai sukses.
 */
export async function applySyncPullChanges(
  pull: SyncPullResponse,
  database: PosDatabase = getPosDatabase(),
): Promise<{
  appliedCategories: number;
  appliedProducts: number;
  appliedMovements: number;
  appliedTransactions: number;
  appliedRefunds: number;
  appliedBundles: number;
  appliedMembers: number;
  appliedPointEntries: number;
  appliedCreditCustomers: number;
  appliedCredits: number;
  appliedCreditPayments: number;
  appliedSuppliers: number;
  appliedSupplierPurchases: number;
  appliedSupplierPayments: number;
  appliedCashierShifts: number;
  appliedJournalEntries: number;
  appliedAuditLogs: number;
  detectedConflicts: number;
  appliedSettings: boolean;
}> {
  let appliedCategories = 0;
  let appliedProducts = 0;
  let appliedMovements = 0;
  let appliedTransactions = 0;
  let appliedRefunds = 0;
  let appliedBundles = 0;
  let appliedMembers = 0;
  let appliedPointEntries = 0;
  let appliedCreditCustomers = 0;
  let appliedCredits = 0;
  let appliedCreditPayments = 0;
  let appliedSuppliers = 0;
  let appliedSupplierPurchases = 0;
  let appliedSupplierPayments = 0;
  let appliedCashierShifts = 0;
  let appliedJournalEntries = 0;
  let appliedAuditLogs = 0;
  let detectedConflicts = 0;
  let appliedSettings = false;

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
      database.cash_drawer_movements,
      database.stock_opname_sessions,
      database.stock_opname_items,
      database.daily_expenses,
      database.journal_entries,
      database.audit_logs,
      database.stock_movements,
      database.transactions,
      database.transaction_items,
      database.transaction_payments,
      database.refunds,
      database.settings,
      database.outbox,
      database.sync_conflicts,
      database.sync_state,
    ],
    async () => {
      const unsyncedOutbox = await database.outbox
        .where('status')
        .anyOf(['pending', 'sending', 'failed'])
        .toArray();
      const unsyncedProductIds = new Set(
        unsyncedOutbox.filter((o) => o.entity_type === 'product').map((o) => o.entity_id),
      );
      const unsyncedCategoryIds = new Set(
        unsyncedOutbox.filter((o) => o.entity_type === 'category').map((o) => o.entity_id),
      );
      const hasUnsyncedSettings = unsyncedOutbox.some((o) => o.entity_type === 'settings');

      // 1. Kategori
      for (const remoteCat of pull.changes.categories) {
        const localCat = await database.categories.get(remoteCat.id);
        if (
          localCat &&
          unsyncedCategoryIds.has(remoteCat.id) &&
          (localCat.name !== remoteCat.name || localCat.deleted_at !== remoteCat.deleted_at)
        ) {
          await upsertOpenConflict(
            database,
            {
              entity_type: 'category',
              entity_id: remoteCat.id,
              entity_label: localCat.name,
              local_version: localCat.version,
              server_version: remoteCat.version,
              local_data: { ...localCat },
              server_data: { ...remoteCat },
            },
            pull.server_time,
          );
          detectedConflicts += 1;
          continue;
        }

        if (!localCat || remoteCat.version >= localCat.version) {
          await database.categories.put(remoteCat);
          appliedCategories += 1;
        }
      }

      // 2. Produk (metadata & harga — stok tetap disatukan dari riwayat movement!)
      const affectedProductIdsForStockRecalc = new Set<string>();

      for (const remoteProd of pull.changes.products) {
        const localProd = await database.products.get(remoteProd.id);
        const normalizedRemoteBaseUnit = normalizeBaseUnit(remoteProd.base_unit);
        const normalizedRemotePackSize = remoteProd.pack_size ?? null;
        const normalizedRemoteSaleMode = resolveProductSaleMode({
          pack_size: normalizedRemotePackSize,
          sale_mode:
            remoteProd.sale_mode !== undefined
              ? normalizeProductSaleMode(remoteProd.sale_mode)
              : (localProd?.sale_mode ?? 'both'),
        });
        const normalizedRemoteProd: ProductRecord = {
          ...remoteProd,
          base_unit: normalizedRemoteBaseUnit,
          pack_size: normalizedRemotePackSize,
          pack_price: hasPackUnit(normalizedRemotePackSize)
            ? (remoteProd.pack_price ?? null)
            : null,
          sale_mode: normalizedRemoteSaleMode,
          discount_percent: hasPackUnit(normalizedRemotePackSize)
            ? (remoteProd.discount_percent ?? null)
            : null,
        };

        if (localProd && unsyncedProductIds.has(remoteProd.id)) {
          const normalizedLocalSaleMode = resolveProductSaleMode(localProd);
          const differs =
            localProd.name !== normalizedRemoteProd.name ||
            localProd.sku !== normalizedRemoteProd.sku ||
            localProd.price !== normalizedRemoteProd.price ||
            (localProd.wholesale_price ?? null) !== (normalizedRemoteProd.wholesale_price ?? null) ||
            (localProd.wholesale_min_qty ?? null) !==
              (normalizedRemoteProd.wholesale_min_qty ?? null) ||
            normalizeBaseUnit(localProd.base_unit) !== normalizedRemoteBaseUnit ||
            (localProd.pack_size ?? null) !== (normalizedRemoteProd.pack_size ?? null) ||
            (localProd.pack_price ?? null) !== (normalizedRemoteProd.pack_price ?? null) ||
            normalizedLocalSaleMode !== normalizedRemoteSaleMode ||
            (localProd.discount_percent ?? null) !==
              (normalizedRemoteProd.discount_percent ?? null) ||
            localProd.low_stock_threshold !== normalizedRemoteProd.low_stock_threshold ||
            (localProd.expiry_date ?? null) !== (normalizedRemoteProd.expiry_date ?? null) ||
            localProd.category_id !== normalizedRemoteProd.category_id ||
            localProd.is_active !== normalizedRemoteProd.is_active ||
            localProd.deleted_at !== normalizedRemoteProd.deleted_at;

          if (differs) {
            await upsertOpenConflict(
              database,
              {
                entity_type: 'product',
                entity_id: normalizedRemoteProd.id,
                entity_label: `${localProd.name} (${localProd.sku})`,
                local_version: localProd.version,
                server_version: normalizedRemoteProd.version,
                local_data: {
                  ...localProd,
                  base_unit: normalizeBaseUnit(localProd.base_unit),
                  sale_mode: normalizedLocalSaleMode,
                },
                server_data: { ...normalizedRemoteProd },
              },
              pull.server_time,
            );
            detectedConflicts += 1;
            continue;
          }
        }

        if (!localProd) {
          await database.products.put(normalizedRemoteProd);
          appliedProducts += 1;
        } else if (normalizedRemoteProd.version >= localProd.version) {
          await database.products.put({
            ...normalizedRemoteProd,
            // Pertahankan stock_on_hand lokal dulu; akan dihitung ulang dari seluruh movement di langkah 3
            stock_on_hand: localProd.stock_on_hand,
          });
          appliedProducts += 1;
        }
      }

      // 2b. Paket bundle (definisi Admin; yang belum tersinkron tidak ditimpa)
      const unsyncedBundleIds = new Set(
        unsyncedOutbox.filter((o) => o.entity_type === 'bundle').map((o) => o.entity_id),
      );
      for (const remoteBundle of pull.changes.bundles ?? []) {
        const localBundle = await database.bundles.get(remoteBundle.id);
        if (localBundle && unsyncedBundleIds.has(remoteBundle.id)) continue;
        if (!localBundle || remoteBundle.version >= localBundle.version) {
          await database.bundles.put(remoteBundle);
          appliedBundles += 1;
        }
      }

      // 2c. Member loyalitas: konflik versi bila ada CRUD lokal belum
      // tersinkron; saldo lokal tidak ditimpa bila masih ada transaksi/
      // refund berpoin yang belum tersinkron.
      const unsyncedMemberIds = new Set(
        unsyncedOutbox.filter((o) => o.entity_type === 'member').map((o) => o.entity_id),
      );
      const unsyncedPointMemberIds = new Set<string>();
      for (const row of unsyncedOutbox) {
        if (row.entity_type === 'point_ledger') {
          const memberId = row.payload.member_id;
          if (typeof memberId === 'string') unsyncedPointMemberIds.add(memberId);
          continue;
        }
        if (row.entity_type !== 'transaction' && row.entity_type !== 'refund') continue;
        const entries = Array.isArray(row.payload.point_entries)
          ? (row.payload.point_entries as Array<{ member_id?: unknown }>)
          : [];
        for (const entry of entries) {
          if (typeof entry.member_id === 'string') unsyncedPointMemberIds.add(entry.member_id);
        }
      }
      for (const remoteMember of pull.changes.members ?? []) {
        const localMember = await database.members.get(remoteMember.id);
        if (localMember && unsyncedMemberIds.has(remoteMember.id)) {
          const differs =
            localMember.name !== remoteMember.name ||
            localMember.phone !== remoteMember.phone ||
            localMember.is_active !== remoteMember.is_active ||
            localMember.deleted_at !== remoteMember.deleted_at;
          if (differs) {
            await upsertOpenConflict(
              database,
              {
                entity_type: 'member',
                entity_id: remoteMember.id,
                entity_label: localMember.name,
                local_version: localMember.version,
                server_version: remoteMember.version,
                local_data: { ...localMember },
                server_data: { ...remoteMember },
              },
              pull.server_time,
            );
            detectedConflicts += 1;
          }
          continue;
        }
        if (!localMember || remoteMember.version >= localMember.version) {
          await database.members.put({
            ...remoteMember,
            // Saldo lokal dipertahankan bila poin transaksi/refund lokal
            // belum tersinkron; akan diselaraskan riwayat poin di bawah.
            points:
              localMember && unsyncedPointMemberIds.has(remoteMember.id)
                ? localMember.points
                : remoteMember.points,
          });
          appliedMembers += 1;
        }
      }

      // 2d. Riwayat poin: gabung per UUID, saldo dihitung ulang dari
      // jumlah delta (pola yang sama dengan movement stok).
      const affectedMemberIdsForPointsRecalc = new Set<string>();
      for (const remoteEntry of pull.changes.point_ledger ?? []) {
        const existingEntry = await database.point_ledger.get(remoteEntry.id);
        if (!existingEntry) {
          await database.point_ledger.add({ ...remoteEntry, sync_status: 'synced' });
          appliedPointEntries += 1;
          affectedMemberIdsForPointsRecalc.add(remoteEntry.member_id);
        } else if (existingEntry.sync_status !== 'synced') {
          await database.point_ledger.update(existingEntry.id, { sync_status: 'synced' });
        }
      }
      for (const memberId of affectedMemberIdsForPointsRecalc) {
        const member = await database.members.get(memberId);
        if (!member) continue;
        const allEntries = await database.point_ledger
          .where('member_id')
          .equals(memberId)
          .toArray();
        const summedPoints = allEntries.reduce((sum, entry) => sum + entry.delta, 0);
        await database.members.update(memberId, {
          points: summedPoints,
          updated_at: pull.server_time,
        });
      }

      // 2e. Pelanggan utang + utang + pembayaran cicilan. Konflik versi
      // bila ada koreksi/hapus lokal belum tersinkron; sisa lokal tidak
      // ditimpa bila masih ada cicilan/refund utang belum tersinkron,
      // lalu dihitung ulang dari pokok dikurangi seluruh pembayaran.
      const unsyncedCreditCustomerIds = new Set(
        unsyncedOutbox
          .filter((o) => o.entity_type === 'credit_customer')
          .map((o) => o.entity_id),
      );
      for (const remoteCustomer of pull.changes.credit_customers ?? []) {
        const localCustomer = await database.credit_customers.get(remoteCustomer.id);
        if (localCustomer && unsyncedCreditCustomerIds.has(remoteCustomer.id)) {
          const differs =
            localCustomer.name !== remoteCustomer.name ||
            localCustomer.phone !== remoteCustomer.phone ||
            localCustomer.is_active !== remoteCustomer.is_active ||
            localCustomer.deleted_at !== remoteCustomer.deleted_at;
          if (differs) {
            await upsertOpenConflict(
              database,
              {
                entity_type: 'credit_customer',
                entity_id: remoteCustomer.id,
                entity_label: localCustomer.name,
                local_version: localCustomer.version,
                server_version: remoteCustomer.version,
                local_data: { ...localCustomer },
                server_data: { ...remoteCustomer },
              },
              pull.server_time,
            );
            detectedConflicts += 1;
          }
          continue;
        }
        if (!localCustomer || remoteCustomer.version >= localCustomer.version) {
          await database.credit_customers.put(remoteCustomer);
          appliedCreditCustomers += 1;
        }
      }
      const unsyncedCreditIds = new Set(
        unsyncedOutbox.filter((o) => o.entity_type === 'customer_credit').map((o) => o.entity_id),
      );
      const unsyncedCreditPaymentCreditIds = new Set<string>();
      for (const row of unsyncedOutbox) {
        if (row.entity_type === 'credit_payment') {
          const creditId = row.payload.credit_id;
          if (typeof creditId === 'string') unsyncedCreditPaymentCreditIds.add(creditId);
          continue;
        }
        if (row.entity_type === 'refund') {
          const entries = Array.isArray(row.payload.credit_adjustments)
            ? (row.payload.credit_adjustments as Array<{ credit_id?: unknown }>)
            : [];
          for (const entry of entries) {
            if (typeof entry.credit_id === 'string') {
              unsyncedCreditPaymentCreditIds.add(entry.credit_id);
            }
          }
        }
        if (row.entity_type === 'transaction') {
          const credit = row.payload.credit as { id?: unknown } | null | undefined;
          if (credit && typeof credit.id === 'string') {
            unsyncedCreditPaymentCreditIds.add(credit.id);
          }
        }
      }
      for (const remoteCredit of pull.changes.customer_credits ?? []) {
        const localCredit = await database.customer_credits.get(remoteCredit.id);
        if (localCredit && unsyncedCreditIds.has(remoteCredit.id)) {
          const differs =
            localCredit.principal_amount !== remoteCredit.principal_amount ||
            localCredit.customer_id !== remoteCredit.customer_id ||
            localCredit.deleted_at !== remoteCredit.deleted_at;
          if (differs) {
            await upsertOpenConflict(
              database,
              {
                entity_type: 'customer_credit',
                entity_id: remoteCredit.id,
                entity_label: `Utang ${localCredit.customer_name_snapshot}`,
                local_version: localCredit.version,
                server_version: remoteCredit.version,
                local_data: { ...localCredit },
                server_data: { ...remoteCredit },
              },
              pull.server_time,
            );
            detectedConflicts += 1;
          }
          continue;
        }
        if (!localCredit || remoteCredit.version >= localCredit.version) {
          await database.customer_credits.put({
            ...remoteCredit,
            outstanding_amount:
              localCredit && unsyncedCreditPaymentCreditIds.has(remoteCredit.id)
                ? localCredit.outstanding_amount
                : remoteCredit.outstanding_amount,
            status:
              localCredit && unsyncedCreditPaymentCreditIds.has(remoteCredit.id)
                ? localCredit.status
                : remoteCredit.status,
          });
          appliedCredits += 1;
        }
      }
      const affectedCreditIdsForRecalc = new Set<string>();
      for (const remotePayment of pull.changes.credit_payments ?? []) {
        const existingPayment = await database.credit_payments.get(remotePayment.id);
        if (!existingPayment) {
          await database.credit_payments.add({ ...remotePayment, sync_status: 'synced' });
          appliedCreditPayments += 1;
          affectedCreditIdsForRecalc.add(remotePayment.credit_id);
        } else if (existingPayment.sync_status !== 'synced') {
          await database.credit_payments.update(existingPayment.id, {
            sync_status: 'synced',
          });
        }
      }
      for (const creditId of affectedCreditIdsForRecalc) {
        const credit = await database.customer_credits.get(creditId);
        if (!credit) continue;
        const allPayments = await database.credit_payments
          .where('credit_id')
          .equals(creditId)
          .toArray();
        const outstanding = computeCreditOutstanding(credit.principal_amount, allPayments);
        await database.customer_credits.update(creditId, {
          outstanding_amount: outstanding,
          status: creditStatusFor(credit.principal_amount, outstanding),
          updated_at: pull.server_time,
        });
      }


      // 2f. Supplier + pembelian + item + pembayaran utang supplier.
      // Konflik versi supplier bila ada CRUD lokal belum tersinkron;
      // pembelian tidak dapat diubah sehingga yang belum tersinkron
      // tidak ditimpa, dan sisa lokal tidak ditimpa bila masih ada
      // cicilan belum tersinkron, lalu dihitung ulang dari pembayaran.
      const unsyncedSupplierIds = new Set(
        unsyncedOutbox.filter((o) => o.entity_type === 'supplier').map((o) => o.entity_id),
      );
      for (const remoteSupplier of pull.changes.suppliers ?? []) {
        const localSupplier = await database.suppliers.get(remoteSupplier.id);
        if (localSupplier && unsyncedSupplierIds.has(remoteSupplier.id)) {
          const differs =
            localSupplier.name !== remoteSupplier.name ||
            localSupplier.phone !== remoteSupplier.phone ||
            localSupplier.address !== remoteSupplier.address ||
            localSupplier.is_active !== remoteSupplier.is_active ||
            localSupplier.deleted_at !== remoteSupplier.deleted_at;
          if (differs) {
            await upsertOpenConflict(
              database,
              {
                entity_type: 'supplier',
                entity_id: remoteSupplier.id,
                entity_label: localSupplier.name,
                local_version: localSupplier.version,
                server_version: remoteSupplier.version,
                local_data: { ...localSupplier },
                server_data: { ...remoteSupplier },
              },
              pull.server_time,
            );
            detectedConflicts += 1;
          }
          continue;
        }
        if (!localSupplier || remoteSupplier.version >= localSupplier.version) {
          await database.suppliers.put(remoteSupplier);
          appliedSuppliers += 1;
        }
      }
      const unsyncedPurchaseIds = new Set(
        unsyncedOutbox
          .filter((o) => o.entity_type === 'supplier_purchase')
          .map((o) => o.entity_id),
      );
      const unsyncedSupplierPaymentPurchaseIds = new Set<string>();
      for (const row of unsyncedOutbox) {
        if (row.entity_type === 'supplier_payment') {
          const purchaseId = row.payload.purchase_id;
          if (typeof purchaseId === 'string') {
            unsyncedSupplierPaymentPurchaseIds.add(purchaseId);
          }
        }
        if (row.entity_type === 'supplier_purchase') {
          unsyncedSupplierPaymentPurchaseIds.add(row.entity_id);
        }
      }
      for (const remotePurchase of pull.changes.supplier_purchases ?? []) {
        if (unsyncedPurchaseIds.has(remotePurchase.id)) continue;
        const localPurchase = await database.supplier_purchases.get(remotePurchase.id);
        if (!localPurchase || remotePurchase.updated_at >= localPurchase.updated_at) {
          const preserveLocalDebt =
            localPurchase && unsyncedSupplierPaymentPurchaseIds.has(remotePurchase.id);
          await database.supplier_purchases.put({
            ...remotePurchase,
            paid_amount: preserveLocalDebt
              ? localPurchase.paid_amount
              : remotePurchase.paid_amount,
            outstanding_amount: preserveLocalDebt
              ? localPurchase.outstanding_amount
              : remotePurchase.outstanding_amount,
            status: preserveLocalDebt ? localPurchase.status : remotePurchase.status,
            sync_status: 'synced',
          });
          appliedSupplierPurchases += 1;
        }
      }
      const affectedCostProductIds = new Set<string>();
      for (const row of unsyncedOutbox) {
        if (row.entity_type !== 'supplier_purchase') continue;
        const payloadItems = Array.isArray(row.payload.items)
          ? (row.payload.items as Array<{ product_id?: unknown }>)
          : [];
        for (const payloadItem of payloadItems) {
          if (typeof payloadItem.product_id === 'string') {
            affectedCostProductIds.add(payloadItem.product_id);
          }
        }
      }
      for (const remoteItem of pull.changes.supplier_purchase_items ?? []) {
        const parent = await database.supplier_purchases.get(remoteItem.purchase_id);
        if (!parent || unsyncedPurchaseIds.has(remoteItem.purchase_id)) continue;
        await database.supplier_purchase_items.put(remoteItem);
        affectedCostProductIds.add(remoteItem.product_id);
      }
      const affectedPurchaseIdsForRecalc = new Set<string>();
      for (const remotePayment of pull.changes.supplier_payments ?? []) {
        const existingPayment = await database.supplier_payments.get(remotePayment.id);
        if (!existingPayment) {
          await database.supplier_payments.add({ ...remotePayment, sync_status: 'synced' });
          appliedSupplierPayments += 1;
          affectedPurchaseIdsForRecalc.add(remotePayment.purchase_id);
        } else if (existingPayment.sync_status !== 'synced') {
          await database.supplier_payments.update(existingPayment.id, {
            sync_status: 'synced',
          });
        }
      }
      for (const purchaseId of affectedPurchaseIdsForRecalc) {
        const purchase = await database.supplier_purchases.get(purchaseId);
        if (!purchase) continue;
        const allPayments = await database.supplier_payments
          .where('purchase_id')
          .equals(purchaseId)
          .toArray();
        const outstanding = computeSupplierOutstanding(purchase.total_amount, allPayments);
        await database.supplier_purchases.update(purchaseId, {
          paid_amount: purchase.total_amount - outstanding,
          outstanding_amount: outstanding,
          status: supplierPurchaseStatusFor(purchase.total_amount, outstanding),
          updated_at: pull.server_time,
        });
      }
      // Harga beli terakhir mengikuti item pembelian paling akhir
      // (tanggal nota, lalu waktu catat) dari seluruh item lokal, agar
      // pull produk lama tidak menimpa harga beli pembelian yang belum
      // tersinkron dan sebaliknya.
      for (const productId of affectedCostProductIds) {
        const product = await database.products.get(productId);
        if (!product) continue;
        const productItems = await database.supplier_purchase_items
          .where('product_id')
          .equals(productId)
          .toArray();
        if (productItems.length === 0) continue;
        let latest: { unit_cost: number; sortKey: string } | null = null;
        for (const productItem of productItems) {
          const parent = await database.supplier_purchases.get(productItem.purchase_id);
          if (!parent) continue;
          const sortKey = `${parent.purchase_date}|${parent.created_at}`;
          if (!latest || sortKey >= latest.sortKey) {
            latest = { unit_cost: productItem.unit_cost, sortKey };
          }
        }
        if (latest && product.last_purchase_cost !== latest.unit_cost) {
          await database.products.update(productId, {
            last_purchase_cost: latest.unit_cost,
          });
        }
      }


      // 2g. Shift kasir: yang belum tersinkron tidak ditimpa; bentrok
      // versi (mis. ditutup di dua perangkat) menjadi konflik Admin.
      // Dua shift terbuka untuk kasir yang sama dari perangkat berbeda
      // tetap tampil apa adanya agar Admin dapat menutup salah satunya;
      // server menolak shift terbuka kedua saat sinkronisasi.
      const unsyncedShiftIds = new Set(
        unsyncedOutbox.filter((o) => o.entity_type === 'cashier_shift').map((o) => o.entity_id),
      );
      for (const remoteShift of pull.changes.cashier_shifts ?? []) {
        const localShift = await database.cashier_shifts.get(remoteShift.id);
        if (localShift && unsyncedShiftIds.has(remoteShift.id)) {
          const differs =
            localShift.status !== remoteShift.status ||
            localShift.opening_cash !== remoteShift.opening_cash ||
            localShift.counted_cash !== remoteShift.counted_cash ||
            localShift.expected_cash !== remoteShift.expected_cash ||
            localShift.difference_amount !== remoteShift.difference_amount ||
            localShift.closed_by_id !== remoteShift.closed_by_id;
          if (differs && remoteShift.version >= localShift.version) {
            await upsertOpenConflict(
              database,
              {
                entity_type: 'cashier_shift',
                entity_id: remoteShift.id,
                entity_label: `Shift ${localShift.cashier_name_snapshot}`,
                local_version: localShift.version,
                server_version: remoteShift.version,
                local_data: { ...localShift },
                server_data: { ...remoteShift },
              },
              pull.server_time,
            );
            detectedConflicts += 1;
          }
          continue;
        }
        if (!localShift || remoteShift.version >= localShift.version) {
          await database.cashier_shifts.put({ ...remoteShift, sync_status: 'synced' });
          appliedCashierShifts += 1;
        }
      }

      // 2g-1. Kas masuk/keluar laci (append-only, gabung berdasarkan ID)
      for (const remoteDrawer of pull.changes.cash_drawer_movements ?? []) {
        const localDrawer = await database.cash_drawer_movements.get(remoteDrawer.id);
        if (!localDrawer) {
          await database.cash_drawer_movements.add({ ...remoteDrawer, sync_status: 'synced' });
        } else if (localDrawer.sync_status !== 'synced') {
          await database.cash_drawer_movements.update(localDrawer.id, { sync_status: 'synced' });
        }
      }

      // 2g-2. Sesi & item stock opname (hanya timpa bila tidak ada outbox lokal tertunda)
      const unsyncedOpnameIds = new Set(
        unsyncedOutbox.filter((o) => o.entity_type === 'stock_opname_session').map((o) => o.entity_id),
      );
      for (const remoteSession of pull.changes.stock_opname_sessions ?? []) {
        if (unsyncedOpnameIds.has(remoteSession.id)) continue;
        await database.stock_opname_sessions.put({ ...remoteSession, sync_status: 'synced' });
      }
      for (const remoteItem of pull.changes.stock_opname_items ?? []) {
        if (unsyncedOpnameIds.has(remoteItem.session_id)) continue;
        await database.stock_opname_items.put(remoteItem);
      }

      // 2g-3. Catatan pengeluaran harian (gabung berdasarkan versi bila tidak ada outbox tertunda)
      const unsyncedExpenseIds = new Set(
        unsyncedOutbox.filter((o) => o.entity_type === 'daily_expense').map((o) => o.entity_id),
      );
      for (const remoteExpense of pull.changes.daily_expenses ?? []) {
        if (unsyncedExpenseIds.has(remoteExpense.id)) continue;
        const localExpense = await database.daily_expenses.get(remoteExpense.id);
        if (!localExpense || remoteExpense.version >= localExpense.version) {
          await database.daily_expenses.put({ ...remoteExpense, sync_status: 'synced' });
        }
      }

      // 2g-4. Rincian pembayaran campuran (split payment)
      for (const remotePayment of pull.changes.transaction_payments ?? []) {
        await database.transaction_payments.put(remotePayment);
      }

      // 2g-5. Retur barang ke supplier (append-only, tahan duplikat)
      const unsyncedReturnIds = new Set(
        unsyncedOutbox.filter((o) => o.entity_type === 'supplier_return').map((o) => o.entity_id),
      );
      for (const remoteReturn of pull.changes.supplier_returns ?? []) {
        if (unsyncedReturnIds.has(remoteReturn.id)) continue;
        await database.supplier_returns.put({ ...remoteReturn, sync_status: 'synced' });
      }
      for (const remoteRetItem of pull.changes.supplier_return_items ?? []) {
        if (unsyncedReturnIds.has(remoteRetItem.return_id)) continue;
        await database.supplier_return_items.put(remoteRetItem);
      }

      // 2h. Jurnal manual akuntansi append-only: gabung berdasarkan ID,
      // yang belum tersinkron tidak ditimpa (isinya tidak pernah berubah;
      // pembatalan adalah entri pembalik baru).
      for (const remoteEntry of pull.changes.journal_entries ?? []) {
        const localEntry = await database.journal_entries.get(remoteEntry.id);
        if (!localEntry) {
          await database.journal_entries.add({ ...remoteEntry, sync_status: 'synced' });
          appliedJournalEntries += 1;
        } else if (localEntry.sync_status !== 'synced') {
          await database.journal_entries.update(localEntry.id, { sync_status: 'synced' });
        }
      }

      // 2i. Audit log append-only dari server (pemulihan jejak setelah
      // ganti perangkat/cache bersih): gabung berdasarkan ID.
      for (const remoteAudit of pull.changes.audit_logs ?? []) {
        const localAudit = await database.audit_logs.get(remoteAudit.id);
        if (!localAudit) {
          await database.audit_logs.add({
            ...remoteAudit,
            sync_enqueued: true,
            sync_status: 'synced',
          });
          appliedAuditLogs += 1;
        } else if (!localAudit.sync_enqueued || localAudit.sync_status !== 'synced') {
          await database.audit_logs.update(localAudit.id, {
            sync_enqueued: true,
            sync_status: 'synced',
          });
        }
      }

      // 3. Riwayat movement stok — gabungkan tanpa menimpa, lalu jumlahkan ulang delta per produk
      for (const remoteMove of pull.changes.stock_movements) {
        const existingMove = await database.stock_movements.get(remoteMove.id);
        if (!existingMove) {
          await database.stock_movements.add({
            ...remoteMove,
            sync_status: 'synced',
          });
          appliedMovements += 1;
          affectedProductIdsForStockRecalc.add(remoteMove.product_id);
        } else if (existingMove.sync_status !== 'synced') {
          await database.stock_movements.update(existingMove.id, { sync_status: 'synced' });
        }
      }

      for (const productId of affectedProductIdsForStockRecalc) {
        const prod = await database.products.get(productId);
        if (!prod) continue;
        const allMoves = await database.stock_movements
          .where('product_id')
          .equals(productId)
          .toArray();
        const summedStock = allMoves.reduce((sum, move) => sum + move.delta, 0);
        await database.products.update(productId, {
          stock_on_hand: summedStock,
          updated_at: pull.server_time,
        });
      }

      // 4. Riwayat transaksi, item, dan refund (pulih setelah hapus cache).
      // Transaksi lokal yang belum tersinkron tidak ditimpa versi server.
      const unsyncedTxIds = new Set(
        unsyncedOutbox.filter((o) => o.entity_type === 'transaction').map((o) => o.entity_id),
      );
      const unsyncedRefundIds = new Set(
        unsyncedOutbox.filter((o) => o.entity_type === 'refund').map((o) => o.entity_id),
      );
      for (const remoteTx of pull.changes.transactions ?? []) {
        const localTx = await database.transactions.get(remoteTx.id);
        if (localTx && (localTx.sync_status !== 'synced' || unsyncedTxIds.has(remoteTx.id))) {
          continue;
        }
        await database.transactions.put({ ...remoteTx, sync_status: 'synced' });
        appliedTransactions += 1;
      }
      for (const remoteItem of pull.changes.transaction_items ?? []) {
        const parent = await database.transactions.get(remoteItem.transaction_id);
        if (!parent || unsyncedTxIds.has(remoteItem.transaction_id)) continue;
        await database.transaction_items.put(remoteItem);
      }
      for (const remoteRefund of pull.changes.refunds ?? []) {
        const localRefund = await database.refunds.get(remoteRefund.id);
        if (
          localRefund &&
          (localRefund.sync_status !== 'synced' || unsyncedRefundIds.has(remoteRefund.id))
        ) {
          continue;
        }
        await database.refunds.put({ ...remoteRefund, sync_status: 'synced' });
        appliedRefunds += 1;
      }

      // 5. Pengaturan toko
      if (pull.changes.settings) {
        const remoteSettings = pull.changes.settings;
        const localSettings = await database.settings.get('default');
        if (
          localSettings &&
          hasUnsyncedSettings &&
          (localSettings.store_name !== remoteSettings.store_name ||
            localSettings.tax_enabled !== remoteSettings.tax_enabled ||
            localSettings.tax_rate_percent !== remoteSettings.tax_rate_percent ||
            JSON.stringify(localSettings.feature_flags ?? {}) !==
              JSON.stringify(remoteSettings.feature_flags ?? {}))
        ) {
          await upsertOpenConflict(
            database,
            {
              entity_type: 'settings',
              entity_id: 'default',
              entity_label: 'Pengaturan Toko',
              local_version: localSettings.version,
              server_version: remoteSettings.version,
              local_data: { ...localSettings },
              server_data: { ...remoteSettings },
            },
            pull.server_time,
          );
          detectedConflicts += 1;
        } else if (!localSettings || remoteSettings.version >= localSettings.version) {
          // Kunci tutup buku hanya bergerak maju antarperangkat.
          const lockedThrough = [
            localSettings?.accounting_locked_through,
            remoteSettings.accounting_locked_through,
          ]
            .filter((value): value is string => Boolean(value))
            .sort()
            .at(-1) ?? null;
          await database.settings.put({
            ...remoteSettings,
            accounting_locked_through: lockedThrough,
          });
          appliedSettings = true;
        }
      }

      // 6. Maju kursor hanya setelah seluruh perubahan lokal berhasil disimpan
      const unsyncedCount = await countUnsyncedOutboxItems(database);
      await database.sync_state.update('current', {
        server_cursor: pull.next_cursor,
        last_synced_at: pull.server_time,
        pending_count: unsyncedCount,
        ...(detectedConflicts > 0
          ? {
              last_error: `Ditemukan ${detectedConflicts} konflik data yang menunggu pilihan Admin.`,
            }
          : { last_error: null }),
      });
    },
  );

  return {
    appliedCategories,
    appliedProducts,
    appliedMovements,
    appliedTransactions,
    appliedRefunds,
    appliedBundles,
    appliedMembers,
    appliedPointEntries,
    appliedCreditCustomers,
    appliedCredits,
    appliedCreditPayments,
    appliedSuppliers,
    appliedSupplierPurchases,
    appliedSupplierPayments,
    appliedCashierShifts,
    appliedJournalEntries,
    appliedAuditLogs,
    detectedConflicts,
    appliedSettings,
  };
}

/**
 * Resolusi konflik data khusus Admin (ARCHITECTURE.md §8.3 & §10):
 * - `use_server`: menerapkan versi server ke perangkat dan menutup outbox lokal yang bentrok.
 * - `keep_local`: menaikkan `version` lokal di atas versi server dan mengantrekan pembaruan baru ke outbox.
 * Selalu dicatat di `audit_logs` dengan aksi `conflict_resolved`.
 */
export async function resolveSyncConflict(
  input: {
    conflictId: string;
    resolution: SyncConflictResolution;
    actorId?: string;
    actorRole?: UserRole;
  },
  database: PosDatabase = getPosDatabase(),
): Promise<SyncConflictRecord> {
  const session = await database.session_meta.get('current');
  const effectiveRole: UserRole = input.actorRole ?? (session?.is_authenticated ? session.last_user_role : 'cashier');
  assertRolePermission(
    effectiveRole,
    'conflicts:resolve',
    'Akses ditolak: penyelesaian konflik data hanya dapat dilakukan oleh Admin.',
  );

  const actorId = input.actorId ?? session?.last_user_id ?? DEFAULT_LOCAL_ADMIN_ID;
  const now = nowUtcIso();
  let resolvedRecord!: SyncConflictRecord;

  await database.transaction(
    'rw',
    [
      database.sync_conflicts,
      database.products,
      database.bundles,
      database.members,
      database.credit_customers,
      database.customer_credits,
      database.suppliers,
      database.cashier_shifts,
      database.categories,
      database.settings,
      database.outbox,
      database.audit_logs,
      database.sync_state,
    ],
    async () => {
      const conflict = await database.sync_conflicts.get(input.conflictId);
      if (!conflict || conflict.status !== 'open') {
        throw new Error('Konflik sinkronisasi tidak ditemukan atau sudah diselesaikan.');
      }

      const nextVersion = await resolveNextEntityVersion(
        database,
        conflict.entity_type,
        conflict.entity_id,
        Math.max(conflict.local_version, conflict.server_version),
      );

      // Tutup outbox lama yang bentrok untuk entitas ini
      const relatedOutbox = await database.outbox
        .where('entity_id')
        .equals(conflict.entity_id)
        .toArray();
      for (const row of relatedOutbox) {
        if (row.entity_type === conflict.entity_type && row.status !== 'done') {
          await database.outbox.update(row.id, {
            status: 'done',
            last_error: null,
            next_retry_at: null,
          });
        }
      }

      if (conflict.entity_type === 'product') {
        const localCurrent = await database.products.get(conflict.entity_id);
        const preservedStock = localCurrent?.stock_on_hand ?? Number(conflict.local_data.stock_on_hand ?? 0);

        if (input.resolution === 'use_server') {
          const remote = conflict.server_data as unknown as ProductRecord;
          const remotePackSize = remote.pack_size ?? null;
          await database.products.put({
            ...remote,
            base_unit: normalizeBaseUnit(remote.base_unit),
            pack_size: remotePackSize,
            sale_mode: resolveProductSaleMode({
              pack_size: remotePackSize,
              sale_mode: normalizeProductSaleMode(remote.sale_mode),
            }),
            stock_on_hand: preservedStock,
          });
        } else {
          const chosen = conflict.local_data as unknown as ProductRecord;
          const chosenPackSize = chosen.pack_size ?? null;
          const bumped: ProductRecord = {
            ...chosen,
            base_unit: normalizeBaseUnit(chosen.base_unit),
            pack_size: chosenPackSize,
            sale_mode: resolveProductSaleMode({
              pack_size: chosenPackSize,
              sale_mode: normalizeProductSaleMode(chosen.sale_mode),
            }),
            stock_on_hand: preservedStock,
            version: nextVersion,
            updated_at: now,
          };
          await database.products.put(bumped);
          const outboxId = generateId();
          const idempotencyKey = await resolveUniqueIdempotencyKey(
            database,
            `product:resolve:${bumped.id}:v${nextVersion}`,
            outboxId,
          );
          await database.outbox.add({
            id: outboxId,
            entity_type: 'product',
            entity_id: bumped.id,
            operation: bumped.deleted_at ? 'delete' : 'update',
            payload: { ...bumped },
            idempotency_key: idempotencyKey,
            attempt_count: 0,
            last_error: null,
            next_retry_at: null,
            created_at: now,
            status: 'pending',
          });
        }
      } else if (conflict.entity_type === 'category') {
        if (input.resolution === 'use_server') {
          await database.categories.put(conflict.server_data as unknown as CategoryRecord);
        } else {
          const chosen = conflict.local_data as unknown as CategoryRecord;
          const bumped: CategoryRecord = {
            ...chosen,
            version: nextVersion,
            updated_at: now,
          };
          await database.categories.put(bumped);
          const outboxId = generateId();
          const idempotencyKey = await resolveUniqueIdempotencyKey(
            database,
            `category:resolve:${bumped.id}:v${nextVersion}`,
            outboxId,
          );
          await database.outbox.add({
            id: outboxId,
            entity_type: 'category',
            entity_id: bumped.id,
            operation: bumped.deleted_at ? 'delete' : 'update',
            payload: { ...bumped },
            idempotency_key: idempotencyKey,
            attempt_count: 0,
            last_error: null,
            next_retry_at: null,
            created_at: now,
            status: 'pending',
          });
        }
      } else if (conflict.entity_type === 'bundle') {
        if (input.resolution === 'use_server') {
          await database.bundles.put(conflict.server_data as unknown as BundleRecord);
        } else {
          const chosen = conflict.local_data as unknown as BundleRecord;
          const bumped: BundleRecord = {
            ...chosen,
            version: nextVersion,
            updated_at: now,
          };
          await database.bundles.put(bumped);
          const outboxId = generateId();
          const idempotencyKey = await resolveUniqueIdempotencyKey(
            database,
            `bundle:resolve:${bumped.id}:v${nextVersion}`,
            outboxId,
          );
          await database.outbox.add({
            id: outboxId,
            entity_type: 'bundle',
            entity_id: bumped.id,
            operation: bumped.deleted_at ? 'delete' : 'update',
            payload: { ...bumped },
            idempotency_key: idempotencyKey,
            attempt_count: 0,
            last_error: null,
            next_retry_at: null,
            created_at: now,
            status: 'pending',
          });
        }
      } else if (conflict.entity_type === 'member') {
        if (input.resolution === 'use_server') {
          await database.members.put(conflict.server_data as unknown as MemberRecord);
        } else {
          const chosen = conflict.local_data as unknown as MemberRecord;
          const bumped: MemberRecord = {
            ...chosen,
            version: nextVersion,
            updated_at: now,
          };
          await database.members.put(bumped);
          const outboxId = generateId();
          const idempotencyKey = await resolveUniqueIdempotencyKey(
            database,
            `member:resolve:${bumped.id}:v${nextVersion}`,
            outboxId,
          );
          await database.outbox.add({
            id: outboxId,
            entity_type: 'member',
            entity_id: bumped.id,
            operation: bumped.deleted_at ? 'delete' : 'update',
            payload: { ...bumped },
            idempotency_key: idempotencyKey,
            attempt_count: 0,
            last_error: null,
            next_retry_at: null,
            created_at: now,
            status: 'pending',
          });
        }
      } else if (conflict.entity_type === 'credit_customer') {
        if (input.resolution === 'use_server') {
          await database.credit_customers.put(
            conflict.server_data as unknown as CreditCustomerRecord,
          );
        } else {
          const chosen = conflict.local_data as unknown as CreditCustomerRecord;
          const bumped: CreditCustomerRecord = {
            ...chosen,
            version: nextVersion,
            updated_at: now,
          };
          await database.credit_customers.put(bumped);
          const outboxId = generateId();
          const idempotencyKey = await resolveUniqueIdempotencyKey(
            database,
            `credit_customer:resolve:${bumped.id}:v${nextVersion}`,
            outboxId,
          );
          await database.outbox.add({
            id: outboxId,
            entity_type: 'credit_customer',
            entity_id: bumped.id,
            operation: bumped.deleted_at ? 'delete' : 'update',
            payload: { ...bumped },
            idempotency_key: idempotencyKey,
            attempt_count: 0,
            last_error: null,
            next_retry_at: null,
            created_at: now,
            status: 'pending',
          });
        }
      } else if (conflict.entity_type === 'customer_credit') {
        const localCurrent = await database.customer_credits.get(conflict.entity_id);
        if (input.resolution === 'use_server') {
          const remote = conflict.server_data as unknown as CustomerCreditRecord;
          await database.customer_credits.put({
            ...remote,
            // Sisa mengikuti pembayaran lokal tercatat, bukan definisi.
            outstanding_amount: localCurrent?.outstanding_amount ?? remote.outstanding_amount,
            status: localCurrent?.status ?? remote.status,
          });
        } else {
          const chosen = conflict.local_data as unknown as CustomerCreditRecord;
          const bumped: CustomerCreditRecord = {
            ...chosen,
            outstanding_amount: localCurrent?.outstanding_amount ?? chosen.outstanding_amount,
            status: localCurrent?.status ?? chosen.status,
            version: nextVersion,
            updated_at: now,
          };
          await database.customer_credits.put(bumped);
          const outboxId = generateId();
          const idempotencyKey = await resolveUniqueIdempotencyKey(
            database,
            `customer_credit:resolve:${bumped.id}:v${nextVersion}`,
            outboxId,
          );
          await database.outbox.add({
            id: outboxId,
            entity_type: 'customer_credit',
            entity_id: bumped.id,
            operation: bumped.deleted_at ? 'delete' : 'update',
            payload: { ...bumped },
            idempotency_key: idempotencyKey,
            attempt_count: 0,
            last_error: null,
            next_retry_at: null,
            created_at: now,
            status: 'pending',
          });
        }
      } else if (conflict.entity_type === 'supplier') {
        if (input.resolution === 'use_server') {
          await database.suppliers.put(conflict.server_data as unknown as SupplierRecord);
        } else {
          const chosen = conflict.local_data as unknown as SupplierRecord;
          const bumped: SupplierRecord = {
            ...chosen,
            version: nextVersion,
            updated_at: now,
          };
          await database.suppliers.put(bumped);
          const outboxId = generateId();
          const idempotencyKey = await resolveUniqueIdempotencyKey(
            database,
            `supplier:resolve:${bumped.id}:v${nextVersion}`,
            outboxId,
          );
          await database.outbox.add({
            id: outboxId,
            entity_type: 'supplier',
            entity_id: bumped.id,
            operation: bumped.deleted_at ? 'delete' : 'update',
            payload: { ...bumped },
            idempotency_key: idempotencyKey,
            attempt_count: 0,
            last_error: null,
            next_retry_at: null,
            created_at: now,
            status: 'pending',
          });
        }
      } else if (conflict.entity_type === 'cashier_shift') {
        if (input.resolution === 'use_server') {
          await database.cashier_shifts.put({
            ...(conflict.server_data as unknown as CashierShiftRecord),
            sync_status: 'synced',
          });
        } else {
          const chosen = conflict.local_data as unknown as CashierShiftRecord;
          const bumped: CashierShiftRecord = {
            ...chosen,
            version: nextVersion,
            updated_at: now,
            sync_status: 'pending',
          };
          await database.cashier_shifts.put(bumped);
          const outboxId = generateId();
          const idempotencyKey = await resolveUniqueIdempotencyKey(
            database,
            `cashier_shift:resolve:${bumped.id}:v${nextVersion}`,
            outboxId,
          );
          await database.outbox.add({
            id: outboxId,
            entity_type: 'cashier_shift',
            entity_id: bumped.id,
            operation: 'update',
            payload: { ...bumped },
            idempotency_key: idempotencyKey,
            attempt_count: 0,
            last_error: null,
            next_retry_at: null,
            created_at: now,
            status: 'pending',
          });
        }
      } else if (conflict.entity_type === 'settings') {
        if (input.resolution === 'use_server') {
          await database.settings.put(conflict.server_data as unknown as StoreSettingsRecord);
        } else {
          const chosen = conflict.local_data as unknown as StoreSettingsRecord;
          const bumped: StoreSettingsRecord = {
            ...chosen,
            version: nextVersion,
            updated_at: now,
          };
          await database.settings.put(bumped);
          const outboxId = generateId();
          const idempotencyKey = await resolveUniqueIdempotencyKey(
            database,
            `settings:resolve:default:v${nextVersion}`,
            outboxId,
          );
          await database.outbox.add({
            id: outboxId,
            entity_type: 'settings',
            entity_id: 'default',
            operation: 'update',
            payload: { ...bumped },
            idempotency_key: idempotencyKey,
            attempt_count: 0,
            last_error: null,
            next_retry_at: null,
            created_at: now,
            status: 'pending',
          });
        }
      }

      resolvedRecord = {
        ...conflict,
        status: 'resolved',
        resolution: input.resolution,
        resolved_at: now,
        resolved_by: actorId,
      };
      await database.sync_conflicts.put(resolvedRecord);

      await database.audit_logs.add({
        id: generateId(),
        action: 'conflict_resolved',
        actor_id: actorId,
        entity_type: conflict.entity_type,
        entity_id: conflict.entity_id,
        reason:
          input.resolution === 'use_server'
            ? `Konflik ${conflict.entity_label} diselesaikan: pilih versi server (v${conflict.server_version})`
            : `Konflik ${conflict.entity_label} diselesaikan: pertahankan versi perangkat (v${nextVersion})`,
        metadata: {
          conflict_id: conflict.id,
          resolution: input.resolution,
          local_version: conflict.local_version,
          server_version: conflict.server_version,
        },
        created_at: now,
      });

      const unsyncedCount = await countUnsyncedOutboxItems(database);
      const remainingOpen = await database.sync_conflicts.where('status').equals('open').count();
      await database.sync_state.update('current', {
        pending_count: unsyncedCount,
        last_error:
          remainingOpen > 0
            ? `Masih ada ${remainingOpen} konflik data menunggu pilihan Admin.`
            : null,
      });
    },
  );

  return resolvedRecord;
}

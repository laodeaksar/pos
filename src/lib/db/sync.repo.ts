import { assertRolePermission } from '@/features/auth/auth.logic';
import {
  computeNextRetryAt,
  isOutboxReadyForRetry,
  type SyncPullResponse,
  type SyncPushItemResult,
} from '@/features/sync/sync.types';
import { generateId, nowUtcIso } from '@/lib/ids';
import { DEFAULT_LOCAL_ADMIN_ID, getPosDatabase, type PosDatabase } from './database';
import type {
  CategoryRecord,
  OutboxRecord,
  ProductRecord,
  StoreSettingsRecord,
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
  const all = await database.outbox.toArray();
  return all.filter((item) => item.status !== 'done').length;
}

export async function getOutboxOverview(
  limit = 25,
  database: PosDatabase = getPosDatabase(),
): Promise<OutboxOverview> {
  const [allOutbox, openConflicts] = await Promise.all([
    database.outbox.orderBy('created_at').reverse().toArray(),
    database.sync_conflicts.where('status').equals('open').toArray(),
  ]);

  let pendingCount = 0;
  let failedCount = 0;
  let doneCount = 0;

  for (const item of allOutbox) {
    if (item.status === 'done') doneCount += 1;
    else if (item.status === 'failed') failedCount += 1;
    else pendingCount += 1;
  }

  return {
    pendingCount,
    failedCount,
    doneCount,
    openConflictCount: openConflicts.length,
    recentItems: allOutbox.slice(0, limit),
    openConflicts: openConflicts.sort((a, b) => b.detected_at.localeCompare(a.detected_at)),
  };
}

/**
 * Mengambil batch outbox tertua yang siap dikirim (`pending`, atau `failed` yang jeda retry-nya sudah tiba).
 */
export async function getNextOutboxBatch(
  limit = 20,
  nowMs = Date.now(),
  database: PosDatabase = getPosDatabase(),
): Promise<OutboxRecord[]> {
  const ordered = await database.outbox.orderBy('created_at').toArray();
  const ready = ordered.filter((item) => isOutboxReadyForRetry(item, nowMs));
  // Urutan ketergantungan: pengaturan/kategori -> produk -> stok awal -> transaksi -> refund.
  const priority: Record<OutboxRecord['entity_type'], number> = {
    settings: 0,
    category: 1,
    product: 2,
    stock_movement: 3,
    transaction: 4,
    refund: 5,
  };
  ready.sort(
    (a, b) =>
      priority[a.entity_type] - priority[b.entity_type] ||
      a.created_at.localeCompare(b.created_at),
  );
  return ready.slice(0, limit);
}

export async function markOutboxItemsSending(
  outboxIds: string[],
  database: PosDatabase = getPosDatabase(),
): Promise<void> {
  if (outboxIds.length === 0) return;
  await database.transaction('rw', [database.outbox], async () => {
    for (const id of outboxIds) {
      await database.outbox.update(id, { status: 'sending' });
    }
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
    for (const id of outboxIds) {
      const existing = await database.outbox.get(id);
      if (!existing || existing.status === 'done') continue;
      const nextAttempts = existing.attempt_count + 1;
      await database.outbox.update(id, {
        status: 'failed',
        attempt_count: nextAttempts,
        last_error: errorMessage,
        next_retry_at: computeNextRetryAt(nextAttempts, nowMs),
      });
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
    const failed = await database.outbox.where('status').equals('failed').toArray();
    for (const item of failed) {
      await database.outbox.update(item.id, {
        status: 'pending',
        next_retry_at: null,
      });
      resetCount += 1;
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
  const existingOpen = await database.sync_conflicts
    .where('entity_id')
    .equals(conflictInput.entity_id)
    .toArray();

  const match = existingOpen.find(
    (c) => c.status === 'open' && c.entity_type === conflictInput.entity_type,
  );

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
            for (const move of relatedMoves) {
              if (move.sync_status !== 'synced') {
                await database.stock_movements.update(move.id, { sync_status: 'synced' });
              }
            }
          } else if (res.entity_type === 'stock_movement') {
            await database.stock_movements.update(res.entity_id, { sync_status: 'synced' });
          } else if (res.entity_type === 'refund') {
            await database.refunds.update(res.entity_id, { sync_status: 'synced' });
            const payloadMoves = Array.isArray(outboxRow.payload.stock_movements)
              ? (outboxRow.payload.stock_movements as Array<{ id?: string }>)
              : [];
            for (const move of payloadMoves) {
              if (typeof move.id === 'string') {
                await database.stock_movements.update(move.id, { sync_status: 'synced' });
              }
            }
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
  detectedConflicts: number;
  appliedSettings: boolean;
}> {
  let appliedCategories = 0;
  let appliedProducts = 0;
  let appliedMovements = 0;
  let appliedTransactions = 0;
  let appliedRefunds = 0;
  let detectedConflicts = 0;
  let appliedSettings = false;

  await database.transaction(
    'rw',
    [
      database.categories,
      database.products,
      database.stock_movements,
      database.transactions,
      database.transaction_items,
      database.refunds,
      database.settings,
      database.outbox,
      database.sync_conflicts,
      database.sync_state,
    ],
    async () => {
      const unsyncedOutbox = (await database.outbox.toArray()).filter((o) => o.status !== 'done');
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
        if (localProd && unsyncedProductIds.has(remoteProd.id)) {
          const differs =
            localProd.name !== remoteProd.name ||
            localProd.sku !== remoteProd.sku ||
            localProd.price !== remoteProd.price ||
            localProd.low_stock_threshold !== remoteProd.low_stock_threshold ||
            localProd.is_active !== remoteProd.is_active ||
            localProd.deleted_at !== remoteProd.deleted_at;

          if (differs) {
            await upsertOpenConflict(
              database,
              {
                entity_type: 'product',
                entity_id: remoteProd.id,
                entity_label: `${localProd.name} (${localProd.sku})`,
                local_version: localProd.version,
                server_version: remoteProd.version,
                local_data: { ...localProd },
                server_data: { ...remoteProd },
              },
              pull.server_time,
            );
            detectedConflicts += 1;
            continue;
          }
        }

        if (!localProd) {
          await database.products.put(remoteProd);
          appliedProducts += 1;
        } else if (remoteProd.version >= localProd.version) {
          await database.products.put({
            ...remoteProd,
            // Pertahankan stock_on_hand lokal dulu; akan dihitung ulang dari seluruh movement di langkah 3
            stock_on_hand: localProd.stock_on_hand,
          });
          appliedProducts += 1;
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
          await database.settings.put(remoteSettings);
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

      const nextVersion = Math.max(conflict.local_version, conflict.server_version) + 1;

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
          await database.products.put({
            ...remote,
            stock_on_hand: preservedStock,
          });
        } else {
          const chosen = conflict.local_data as unknown as ProductRecord;
          const bumped: ProductRecord = {
            ...chosen,
            stock_on_hand: preservedStock,
            version: nextVersion,
            updated_at: now,
          };
          await database.products.put(bumped);
          await database.outbox.add({
            id: generateId(),
            entity_type: 'product',
            entity_id: bumped.id,
            operation: bumped.deleted_at ? 'delete' : 'update',
            payload: { ...bumped },
            idempotency_key: `product:resolve:${bumped.id}:v${nextVersion}`,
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
          await database.outbox.add({
            id: generateId(),
            entity_type: 'category',
            entity_id: bumped.id,
            operation: bumped.deleted_at ? 'delete' : 'update',
            payload: { ...bumped },
            idempotency_key: `category:resolve:${bumped.id}:v${nextVersion}`,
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
          await database.outbox.add({
            id: generateId(),
            entity_type: 'settings',
            entity_id: 'default',
            operation: 'update',
            payload: { ...bumped },
            idempotency_key: `settings:resolve:default:v${nextVersion}`,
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

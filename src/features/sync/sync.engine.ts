import { getPosDatabase, type PosDatabase } from '@/lib/db/database';
import {
  applySyncPullChanges,
  applySyncPushResults,
  getNextOutboxBatch,
  markOutboxBatchNetworkFailure,
  markOutboxItemsSending,
} from '@/lib/db/sync.repo';
import { getOrCreateDeviceId } from '@/lib/ids';
import type {
  SyncPullResponse,
  SyncPushRequest,
  SyncPushResponse,
  SyncStatusResponse,
} from './sync.types';

export interface SyncPullOptions {
  historyOnly?: boolean;
}

export interface SyncTransport {
  push(request: SyncPushRequest): Promise<SyncPushResponse>;
  pull(cursor: string | null, options?: SyncPullOptions): Promise<SyncPullResponse>;
}

export interface SyncCycleSummary {
  ok: boolean;
  pushedAccepted: number;
  pushedDuplicate: number;
  pushedConflict: number;
  pushedRejected: number;
  pulledCategories: number;
  pulledProducts: number;
  pulledMovements: number;
  pulledTransactions: number;
  pulledRefunds: number;
  pulledBundles: number;
  pulledMembers: number;
  pulledPointEntries: number;
  pulledCreditCustomers: number;
  pulledCredits: number;
  pulledCreditPayments: number;
  pulledSuppliers: number;
  pulledSupplierPurchases: number;
  pulledSupplierPayments: number;
  pulledCashierShifts: number;
  pulledSettings: number;
  pullConflicts: number;
  syncedAt: string | null;
  error: string | null;
}

const EMPTY_PULLED_TOTALS = {
  pulledCategories: 0,
  pulledProducts: 0,
  pulledMovements: 0,
  pulledTransactions: 0,
  pulledRefunds: 0,
  pulledBundles: 0,
  pulledMembers: 0,
  pulledPointEntries: 0,
  pulledCreditCustomers: 0,
  pulledCredits: 0,
  pulledCreditPayments: 0,
  pulledSuppliers: 0,
  pulledSupplierPurchases: 0,
  pulledSupplierPayments: 0,
  pulledCashierShifts: 0,
  pulledSettings: 0,
} as const;

export function countTotalPulledRecords(
  summary: Pick<
    SyncCycleSummary,
    | 'pulledCategories'
    | 'pulledProducts'
    | 'pulledMovements'
    | 'pulledTransactions'
    | 'pulledRefunds'
    | 'pulledBundles'
    | 'pulledMembers'
    | 'pulledPointEntries'
    | 'pulledCreditCustomers'
    | 'pulledCredits'
    | 'pulledCreditPayments'
    | 'pulledSuppliers'
    | 'pulledSupplierPurchases'
    | 'pulledSupplierPayments'
    | 'pulledCashierShifts'
    | 'pulledSettings'
  >,
): number {
  return (
    summary.pulledCategories +
    summary.pulledProducts +
    summary.pulledMovements +
    summary.pulledTransactions +
    summary.pulledRefunds +
    summary.pulledBundles +
    summary.pulledMembers +
    summary.pulledPointEntries +
    summary.pulledCreditCustomers +
    summary.pulledCredits +
    summary.pulledCreditPayments +
    summary.pulledSuppliers +
    summary.pulledSupplierPurchases +
    summary.pulledSupplierPayments +
    summary.pulledCashierShifts +
    summary.pulledSettings
  );
}

export async function fetchSyncServerStatus(signal?: AbortSignal): Promise<SyncStatusResponse> {
  try {
    const resp = await fetch('/api/sync/status', {
      method: 'GET',
      cache: 'no-store',
      signal,
    });
    if (!resp.ok) {
      return {
        ok: false,
        configured: false,
        mode: 'local_only',
        message: 'Status sinkronisasi server belum dapat diperiksa saat ini.',
      };
    }
    return (await resp.json()) as SyncStatusResponse;
  } catch {
    return {
      ok: false,
      configured: false,
      mode: 'local_only',
      message: 'Perangkat sedang offline atau server belum terjangkau.',
    };
  }
}

/**
 * Transport HTTP nyata ke Hono API (`/api/sync/push` dan `/api/sync/pull`)
 * dengan sesi cookie HttpOnly (browser mengirim cookie secara otomatis).
 */
export function createHttpSyncTransport(): SyncTransport {
  const authHeaders = {
    Accept: 'application/json',
  };

  return {
    async push(request: SyncPushRequest): Promise<SyncPushResponse> {
      const resp = await fetch('/api/sync/push', {
        method: 'POST',
        credentials: 'same-origin',
        cache: 'no-store',
        headers: {
          ...authHeaders,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(request),
      });

      const payload = (await resp.json().catch(() => null)) as SyncPushResponse | null;
      if (!resp.ok || !payload?.ok) {
        throw new Error(
          payload?.message ??
            (resp.status === 401
              ? 'Sesi online berakhir. Silakan masuk online kembali untuk menyinkronkan data.'
              : 'Gagal mengirim data ke server sinkronisasi. Data lokal tetap aman.'),
        );
      }
      return payload;
    },

    async pull(cursor: string | null, options?: SyncPullOptions): Promise<SyncPullResponse> {
      const params = new URLSearchParams();
      if (cursor) params.set('cursor', cursor);
      if (options?.historyOnly) params.set('history_only', '1');
      const query = params.toString() ? `?${params.toString()}` : '';
      const resp = await fetch(`/api/sync/pull${query}`, {
        method: 'GET',
        credentials: 'same-origin',
        cache: 'no-store',
        headers: authHeaders,
      });

      const payload = (await resp.json().catch(() => null)) as SyncPullResponse | null;
      if (!resp.ok || !payload?.ok) {
        throw new Error(
          payload?.message ??
            (resp.status === 401
              ? 'Sesi online berakhir. Silakan masuk online kembali untuk mengunduh pembaruan.'
              : 'Gagal mengunduh perubahan dari server. Data lokal tetap aman.'),
        );
      }
      return payload;
    },
  };
}

/**
 * Menjalankan 1 siklus sinkronisasi penuh (ARCHITECTURE.md §8):
 * 1. Push antrean outbox dari yang paling lama dalam kelompok kecil.
 * 2. Setelah push selesai tanpa kegagalan jaringan, pull perubahan sejak kursor terakhir.
 * 3. Kegagalan jaringan tidak pernah menghapus data lokal.
 */
export async function runFullSyncCycle(options: {
  transport: SyncTransport;
  database?: PosDatabase;
  deviceId?: string;
  batchSize?: number;
  maxBatches?: number;
  nowMs?: number;
}): Promise<SyncCycleSummary> {
  const database = options.database ?? getPosDatabase();
  const deviceId = options.deviceId ?? getOrCreateDeviceId();
  const batchSize = options.batchSize ?? 20;
  const maxBatches = options.maxBatches ?? 5;
  const nowMs = options.nowMs ?? Date.now();

  let pushedAccepted = 0;
  let pushedDuplicate = 0;
  let pushedConflict = 0;
  let pushedRejected = 0;
  let syncedAt: string | null = null;
  let lastError: string | null = null;

  // Tahap 1: Push berurutan dari outbox tertua
  for (let round = 0; round < maxBatches; round += 1) {
    const batch = await getNextOutboxBatch(batchSize, nowMs, database);
    if (batch.length === 0) break;

    const batchIds = batch.map((item) => item.id);
    await markOutboxItemsSending(batchIds, database);

    try {
      const pushResp = await options.transport.push({
        device_id: deviceId,
        items: batch.map((row) => ({
          outbox_id: row.id,
          entity_type: row.entity_type,
          entity_id: row.entity_id,
          operation: row.operation,
          idempotency_key: row.idempotency_key,
          created_at: row.created_at,
          payload: row.payload,
        })),
      });

      const applied = await applySyncPushResults(
        pushResp.results,
        pushResp.server_time,
        nowMs,
        database,
      );

      pushedAccepted += applied.acceptedCount;
      pushedDuplicate += applied.duplicateCount;
      pushedConflict += applied.conflictCount;
      pushedRejected += applied.rejectedCount;
      syncedAt = pushResp.server_time;
      if (applied.lastError) {
        lastError = applied.lastError;
      }

      if (batch.length < batchSize) break;
    } catch (err) {
      const friendlyMessage =
        err instanceof Error
          ? err.message
          : 'Koneksi ke server terputus saat sinkronisasi. Data tetap aman di perangkat.';
      await markOutboxBatchNetworkFailure(batchIds, friendlyMessage, nowMs, database);
      return {
        ok: false,
        pushedAccepted,
        pushedDuplicate,
        pushedConflict,
        pushedRejected,
        ...EMPTY_PULLED_TOTALS,
        pullConflicts: 0,
        syncedAt,
        error: friendlyMessage,
      };
    }
  }

  // Tahap 2: Pull perubahan server sejak kursor terakhir
  try {
    // Pull berulang selama server menandai masih ada halaman riwayat berikutnya.
    let cursor = (await database.sync_state.get('current'))?.server_cursor ?? null;
    const totals = {
      appliedCategories: 0,
      appliedProducts: 0,
      appliedMovements: 0,
      appliedTransactions: 0,
      appliedRefunds: 0,
      appliedBundles: 0,
      appliedMembers: 0,
      appliedPointEntries: 0,
      appliedCreditCustomers: 0,
      appliedCredits: 0,
      appliedCreditPayments: 0,
      appliedSuppliers: 0,
      appliedSupplierPurchases: 0,
      appliedSupplierPayments: 0,
      appliedCashierShifts: 0,
      appliedSettings: 0,
      detectedConflicts: 0,
    };
    for (let page = 0; page < 200; page += 1) {
      const pullResp = await options.transport.pull(
        cursor,
        page > 0 ? { historyOnly: true } : undefined,
      );
      const pullSummary = await applySyncPullChanges(pullResp, database);
      totals.appliedCategories += pullSummary.appliedCategories;
      totals.appliedProducts += pullSummary.appliedProducts;
      totals.appliedMovements += pullSummary.appliedMovements;
      totals.appliedTransactions += pullSummary.appliedTransactions;
      totals.appliedRefunds += pullSummary.appliedRefunds;
      totals.appliedBundles += pullSummary.appliedBundles;
      totals.appliedMembers += pullSummary.appliedMembers;
      totals.appliedPointEntries += pullSummary.appliedPointEntries;
      totals.appliedCreditCustomers += pullSummary.appliedCreditCustomers;
      totals.appliedCredits += pullSummary.appliedCredits;
      totals.appliedCreditPayments += pullSummary.appliedCreditPayments;
      totals.appliedSuppliers += pullSummary.appliedSuppliers;
      totals.appliedSupplierPurchases += pullSummary.appliedSupplierPurchases;
      totals.appliedSupplierPayments += pullSummary.appliedSupplierPayments;
      totals.appliedCashierShifts += pullSummary.appliedCashierShifts;
      totals.appliedSettings += pullSummary.appliedSettings ? 1 : 0;
      totals.detectedConflicts += pullSummary.detectedConflicts;
      syncedAt = pullResp.server_time;
      if (!pullResp.has_more || pullResp.next_cursor === cursor) break;
      cursor = pullResp.next_cursor;
    }

    if (totals.detectedConflicts > 0 && !lastError) {
      lastError = `Ditemukan ${totals.detectedConflicts} konflik data yang menunggu pilihan Admin.`;
    }

    return {
      ok: pushedRejected === 0,
      pushedAccepted,
      pushedDuplicate,
      pushedConflict,
      pushedRejected,
      pulledCategories: totals.appliedCategories,
      pulledProducts: totals.appliedProducts,
      pulledMovements: totals.appliedMovements,
      pulledTransactions: totals.appliedTransactions,
      pulledRefunds: totals.appliedRefunds,
      pulledBundles: totals.appliedBundles,
      pulledMembers: totals.appliedMembers,
      pulledPointEntries: totals.appliedPointEntries,
      pulledCreditCustomers: totals.appliedCreditCustomers,
      pulledCredits: totals.appliedCredits,
      pulledCreditPayments: totals.appliedCreditPayments,
      pulledSuppliers: totals.appliedSuppliers,
      pulledSupplierPurchases: totals.appliedSupplierPurchases,
      pulledSupplierPayments: totals.appliedSupplierPayments,
      pulledCashierShifts: totals.appliedCashierShifts,
      pulledSettings: totals.appliedSettings,
      pullConflicts: totals.detectedConflicts,
      syncedAt,
      error: lastError,
    };
  } catch (err) {
    const friendlyMessage =
      err instanceof Error
        ? err.message
        : 'Gagal mengunduh pembaruan dari server. Data lokal tetap aman.';
    await database.sync_state.update('current', { last_error: friendlyMessage });
    return {
      ok: false,
      pushedAccepted,
      pushedDuplicate,
      pushedConflict,
      pushedRejected,
      ...EMPTY_PULLED_TOTALS,
      pullConflicts: 0,
      syncedAt,
      error: friendlyMessage,
    };
  }
}

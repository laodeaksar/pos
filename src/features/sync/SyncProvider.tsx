import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  type ReactNode,
} from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { queryKeys } from '@/lib/router-context';
import { syncStatusQueryOptions } from './sync.queries';
import { useLiveQuery } from 'dexie-react-hooks';
import { useToast } from '@/components/ui';
import { useAuth } from '@/features/auth/AuthProvider';
import { getPosDatabase } from '@/lib/db/database';
import { getOutboxOverview, retryAllFailedOutbox } from '@/lib/db/sync.repo';
import { useOnlineStatus } from '@/lib/pwa';
import {
  createHttpSyncTransport,
  runFullSyncCycle,
  type SyncCycleSummary,
} from './sync.engine';

export interface SyncContextValue {
  isOnline: boolean;
  isSyncing: boolean;
  serverConfigured: boolean;
  hasOnlineToken: boolean;
  pendingCount: number;
  failedCount: number;
  openConflictCount: number;
  lastSummary: SyncCycleSummary | null;
  syncNow: (options?: { retryFailed?: boolean; silent?: boolean }) => Promise<SyncCycleSummary | null>;
}

const SyncContext = createContext<SyncContextValue | null>(null);

export function SyncProvider({ dbReady, children }: { dbReady: boolean; children: ReactNode }) {
  const isOnline = useOnlineStatus();
  const { showToast } = useToast();
  const { isAuthenticated, hasOnlineSession, offlineSession } = useAuth();
  const db = getPosDatabase();

  const wasOnlineRef = useRef(isOnline);
  const initialSyncDoneRef = useRef(false);
  const autoSyncBusyRef = useRef(false);

  // TanStack Query adalah jembatan data online (status server & mutasi
  // sinkronisasi), bukan database transaksi lokal.
  const queryClient = useQueryClient();
  const serverStatusQuery = useQuery(syncStatusQueryOptions(isOnline));

  const localOverview = useLiveQuery(async () => {
    if (!dbReady) return null;
    return getOutboxOverview(1, db);
  }, [dbReady]);

  const serverConfigured = serverStatusQuery.data?.configured ?? false;
  const hasOnlineToken = hasOnlineSession;
  const pendingCount = localOverview?.pendingCount ?? 0;
  const failedCount = localOverview?.failedCount ?? 0;
  const openConflictCount = localOverview?.openConflictCount ?? 0;

  const syncMutation = useMutation({
    mutationFn: async (opts: { retryFailed?: boolean; silent?: boolean }) => {
      if (opts.retryFailed) {
        await retryAllFailedOutbox(db);
      }
      if (!hasOnlineSession) {
        throw new Error(
          'Masuk melalui tab Login Online terlebih dahulu untuk menyinkronkan data ke server.',
        );
      }
      const transport = createHttpSyncTransport();
      return runFullSyncCycle({ transport, database: db });
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.syncStatus });
    },
  });

  const syncNow = useCallback(
    async (options?: { retryFailed?: boolean; silent?: boolean }): Promise<SyncCycleSummary | null> => {
      const silent = options?.silent ?? false;

      if (!dbReady || autoSyncBusyRef.current || syncMutation.isPending) {
        return null;
      }

      if (!isOnline) {
        if (!silent) {
          showToast(
            'Perangkat sedang offline. Data tetap aman di perangkat dan akan tersinkron saat internet kembali.',
            'warning',
          );
        }
        return null;
      }

      if (!serverConfigured) {
        if (!silent) {
          showToast(
            'Server sinkronisasi Supabase belum dikonfigurasi. Data lokal Anda tetap tersimpan aman di perangkat.',
            'info',
          );
        }
        return null;
      }

      if (!hasOnlineSession) {
        if (!silent) {
          showToast(
            'Silakan masuk lewat tab Login Online untuk mengaktifkan sinkronisasi ke server.',
            'info',
          );
        }
        return null;
      }

      autoSyncBusyRef.current = true;
      try {
        const summary = await syncMutation.mutateAsync({
          retryFailed: options?.retryFailed,
          silent,
        });

        if (!silent) {
          if (summary.error) {
            showToast(summary.error, summary.pushedConflict + summary.pullConflicts > 0 ? 'warning' : 'error');
          } else {
            const totalSent = summary.pushedAccepted + summary.pushedDuplicate;
            const totalPulled =
              summary.pulledProducts +
              summary.pulledMovements +
              summary.pulledTransactions +
              summary.pulledRefunds;
            if (totalSent > 0 || totalPulled > 0) {
              showToast(
                `Sinkronisasi selesai: ${totalSent} data terkirim, ${totalPulled} pembaruan diunduh.`,
                'success',
              );
            } else {
              showToast('Semua data lokal sudah tersinkron dengan server.', 'success');
            }
          }
        }
        return summary;
      } catch (err) {
        if (!silent) {
          showToast(
            err instanceof Error ? err.message : 'Sinkronisasi gagal. Data lokal tetap aman.',
            'error',
          );
        }
        return null;
      } finally {
        autoSyncBusyRef.current = false;
      }
    },
    [dbReady, isOnline, serverConfigured, hasOnlineSession, syncMutation, showToast],
  );

  // Sinkronisasi awal sekali setelah login online: perangkat bersih (habis
  // hapus cache / ganti perangkat) mengunduh produk, riwayat, dan laporan.
  useEffect(() => {
    if (
      initialSyncDoneRef.current ||
      !dbReady ||
      !isOnline ||
      !isAuthenticated ||
      !serverConfigured ||
      !hasOnlineSession ||
      !offlineSession.canCreateTransactions
    ) {
      return;
    }
    initialSyncDoneRef.current = true;
    void syncNow({ retryFailed: false, silent: true });
  }, [
    dbReady,
    isOnline,
    isAuthenticated,
    serverConfigured,
    hasOnlineSession,
    offlineSession.canCreateTransactions,
    syncNow,
  ]);

  // Sinkronisasi otomatis ketika koneksi internet kembali (offline -> online)
  useEffect(() => {
    const cameBackOnline = !wasOnlineRef.current && isOnline;
    wasOnlineRef.current = isOnline;

    if (
      cameBackOnline &&
      dbReady &&
      isAuthenticated &&
      serverConfigured &&
      hasOnlineSession &&
      offlineSession.canCreateTransactions
    ) {
      void syncNow({ retryFailed: true, silent: false });
    }
  }, [
    isOnline,
    dbReady,
    isAuthenticated,
    serverConfigured,
    hasOnlineSession,
    offlineSession.canCreateTransactions,
    syncNow,
  ]);

  // Sinkronisasi berkala ringan setiap 45 detik saat online bila masih ada antrean menunggu
  useEffect(() => {
    if (
      !dbReady ||
      !isOnline ||
      !isAuthenticated ||
      !serverConfigured ||
      !hasOnlineSession ||
      !offlineSession.canCreateTransactions ||
      pendingCount === 0
    ) {
      return;
    }

    const timer = window.setInterval(() => {
      void syncNow({ retryFailed: false, silent: true });
    }, 45_000);

    return () => window.clearInterval(timer);
  }, [
    dbReady,
    isOnline,
    isAuthenticated,
    serverConfigured,
    hasOnlineSession,
    offlineSession.canCreateTransactions,
    pendingCount,
    syncNow,
  ]);

  const value = useMemo<SyncContextValue>(
    () => ({
      isOnline,
      isSyncing: syncMutation.isPending,
      serverConfigured,
      hasOnlineToken,
      pendingCount: pendingCount + failedCount,
      failedCount,
      openConflictCount,
      lastSummary: syncMutation.data ?? null,
      syncNow,
    }),
    [
      isOnline,
      syncMutation.isPending,
      syncMutation.data,
      serverConfigured,
      hasOnlineToken,
      pendingCount,
      failedCount,
      openConflictCount,
      syncNow,
    ],
  );

  return <SyncContext.Provider value={value}>{children}</SyncContext.Provider>;
}

export function useSync(): SyncContextValue {
  const ctx = useContext(SyncContext);
  if (!ctx) {
    throw new Error('useSync harus dipakai di dalam SyncProvider.');
  }
  return ctx;
}

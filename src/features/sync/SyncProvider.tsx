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
import { useToast } from '@/components/ui';
import { useAuth } from '@/features/auth/AuthProvider';
import { getPosDatabase } from '@/lib/db/database';
import { getOutboxOverview, retryAllFailedOutbox } from '@/lib/db/sync.repo';
import { usePosLiveQueryState } from '@/lib/db/usePosLiveQuery';
import { useOnlineStatus } from '@/lib/pwa';
import {
  countTotalPulledRecords,
  createHttpSyncTransport,
  runFullSyncCycle,
  type SyncCycleSummary,
} from './sync.engine';

const FAST_PUSH_DEBOUNCE_MS = 2_500;
const PERIODIC_PENDING_SYNC_MS = 45_000;
const PERIODIC_IDLE_PULL_MS = 60_000;
const FOCUS_SYNC_COOLDOWN_MS = 15_000;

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
  const lastSyncRunAtRef = useRef(0);
  const prevPendingCountRef = useRef(0);

  // TanStack Query adalah jembatan data online (status server & mutasi
  // sinkronisasi), bukan database transaksi lokal.
  const queryClient = useQueryClient();
  const serverStatusQuery = useQuery(syncStatusQueryOptions(isOnline));

  const { data: localOverview } = usePosLiveQueryState(async () => {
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
            const totalPulled = countTotalPulledRecords(summary);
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
        lastSyncRunAtRef.current = Date.now();
        autoSyncBusyRef.current = false;
      }
    },
    [dbReady, isOnline, serverConfigured, hasOnlineSession, syncMutation, showToast],
  );

  const canAutoSync =
    dbReady &&
    isOnline &&
    isAuthenticated &&
    serverConfigured &&
    hasOnlineSession &&
    offlineSession.canCreateTransactions;

  // Sinkronisasi awal sekali setelah login online: perangkat bersih (habis
  // hapus cache / ganti perangkat) mengunduh produk, riwayat, dan laporan.
  useEffect(() => {
    if (initialSyncDoneRef.current || !canAutoSync) {
      return;
    }
    initialSyncDoneRef.current = true;
    void syncNow({ retryFailed: false, silent: true });
  }, [canAutoSync, syncNow]);

  // Sinkronisasi otomatis ketika koneksi internet kembali (offline -> online)
  useEffect(() => {
    const cameBackOnline = !wasOnlineRef.current && isOnline;
    wasOnlineRef.current = isOnline;

    if (cameBackOnline && canAutoSync) {
      void syncNow({ retryFailed: true, silent: false });
    }
  }, [isOnline, canAutoSync, syncNow]);

  // Sinkronisasi cepat (debounce 2,5 detik) segera setelah ada transaksi atau
  // perubahan data baru masuk ke outbox saat perangkat sedang online.
  useEffect(() => {
    const grew = pendingCount > prevPendingCountRef.current;
    prevPendingCountRef.current = pendingCount;
    if (!canAutoSync || pendingCount === 0 || !grew) {
      return;
    }

    const timer = window.setTimeout(() => {
      void syncNow({ retryFailed: false, silent: true });
    }, FAST_PUSH_DEBOUNCE_MS);

    return () => window.clearTimeout(timer);
  }, [canAutoSync, pendingCount, syncNow]);

  // Tarik pembaruan otomatis saat kasir kembali ke tab/jendela aplikasi
  // dengan jeda pengaman agar perpindahan tab cepat tidak membebani server.
  useEffect(() => {
    if (!canAutoSync) return;

    const triggerIfEligible = () => {
      if (document.visibilityState === 'hidden') return;
      if (Date.now() - lastSyncRunAtRef.current < FOCUS_SYNC_COOLDOWN_MS) return;
      void syncNow({ retryFailed: false, silent: true });
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        triggerIfEligible();
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('focus', triggerIfEligible);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('focus', triggerIfEligible);
    };
  }, [canAutoSync, syncNow]);

  // Sinkronisasi berkala saat online & tab terlihat: lebih cepat (45 dtk) bila
  // masih ada antrean lokal, atau tetap menarik pembaruan antar perangkat tiap 60 dtk.
  useEffect(() => {
    if (!canAutoSync) {
      return;
    }

    const intervalMs = pendingCount > 0 ? PERIODIC_PENDING_SYNC_MS : PERIODIC_IDLE_PULL_MS;
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'hidden') return;
      void syncNow({ retryFailed: false, silent: true });
    }, intervalMs);

    return () => window.clearInterval(timer);
  }, [canAutoSync, pendingCount, syncNow]);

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

import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Link, useNavigate, useRouterState } from '@tanstack/react-router';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  BarChart3,
  Lock,
  LogOut,
  Package,
  ReceiptText,
  RefreshCw,
  Settings,
  ShoppingCart,
} from 'lucide-react';
import { AppShell, type AppNavItem } from '@/components/layout/AppShell';
import { useAppRuntime } from '@/components/layout/AppRuntimeProvider';
import { PWAInstallButton } from '@/components/layout/PWAInstallButton';
import { Alert, Badge, Button, LoadingState } from '@/components/ui';
import { formatUserRoleLabel } from '@/features/auth/auth.logic';
import { useAuth } from '@/features/auth/AuthProvider';
import { PinLockScreen } from '@/features/auth/PinLockScreen';
import { OfflineQueueModal } from '@/features/pos/OfflineQueueModal';
import { ReceiptModal } from '@/features/pos/ReceiptModal';
import { ConflictResolutionModal } from '@/features/sync/ConflictResolutionModal';
import { useSync } from '@/features/sync/SyncProvider';
import { getPosDatabase } from '@/lib/db/database';
import {
  getStoreSettings,
  getSyncStateSummary,
  type CompletedTransactionDetail,
} from '@/lib/db/transactions.repo';
import { useOnlineStatus } from '@/lib/pwa';

const BASE_NAV_ITEMS: AppNavItem[] = [
  {
    to: '/kasir',
    label: 'Kasir',
    icon: <ShoppingCart className="w-4 h-4 shrink-0" aria-hidden="true" />,
  },
  {
    to: '/produk',
    label: 'Produk & Stok',
    icon: <Package className="w-4 h-4 shrink-0" aria-hidden="true" />,
  },
  {
    to: '/riwayat',
    label: 'Riwayat',
    icon: <ReceiptText className="w-4 h-4 shrink-0" aria-hidden="true" />,
  },
  {
    to: '/laporan',
    label: 'Laporan',
    icon: <BarChart3 className="w-4 h-4 shrink-0" aria-hidden="true" />,
  },
];

const ADMIN_SETTINGS_NAV_ITEM: AppNavItem = {
  to: '/pengaturan',
  label: 'Pengaturan',
  icon: <Settings className="w-4 h-4 shrink-0" aria-hidden="true" />,
};

export function WorkspaceShell({ children }: { children: ReactNode }) {
  const {
    dbReady,
    dbError,
    theme,
    setTheme,
    swStatus,
    storageStatus,
    setStorageStatus,
    applySwUpdate,
  } = useAppRuntime();

  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const navigate = useNavigate();
  const isOnline = useOnlineStatus();
  const {
    ready: authReady,
    user,
    isAuthenticated,
    isLocked,
    isAdmin,
    offlineSession,
    lockScreen,
    logout,
  } = useAuth();

  const { openConflictCount } = useSync();
  const [syncModalOpen, setSyncModalOpen] = useState(false);
  const [conflictModalOpen, setConflictModalOpen] = useState(false);
  const [inspectReceipt, setInspectReceipt] = useState<CompletedTransactionDetail | null>(null);

  // Arahkan pengguna yang belum masuk ke halaman /login
  useEffect(() => {
    if (authReady && !isAuthenticated) {
      void navigate({ to: '/login', replace: true });
    }
  }, [authReady, isAuthenticated, navigate]);

  const liveMeta = useLiveQuery(async () => {
    if (!dbReady) return null;
    const db = getPosDatabase();
    const [syncState, settings, activeCart] = await Promise.all([
      getSyncStateSummary(db),
      getStoreSettings(db),
      db.cart_draft.get('active'),
    ]);
    return {
      syncState,
      settings,
      hasActiveCart: Boolean(activeCart && activeCart.items.length > 0),
    };
  }, [dbReady]);

  const navItems = useMemo(
    () => (isAdmin ? [...BASE_NAV_ITEMS, ADMIN_SETTINGS_NAV_ITEM] : BASE_NAV_ITEMS),
    [isAdmin],
  );

  const hasActiveCart = liveMeta?.hasActiveCart ?? false;

  const handleLogout = async () => {
    await logout();
    await navigate({ to: '/login' });
  };

  const topBanner = (() => {
    if (applySwUpdate) {
      return (
        <div className="mx-auto w-full max-w-[1440px] px-3 pt-3 sm:px-6">
          <Alert
            variant="info"
            title="Versi baru tersedia"
            action={
              <Button
                size="xs"
                variant="primary"
                disabled={hasActiveCart}
                leftIcon={<RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />}
                onClick={applySwUpdate}
              >
                Perbarui Sekarang
              </Button>
            }
          >
            {hasActiveCart
              ? 'Ada transaksi yang sedang berjalan di keranjang. Selesaikan atau kosongkan keranjang terlebih dahulu sebelum memperbarui aplikasi.'
              : 'Pembaruan siap diterapkan tanpa menghapus data transaksi lokal Anda.'}
          </Alert>
        </div>
      );
    }

    if (offlineSession.status === 'expired' && isAuthenticated) {
      return (
        <div className="mx-auto w-full max-w-[1440px] px-3 pt-3 sm:px-6">
          <Alert
            variant="error"
            title="Sesi Offline 7 Hari Berakhir"
            action={
              <Link to="/login" className="btn btn-primary btn-xs">
                Masuk Ulang
              </Link>
            }
          >
            Transaksi baru diblokir sementara hingga Anda masuk ulang saat online. Riwayat transaksi
            lama tetap tersimpan aman di perangkat.
          </Alert>
        </div>
      );
    }

    if (offlineSession.status === 'expiring_soon' && isAuthenticated) {
      return (
        <div className="mx-auto w-full max-w-[1440px] px-3 pt-3 sm:px-6">
          <Alert
            variant="warning"
            title="Sesi Offline Segera Berakhir"
            action={
              <Link to="/login" className="btn btn-outline btn-xs">
                Perbarui Sesi
              </Link>
            }
          >
            {offlineSession.message}
          </Alert>
        </div>
      );
    }

    if (openConflictCount > 0 && isAdmin && isAuthenticated) {
      return (
        <div className="mx-auto w-full max-w-[1440px] px-3 pt-3 sm:px-6">
          <Alert
            variant="warning"
            title={`${openConflictCount} Konflik Data Sinkronisasi`}
            action={
              <Button size="xs" variant="primary" onClick={() => setConflictModalOpen(true)}>
                Pilih Versi Data
              </Button>
            }
          >
            Ada perubahan produk atau pengaturan dari dua perangkat berbeda. Pilih versi yang benar
            agar data toko tetap akurat.
          </Alert>
        </div>
      );
    }

    if (storageStatus?.isCritical) {
      return (
        <div className="mx-auto w-full max-w-[1440px] px-3 pt-3 sm:px-6">
          <Alert variant="error" title="Penyimpanan Perangkat Hampir Penuh">
            Ruang penyimpanan lokal hampir penuh. Hubungi Admin untuk membuat cadangan data agar
            transaksi tidak terganggu.
          </Alert>
        </div>
      );
    }

    return undefined;
  })();

  return (
    <AppShell
      brandName={liveMeta?.settings?.store_name || 'POS Kasir Offline'}
      navItems={navItems}
      activePath={pathname}
      isOnline={isOnline}
      pendingSyncCount={liveMeta?.syncState.pending_count ?? 0}
      lastSyncedAt={liveMeta?.syncState.last_synced_at ?? null}
      onSyncStatusClick={() => setSyncModalOpen(true)}
      theme={theme}
      onThemeChange={setTheme}
      installAction={<PWAInstallButton />}
      menuAccount={
        user
          ? (closeMenu) => (
              <div className="space-y-1.5">
                <div className="px-2.5 py-1 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-base-content truncate">{user.name}</p>
                    <p className="text-xs text-base-content/60">
                      {offlineSession.status === 'expired'
                        ? 'Sesi offline 7 hari berakhir'
                        : `Sesi offline tersisa ${offlineSession.remainingDays} hari`}
                    </p>
                  </div>
                  <Badge variant={user.role === 'admin' ? 'primary' : 'info'} size="xs">
                    {formatUserRoleLabel(user.role)}
                  </Badge>
                </div>

                <div className="space-y-0.5">
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      closeMenu();
                      lockScreen();
                    }}
                    className="flex items-center gap-3 w-full min-h-11 rounded-xl px-3 text-sm font-medium text-base-content/85 hover:bg-base-200 transition-colors"
                  >
                    <Lock className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>Kunci Layar (PIN)</span>
                  </button>

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      closeMenu();
                      void handleLogout();
                    }}
                    className="flex items-center gap-3 w-full min-h-11 rounded-xl px-3 text-sm font-medium text-error hover:bg-error/10 transition-colors"
                  >
                    <LogOut className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>Ganti Akun / Keluar</span>
                  </button>
                </div>
              </div>
            )
          : undefined
      }
      updateBanner={topBanner}
    >
      {dbError ? (
        <Alert variant="error" title="Penyimpanan Lokal Bermasalah">
          {dbError}
        </Alert>
      ) : !dbReady || !authReady ? (
        <LoadingState label="Membuka database lokal perangkat..." />
      ) : !isAuthenticated ? (
        <LoadingState label="Mengarahkan ke halaman masuk..." />
      ) : (
        children
      )}

      {dbReady && isAuthenticated && isLocked && (
        <PinLockScreen onSwitchAccount={() => void navigate({ to: '/login' })} />
      )}

      {dbReady && (
        <>
          <OfflineQueueModal
            open={syncModalOpen}
            onClose={() => setSyncModalOpen(false)}
            isOnline={isOnline}
            pendingCount={liveMeta?.syncState.pending_count ?? 0}
            lastSyncedAt={liveMeta?.syncState.last_synced_at ?? null}
            lastSyncError={liveMeta?.syncState.last_error ?? null}
            swStatus={swStatus}
            storageStatus={storageStatus}
            onStorageStatusUpdated={setStorageStatus}
            onViewReceipt={(detail) => setInspectReceipt(detail)}
            onOpenConflicts={() => setConflictModalOpen(true)}
          />

          <ConflictResolutionModal
            open={conflictModalOpen}
            onClose={() => setConflictModalOpen(false)}
          />

          <ReceiptModal
            open={inspectReceipt !== null}
            onClose={() => setInspectReceipt(null)}
            detail={inspectReceipt}
            settings={liveMeta?.settings}
            isNewCheckout={false}
          />
        </>
      )}
    </AppShell>
  );
}

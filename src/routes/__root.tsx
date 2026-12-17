import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  HeadContent,
  Link,
  Outlet,
  Scripts,
  createRootRouteWithContext,
  useNavigate,
  useRouterState,
} from '@tanstack/react-router';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  BarChart3,
  ChevronDown,
  Lock,
  LogOut,
  Package,
  ReceiptText,
  RefreshCw,
  Settings,
  ShoppingCart,
  UserRound,
} from 'lucide-react';
import { AppShell, type AppNavItem } from '@/components/layout/AppShell';
import { PWAInstallButton } from '@/components/layout/PWAInstallButton';
import {
  Alert,
  Badge,
  Button,
  ConfirmProvider,
  LoadingState,
  ThemeToggle,
  ToastProvider,
} from '@/components/ui';
import { formatUserRoleLabel } from '@/features/auth/auth.logic';
import { AuthProvider, useAuth } from '@/features/auth/AuthProvider';
import { PinLockScreen } from '@/features/auth/PinLockScreen';
import { OfflineQueueModal } from '@/features/pos/OfflineQueueModal';
import { ReceiptModal } from '@/features/pos/ReceiptModal';
import { ConflictResolutionModal } from '@/features/sync/ConflictResolutionModal';
import { SyncProvider, useSync } from '@/features/sync/SyncProvider';
import { ensureInitialLocalData, getPosDatabase } from '@/lib/db/database';
import {
  getStoreSettings,
  getSyncStateSummary,
  type CompletedTransactionDetail,
} from '@/lib/db/transactions.repo';
import {
  registerServiceWorker,
  requestAndInspectStorage,
  useOnlineStatus,
  type ServiceWorkerReadiness,
  type StorageStatusInfo,
} from '@/lib/pwa';
import type { RouterContext } from '@/lib/router-context';
import {
  THEME_INIT_SCRIPT,
  applyThemePreference,
  getStoredThemePreference,
  type ThemePreference,
} from '@/lib/theme';
import appCss from '../styles.css?url';

export const Route = createRootRouteWithContext<RouterContext>()({
  head: () => ({
    meta: [
      { charSet: 'utf-8' },
      {
        name: 'viewport',
        content:
          'width=device-width, initial-scale=1.0, viewport-fit=cover, interactive-widget=resizes-content',
      },
      { title: 'POS Kasir Offline' },
      {
        name: 'description',
        content:
          'Aplikasi kasir PWA offline-first untuk toko retail kecil dan sembako dengan IndexedDB, stok otomatis, dan struk 58 mm.',
      },
      { property: 'og:title', content: 'POS Kasir Offline' },
      {
        property: 'og:description',
        content:
          'Aplikasi kasir PWA offline-first untuk toko retail kecil dan sembako dengan IndexedDB, stok otomatis, dan struk 58 mm.',
      },
      { property: 'og:type', content: 'website' },
      { name: 'theme-color', content: '#3b5bdb' },
      { name: 'mobile-web-app-capable', content: 'yes' },
      { name: 'apple-mobile-web-app-capable', content: 'yes' },
      { name: 'apple-mobile-web-app-status-bar-style', content: 'default' },
      { name: 'apple-mobile-web-app-title', content: 'POS Kasir' },
    ],
    links: [
      { rel: 'stylesheet', href: appCss },
      { rel: 'manifest', href: '/manifest.webmanifest' },
      { rel: 'icon', type: 'image/svg+xml', href: '/icon.svg' },
      { rel: 'apple-touch-icon', href: '/apple-touch-icon.png' },
      { rel: 'preconnect', href: 'https://fonts.googleapis.com' },
      { rel: 'preconnect', href: 'https://fonts.gstatic.com', crossOrigin: 'anonymous' },
      {
        rel: 'stylesheet',
        href: 'https://fonts.googleapis.com/css2?family=Geist:wght@400;500;600;700&family=Geist+Mono:wght@500;600;700&display=swap',
      },
    ],
  }),
  component: RootComponent,
});

function RootDocument({ children }: { children: ReactNode }) {
  return (
    <html lang="id" suppressHydrationWarning>
      <head>
        <HeadContent />
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  );
}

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

function WorkspaceContent({
  dbReady,
  dbError,
  theme,
  onThemeChange,
  swStatus,
  storageStatus,
  onStorageStatusUpdated,
  applySwUpdate,
}: {
  dbReady: boolean;
  dbError: string | null;
  theme: ThemePreference;
  onThemeChange: (next: ThemePreference) => void;
  swStatus: ServiceWorkerReadiness;
  storageStatus: StorageStatusInfo | null;
  onStorageStatusUpdated: (next: StorageStatusInfo) => void;
  applySwUpdate: (() => void) | null;
}) {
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

  const isLoginRoute = pathname === '/login';

  // Arahkan pengguna yang belum masuk ke halaman /login
  useEffect(() => {
    if (authReady && !isAuthenticated && !isLoginRoute) {
      void navigate({ to: '/login', replace: true });
    }
  }, [authReady, isAuthenticated, isLoginRoute, navigate]);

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

  if (isLoginRoute) {
    return (
      <div className="min-h-[100dvh] bg-base-200 text-base-content">
        <div className="fixed top-3 right-3 z-20">
          <ThemeToggle value={theme} onChange={onThemeChange} />
        </div>
        {dbError ? (
          <div className="max-w-md mx-auto pt-12 px-4">
            <Alert variant="error" title="Penyimpanan Lokal Bermasalah">
              {dbError}
            </Alert>
          </div>
        ) : !dbReady ? (
          <div className="min-h-[100dvh] flex items-center justify-center">
            <LoadingState label="Membuka database lokal perangkat..." />
          </div>
        ) : (
          <Outlet />
        )}
      </div>
    );
  }

  const userActionMenu = user ? (
    <div className="dropdown dropdown-end">
      <button
        type="button"
        tabIndex={0}
        aria-label={`Menu akun ${user.name}`}
        className="btn btn-ghost btn-sm min-h-10 gap-1.5 px-2.5 border border-base-300 bg-base-100 hover:bg-base-200"
      >
        <UserRound className="w-4 h-4 text-primary shrink-0" aria-hidden="true" />
        <span className="hidden md:inline max-w-[110px] truncate text-xs font-semibold">
          {user.name}
        </span>
        <Badge
          variant={user.role === 'admin' ? 'primary' : 'info'}
          size="xs"
          className="hidden sm:inline-flex"
        >
          {formatUserRoleLabel(user.role)}
        </Badge>
        <ChevronDown className="w-3.5 h-3.5 text-base-content/60 shrink-0" aria-hidden="true" />
      </button>

      <div
        tabIndex={0}
        className="dropdown-content z-40 mt-2 w-64 rounded-2xl border border-base-300 bg-base-100 p-3 shadow-xl space-y-2.5"
      >
        <div className="pb-2 border-b border-base-300 space-y-1">
          <div className="flex items-center justify-between gap-2">
            <p className="text-sm font-bold text-base-content truncate">{user.name}</p>
            <Badge variant={user.role === 'admin' ? 'primary' : 'info'} size="xs">
              {formatUserRoleLabel(user.role)}
            </Badge>
          </div>
          <p className="text-xs text-base-content/65">
            {offlineSession.status === 'expired'
              ? 'Sesi offline 7 hari berakhir'
              : `Sesi offline tersisa ${offlineSession.remainingDays} hari`}
          </p>
        </div>

        <div className="space-y-1">
          <button
            type="button"
            onClick={() => {
              (document.activeElement as HTMLElement | null)?.blur();
              lockScreen();
            }}
            className="btn btn-ghost btn-sm w-full justify-start gap-2 font-medium"
          >
            <Lock className="w-4 h-4" aria-hidden="true" />
            <span>Kunci Layar (PIN)</span>
          </button>

          {isAdmin && (
            <Link
              to="/pengaturan"
              onClick={() => (document.activeElement as HTMLElement | null)?.blur()}
              className="btn btn-ghost btn-sm w-full justify-start gap-2 font-medium"
            >
              <Settings className="w-4 h-4" aria-hidden="true" />
              <span>Pengaturan Toko</span>
            </Link>
          )}

          <button
            type="button"
            onClick={() => {
              (document.activeElement as HTMLElement | null)?.blur();
              void handleLogout();
            }}
            className="btn btn-ghost btn-sm w-full justify-start gap-2 font-medium text-error hover:bg-error/10"
          >
            <LogOut className="w-4 h-4" aria-hidden="true" />
            <span>Ganti Akun / Keluar</span>
          </button>
        </div>
      </div>
    </div>
  ) : null;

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
      onThemeChange={onThemeChange}
      installAction={<PWAInstallButton compact />}
      userAction={userActionMenu}
      mobileMenuAccount={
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
        <Outlet />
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
            onStorageStatusUpdated={onStorageStatusUpdated}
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

function ClientWorkspaceShell() {
  const [dbReady, setDbReady] = useState(false);
  const [dbError, setDbError] = useState<string | null>(null);
  const [theme, setTheme] = useState<ThemePreference>('system');
  const [swStatus, setSwStatus] = useState<ServiceWorkerReadiness>('checking');
  const [storageStatus, setStorageStatus] = useState<StorageStatusInfo | null>(null);
  const [applySwUpdate, setApplySwUpdate] = useState<(() => void) | null>(null);

  useEffect(() => {
    const stored = getStoredThemePreference();
    setTheme(stored);
    applyThemePreference(stored);

    registerServiceWorker({
      onStatusChange: (status) => setSwStatus(status),
      onUpdateAvailable: (triggerUpdate) => {
        setApplySwUpdate(() => triggerUpdate);
      },
    });

    void requestAndInspectStorage().then(setStorageStatus);

    ensureInitialLocalData()
      .then(() => setDbReady(true))
      .catch(() => {
        setDbError(
          'Penyimpanan lokal IndexedDB tidak dapat dibuka pada browser ini. Pastikan mode privasi tidak memblokir penyimpanan lokal.',
        );
      });
  }, []);

  const handleThemeChange = (next: ThemePreference) => {
    setTheme(next);
    applyThemePreference(next);
  };

  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            refetchOnWindowFocus: false,
            retry: false,
          },
        },
      }),
  );

  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider dbReady={dbReady}>
        <SyncProvider dbReady={dbReady}>
          <WorkspaceContent
            dbReady={dbReady}
            dbError={dbError}
            theme={theme}
            onThemeChange={handleThemeChange}
            swStatus={swStatus}
            storageStatus={storageStatus}
            onStorageStatusUpdated={setStorageStatus}
            applySwUpdate={applySwUpdate}
          />
        </SyncProvider>
      </AuthProvider>
    </QueryClientProvider>
  );
}

function RootComponent() {
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  return (
    <RootDocument>
      <ToastProvider>
        <ConfirmProvider>
          {mounted ? (
            <ClientWorkspaceShell />
          ) : (
            <div className="min-h-[100dvh] flex items-center justify-center bg-base-200 text-base-content">
              <LoadingState label="Memuat POS Kasir Offline..." />
            </div>
          )}
        </ConfirmProvider>
      </ToastProvider>
    </RootDocument>
  );
}

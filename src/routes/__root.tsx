import { useEffect, useState, type ReactNode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  HeadContent,
  Outlet,
  Scripts,
  createRootRoute,
  useRouterState,
} from '@tanstack/react-router';
import { useLiveQuery } from 'dexie-react-hooks';
import { Package, RefreshCw, ShoppingCart } from 'lucide-react';
import { AppShell, type AppNavItem } from '@/components/layout/AppShell';
import { PWAInstallButton } from '@/components/layout/PWAInstallButton';
import { Alert, Button, LoadingState, ToastProvider } from '@/components/ui';
import { OfflineQueueModal } from '@/features/pos/OfflineQueueModal';
import { ReceiptModal } from '@/features/pos/ReceiptModal';
import { ensureInitialLocalData, getPosDatabase } from '@/lib/db/database';
import {
  getStoreSettings,
  getSyncStateSummary,
  type CompletedTransactionDetail,
} from '@/lib/db/transactions.repo';
import { registerServiceWorker, useOnlineStatus } from '@/lib/pwa';
import {
  THEME_INIT_SCRIPT,
  applyThemePreference,
  getStoredThemePreference,
  type ThemePreference,
} from '@/lib/theme';
import appCss from '../styles.css?url';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: false,
      refetchOnWindowFocus: false,
    },
  },
});

export const Route = createRootRoute({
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
        href: 'https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@500;600;700&family=Plus+Jakarta+Sans:wght@400;500;600;700&display=swap',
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

const NAV_ITEMS: AppNavItem[] = [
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
];

function ClientWorkspaceShell() {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const isOnline = useOnlineStatus();

  const [dbReady, setDbReady] = useState(false);
  const [dbError, setDbError] = useState<string | null>(null);
  const [theme, setTheme] = useState<ThemePreference>('system');
  const [applySwUpdate, setApplySwUpdate] = useState<(() => void) | null>(null);
  const [syncModalOpen, setSyncModalOpen] = useState(false);
  const [inspectReceipt, setInspectReceipt] = useState<CompletedTransactionDetail | null>(null);

  useEffect(() => {
    const stored = getStoredThemePreference();
    setTheme(stored);
    applyThemePreference(stored);

    registerServiceWorker((triggerUpdate) => {
      setApplySwUpdate(() => triggerUpdate);
    });

    ensureInitialLocalData()
      .then(() => setDbReady(true))
      .catch(() => {
        setDbError(
          'Penyimpanan lokal IndexedDB tidak dapat dibuka pada browser ini. Pastikan mode privasi tidak memblokir penyimpanan lokal.',
        );
      });
  }, []);

  const liveMeta = useLiveQuery(async () => {
    if (!dbReady) return null;
    const db = getPosDatabase();
    const [syncState, settings] = await Promise.all([
      getSyncStateSummary(db),
      getStoreSettings(db),
    ]);
    return { syncState, settings };
  }, [dbReady]);

  const handleThemeChange = (next: ThemePreference) => {
    setTheme(next);
    applyThemePreference(next);
  };

  return (
    <AppShell
      brandName="POS Kasir Offline"
      navItems={NAV_ITEMS}
      activePath={pathname}
      isOnline={isOnline}
      pendingSyncCount={liveMeta?.syncState.pending_count ?? 0}
      lastSyncedAt={liveMeta?.syncState.last_synced_at ?? null}
      onSyncStatusClick={() => setSyncModalOpen(true)}
      theme={theme}
      onThemeChange={handleThemeChange}
      installAction={<PWAInstallButton />}
      updateBanner={
        applySwUpdate ? (
          <div className="mx-auto w-full max-w-[1440px] px-3 pt-3 sm:px-6">
            <Alert
              variant="info"
              title="Versi baru tersedia"
              action={
                <Button
                  size="xs"
                  variant="primary"
                  leftIcon={<RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />}
                  onClick={applySwUpdate}
                >
                  Perbarui Sekarang
                </Button>
              }
            >
              Selesaikan transaksi yang sedang berjalan terlebih dahulu, lalu tekan Perbarui Sekarang.
            </Alert>
          </div>
        ) : undefined
      }
    >
      {dbError ? (
        <Alert variant="error" title="Penyimpanan Lokal Bermasalah">
          {dbError}
        </Alert>
      ) : !dbReady ? (
        <LoadingState label="Membuka database lokal perangkat..." />
      ) : (
        <Outlet />
      )}

      {dbReady && (
        <>
          <OfflineQueueModal
            open={syncModalOpen}
            onClose={() => setSyncModalOpen(false)}
            isOnline={isOnline}
            pendingCount={liveMeta?.syncState.pending_count ?? 0}
            lastSyncedAt={liveMeta?.syncState.last_synced_at ?? null}
            onViewReceipt={(detail) => setInspectReceipt(detail)}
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

function RootComponent() {
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  return (
    <RootDocument>
      <QueryClientProvider client={queryClient}>
        <ToastProvider>
          {mounted ? (
            <ClientWorkspaceShell />
          ) : (
            <div className="min-h-[100dvh] flex items-center justify-center bg-base-200 text-base-content">
              <LoadingState label="Memuat POS Kasir Offline..." />
            </div>
          )}
        </ToastProvider>
      </QueryClientProvider>
    </RootDocument>
  );
}

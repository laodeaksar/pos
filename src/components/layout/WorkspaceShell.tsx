import * as stylex from '@stylexjs/stylex';
import { u } from '@/styles/utilities';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Link, useNavigate, useRouterState } from '@tanstack/react-router';
import {
  BarChart3,
  BookOpenCheck,
  HandCoins,
  Lock,
  LogOut,
  Package,
  ReceiptText,
  RefreshCw,
  Settings,
  ShoppingCart,
  Truck,
  Users,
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
import { usePosLiveQueryState } from '@/lib/db/usePosLiveQuery';
import {
  getStoreSettings,
  getSyncStateSummary,
  type CompletedTransactionDetail,
} from '@/lib/db/transactions.repo';
import { useOnlineStatus } from '@/lib/pwa';
import { isFeatureEnabled } from '@/lib/feature-flags';
import { sanitizeInternalRedirect } from '@/lib/route-search';

const styles = stylex.create({
  menuActionBtn: {
    justifyContent: 'flex-start',
    borderStartStartRadius: 'var(--radius-xl)',
    borderStartEndRadius: 'var(--radius-xl)',
    borderEndEndRadius: 'var(--radius-xl)',
    borderEndStartRadius: 'var(--radius-xl)',
  },
});

const BASE_NAV_ITEMS: AppNavItem[] = [
  {
    to: '/kasir',
    label: 'Kasir',
    icon: <ShoppingCart {...stylex.props(u.w_4, u.h_4, u.shrink_0)} aria-hidden="true" />,
  },
  {
    to: '/produk',
    label: 'Produk & Stok',
    icon: <Package {...stylex.props(u.w_4, u.h_4, u.shrink_0)} aria-hidden="true" />,
  },
  {
    to: '/riwayat',
    label: 'Riwayat',
    icon: <ReceiptText {...stylex.props(u.w_4, u.h_4, u.shrink_0)} aria-hidden="true" />,
  },
  {
    to: '/laporan',
    label: 'Laporan',
    icon: <BarChart3 {...stylex.props(u.w_4, u.h_4, u.shrink_0)} aria-hidden="true" />,
  },
];

const CREDIT_NAV_ITEM: AppNavItem = {
  to: '/utang',
  label: 'Utang Pelanggan',
  icon: <HandCoins {...stylex.props(u.w_4, u.h_4, u.shrink_0)} aria-hidden="true" />,
};

const ACCOUNTING_NAV_ITEM: AppNavItem = {
  to: '/akuntansi',
  label: 'Akuntansi',
  icon: <BookOpenCheck {...stylex.props(u.w_4, u.h_4, u.shrink_0)} aria-hidden="true" />,
};

const MEMBER_NAV_ITEM: AppNavItem = {
  to: '/member',
  label: 'Member & Poin',
  icon: <Users {...stylex.props(u.w_4, u.h_4, u.shrink_0)} aria-hidden="true" />,
};

const SUPPLIER_NAV_ITEM: AppNavItem = {
  to: '/supplier',
  label: 'Supplier & Pembelian',
  icon: <Truck {...stylex.props(u.w_4, u.h_4, u.shrink_0)} aria-hidden="true" />,
};

const ADMIN_SETTINGS_NAV_ITEM: AppNavItem = {
  to: '/pengaturan',
  label: 'Pengaturan',
  icon: <Settings {...stylex.props(u.w_4, u.h_4, u.shrink_0)} aria-hidden="true" />,
};

export function WorkspaceShell({ children }: { children: ReactNode }) {
  const {
    dbReady,
    dbError,
    dbVersionChanged,
    dbBlocked,
    theme,
    setTheme,
    swStatus,
    storageStatus,
    setStorageStatus,
    applySwUpdate,
    swUpdating,
    swUpdateDismissed,
    dismissSwUpdate,
  } = useAppRuntime();

  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const currentHref = useRouterState({
    select: (s) => `${s.location.pathname}${s.location.searchStr}`,
  });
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

  // Arahkan pengguna yang belum masuk ke halaman /login sambil menyimpan tujuan asal yang aman
  useEffect(() => {
    if (dbReady && authReady && !isAuthenticated) {
      const safeRedirect = sanitizeInternalRedirect(currentHref);
      void navigate({
        to: '/login',
        search: safeRedirect && safeRedirect !== '/kasir' ? { redirect: safeRedirect } : {},
        replace: true,
      });
    }
  }, [dbReady, authReady, isAuthenticated, currentHref, navigate]);

  const canLoadWorkspace = dbReady && authReady && isAuthenticated && !isLocked;

  const { data: liveMeta } = usePosLiveQueryState(async () => {
    if (!canLoadWorkspace) return null;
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
  }, [canLoadWorkspace]);

  // Menu Utang/Akuntansi hanya tampil saat saklar fiturnya aktif.
  // Di mobile menu berupa daftar melayang yang dapat digulir, jadi
  // tambahan menu tidak melebihi layar.
  const creditEnabled = isFeatureEnabled(liveMeta?.settings, 'customer_credit');
  const accountingEnabled = isFeatureEnabled(liveMeta?.settings, 'full_accounting');
  const loyaltyEnabled = isFeatureEnabled(liveMeta?.settings, 'loyalty');
  const supplierEnabled = isFeatureEnabled(liveMeta?.settings, 'supplier_purchases');
  const navItems = useMemo(
    () => [
      ...BASE_NAV_ITEMS,
      ...(creditEnabled ? [CREDIT_NAV_ITEM] : []),
      ...(accountingEnabled ? [ACCOUNTING_NAV_ITEM] : []),
      ...(isAdmin && loyaltyEnabled ? [MEMBER_NAV_ITEM] : []),
      ...(isAdmin && supplierEnabled ? [SUPPLIER_NAV_ITEM] : []),
      ...(isAdmin ? [ADMIN_SETTINGS_NAV_ITEM] : []),
    ],
    [accountingEnabled, creditEnabled, isAdmin, loyaltyEnabled, supplierEnabled],
  );

  const hasActiveCart = liveMeta?.hasActiveCart ?? false;

  const handleLogout = async () => {
    await logout();
    await navigate({ to: '/login' });
  };

  const topBanner = (() => {
    if (dbVersionChanged) {
      return (
        <div {...stylex.props(u.mx_auto, u.w_full, u.max_w_1440px, u.px_3, u.pt_3, u.sm_px_6, u.combo_px_3_sm_px_6)}>
          <Alert
            variant="warning"
            title="Database Diperbarui di Tab Lain"
            action={
              <Button
                size="xs"
                variant="primary"
                leftIcon={<RefreshCw {...stylex.props(u.w_3_5, u.h_3_5)} aria-hidden="true" />}
                onClick={() => window.location.reload()}
              >
                Muat Ulang Sekarang
              </Button>
            }
          >
            Versi database lokal baru aktif di tab lain. Koneksi pada tab ini ditutup otomatis agar
            data tetap aman; muat ulang halaman ini untuk melanjutkan.
          </Alert>
        </div>
      );
    }

    if (applySwUpdate && !swUpdateDismissed) {
      return (
        <div {...stylex.props(u.mx_auto, u.w_full, u.max_w_1440px, u.px_3, u.pt_3, u.sm_px_6, u.combo_px_3_sm_px_6)}>
          <Alert
            variant="info"
            title="Versi baru tersedia"
            action={
              <>
                <Button
                  size="xs"
                  variant="ghost"
                  disabled={swUpdating}
                  onClick={dismissSwUpdate}
                >
                  Nanti Saja
                </Button>
                <Button
                  size="xs"
                  variant="primary"
                  loading={swUpdating}
                  disabled={hasActiveCart || swUpdating}
                  leftIcon={<RefreshCw {...stylex.props(u.w_3_5, u.h_3_5)} aria-hidden="true" />}
                  onClick={applySwUpdate}
                >
                  {swUpdating ? 'Memperbarui...' : 'Perbarui Sekarang'}
                </Button>
              </>
            }
          >
            {swUpdating
              ? 'Menerapkan pembaruan aplikasi dan memuat ulang halaman…'
              : hasActiveCart
                ? 'Ada transaksi yang sedang berjalan di keranjang. Selesaikan atau kosongkan keranjang terlebih dahulu sebelum memperbarui aplikasi.'
                : 'Pembaruan siap diterapkan tanpa menghapus data transaksi lokal Anda.'}
          </Alert>
        </div>
      );
    }

    if (offlineSession.status === 'expired' && isAuthenticated) {
      return (
        <div {...stylex.props(u.mx_auto, u.w_full, u.max_w_1440px, u.px_3, u.pt_3, u.sm_px_6, u.combo_px_3_sm_px_6)}>
          <Alert
            variant="error"
            title="Sesi Offline 7 Hari Berakhir"
            action={
              <Link to="/login" {...stylex.props(u.btn, u.btn_primary, u.btn_xs)}>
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
        <div {...stylex.props(u.mx_auto, u.w_full, u.max_w_1440px, u.px_3, u.pt_3, u.sm_px_6, u.combo_px_3_sm_px_6)}>
          <Alert
            variant="warning"
            title="Sesi Offline Segera Berakhir"
            action={
              <Link to="/login" {...stylex.props(u.btn, u.btn_outline, u.btn_xs)}>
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
        <div {...stylex.props(u.mx_auto, u.w_full, u.max_w_1440px, u.px_3, u.pt_3, u.sm_px_6, u.combo_px_3_sm_px_6)}>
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
        <div {...stylex.props(u.mx_auto, u.w_full, u.max_w_1440px, u.px_3, u.pt_3, u.sm_px_6, u.combo_px_3_sm_px_6)}>
          <Alert variant="error" title="Penyimpanan Perangkat Hampir Penuh">
            Ruang penyimpanan lokal hampir penuh. Hubungi Admin untuk membuat cadangan data agar
            transaksi tidak terganggu.
          </Alert>
        </div>
      );
    }

    return undefined;
  })();

  if (dbError) {
    return (
      <div {...stylex.props(u.min_h_100dvh, u.flex, u.items_center, u.justify_center, u.bg_base_200, u.p_4, u.text_base_content)}>
        <div {...stylex.props(u.w_full, u.max_w_md)}>
          <Alert variant="error" title="Penyimpanan Lokal Bermasalah">
            {dbError}
          </Alert>
        </div>
      </div>
    );
  }

  if (!dbReady || !authReady) {
    if (dbBlocked) {
      return (
        <div {...stylex.props(u.min_h_100dvh, u.flex, u.items_center, u.justify_center, u.bg_base_200, u.p_4, u.text_base_content)}>
          <div {...stylex.props(u.w_full, u.max_w_md)}>
            <Alert
              variant="warning"
              title="Database Menunggu Tab Lain"
              action={
                <Button
                  size="xs"
                  variant="primary"
                  leftIcon={<RefreshCw {...stylex.props(u.w_3_5, u.h_3_5)} aria-hidden="true" />}
                  onClick={() => window.location.reload()}
                >
                  Muat Ulang
                </Button>
              }
            >
              Pembaruan database lokal sedang menunggu tab aplikasi lain ditutup atau dimuat ulang.
              Tutup tab lama yang masih terbuka agar aplikasi dapat melanjutkan.
            </Alert>
          </div>
        </div>
      );
    }
    return (
      <div {...stylex.props(u.min_h_100dvh, u.flex, u.items_center, u.justify_center, u.bg_base_200, u.text_base_content)}>
        <LoadingState label="Membuka database lokal perangkat..." />
      </div>
    );
  }

  if (!isAuthenticated) {
    return (
      <div {...stylex.props(u.min_h_100dvh, u.flex, u.items_center, u.justify_center, u.bg_base_200, u.text_base_content)}>
        <LoadingState label="Mengarahkan ke halaman masuk..." />
      </div>
    );
  }

  if (isLocked) {
    return (
      <PinLockScreen
        onSwitchAccount={() => void navigate({ to: '/login', replace: true })}
      />
    );
  }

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
              <div data-sx="space-y-1.5">
                <div {...stylex.props(u.px_2_5, u.py_1, u.flex, u.items_center, u.justify_between, u.gap_2)}>
                  <div {...stylex.props(u.min_w_0)}>
                    <p {...stylex.props(u.text_sm, u.font_semibold, u.text_base_content, u.truncate)}>{user.name}</p>
                    <p {...stylex.props(u.text_xs, u.text_base_content_60)}>
                      {offlineSession.status === 'expired'
                        ? 'Sesi offline 7 hari berakhir'
                        : `Sesi offline tersisa ${offlineSession.remainingDays} hari`}
                    </p>
                  </div>
                  <Badge variant={user.role === 'admin' ? 'primary' : 'info'} size="xs">
                    {formatUserRoleLabel(user.role)}
                  </Badge>
                </div>

                <div data-sx="space-y-0.5">
                  <Button
                    variant="ghost"
                    size="md"
                    fullWidth
                    role="menuitem"
                    onClick={() => {
                      closeMenu();
                      lockScreen();
                    }}
                    leftIcon={<Lock {...stylex.props(u.w_4, u.h_4, u.shrink_0)} aria-hidden="true" />}
                    className={[
                      u.gap_3,
                      u.px_3,
                      u.text_sm,
                      u.font_medium,
                      u.text_base_content_85,
                      u.hover_bg_base_200,
                      styles.menuActionBtn,
                    ]}
                  >
                    Kunci Layar (PIN)
                  </Button>

                  <Button
                    variant="ghost"
                    size="md"
                    fullWidth
                    role="menuitem"
                    onClick={() => {
                      closeMenu();
                      void handleLogout();
                    }}
                    leftIcon={<LogOut {...stylex.props(u.w_4, u.h_4, u.shrink_0)} aria-hidden="true" />}
                    className={[
                      u.gap_3,
                      u.px_3,
                      u.text_sm,
                      u.font_medium,
                      u.text_error,
                      u.hover_bg_error_10,
                      styles.menuActionBtn,
                    ]}
                  >
                    Ganti Akun / Keluar
                  </Button>
                </div>
              </div>
            )
          : undefined
      }
      updateBanner={topBanner}
    >
      {children}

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
        applySwUpdate={applySwUpdate}
        swUpdating={swUpdating}
        hasActiveCart={hasActiveCart}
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
    </AppShell>
  );
}

import { useEffect, useState, type ReactNode } from 'react';
import { Link } from '@tanstack/react-router';
import { Menu, ShoppingCart, X } from 'lucide-react';
import type { ThemePreference } from '@/lib/theme';
import { SyncStatusBadge } from '@/components/ui/SyncStatusBadge';
import { ThemeToggle } from '@/components/ui/ThemeToggle';

export interface AppNavItem {
  to: '/kasir' | '/produk' | '/riwayat' | '/laporan' | '/pengaturan';
  label: string;
  icon: ReactNode;
}

export interface AppShellProps {
  brandName?: string;
  navItems: AppNavItem[];
  activePath: string;
  isOnline: boolean;
  pendingSyncCount: number;
  lastSyncedAt: string | null;
  onSyncStatusClick?: () => void;
  theme: ThemePreference;
  onThemeChange: (next: ThemePreference) => void;
  installAction?: ReactNode;
  menuAccount?: (closeMenu: () => void) => ReactNode;
  updateBanner?: ReactNode;
  children: ReactNode;
}

export function AppShell({
  brandName = 'POS Kasir Offline',
  navItems,
  activePath,
  isOnline,
  pendingSyncCount,
  lastSyncedAt,
  onSyncStatusClick,
  theme,
  onThemeChange,
  installAction,
  menuAccount,
  updateBanner,
  children,
}: AppShellProps) {
  const [desktopMenuOpen, setDesktopMenuOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Tutup daftar menu melayang setiap kali berpindah halaman
  useEffect(() => {
    setDesktopMenuOpen(false);
    setMobileMenuOpen(false);
  }, [activePath]);

  // Tutup daftar menu melayang dengan tombol Escape
  useEffect(() => {
    if (!desktopMenuOpen && !mobileMenuOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setDesktopMenuOpen(false);
        setMobileMenuOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [desktopMenuOpen, mobileMenuOpen]);

  const kasirItem = navItems.find((item) => item.to === '/kasir');
  const secondaryNavItems = navItems.filter((item) => item.to !== '/kasir');
  const isKasirActive = activePath === '/kasir' || activePath.startsWith('/kasir/');
  const isSecondaryActive = secondaryNavItems.some(
    (item) => activePath === item.to || activePath.startsWith(`${item.to}/`),
  );

  const closeDesktopMenu = () => setDesktopMenuOpen(false);
  const closeMobileMenu = () => setMobileMenuOpen(false);

  return (
    <div className="min-h-[100dvh] flex flex-col bg-base-200 text-base-content">
      {/* Top Bar Ringkas: Hanya Nama Toko dan Status Online/Offline */}
      <header className="sticky top-0 z-30 border-b border-base-300 bg-base-100/95 backdrop-blur-sm">
        <div className="mx-auto flex h-14 max-w-[1440px] items-center justify-between gap-3 px-3 sm:pl-6 sm:pr-32">
          <Link
            to="/kasir"
            className="text-base sm:text-lg font-bold tracking-tight text-base-content whitespace-nowrap shrink-0 truncate max-w-[180px] sm:max-w-none"
          >
            {brandName}
          </Link>

          <div className="flex items-center shrink-0">
            <SyncStatusBadge
              isOnline={isOnline}
              pendingCount={pendingSyncCount}
              lastSyncedAt={lastSyncedAt}
              onClick={onSyncStatusClick}
            />
          </div>
        </div>
      </header>

      {/* Backdrop penutup saat daftar menu melayang pojok kanan atas terbuka (Tablet/Desktop) */}
      {desktopMenuOpen && (
        <div
          aria-hidden="true"
          onClick={closeDesktopMenu}
          className="hidden sm:block fixed inset-0 z-30 bg-base-content/15 backdrop-blur-[1px]"
        />
      )}

      {/* Tombol Menu Melayang di Pojok Kanan Atas + Daftar Menu Vertikal (Tablet/Desktop) */}
      <div className="hidden sm:flex fixed top-2 right-3 sm:right-6 z-40 flex-col items-end">
        <button
          type="button"
          aria-expanded={desktopMenuOpen}
          aria-controls="desktop-floating-menu-list"
          aria-haspopup="menu"
          onClick={() => setDesktopMenuOpen((prev) => !prev)}
          className={`inline-flex items-center justify-center gap-2 h-10 rounded-2xl border px-3.5 text-sm font-semibold whitespace-nowrap shadow-lg backdrop-blur-md transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary ${
            desktopMenuOpen
              ? 'border-primary bg-primary text-primary-content'
              : 'border-base-300 bg-base-100/95 text-base-content hover:bg-base-200/90'
          }`}
        >
          {desktopMenuOpen ? (
            <X className="w-4 h-4 shrink-0" aria-hidden="true" />
          ) : (
            <Menu className="w-4 h-4 shrink-0" aria-hidden="true" />
          )}
          <span>Menu</span>
        </button>

        {desktopMenuOpen && (
          <nav
            id="desktop-floating-menu-list"
            role="menu"
            aria-label="Navigasi utama"
            className="mt-2 w-80 max-h-[calc(100dvh-5rem)] overflow-y-auto rounded-2xl border border-base-300 bg-base-100/95 backdrop-blur-md shadow-xl p-2.5 space-y-2.5 transition-all duration-150"
          >
            {/* Daftar Menu Halaman */}
            <div className="space-y-1">
              <p className="px-2.5 pt-0.5 text-xs font-medium text-base-content/55">
                Menu Halaman
              </p>
              <ul className="menu w-full p-0 gap-0.5">
                {navItems.map((item) => {
                  const isActive =
                    activePath === item.to || activePath.startsWith(`${item.to}/`);
                  return (
                    <li key={item.to}>
                      <Link
                        to={item.to}
                        role="menuitem"
                        onClick={closeDesktopMenu}
                        aria-current={isActive ? 'page' : undefined}
                        className={`flex items-center gap-3 min-h-10 rounded-xl px-3 text-sm font-medium whitespace-nowrap transition-colors [&>svg]:w-4 [&>svg]:h-4 ${
                          isActive
                            ? 'bg-primary/10 text-primary font-semibold'
                            : 'text-base-content/85 hover:bg-base-200'
                        }`}
                      >
                        {item.icon}
                        <span>{item.label}</span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>

            {/* Pengalih Tema */}
            <div className="pt-2 border-t border-base-300 space-y-1.5 px-1">
              <p className="px-1.5 text-xs font-medium text-base-content/55">Tema Tampilan</p>
              <ThemeToggle
                value={theme}
                onChange={onThemeChange}
                size="sm"
                showLabels
                fullWidth
              />
            </div>

            {/* Aksi Pasang PWA (hanya muncul bila didukung browser) */}
            {installAction && (
              <div className="empty:hidden pt-2 border-t border-base-300 px-1 [&>*]:w-full">
                {installAction}
              </div>
            )}

            {/* Aksi Akun, Kunci Layar, & Keluar */}
            {menuAccount && (
              <div className="pt-2 border-t border-base-300">
                {menuAccount(closeDesktopMenu)}
              </div>
            )}
          </nav>
        )}
      </div>

      {updateBanner}

      {/* Main Content */}
      <main className="flex-1 mx-auto w-full max-w-[1440px] px-3 py-4 sm:px-6 sm:py-5 pb-36 sm:pb-6">
        {children}
      </main>

      {/* Backdrop penutup saat daftar menu mobile terbuka */}
      {mobileMenuOpen && (
        <div
          aria-hidden="true"
          onClick={closeMobileMenu}
          className="sm:hidden fixed inset-0 z-30 bg-base-content/20 backdrop-blur-[1px]"
        />
      )}

      {/* Mobile Floating Bottom Navigation (Tombol Kasir + Tombol Menu dengan Daftar Menu Melayang di Atasnya) */}
      <nav
        aria-label="Navigasi bawah"
        className="sm:hidden fixed inset-x-3 bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-40 pointer-events-none flex flex-col items-center"
      >
        <div className="relative pointer-events-auto flex flex-col items-center">
          {/* Daftar Menu Melayang di Atas Tombol Menu */}
          {mobileMenuOpen && (
            <div
              id="mobile-floating-menu-list"
              role="menu"
              aria-label="Daftar menu aplikasi"
              className="absolute bottom-[calc(100%+0.625rem)] w-[min(calc(100vw-1.5rem),20rem)] max-h-[calc(100dvh-9rem)] overflow-y-auto rounded-2xl border border-base-300 bg-base-100/95 backdrop-blur-md shadow-xl p-2.5 space-y-2.5 transition-all duration-150"
            >
              {/* Navigasi Halaman Lain */}
              <div className="space-y-1">
                <p className="px-2.5 pt-0.5 text-xs font-medium text-base-content/55">
                  Menu Halaman
                </p>
                <ul className="menu w-full p-0 gap-0.5">
                  {secondaryNavItems.map((item) => {
                    const isActive =
                      activePath === item.to || activePath.startsWith(`${item.to}/`);
                    return (
                      <li key={item.to}>
                        <Link
                          to={item.to}
                          role="menuitem"
                          onClick={closeMobileMenu}
                          aria-current={isActive ? 'page' : undefined}
                          className={`flex items-center gap-3 min-h-11 rounded-xl px-3 text-sm font-medium whitespace-nowrap transition-colors [&>svg]:w-4 [&>svg]:h-4 ${
                            isActive
                              ? 'bg-primary/10 text-primary font-semibold'
                              : 'text-base-content/85 hover:bg-base-200'
                          }`}
                        >
                          {item.icon}
                          <span>{item.label}</span>
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              </div>

              {/* Pengalih Tema */}
              <div className="pt-2 border-t border-base-300 space-y-1.5 px-1">
                <p className="px-1.5 text-xs font-medium text-base-content/55">Tema Tampilan</p>
                <ThemeToggle
                  value={theme}
                  onChange={onThemeChange}
                  size="sm"
                  showLabels
                  fullWidth
                />
              </div>

              {/* Aksi Pasang PWA (hanya muncul bila didukung browser) */}
              {installAction && (
                <div className="empty:hidden pt-2 border-t border-base-300 px-1 [&>*]:w-full">
                  {installAction}
                </div>
              )}

              {/* Aksi Akun, Kunci Layar, & Keluar */}
              {menuAccount && (
                <div className="pt-2 border-t border-base-300">
                  {menuAccount(closeMobileMenu)}
                </div>
              )}
            </div>
          )}

          {/* Bilah Bawah Ringkas: Ikon Saja (Menu di Kiri, Kasir di Kanan) */}
          <div className="inline-flex items-center gap-1.5 rounded-2xl border border-base-300 bg-base-100/95 backdrop-blur-md shadow-lg p-1.5">
            <button
              type="button"
              aria-label={mobileMenuOpen ? 'Tutup menu' : 'Menu'}
              title={mobileMenuOpen ? 'Tutup menu' : 'Menu'}
              aria-expanded={mobileMenuOpen}
              aria-controls="mobile-floating-menu-list"
              aria-haspopup="menu"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              className={`flex items-center justify-center h-11 w-11 rounded-xl transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary ${
                mobileMenuOpen || isSecondaryActive
                  ? 'bg-primary text-primary-content shadow-xs'
                  : 'text-base-content/75 hover:bg-base-200/80 hover:text-base-content'
              }`}
            >
              {mobileMenuOpen ? (
                <X className="w-5 h-5 shrink-0" aria-hidden="true" />
              ) : (
                <Menu className="w-5 h-5 shrink-0" aria-hidden="true" />
              )}
              <span className="sr-only">Menu</span>
            </button>

            <Link
              to="/kasir"
              onClick={closeMobileMenu}
              aria-label={kasirItem?.label ?? 'Kasir'}
              title={kasirItem?.label ?? 'Kasir'}
              aria-current={isKasirActive ? 'page' : undefined}
              className={`flex items-center justify-center h-11 w-11 rounded-xl transition-colors [&>svg]:w-5 [&>svg]:h-5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary ${
                isKasirActive && !mobileMenuOpen
                  ? 'bg-primary text-primary-content shadow-xs'
                  : 'text-base-content/75 hover:bg-base-200/80 hover:text-base-content'
              }`}
            >
              {kasirItem?.icon ?? <ShoppingCart className="w-5 h-5 shrink-0" aria-hidden="true" />}
              <span className="sr-only">{kasirItem?.label ?? 'Kasir'}</span>
            </Link>
          </div>
        </div>
      </nav>
    </div>
  );
}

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
  userAction?: ReactNode;
  mobileMenuAccount?: (closeMenu: () => void) => ReactNode;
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
  userAction,
  mobileMenuAccount,
  updateBanner,
  children,
}: AppShellProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Tutup daftar menu melayang setiap kali berpindah halaman
  useEffect(() => {
    setMobileMenuOpen(false);
  }, [activePath]);

  // Tutup daftar menu melayang dengan tombol Escape
  useEffect(() => {
    if (!mobileMenuOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMobileMenuOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [mobileMenuOpen]);

  const kasirItem = navItems.find((item) => item.to === '/kasir');
  const secondaryNavItems = navItems.filter((item) => item.to !== '/kasir');
  const isKasirActive = activePath === '/kasir' || activePath.startsWith('/kasir/');
  const isSecondaryActive = secondaryNavItems.some(
    (item) => activePath === item.to || activePath.startsWith(`${item.to}/`),
  );

  const closeMobileMenu = () => setMobileMenuOpen(false);

  return (
    <div className="min-h-[100dvh] flex flex-col bg-base-200 text-base-content">
      {/* Top Bar */}
      <header className="sticky top-0 z-30 border-b border-base-300 bg-base-100/95 backdrop-blur-sm">
        <div className="mx-auto flex h-14 max-w-[1440px] items-center justify-between gap-3 px-3 sm:px-6">
          {/* Brand + Desktop Nav */}
          <div className="flex items-center gap-6 min-w-0">
            <Link
              to="/kasir"
              className="text-base sm:text-lg font-bold tracking-tight text-base-content whitespace-nowrap shrink-0 truncate max-w-[180px] sm:max-w-none"
            >
              {brandName}
            </Link>

            <nav aria-label="Navigasi utama" className="hidden sm:flex items-center gap-1">
              {navItems.map((item) => {
                const isActive = activePath === item.to || activePath.startsWith(`${item.to}/`);
                return (
                  <Link
                    key={item.to}
                    to={item.to}
                    className={`flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium whitespace-nowrap shrink-0 transition-colors ${
                      isActive
                        ? 'bg-primary/10 text-primary font-semibold'
                        : 'text-base-content/75 hover:bg-base-200 hover:text-base-content'
                    }`}
                  >
                    {item.icon}
                    <span>{item.label}</span>
                  </Link>
                );
              })}
            </nav>
          </div>

          {/* Status & Desktop Theme/Account Controls */}
          <div className="flex items-center gap-2 shrink-0">
            <SyncStatusBadge
              isOnline={isOnline}
              pendingCount={pendingSyncCount}
              lastSyncedAt={lastSyncedAt}
              onClick={onSyncStatusClick}
            />
            {installAction && <div className="shrink-0">{installAction}</div>}
            <div className="hidden sm:block shrink-0">
              <ThemeToggle value={theme} onChange={onThemeChange} />
            </div>
            {userAction && <div className="hidden sm:block shrink-0">{userAction}</div>}
          </div>
        </div>
      </header>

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
              className="absolute bottom-[calc(100%+0.625rem)] w-[min(calc(100vw-1.5rem),20rem)] rounded-2xl border border-base-300 bg-base-100/95 backdrop-blur-md shadow-xl p-2.5 space-y-2.5 transition-all duration-150"
            >
              {/* Navigasi Halaman Lain */}
              <div className="space-y-1">
                <p className="px-2.5 pt-0.5 text-xs font-medium text-base-content/55">
                  Menu Halaman
                </p>
                <ul className="space-y-0.5">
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

              {/* Pengalih Tema (dipindahkan dari header mobile ke dalam menu list) */}
              <div className="pt-2 border-t border-base-300 space-y-1.5 px-1">
                <p className="px-1.5 text-xs font-medium text-base-content/55">Tema Tampilan</p>
                <ThemeToggle
                  value={theme}
                  onChange={onThemeChange}
                  showLabels
                  fullWidth
                />
              </div>

              {/* Aksi Akun, Kunci Layar, & Keluar */}
              {mobileMenuAccount && (
                <div className="pt-2 border-t border-base-300">
                  {mobileMenuAccount(closeMobileMenu)}
                </div>
              )}
            </div>
          )}

          {/* Bilah Bawah Ringkas: Hanya Tombol Kasir & Tombol Menu */}
          <div className="inline-flex items-center gap-1.5 rounded-2xl border border-base-300 bg-base-100/95 backdrop-blur-md shadow-lg p-1.5">
            <Link
              to="/kasir"
              onClick={closeMobileMenu}
              aria-current={isKasirActive ? 'page' : undefined}
              className={`flex items-center justify-center gap-2 min-h-11 rounded-xl px-4 text-sm font-semibold whitespace-nowrap transition-colors ${
                isKasirActive && !mobileMenuOpen
                  ? 'bg-primary text-primary-content shadow-xs'
                  : 'text-base-content/75 hover:bg-base-200/80 hover:text-base-content'
              }`}
            >
              {kasirItem?.icon ?? <ShoppingCart className="w-4 h-4 shrink-0" aria-hidden="true" />}
              <span>{kasirItem?.label ?? 'Kasir'}</span>
            </Link>

            <button
              type="button"
              aria-expanded={mobileMenuOpen}
              aria-controls="mobile-floating-menu-list"
              aria-haspopup="menu"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              className={`flex items-center justify-center gap-2 min-h-11 rounded-xl px-4 text-sm font-semibold whitespace-nowrap transition-colors ${
                mobileMenuOpen || isSecondaryActive
                  ? 'bg-primary text-primary-content shadow-xs'
                  : 'text-base-content/75 hover:bg-base-200/80 hover:text-base-content'
              }`}
            >
              {mobileMenuOpen ? (
                <X className="w-4 h-4 shrink-0" aria-hidden="true" />
              ) : (
                <Menu className="w-4 h-4 shrink-0" aria-hidden="true" />
              )}
              <span>Menu</span>
            </button>
          </div>
        </div>
      </nav>
    </div>
  );
}

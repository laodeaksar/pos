import type { ReactNode } from 'react';
import { Link } from '@tanstack/react-router';
import type { ThemePreference } from '@/lib/theme';
import { SyncStatusBadge } from '@/components/ui/SyncStatusBadge';
import { ThemeToggle } from '@/components/ui/ThemeToggle';

export interface AppNavItem {
  to: '/kasir' | '/produk';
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
  updateBanner,
  children,
}: AppShellProps) {
  return (
    <div className="min-h-[100dvh] flex flex-col bg-base-200 text-base-content">
      {/* Top Bar */}
      <header className="sticky top-0 z-30 border-b border-base-300 bg-base-100/95 backdrop-blur-sm">
        <div className="mx-auto flex h-14 max-w-[1440px] items-center justify-between gap-3 px-3 sm:px-6">
          {/* Brand + Desktop Nav */}
          <div className="flex items-center gap-6 min-w-0">
            <Link
              to="/kasir"
              className="text-base sm:text-lg font-bold tracking-tight text-base-content whitespace-nowrap shrink-0"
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

          {/* Status & Theme Controls */}
          <div className="flex items-center gap-2 shrink-0">
            <SyncStatusBadge
              isOnline={isOnline}
              pendingCount={pendingSyncCount}
              lastSyncedAt={lastSyncedAt}
              onClick={onSyncStatusClick}
            />
            {installAction && <div className="hidden md:block">{installAction}</div>}
            <ThemeToggle value={theme} onChange={onThemeChange} />
          </div>
        </div>
      </header>

      {updateBanner}

      {/* Main Content */}
      <main className="flex-1 mx-auto w-full max-w-[1440px] px-3 py-4 sm:px-6 sm:py-5 pb-36 sm:pb-6">
        {children}
      </main>

      {/* Mobile Floating Bottom Navigation (ikon saja, terpusat & ringkas) */}
      <nav
        aria-label="Navigasi bawah"
        className="sm:hidden fixed inset-x-3 bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-30 pointer-events-none flex justify-center"
      >
        <div className="pointer-events-auto inline-flex items-center gap-1.5 rounded-2xl border border-base-300 bg-base-100/95 backdrop-blur-md shadow-lg p-1.5">
          {navItems.map((item) => {
            const isActive = activePath === item.to || activePath.startsWith(`${item.to}/`);
            return (
              <Link
                key={item.to}
                to={item.to}
                aria-label={item.label}
                title={item.label}
                aria-current={isActive ? 'page' : undefined}
                className={`flex items-center justify-center min-h-11 min-w-14 rounded-xl px-4 transition-colors [&>svg]:w-5 [&>svg]:h-5 ${
                  isActive
                    ? 'bg-primary text-primary-content shadow-xs'
                    : 'text-base-content/70 hover:bg-base-200/80 hover:text-base-content'
                }`}
              >
                {item.icon}
              </Link>
            );
          })}
        </div>
      </nav>
    </div>
  );
}

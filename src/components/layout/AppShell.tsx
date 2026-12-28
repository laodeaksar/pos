import * as stylex from '@stylexjs/stylex';
import { colors } from '../../styles/tokens.stylex';
import { u } from '@/styles/utilities';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link } from '@tanstack/react-router';
import { Menu, ShoppingCart, X } from 'lucide-react';
import { useScrollLock } from '@/lib/scroll-lock';
import type { ThemePreference } from '@/lib/theme';
import { Button } from '@/components/ui/Button';
import { IconButton } from '@/components/ui/IconButton';
import { SyncStatusBadge } from '@/components/ui/SyncStatusBadge';
import { ThemeToggle } from '@/components/ui/ThemeToggle';

const styles = stylex.create({
  headerInner: {
    paddingLeft: {
      default: '0.75rem',
      '@media (min-width: 40rem)': '1.5rem',
    },
    paddingRight: {
      default: '0.75rem',
      '@media (min-width: 40rem)': '8rem',
    },
  },
  mainContent: {
    paddingLeft: {
      default: '0.75rem',
      '@media (min-width: 40rem)': '1.5rem',
    },
    paddingRight: {
      default: '0.75rem',
      '@media (min-width: 40rem)': '1.5rem',
    },
    paddingTop: {
      default: '1rem',
      '@media (min-width: 40rem)': '1.25rem',
    },
    paddingBottom: {
      default: '9rem',
      '@media (min-width: 40rem)': '1.5rem',
    },
  },
  desktopMenuBtnOpen: {
    borderTopColor: colors.primary,
    borderRightColor: colors.primary,
    borderBottomColor: colors.primary,
    borderLeftColor: colors.primary,
    backgroundColor: colors.primary,
    color: colors.primaryContent,
    borderStartStartRadius: 'var(--radius-2xl)',
    borderStartEndRadius: 'var(--radius-2xl)',
    borderEndEndRadius: 'var(--radius-2xl)',
    borderEndStartRadius: 'var(--radius-2xl)',
  },
  desktopMenuBtnClosed: {
    borderTopColor: colors.base300,
    borderRightColor: colors.base300,
    borderBottomColor: colors.base300,
    borderLeftColor: colors.base300,
    backgroundColor: {
      default: `color-mix(in oklab, ${colors.base100} 95%, transparent)`,
      ':hover': `color-mix(in oklab, ${colors.base200} 90%, transparent)`,
    },
    color: colors.baseContent,
    borderStartStartRadius: 'var(--radius-2xl)',
    borderStartEndRadius: 'var(--radius-2xl)',
    borderEndEndRadius: 'var(--radius-2xl)',
    borderEndStartRadius: 'var(--radius-2xl)',
  },
  navItemActive: {
    backgroundColor: `color-mix(in oklab, ${colors.primary} 10%, transparent)`,
    color: colors.primary,
    fontWeight: '600',
  },
  navItemInactive: {
    backgroundColor: {
      default: 'transparent',
      ':hover': colors.base200,
    },
    color: `color-mix(in oklab, ${colors.baseContent} 85%, transparent)`,
  },
  mobileNavBtnRadius: {
    borderStartStartRadius: 'var(--radius-xl)',
    borderStartEndRadius: 'var(--radius-xl)',
    borderEndEndRadius: 'var(--radius-xl)',
    borderEndStartRadius: 'var(--radius-xl)',
  },
  mobileNavBtnActive: {
    backgroundColor: colors.primary,
    color: colors.primaryContent,
  },
  mobileNavBtnInactive: {
    backgroundColor: {
      default: 'transparent',
      ':hover': `color-mix(in oklab, ${colors.base200} 80%, transparent)`,
    },
    color: {
      default: `color-mix(in oklab, ${colors.baseContent} 75%, transparent)`,
      ':hover': colors.baseContent,
    },
  },
});

export interface AppNavItem {
  to:
    | '/kasir'
    | '/produk'
    | '/riwayat'
    | '/laporan'
    | '/utang'
    | '/akuntansi'
    | '/member'
    | '/supplier'
    | '/pengaturan';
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
  const desktopMenuRef = useRef<HTMLElement | null>(null);
  const mobileMenuRef = useRef<HTMLDivElement | null>(null);

  useScrollLock(desktopMenuOpen, desktopMenuRef);
  useScrollLock(mobileMenuOpen, mobileMenuRef);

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
    <div {...stylex.props(u.min_h_100dvh, u.flex, u.flex_col, u.bg_base_200, u.text_base_content)}>
      {/* Top Bar Ringkas: Hanya Nama Toko dan Status Online/Offline */}
      <header {...stylex.props(u.sticky, u.top_0, u.z_30, u.border_b, u.border_base_300, u.bg_base_100_95, u.backdrop_blur_sm)}>
        <div {...stylex.props(u.mx_auto, u.flex, u.h_14, u.max_w_1440px, u.items_center, u.justify_between, u.gap_3, styles.headerInner)}>
          <Link
            to="/kasir"
            {...stylex.props(u.font_bold, u.tracking_tight, u.text_base_content, u.whitespace_nowrap, u.shrink_0, u.truncate, u.combo_text_base_sm_text_lg_max_w_180px_sm_max_w_none)}
          >
            {brandName}
          </Link>

          <div {...stylex.props(u.flex, u.items_center, u.shrink_0)}>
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
          data-floating-backdrop=""
          onClick={closeDesktopMenu}
          {...stylex.props(u.combo_hidden_sm_block, u.fixed, u.inset_0, u.z_30, u.bg_base_content_15, u.backdrop_blur_1px, u.touch_none)}
        />
      )}

      {/* Tombol Menu Melayang di Pojok Kanan Atas + Daftar Menu Vertikal (Tablet/Desktop) */}
      <div {...stylex.props(u.combo_hidden_sm_flex_right_3_sm_right_6, u.fixed, u.top_2, u.z_40, u.flex_col, u.items_end)}>
        <Button
          variant={desktopMenuOpen ? 'primary' : 'ghost'}
          size="sm"
          aria-expanded={desktopMenuOpen}
          aria-controls="desktop-floating-menu-list"
          aria-haspopup="menu"
          onClick={() => setDesktopMenuOpen((prev) => !prev)}
          leftIcon={
            desktopMenuOpen ? (
              <X {...stylex.props(u.w_4, u.h_4, u.shrink_0)} aria-hidden="true" />
            ) : (
              <Menu {...stylex.props(u.w_4, u.h_4, u.shrink_0)} aria-hidden="true" />
            )
          }
          className={[
            u.gap_2,
            u.h_10,
            u.border,
            u.px_3_5,
            u.text_sm,
            u.font_semibold,
            u.shadow_lg,
            u.backdrop_blur_md,
            desktopMenuOpen ? styles.desktopMenuBtnOpen : styles.desktopMenuBtnClosed,
          ]}
        >
          Menu
        </Button>

        {desktopMenuOpen && (
          <nav
            ref={desktopMenuRef}
            id="desktop-floating-menu-list"
            role="menu"
            aria-label="Navigasi utama"
            data-overlay-lock="true"
            data-floating-panel="down"
            {...stylex.props(u.mt_2, u.w_80, u.max_h_calc_100dvh_5rem, u.overflow_y_auto, u.overscroll_contain, u.rounded_2xl, u.border, u.border_base_300, u.bg_base_100_95, u.backdrop_blur_md, u.shadow_xl, u.p_2_5)}
            data-sx="space-y-2.5"
          >
            {/* Daftar Menu Halaman */}
            <div data-sx="space-y-1">
              <p {...stylex.props(u.px_2_5, u.pt_0_5, u.text_xs, u.font_medium, u.text_base_content_55)}>
                Menu Halaman
              </p>
              <ul {...stylex.props(u.menu, u.w_full, u.p_0, u.gap_0_5)}>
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
                        {...stylex.props(
                          u.flex,
                          u.items_center,
                          u.gap_3,
                          u.min_h_10,
                          u.rounded_xl,
                          u.px_3,
                          u.text_sm,
                          u.font_medium,
                          u.whitespace_nowrap,
                          u.transition_colors,
                          u.focus_visible_outline_2,
                          u.focus_visible_outline_offset_2,
                          u.focus_visible_outline_primary,
                          isActive ? styles.navItemActive : styles.navItemInactive,
                        )}
                        data-sx="[&>svg]:w-4 [&>svg]:h-4"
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
            <div {...stylex.props(u.pt_2, u.border_t, u.border_base_300, u.px_1)} data-sx="space-y-1.5">
              <p {...stylex.props(u.px_1_5, u.text_xs, u.font_medium, u.text_base_content_55)}>Tema Tampilan</p>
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
              <div {...stylex.props(u.empty_hidden, u.pt_2, u.border_t, u.border_base_300, u.px_1)} data-sx="[&>*]:w-full">
                {installAction}
              </div>
            )}

            {/* Aksi Akun, Kunci Layar, & Keluar */}
            {menuAccount && (
              <div {...stylex.props(u.pt_2, u.border_t, u.border_base_300)}>
                {menuAccount(closeDesktopMenu)}
              </div>
            )}
          </nav>
        )}
      </div>

      {updateBanner}

      {/* Main Content */}
      <main {...stylex.props(u.flex_1, u.mx_auto, u.w_full, u.max_w_1440px, styles.mainContent)}>
        {children}
      </main>

      {/* Backdrop penutup saat daftar menu mobile terbuka */}
      {mobileMenuOpen && (
        <div
          aria-hidden="true"
          data-floating-backdrop=""
          onClick={closeMobileMenu}
          {...stylex.props(u.sm_hidden, u.fixed, u.inset_0, u.z_30, u.bg_base_content_20, u.backdrop_blur_1px, u.touch_none)}
        />
      )}

      {/* Mobile Floating Bottom Navigation (Tombol Menu di Kiri, Kasir di Kanan) */}
      <nav
        aria-label="Navigasi bawah"
        {...stylex.props(u.combo_sm_hidden_flex, u.fixed, u.inset_x_3, u.bottom_max_0_75rem_env_safe_area_inset_bottom, u.z_40, u.pointer_events_none, u.flex_col, u.items_center)}
      >
        <div {...stylex.props(u.relative, u.pointer_events_auto, u.flex, u.flex_col, u.items_center)}>
          {/* Daftar Menu Melayang di Atas Tombol Menu */}
          {mobileMenuOpen && (
            <div
              ref={mobileMenuRef}
              id="mobile-floating-menu-list"
              role="menu"
              aria-label="Daftar menu aplikasi"
              data-overlay-lock="true"
              data-floating-panel="up"
              {...stylex.props(u.absolute, u.bottom_calc_100_0_625rem, u.w_min_calc_100vw_1_5rem_20rem, u.max_h_calc_100dvh_9rem, u.overflow_y_auto, u.overscroll_contain, u.rounded_2xl, u.border, u.border_base_300, u.bg_base_100_95, u.backdrop_blur_md, u.shadow_xl, u.p_2_5)}
              data-sx="space-y-2.5"
            >
              {/* Navigasi Halaman Lain */}
              <div data-sx="space-y-1">
                <p {...stylex.props(u.px_2_5, u.pt_0_5, u.text_xs, u.font_medium, u.text_base_content_55)}>
                  Menu Halaman
                </p>
                <ul {...stylex.props(u.menu, u.w_full, u.p_0, u.gap_0_5)}>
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
                          {...stylex.props(
                            u.flex,
                            u.items_center,
                            u.gap_3,
                            u.min_h_11,
                            u.rounded_xl,
                            u.px_3,
                            u.text_sm,
                            u.font_medium,
                            u.whitespace_nowrap,
                            u.transition_colors,
                            u.focus_visible_outline_2,
                            u.focus_visible_outline_offset_2,
                            u.focus_visible_outline_primary,
                            isActive ? styles.navItemActive : styles.navItemInactive,
                          )}
                          data-sx="[&>svg]:w-4 [&>svg]:h-4"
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
              <div {...stylex.props(u.pt_2, u.border_t, u.border_base_300, u.px_1)} data-sx="space-y-1.5">
                <p {...stylex.props(u.px_1_5, u.text_xs, u.font_medium, u.text_base_content_55)}>Tema Tampilan</p>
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
                <div {...stylex.props(u.empty_hidden, u.pt_2, u.border_t, u.border_base_300, u.px_1)} data-sx="[&>*]:w-full">
                  {installAction}
                </div>
              )}

              {/* Aksi Akun, Kunci Layar, & Keluar */}
              {menuAccount && (
                <div {...stylex.props(u.pt_2, u.border_t, u.border_base_300)}>
                  {menuAccount(closeMobileMenu)}
                </div>
              )}
            </div>
          )}

          {/* Bilah Bawah Ringkas: Ikon Saja (Menu di Kiri, Kasir di Kanan) */}
          <div {...stylex.props(u.inline_flex, u.items_center, u.gap_1_5, u.rounded_2xl, u.border, u.border_base_300, u.bg_base_100_95, u.backdrop_blur_md, u.shadow_lg, u.p_1_5)}>
            <IconButton
              variant={mobileMenuOpen || isSecondaryActive ? 'primary' : 'ghost'}
              size="md"
              label={mobileMenuOpen ? 'Tutup menu' : 'Menu'}
              aria-expanded={mobileMenuOpen}
              aria-controls="mobile-floating-menu-list"
              aria-haspopup="menu"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              className={[
                styles.mobileNavBtnRadius,
                mobileMenuOpen || isSecondaryActive
                  ? [styles.mobileNavBtnActive, u.shadow_xs]
                  : styles.mobileNavBtnInactive,
              ]}
              icon={
                mobileMenuOpen ? (
                  <X {...stylex.props(u.w_5, u.h_5, u.shrink_0)} aria-hidden="true" />
                ) : (
                  <Menu {...stylex.props(u.w_5, u.h_5, u.shrink_0)} aria-hidden="true" />
                )
              }
            />

            <Link
              to="/kasir"
              onClick={closeMobileMenu}
              aria-label={kasirItem?.label ?? 'Kasir'}
              title={kasirItem?.label ?? 'Kasir'}
              aria-current={isKasirActive ? 'page' : undefined}
              {...stylex.props(
                u.flex,
                u.items_center,
                u.justify_center,
                u.h_11,
                u.w_11,
                u.rounded_xl,
                u.transition_colors,
                u.focus_visible_outline_2,
                u.focus_visible_outline_offset_2,
                u.focus_visible_outline_primary,
                isKasirActive && !mobileMenuOpen
                  ? [styles.mobileNavBtnActive, u.shadow_xs]
                  : styles.mobileNavBtnInactive,
              )}
              data-sx="[&>svg]:w-5 [&>svg]:h-5"
            >
              {kasirItem?.icon ?? <ShoppingCart {...stylex.props(u.w_5, u.h_5, u.shrink_0)} aria-hidden="true" />}
              <span {...stylex.props(u.sr_only)}>{kasirItem?.label ?? 'Kasir'}</span>
            </Link>
          </div>
        </div>
      </nav>
    </div>
  );
}

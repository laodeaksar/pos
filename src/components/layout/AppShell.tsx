import * as stylex from '@stylexjs/stylex';
import type { StyleXStyles } from '@stylexjs/stylex';
import { u } from '@/styles/utilities';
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
    <div {...stylex.props(u.min_h_100dvh, u.flex, u.flex_col, u.bg_base_200, u.text_base_content)}>
      {/* Top Bar Ringkas: Hanya Nama Toko dan Status Online/Offline */}
      <header {...stylex.props(u.sticky, u.top_0, u.z_30, u.border_b, u.border_base_300, u.bg_base_100_95, u.backdrop_blur_sm)}>
        <div {...stylex.props(u.mx_auto, u.flex, u.h_14, u.max_w_1440px, u.items_center, u.justify_between, u.gap_3, u.px_3, u.sm_pl_6, u.sm_pr_32)}>
          <Link
            to="/kasir"
            {...stylex.props(u.text_base, u.sm_text_lg, u.font_bold, u.tracking_tight, u.text_base_content, u.whitespace_nowrap, u.shrink_0, u.truncate, u.max_w_180px, u.sm_max_w_none, u.combo_text_base_sm_text_lg_max_w_180px_sm_max_w_none)}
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
          onClick={closeDesktopMenu}
          {...stylex.props(u.hidden, u.sm_block, u.fixed, u.inset_0, u.z_30, u.bg_base_content_15, u.backdrop_blur_1px, u.combo_hidden_sm_block)}
        />
      )}

      {/* Tombol Menu Melayang di Pojok Kanan Atas + Daftar Menu Vertikal (Tablet/Desktop) */}
      <div {...stylex.props(u.hidden, u.sm_flex, u.fixed, u.top_2, u.right_3, u.sm_right_6, u.z_40, u.flex_col, u.items_end, u.combo_hidden_sm_flex_right_3_sm_right_6)}>
        <button
          type="button"
          aria-expanded={desktopMenuOpen}
          aria-controls="desktop-floating-menu-list"
          aria-haspopup="menu"
          onClick={() => setDesktopMenuOpen((prev) => !prev)}
          {...stylex.props(u.inline_flex, u.items_center, u.justify_center, u.gap_2, u.h_10, u.rounded_2xl, u.border, u.px_3_5, u.text_sm, u.font_semibold, u.whitespace_nowrap, u.shadow_lg, u.backdrop_blur_md, u.transition_colors, u.focus_visible_outline_2, u.focus_visible_outline_offset_2, u.focus_visible_outline_primary, (desktopMenuOpen) && u.border_primary, (desktopMenuOpen) && u.bg_primary, (desktopMenuOpen) && u.text_primary_content, !(desktopMenuOpen) && u.border_base_300, !(desktopMenuOpen) && u.bg_base_100_95, !(desktopMenuOpen) && u.text_base_content, !(desktopMenuOpen) && u.hover_bg_base_200_90, (!(desktopMenuOpen)) && u.combo_bg_primary_bg_base_100_95_hover_bg_base_200_90)}
        >
          {desktopMenuOpen ? (
            <X {...stylex.props(u.w_4, u.h_4, u.shrink_0)} aria-hidden="true" />
          ) : (
            <Menu {...stylex.props(u.w_4, u.h_4, u.shrink_0)} aria-hidden="true" />
          )}
          <span>Menu</span>
        </button>

        {desktopMenuOpen && (
          <nav
            id="desktop-floating-menu-list"
            role="menu"
            aria-label="Navigasi utama"
            {...stylex.props(u.mt_2, u.w_80, u.max_h_calc_100dvh_5rem, u.overflow_y_auto, u.rounded_2xl, u.border, u.border_base_300, u.bg_base_100_95, u.backdrop_blur_md, u.shadow_xl, u.p_2_5, u.transition_all, u.duration_150)} data-sx="space-y-2.5"
          >
            {/* Daftar Menu Halaman */}
            <div {...stylex.props()} data-sx="space-y-1">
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
                        {...stylex.props(u.flex, u.items_center, u.gap_3, u.min_h_10, u.rounded_xl, u.px_3, u.text_sm, u.font_medium, u.whitespace_nowrap, u.transition_colors, (isActive) && u.bg_primary_10, (isActive) && u.text_primary, (isActive) && u.font_semibold, !(isActive) && u.text_base_content_85, !(isActive) && u.hover_bg_base_200, (!(isActive)) && u.combo_bg_primary_10_hover_bg_base_200)} data-sx="[&>svg]:w-4 [&>svg]:h-4"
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
      <main {...stylex.props(u.flex_1, u.mx_auto, u.w_full, u.max_w_1440px, u.px_3, u.py_4, u.sm_px_6, u.sm_py_5, u.pb_36, u.sm_pb_6, u.combo_px_3_sm_px_6_py_4_sm_py_5_pb_36_sm_pb_6)}>
        {children}
      </main>

      {/* Backdrop penutup saat daftar menu mobile terbuka */}
      {mobileMenuOpen && (
        <div
          aria-hidden="true"
          onClick={closeMobileMenu}
          {...stylex.props(u.sm_hidden, u.fixed, u.inset_0, u.z_30, u.bg_base_content_20, u.backdrop_blur_1px)}
        />
      )}

      {/* Mobile Floating Bottom Navigation (Tombol Kasir + Tombol Menu dengan Daftar Menu Melayang di Atasnya) */}
      <nav
        aria-label="Navigasi bawah"
        {...stylex.props(u.sm_hidden, u.fixed, u.inset_x_3, u.bottom_max_0_75rem_env_safe_area_inset_bottom, u.z_40, u.pointer_events_none, u.flex, u.flex_col, u.items_center, u.combo_sm_hidden_flex)}
      >
        <div {...stylex.props(u.relative, u.pointer_events_auto, u.flex, u.flex_col, u.items_center)}>
          {/* Daftar Menu Melayang di Atas Tombol Menu */}
          {mobileMenuOpen && (
            <div
              id="mobile-floating-menu-list"
              role="menu"
              aria-label="Daftar menu aplikasi"
              {...stylex.props(u.absolute, u.bottom_calc_100_0_625rem, u.w_min_calc_100vw_1_5rem_20rem, u.max_h_calc_100dvh_9rem, u.overflow_y_auto, u.rounded_2xl, u.border, u.border_base_300, u.bg_base_100_95, u.backdrop_blur_md, u.shadow_xl, u.p_2_5, u.transition_all, u.duration_150)} data-sx="space-y-2.5"
            >
              {/* Navigasi Halaman Lain */}
              <div {...stylex.props()} data-sx="space-y-1">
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
                          {...stylex.props(u.flex, u.items_center, u.gap_3, u.min_h_11, u.rounded_xl, u.px_3, u.text_sm, u.font_medium, u.whitespace_nowrap, u.transition_colors, (isActive) && u.bg_primary_10, (isActive) && u.text_primary, (isActive) && u.font_semibold, !(isActive) && u.text_base_content_85, !(isActive) && u.hover_bg_base_200, (!(isActive)) && u.combo_bg_primary_10_hover_bg_base_200)} data-sx="[&>svg]:w-4 [&>svg]:h-4"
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
            <button
              type="button"
              aria-label={mobileMenuOpen ? 'Tutup menu' : 'Menu'}
              title={mobileMenuOpen ? 'Tutup menu' : 'Menu'}
              aria-expanded={mobileMenuOpen}
              aria-controls="mobile-floating-menu-list"
              aria-haspopup="menu"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              {...stylex.props(u.flex, u.items_center, u.justify_center, u.h_11, u.w_11, u.rounded_xl, u.transition_colors, u.focus_visible_outline_2, u.focus_visible_outline_offset_2, u.focus_visible_outline_primary, (mobileMenuOpen || isSecondaryActive) && u.bg_primary, (mobileMenuOpen || isSecondaryActive) && u.text_primary_content, (mobileMenuOpen || isSecondaryActive) && u.shadow_xs, !(mobileMenuOpen || isSecondaryActive) && u.text_base_content_75, !(mobileMenuOpen || isSecondaryActive) && u.hover_bg_base_200_80, !(mobileMenuOpen || isSecondaryActive) && u.hover_text_base_content, (!(mobileMenuOpen || isSecondaryActive)) && u.combo_bg_primary_hover_bg_base_200_80_text_primary_content_text_base_content)}
            >
              {mobileMenuOpen ? (
                <X {...stylex.props(u.w_5, u.h_5, u.shrink_0)} aria-hidden="true" />
              ) : (
                <Menu {...stylex.props(u.w_5, u.h_5, u.shrink_0)} aria-hidden="true" />
              )}
              <span {...stylex.props(u.sr_only)}>Menu</span>
            </button>

            <Link
              to="/kasir"
              onClick={closeMobileMenu}
              aria-label={kasirItem?.label ?? 'Kasir'}
              title={kasirItem?.label ?? 'Kasir'}
              aria-current={isKasirActive ? 'page' : undefined}
              {...stylex.props(u.flex, u.items_center, u.justify_center, u.h_11, u.w_11, u.rounded_xl, u.transition_colors, u.focus_visible_outline_2, u.focus_visible_outline_offset_2, u.focus_visible_outline_primary, (isKasirActive && !mobileMenuOpen) && u.bg_primary, (isKasirActive && !mobileMenuOpen) && u.text_primary_content, (isKasirActive && !mobileMenuOpen) && u.shadow_xs, !(isKasirActive && !mobileMenuOpen) && u.text_base_content_75, !(isKasirActive && !mobileMenuOpen) && u.hover_bg_base_200_80, !(isKasirActive && !mobileMenuOpen) && u.hover_text_base_content, (!(isKasirActive && !mobileMenuOpen)) && u.combo_bg_primary_hover_bg_base_200_80_text_primary_content_text_base_content)} data-sx="[&>svg]:w-5 [&>svg]:h-5"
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

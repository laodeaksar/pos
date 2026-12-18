import * as stylex from '@stylexjs/stylex';
import type { StyleXStyles } from '@stylexjs/stylex';
import { u } from '@/styles/utilities';
import { Link, useRouter } from '@tanstack/react-router';
import { AlertTriangle, Compass, Package, RefreshCw, ShoppingCart } from 'lucide-react';
import { Button } from '@/components/ui';

export interface RootErrorProps {
  reset: () => void;
}

/**
 * Tampilan pemulihan kesalahan tingkat root yang ramah kasir.
 * Tidak menampilkan stack trace mentah atau detail internal, serta meyakinkan bahwa data lokal tetap aman.
 */
export function RootError({ reset }: RootErrorProps) {
  const router = useRouter();

  const handleRetry = () => {
    reset();
    void router.invalidate();
  };

  return (
    <main {...stylex.props(u.min_h_100dvh, u.bg_base_200, u.text_base_content, u.flex, u.items_center, u.justify_center, u.p_4)}>
      <section
        role="alert"
        aria-live="assertive"
        {...stylex.props(u.w_full, u.max_w_md, u.rounded_2xl, u.border, u.border_base_300, u.bg_base_100, u.p_6, u.sm_p_7, u.shadow_sm, u.text_center, u.combo_p_6_sm_p_7)} data-sx="space-y-5"
      >
        <div {...stylex.props(u.mx_auto, u.h_14, u.w_14, u.rounded_2xl, u.bg_error_10, u.text_error, u.flex, u.items_center, u.justify_center)}>
          <AlertTriangle {...stylex.props(u.w_7, u.h_7)} aria-hidden="true" />
        </div>

        <div {...stylex.props()} data-sx="space-y-2">
          <h1 {...stylex.props(u.text_xl, u.font_bold, u.text_base_content)}>Terjadi Kendala Sementara</h1>
          <p {...stylex.props(u.text_sm, u.text_base_content_75, u.leading_relaxed)}>
            Halaman mengalami gangguan tak terduga. Data produk, stok, dan transaksi offline Anda
            tetap tersimpan aman di perangkat ini.
          </p>
        </div>

        <div {...stylex.props(u.flex, u.flex_col, u.sm_flex_row, u.items_stretch, u.sm_items_center, u.justify_center, u.gap_2_5, u.pt_1, u.combo_flex_col_sm_flex_row_items_stretch_sm_items_center)}>
          <Button
            variant="primary"
            onClick={handleRetry}
            leftIcon={<RefreshCw {...stylex.props(u.w_4, u.h_4)} aria-hidden="true" />}
          >
            Coba Lagi
          </Button>
          <Link
            to="/kasir"
            onClick={() => reset()}
            {...stylex.props(u.btn, u.btn_outline, u.min_h_11, u.gap_2, u.whitespace_nowrap, u.combo_btn_btn_outline)}
          >
            <ShoppingCart {...stylex.props(u.w_4, u.h_4)} aria-hidden="true" />
            <span>Kembali ke Kasir</span>
          </Link>
        </div>
      </section>
    </main>
  );
}

/**
 * Halaman 404 tingkat root yang ramah Bahasa Indonesia dengan pintasan langsung ke Kasir dan Produk & Stok.
 */
export function RootNotFound() {
  return (
    <main {...stylex.props(u.min_h_100dvh, u.bg_base_200, u.text_base_content, u.flex, u.items_center, u.justify_center, u.p_4)}>
      <section {...stylex.props(u.w_full, u.max_w_md, u.rounded_2xl, u.border, u.border_base_300, u.bg_base_100, u.p_6, u.sm_p_7, u.shadow_sm, u.text_center, u.combo_p_6_sm_p_7)} data-sx="space-y-5">
        <div {...stylex.props(u.mx_auto, u.h_14, u.w_14, u.rounded_2xl, u.bg_primary_10, u.text_primary, u.flex, u.items_center, u.justify_center)}>
          <Compass {...stylex.props(u.w_7, u.h_7)} aria-hidden="true" />
        </div>

        <div {...stylex.props()} data-sx="space-y-2">
          <p {...stylex.props(u.text_xs, u.font_mono, u.font_semibold, u.uppercase, u.tracking_widest, u.text_primary)}>
            Error 404
          </p>
          <h1 {...stylex.props(u.text_xl, u.font_bold, u.text_base_content)}>Halaman Tidak Ditemukan</h1>
          <p {...stylex.props(u.text_sm, u.text_base_content_75, u.leading_relaxed)}>
            Alamat halaman yang Anda buka tidak tersedia di POS Kasir Offline. Silakan kembali ke
            layar kasir atau daftar produk.
          </p>
        </div>

        <div {...stylex.props(u.flex, u.flex_col, u.sm_flex_row, u.items_stretch, u.sm_items_center, u.justify_center, u.gap_2_5, u.pt_1, u.combo_flex_col_sm_flex_row_items_stretch_sm_items_center)}>
          <Link to="/kasir" {...stylex.props(u.btn, u.btn_primary, u.min_h_11, u.gap_2, u.whitespace_nowrap)}>
            <ShoppingCart {...stylex.props(u.w_4, u.h_4)} aria-hidden="true" />
            <span>Kembali ke Kasir</span>
          </Link>
          <Link to="/produk" {...stylex.props(u.btn, u.btn_outline, u.min_h_11, u.gap_2, u.whitespace_nowrap, u.combo_btn_btn_outline)}>
            <Package {...stylex.props(u.w_4, u.h_4)} aria-hidden="true" />
            <span>Produk &amp; Stok</span>
          </Link>
        </div>
      </section>
    </main>
  );
}

import * as stylex from '@stylexjs/stylex';
import type { ReactNode } from 'react';
import { CreditCard, PauseCircle, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui';
import { u } from '@/styles/utilities';
import { CASHIER_SHORTCUT_LEGEND } from './keyboard-shortcuts';

export interface CashierCartSidebarProps {
  totalItemUnits: number;
  hasCartEntries: boolean;
  finalGrandTotal: number;
  checkoutBlockedBySession: boolean;
  onResetCart: () => void;
  onOpenHeldCarts: () => void;
  onOpenPayment: () => void;
  children: ReactNode;
}

export function CashierCartSidebar({
  totalItemUnits,
  hasCartEntries,
  finalGrandTotal,
  checkoutBlockedBySession,
  onResetCart,
  onOpenHeldCarts,
  onOpenPayment,
  children,
}: CashierCartSidebarProps) {
  return (
    <aside
      {...stylex.props(
        u.hidden,
        u.lg_flex,
        u.flex_col,
        u.rounded_box,
        u.border,
        u.border_base_300,
        u.bg_base_100,
        u.shadow_xs,
        u.sticky,
        u.top_4_5rem,
        u.max_h_calc_100dvh_5_75rem,
        u.overflow_hidden,
        u.combo_hidden_lg_flex,
      )}
    >
      <div
        {...stylex.props(
          u.flex,
          u.items_center,
          u.justify_between,
          u.gap_2,
          u.border_b,
          u.border_base_300,
          u.px_4,
          u.py_3_5,
          u.shrink_0,
        )}
      >
        <div>
          <h2 {...stylex.props(u.text_base, u.font_bold, u.text_base_content)}>
            Keranjang Belanja
          </h2>
          <p {...stylex.props(u.text_xs, u.text_base_content_65)}>
            {totalItemUnits > 0 ? `${totalItemUnits} barang dipilih` : 'Belum ada barang'}
          </p>
        </div>
        {hasCartEntries && (
          <div {...stylex.props(u.flex, u.items_center, u.gap_1, u.shrink_0)}>
            <Button
              size="xs"
              variant="ghost"
              title="Keranjang tertunda (F4)"
              leftIcon={<PauseCircle {...stylex.props(u.w_3_5, u.h_3_5)} aria-hidden="true" />}
              onClick={onOpenHeldCarts}
            >
              Tahan
            </Button>
            <Button
              size="xs"
              variant="ghost"
              className={[u.text_base_content_60, u.hover_text_error, u.hover_bg_error_10]}
              leftIcon={<Trash2 {...stylex.props(u.w_3_5, u.h_3_5)} aria-hidden="true" />}
              onClick={onResetCart}
            >
              Batal
            </Button>
          </div>
        )}
      </div>

      <div {...stylex.props(u.flex_1, u.min_h_0, u.px_4, u.py_3, u.overflow_y_auto)}>
        {children}
      </div>

      <div {...stylex.props(u.shrink_0, u.border_t, u.border_base_300, u.bg_base_100, u.p_4)}>
        <Button
          variant="primary"
          size="lg"
          fullWidth
          disabled={!hasCartEntries || checkoutBlockedBySession}
          title="Buka pembayaran (F8)"
          leftIcon={<CreditCard {...stylex.props(u.w_5, u.h_5)} aria-hidden="true" />}
          onClick={onOpenPayment}
        >
          {checkoutBlockedBySession
            ? 'Sesi Offline Berakhir'
            : `Bayar ${hasCartEntries ? `· ${finalGrandTotal.toLocaleString('id-ID')}` : ''}`}
        </Button>
        <p {...stylex.props(u.mt_2, u.text_xs, u.text_center, u.text_base_content_60)}>
          Pintasan: {CASHIER_SHORTCUT_LEGEND.map((item) => `${item.key} ${item.label}`).join(' · ')}
        </p>
      </div>
    </aside>
  );
}

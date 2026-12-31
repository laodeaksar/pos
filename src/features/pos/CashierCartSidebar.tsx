import * as stylex from '@stylexjs/stylex';
import type { ReactNode } from 'react';
import { CreditCard, PauseCircle, Trash2 } from 'lucide-react';
import { Button, Keycap } from '@/components/ui';
import { formatRupiah } from '@/lib/format';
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
        u.border_default,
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
          u.flex_between,
          u.gap_2,
          u.border_b_default,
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
          <div {...stylex.props(u.flex_center_y, u.gap_1, u.shrink_0)}>
            <Button
              size="xs"
              variant="ghost"
              title="Keranjang tertunda (F4)"
              leftIcon={<PauseCircle {...stylex.props(u.size_3_5)} aria-hidden="true" />}
              onClick={onOpenHeldCarts}
            >
              Tahan
            </Button>
            <Button
              size="xs"
              variant="ghost"
              className={[u.text_base_content_60, u.hover_text_error, u.hover_bg_error_10]}
              leftIcon={<Trash2 {...stylex.props(u.size_3_5)} aria-hidden="true" />}
              onClick={onResetCart}
            >
              Kosongkan
            </Button>
          </div>
        )}
      </div>

      <div {...stylex.props(u.flex_1, u.min_h_0, u.px_4, u.py_3, u.overflow_y_auto)}>
        {children}
      </div>

      <div {...stylex.props(u.shrink_0, u.border_t_default, u.bg_base_100, u.p_4)}>
        <Button
          variant="primary"
          size="lg"
          fullWidth
          disabled={!hasCartEntries || checkoutBlockedBySession}
          title="Buka pembayaran (F8)"
          leftIcon={<CreditCard {...stylex.props(u.size_5)} aria-hidden="true" />}
          onClick={onOpenPayment}
        >
          {checkoutBlockedBySession
            ? 'Sesi Offline Berakhir'
            : hasCartEntries
              ? `Bayar · ${formatRupiah(finalGrandTotal)}`
              : 'Bayar'}
        </Button>
        <p
          {...stylex.props(
            u.mt_2,
            u.flex,
            u.flex_wrap,
            u.justify_center,
            u.gap_2,
            u.text_xs,
            u.text_base_content_60,
          )}
        >
          {CASHIER_SHORTCUT_LEGEND.map((item) => (
            <span key={item.key} {...stylex.props(u.inline_flex_center_y, u.gap_1)}>
              <Keycap>{item.key}</Keycap> {item.label}
            </span>
          ))}
        </p>
      </div>
    </aside>
  );
}

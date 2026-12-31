import * as stylex from '@stylexjs/stylex';
import type { ReactNode } from 'react';
import { CreditCard, PauseCircle, ShoppingBag } from 'lucide-react';
import { Button, Modal, MoneyText } from '@/components/ui';
import { cashierMobileCartStyles as styles } from '@/styles/controls/menu';
import { u } from '@/styles/utilities';

export interface CashierMobileCartProps {
  open: boolean;
  onOpen: () => void;
  onClose: () => void;
  totalItemUnits: number;
  hasCartEntries: boolean;
  finalGrandTotal: number;
  checkoutBlockedBySession: boolean;
  onResetCart: () => void;
  onOpenHeldCarts: () => void;
  onOpenPayment: () => void;
  children: ReactNode;
}

export function CashierMobileCart({
  open,
  onOpen,
  onClose,
  totalItemUnits,
  hasCartEntries,
  finalGrandTotal,
  checkoutBlockedBySession,
  onResetCart,
  onOpenHeldCarts,
  onOpenPayment,
  children,
}: CashierMobileCartProps) {
  return (
    <>
      {/* Mobile Floating Cart Summary Bar + Tombol Bayar Langsung */}
      {hasCartEntries && (
        <div
          {...stylex.props(
            u.lg_hidden,
            u.fixed,
            u.inset_x_3,
            u.bottom_calc_max_0_75rem_env_safe_area_inset_bottom_4_375rem,
            u.sm_bottom_4,
            u.z_20,
            u.pointer_events_none,
            u.flex,
            u.justify_center,
            u.combo_lg_hidden_flex_bottom_calc_max_0_75rem_env_safe_area_inset_bottom_4_37,
          )}
        >
          <div {...stylex.props(u.pointer_events_auto, u.flex_center_y, u.gap_2, u.w_full, u.max_w_md)}>
            <Button
              variant="neutral"
              size="lg"
              onClick={onOpen}
              aria-label={`Buka keranjang: ${totalItemUnits} barang, total Rp${finalGrandTotal.toLocaleString('id-ID')}`}
              leftIcon={
                <span
                  {...stylex.props(
                    u.flex_center_y,
                    u.gap_2,
                    u.text_sm,
                    u.font_semibold,
                    u.whitespace_nowrap,
                  )}
                >
                  <ShoppingBag {...stylex.props(u.size_4, u.shrink_0)} aria-hidden="true" />
                  <span>{totalItemUnits} item</span>
                </span>
              }
              className={[
                u.flex_1,
                u.min_w_0,
                u.justify_between,
                u.gap_2,
                u.px_3_5,
                u.py_3,
                u.shadow_lg,
                u.active_scale_0_99,
                u.transition_transform,
                styles.mobileCartBarBtn,
              ]}
            >
              <span {...stylex.props(u.flex_center_y, u.whitespace_nowrap)}>
                <MoneyText
                  variant="large"
                  amount={finalGrandTotal}
                  className={[u.text_sm, u.sm_text_base, u.font_bold]}
                />
              </span>
            </Button>
            <Button
              variant="primary"
              size="lg"
              disabled={checkoutBlockedBySession}
              onClick={onOpenPayment}
              leftIcon={<CreditCard {...stylex.props(u.size_4, u.shrink_0)} aria-hidden="true" />}
              className={[
                u.shrink_0,
                u.px_4,
                u.py_3,
                u.shadow_lg,
                u.active_scale_0_99,
                u.transition_transform,
                styles.mobileCartBarBtn,
              ]}
            >
              {checkoutBlockedBySession ? 'Sesi Habis' : 'Bayar'}
            </Button>
          </div>
        </div>
      )}

      {/* Mobile Cart Modal */}
      <Modal
        open={open}
        onClose={onClose}
        title={`Keranjang (${totalItemUnits} barang)`}
        description="Periksa item belanja sebelum melanjutkan ke pembayaran."
        size="md"
        footer={
          <>
            <Button
              variant="ghost"
              className={[u.text_error]}
              disabled={!hasCartEntries}
              onClick={onResetCart}
            >
              Kosongkan
            </Button>
            <Button
              variant="outline"
              disabled={!hasCartEntries}
              leftIcon={<PauseCircle {...stylex.props(u.size_4)} aria-hidden="true" />}
              onClick={() => {
                onClose();
                onOpenHeldCarts();
              }}
            >
              Tahan
            </Button>
            <Button
              variant="primary"
              disabled={!hasCartEntries || checkoutBlockedBySession}
              leftIcon={<CreditCard {...stylex.props(u.size_4)} aria-hidden="true" />}
              onClick={onOpenPayment}
            >
              {checkoutBlockedBySession ? 'Sesi Habis' : 'Bayar'}
            </Button>
          </>
        }
      >
        {children}
      </Modal>
    </>
  );
}

import * as stylex from '@stylexjs/stylex';
import { u } from '@/styles/utilities';
import type { StoreSettingsRecord } from '@/lib/db/schema';
import type { CompletedTransactionDetail } from '@/lib/db/transactions.repo';
import {
  formatPaymentMethodLabel,
  formatReceiptDateTimeId,
  formatRupiah,
} from '@/lib/format';
import { computeReceiptRefundSummary } from './receipt.logic';

export interface ReceiptPreviewProps {
  detail: CompletedTransactionDetail;
  settings?: StoreSettingsRecord;
  cashierName?: string;
}

export function ReceiptPreview({
  detail,
  settings,
  cashierName = 'Kasir Utama',
}: ReceiptPreviewProps) {
  const { transaction, items } = detail;
  const refundSummary = computeReceiptRefundSummary(detail);
  const storeName = settings?.store_name ?? 'Toko Sembako Berkah';
  const storeAddress = settings?.store_address ?? '';
  const storePhone = settings?.store_phone ?? '';
  const receiptFooter =
    settings?.receipt_footer ?? 'Terima kasih sudah berbelanja di toko kami.';

  return (
    <div {...stylex.props(u.flex, u.justify_center, u.py_1)}>
      <article
        id="thermal-receipt-print-area"
        aria-label="Pratinjau struk 58 mm"
        {...stylex.props(u.receipt_paper, u.rounded_lg, u.border, u.border_neutral_300, u.shadow_sm, u.px_3_5, u.py_4, u.text_11px, u.leading_relaxed)}
      >
        {/* Header Toko */}
        <div {...stylex.props(u.text_center, u.border_b_dashed, u.border_neutral_400, u.pb_2_5)}>
          <h4 {...stylex.props(u.text_sm, u.font_bold, u.tracking_tight, u.uppercase)}>{storeName}</h4>
          {storeAddress && <p {...stylex.props(u.mt_0_5, u.text_10px, u.leading_snug)}>{storeAddress}</p>}
          {storePhone && <p {...stylex.props(u.text_10px)}>Telp: {storePhone}</p>}
        </div>

        {/* Info Transaksi */}
        <div {...stylex.props(u.py_2, u.border_b_dashed, u.border_neutral_400, u.text_10px)} data-sx="space-y-0.5">
          <div {...stylex.props(u.flex, u.justify_between, u.gap_2)}>
            <span>No. Struk</span>
            <span {...stylex.props(u.font_semibold, u.text_right, u.break_all)}>{transaction.receipt_number}</span>
          </div>
          <div {...stylex.props(u.flex, u.justify_between, u.gap_2)}>
            <span>Waktu</span>
            <span {...stylex.props(u.text_right)}>{formatReceiptDateTimeId(transaction.created_at)}</span>
          </div>
          <div {...stylex.props(u.flex, u.justify_between, u.gap_2)}>
            <span>Kasir</span>
            <span {...stylex.props(u.text_right)}>{cashierName}</span>
          </div>
          <div {...stylex.props(u.flex, u.justify_between, u.gap_2)}>
            <span>Bayar</span>
            <span {...stylex.props(u.text_right)}>{formatPaymentMethodLabel(transaction.payment_method)}</span>
          </div>
          {transaction.payment_reference && (
            <div {...stylex.props(u.flex, u.justify_between, u.gap_2)}>
              <span>Ref</span>
              <span {...stylex.props(u.text_right, u.break_all)}>{transaction.payment_reference}</span>
            </div>
          )}
          {refundSummary.refundStatusLabel && (
            <div {...stylex.props(u.flex, u.justify_between, u.gap_2)}>
              <span>Status</span>
              <span {...stylex.props(u.font_bold, u.text_right)}>{refundSummary.refundStatusLabel}</span>
            </div>
          )}
        </div>

        {/* Daftar Item */}
        <div {...stylex.props(u.py_2, u.border_b_dashed, u.border_neutral_400)} data-sx="space-y-2">
          {items.map((item) => {
            const itemRefund = refundSummary.itemRefundsById[item.id];
            return (
              <div key={item.id} data-sx="space-y-0.5">
                <p {...stylex.props(u.font_semibold, u.leading_tight)}>{item.product_name_snapshot}</p>
                <div {...stylex.props(u.flex, u.justify_between, u.gap_2, u.text_10px)}>
                  <span {...stylex.props(u.tabular_nums)}>
                    {item.quantity} × {formatRupiah(item.unit_price_snapshot)}
                  </span>
                  <span {...stylex.props(u.font_semibold, u.tabular_nums)}>
                    {formatRupiah(item.line_total)}
                  </span>
                </div>
                {item.discount_amount > 0 && (
                  <div {...stylex.props(u.flex, u.justify_between, u.gap_2, u.text_10px, u.text_neutral_600)}>
                    <span>Diskon item</span>
                    <span {...stylex.props(u.tabular_nums)}>-{formatRupiah(item.discount_amount)}</span>
                  </div>
                )}
                {itemRefund && itemRefund.refundedQty > 0 && (
                  <div {...stylex.props(u.flex, u.justify_between, u.gap_2, u.text_10px, u.text_neutral_600)}>
                    <span {...stylex.props(u.tabular_nums)}>
                      Refund {itemRefund.refundedQty} item
                    </span>
                    <span {...stylex.props(u.font_semibold, u.tabular_nums)}>
                      -{formatRupiah(itemRefund.refundedAmount)}
                    </span>
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* Ringkasan Total */}
        <div {...stylex.props(u.py_2, u.border_b_dashed, u.border_neutral_400, u.text_11px)} data-sx="space-y-1">
          <div {...stylex.props(u.flex, u.justify_between, u.gap_2)}>
            <span>Subtotal</span>
            <span {...stylex.props(u.tabular_nums)}>{formatRupiah(transaction.subtotal)}</span>
          </div>

          {transaction.discount_total > 0 && (
            <div {...stylex.props(u.flex, u.justify_between, u.gap_2)}>
              <span>Total Diskon</span>
              <span {...stylex.props(u.tabular_nums)}>-{formatRupiah(transaction.discount_total)}</span>
            </div>
          )}

          {transaction.tax_total > 0 && (
            <div {...stylex.props(u.flex, u.justify_between, u.gap_2)}>
              <span>Pajak</span>
              <span {...stylex.props(u.tabular_nums)}>{formatRupiah(transaction.tax_total)}</span>
            </div>
          )}

          <div
            {...stylex.props(
              u.flex,
              u.justify_between,
              u.gap_2,
              u.pt_1,
              u.border_t,
              u.border_neutral_300,
              refundSummary.hasRefund ? u.font_semibold : [u.text_xs, u.font_bold],
            )}
          >
            <span>{refundSummary.hasRefund ? 'Total Awal' : 'TOTAL'}</span>
            <span {...stylex.props(u.tabular_nums)}>{formatRupiah(transaction.grand_total)}</span>
          </div>

          <div {...stylex.props(u.flex, u.justify_between, u.gap_2, u.pt_1)}>
            <span>Diterima</span>
            <span {...stylex.props(u.tabular_nums)}>{formatRupiah(transaction.amount_received)}</span>
          </div>

          <div {...stylex.props(u.flex, u.justify_between, u.gap_2, u.font_semibold)}>
            <span>Kembalian</span>
            <span {...stylex.props(u.tabular_nums)}>{formatRupiah(transaction.change_amount)}</span>
          </div>

          {refundSummary.hasRefund && (
            <>
              <div
                {...stylex.props(
                  u.flex,
                  u.justify_between,
                  u.gap_2,
                  u.mt_1_5,
                  u.pt_1_5,
                  u.border_t,
                  u.border_neutral_300,
                )}
              >
                <span>
                  Refund
                  {refundSummary.refundedUnitsTotal > 0
                    ? ` (${refundSummary.refundedUnitsTotal} item)`
                    : ''}
                </span>
                <span {...stylex.props(u.font_semibold, u.tabular_nums)}>
                  -{formatRupiah(refundSummary.refundTotal)}
                </span>
              </div>

              <div
                {...stylex.props(
                  u.flex,
                  u.justify_between,
                  u.gap_2,
                  u.text_xs,
                  u.font_bold,
                  u.pt_1,
                  u.border_t,
                  u.border_neutral_300,
                )}
              >
                <span>TOTAL BERSIH</span>
                <span {...stylex.props(u.tabular_nums)}>
                  {formatRupiah(refundSummary.netTotal)}
                </span>
              </div>
            </>
          )}
        </div>

        {/* Footer */}
        <div {...stylex.props(u.pt_2_5, u.text_center, u.text_10px)} data-sx="space-y-1">
          <p {...stylex.props(u.leading_snug)}>{receiptFooter}</p>
          <p {...stylex.props(u.text_9px, u.text_neutral_500)}>
            Status: {transaction.sync_status === 'synced' ? 'Tersinkron' : 'Tersimpan Lokal'}
          </p>
        </div>
      </article>
    </div>
  );
}

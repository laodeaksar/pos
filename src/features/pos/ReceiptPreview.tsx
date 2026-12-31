import * as stylex from '@stylexjs/stylex';
import { u } from '@/styles/utilities';
import type { StoreSettingsRecord } from '@/lib/db/schema';
import type { CompletedTransactionDetail } from '@/lib/db/transactions.repo';
import {
  formatPaymentMethodLabel,
  formatReceiptDateTimeId,
  formatRupiah,
} from '@/lib/format';
import { resolveTransactionItemPackDisplay } from '@/lib/pack';
import { formatPhoneDisplay } from '@/lib/phone';
import { computeReceiptRefundSummary, effectiveReceiptWidthMm } from './receipt.logic';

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
  const storePhone = formatPhoneDisplay(settings?.store_phone);
  const receiptFooter =
    settings?.receipt_footer ?? 'Terima kasih sudah berbelanja di toko kami.';
  const widthMm = effectiveReceiptWidthMm(settings);
  const pointsDiscountAmount = transaction.points_discount_amount ?? 0;
  const nonPointsDiscount = Math.max(0, transaction.discount_total - pointsDiscountAmount);
  const refundPointsEarnedReversed = (detail.refunds ?? []).reduce(
    (sum, refund) => sum + (refund.points_earned_reversed ?? 0),
    0,
  );
  const refundPointsRedeemedReturned = (detail.refunds ?? []).reduce(
    (sum, refund) => sum + (refund.points_redeemed_returned ?? 0),
    0,
  );
  const lastPointEntry = detail.pointEntries?.at(-1);

  return (
    <div {...stylex.props(u.flex, u.justify_center, u.py_1)}>
      <article
        id="thermal-receipt-print-area"
        aria-label={`Pratinjau struk ${widthMm} mm`}
        data-receipt-width={widthMm}
        style={{ width: `${widthMm}mm` }}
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
            <span {...stylex.props(u.text_right)}>
              {transaction.is_split_payment && (detail.payments?.length ?? 0) > 0
                ? 'Campuran'
                : formatPaymentMethodLabel(transaction.payment_method)}
            </span>
          </div>
          {transaction.member_name_snapshot && (
            <div {...stylex.props(u.flex, u.justify_between, u.gap_2)}>
              <span>Member</span>
              <span {...stylex.props(u.text_right)}>{transaction.member_name_snapshot}</span>
            </div>
          )}
          {transaction.credit_customer_name_snapshot && (
            <div {...stylex.props(u.flex, u.justify_between, u.gap_2)}>
              <span>Pelanggan Utang</span>
              <span {...stylex.props(u.text_right)}>
                {transaction.credit_customer_name_snapshot}
              </span>
            </div>
          )}
          {transaction.payment_reference && (
            <div {...stylex.props(u.flex, u.justify_between, u.gap_2)}>
              <span>Ref</span>
              <span {...stylex.props(u.text_right, u.break_all)}>{transaction.payment_reference}</span>
            </div>
          )}
          {transaction.order_note && (
            <div {...stylex.props(u.flex, u.justify_between, u.gap_2)}>
              <span>Catatan</span>
              <span {...stylex.props(u.text_right)}>{transaction.order_note}</span>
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
            const packDisplay = resolveTransactionItemPackDisplay(item);
            return (
              <div key={item.id} data-sx="space-y-0.5">
                <p {...stylex.props(u.font_semibold, u.leading_tight)}>{item.product_name_snapshot}</p>
                <div {...stylex.props(u.flex, u.justify_between, u.gap_2, u.text_10px)}>
                  <span {...stylex.props(u.tabular_nums)}>
                    {packDisplay.qtySummary} × {formatRupiah(packDisplay.displayPrice)}
                    {item.price_type === 'wholesale' ? ' (Grosir)' : ''}
                  </span>
                  <span {...stylex.props(u.font_semibold, u.tabular_nums)}>
                    {formatRupiah(item.line_total)}
                  </span>
                </div>
                {item.discount_amount > 0 && (
                  <div {...stylex.props(u.flex, u.justify_between, u.gap_2, u.text_10px, u.text_neutral_600)}>
                    <span>{item.bundle_id ? 'Diskon paket' : 'Diskon item'}</span>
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

          {nonPointsDiscount > 0 && (
            <div {...stylex.props(u.flex, u.justify_between, u.gap_2)}>
              <span>Total Diskon</span>
              <span {...stylex.props(u.tabular_nums)}>-{formatRupiah(nonPointsDiscount)}</span>
            </div>
          )}

          {pointsDiscountAmount > 0 && (
            <div {...stylex.props(u.flex, u.justify_between, u.gap_2)}>
              <span>
                Potongan Poin ({(transaction.points_redeemed ?? 0).toLocaleString('id-ID')} poin)
              </span>
              <span {...stylex.props(u.tabular_nums)}>-{formatRupiah(pointsDiscountAmount)}</span>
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

          {(transaction.rounding_amount ?? 0) !== 0 && (
            <>
              <div {...stylex.props(u.flex, u.justify_between, u.gap_2, u.text_10px)}>
                <span>Pembulatan Tunai</span>
                <span {...stylex.props(u.tabular_nums)}>
                  {transaction.rounding_amount! > 0 ? '+' : '-'}
                  {formatRupiah(Math.abs(transaction.rounding_amount!))}
                </span>
              </div>
              <div {...stylex.props(u.flex, u.justify_between, u.gap_2, u.font_semibold)}>
                <span>Total Bayar</span>
                <span {...stylex.props(u.tabular_nums)}>
                  {formatRupiah(transaction.grand_total + transaction.rounding_amount!)}
                </span>
              </div>
            </>
          )}

          {transaction.is_split_payment && (detail.payments?.length ?? 0) > 0 && (
            <div {...stylex.props(u.pt_1, u.text_10px)} data-sx="space-y-0.5">
              {detail.payments!.map((leg) => (
                <div key={leg.id} {...stylex.props(u.flex, u.justify_between, u.gap_2)}>
                  <span>{formatPaymentMethodLabel(leg.payment_method)}</span>
                  <span {...stylex.props(u.tabular_nums)}>{formatRupiah(leg.amount_applied)}</span>
                </div>
              ))}
            </div>
          )}

          <div {...stylex.props(u.flex, u.justify_between, u.gap_2, u.pt_1)}>
            <span>Diterima</span>
            <span {...stylex.props(u.tabular_nums)}>{formatRupiah(transaction.amount_received)}</span>
          </div>

          {(transaction.credit_amount ?? 0) > 0 ? (
            <div {...stylex.props(u.flex, u.justify_between, u.gap_2, u.font_bold)}>
              <span>Sisa Utang</span>
              <span {...stylex.props(u.tabular_nums)}>
                {formatRupiah(transaction.credit_amount ?? 0)}
              </span>
            </div>
          ) : (
            <div {...stylex.props(u.flex, u.justify_between, u.gap_2, u.font_semibold)}>
              <span>Kembalian</span>
              <span {...stylex.props(u.tabular_nums)}>{formatRupiah(transaction.change_amount)}</span>
            </div>
          )}

          {transaction.member_id && (
            <div {...stylex.props(u.flex, u.justify_between, u.gap_2, u.text_10px)}>
              <span>Poin Didapat</span>
              <span {...stylex.props(u.tabular_nums)}>
                +{(transaction.points_earned ?? 0).toLocaleString('id-ID')} poin
                {lastPointEntry
                  ? ` · Saldo ${lastPointEntry.balance_after.toLocaleString('id-ID')}`
                  : ''}
              </span>
            </div>
          )}

          {refundSummary.hasRefund && (
            <>
              {refundPointsEarnedReversed > 0 && (
                <div {...stylex.props(u.flex, u.justify_between, u.gap_2, u.text_10px)}>
                  <span>Poin Refund Dikurangi</span>
                  <span {...stylex.props(u.tabular_nums)}>
                    -{refundPointsEarnedReversed.toLocaleString('id-ID')} poin
                  </span>
                </div>
              )}
              {refundPointsRedeemedReturned > 0 && (
                <div {...stylex.props(u.flex, u.justify_between, u.gap_2, u.text_10px)}>
                  <span>Poin Tukar Dikembalikan</span>
                  <span {...stylex.props(u.tabular_nums)}>
                    +{refundPointsRedeemedReturned.toLocaleString('id-ID')} poin
                  </span>
                </div>
              )}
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
              {refundSummary.refundByMethod.length > 0 && (
                <div {...stylex.props(u.text_10px)} data-sx="space-y-0.5">
                  {refundSummary.refundByMethod.map((alloc) => (
                    <div key={alloc.paymentMethod} {...stylex.props(u.flex, u.justify_between, u.gap_2)}>
                      <span>{formatPaymentMethodLabel(alloc.paymentMethod)}</span>
                      <span {...stylex.props(u.tabular_nums)}>-{formatRupiah(alloc.amount)}</span>
                    </div>
                  ))}
                </div>
              )}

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

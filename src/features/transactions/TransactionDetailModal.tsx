import * as stylex from '@stylexjs/stylex';
import { u } from '@/styles/utilities';
import { Printer } from 'lucide-react';
import {
  Badge,
  Button,
  DetailSection,
  DetailSummaryGrid,
  DetailSummaryItem,
  Modal,
  MoneyText,
} from '@/components/ui';
import type {
  RefundRecord,
  TransactionItemRecord,
  TransactionPaymentRecord,
  TransactionRecord,
} from '@/lib/db/schema';
import {
  aggregateSplitRefundsByMethod,
  allocateSplitRefundByMethod,
} from '@/features/pos/split-payment.logic';
import {
  formatDateTimeId,
  formatNumberId,
  formatPaymentMethodLabel,
  formatSyncStatusLabel,
  formatTransactionStatusLabel,
} from '@/lib/format';
import { resolveTransactionItemPackDisplay } from '@/lib/pack';
import { normalizeBaseUnit } from '@/lib/unit';

export interface TransactionDetailModalProps {
  open: boolean;
  onClose: () => void;
  transaction: TransactionRecord | null;
  items: TransactionItemRecord[];
  refunds: RefundRecord[];
  payments?: TransactionPaymentRecord[];
  canRefund?: boolean;
  onOpenReceipt: (transactionId: string) => void;
  onOpenRefund: (transaction: TransactionRecord) => void;
}

function getStatusBadgeVariant(status: TransactionRecord['status']) {
  if (status === 'completed') return 'success' as const;
  if (status === 'partially_refunded') return 'warning' as const;
  return 'error' as const;
}

function getSyncBadgeVariant(status: TransactionRecord['sync_status']) {
  if (status === 'synced') return 'success' as const;
  if (status === 'failed') return 'error' as const;
  return 'warning' as const;
}

export function TransactionDetailModal({
  open,
  onClose,
  transaction,
  items,
  refunds,
  payments = [],
  canRefund = true,
  onOpenReceipt,
  onOpenRefund,
}: TransactionDetailModalProps) {
  if (!transaction) return null;

  const isSplit = Boolean(transaction.is_split_payment && payments.length > 0);
  const refundTotal = refunds.reduce((sum, r) => sum + Math.max(0, Math.trunc(r.refund_total)), 0);
  const netTotal = Math.max(0, transaction.grand_total - refundTotal);
  const totalRefundByMethod = isSplit
    ? aggregateSplitRefundsByMethod(
        payments,
        refunds.map((r) => r.refund_total),
      )
    : [];

  const refundedQtyByItemId = new Map<string, number>();
  for (const r of refunds) {
    for (const ri of r.items ?? []) {
      refundedQtyByItemId.set(
        ri.transaction_item_id,
        (refundedQtyByItemId.get(ri.transaction_item_id) ?? 0) + ri.quantity,
      );
    }
  }
  const unitByItemId = new Map(
    items.map((item) => [item.id, normalizeBaseUnit(item.base_unit_snapshot)]),
  );

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`Detail Transaksi ${transaction.receipt_number}`}
      description={formatDateTimeId(transaction.created_at)}
      size="lg"
      footer={
        <>
          {canRefund && transaction.status !== 'refunded' && (
            <Button variant="error" onClick={() => onOpenRefund(transaction)}>
              Refund
            </Button>
          )}
          <Button variant="ghost" onClick={onClose}>
            Tutup
          </Button>
          <Button
            variant="primary"
            leftIcon={<Printer {...stylex.props(u.size_4)} aria-hidden="true" />}
            onClick={() => onOpenReceipt(transaction.id)}
          >
            Struk
          </Button>
        </>
      }
    >
      <div data-sx="space-y-4">
        {/* Pita Ringkasan Atas */}
        <DetailSummaryGrid columns={3}>
          <DetailSummaryItem
            label={refundTotal > 0 ? 'Total Bersih' : 'Total Transaksi'}
            value={<MoneyText amount={netTotal} />}
            tone={refundTotal > 0 ? 'warning' : 'default'}
            badge={
              <Badge variant={getStatusBadgeVariant(transaction.status)} size="xs">
                {formatTransactionStatusLabel(transaction.status)}
              </Badge>
            }
            sublabel={
              refundTotal > 0 ? (
                <>
                  Awal <MoneyText amount={transaction.grand_total} />
                </>
              ) : (
                `${formatNumberId(items.length)} jenis barang`
              )
            }
          />
          <DetailSummaryItem
            label="Pembayaran"
            numeric={false}
            value={isSplit ? 'Campuran' : formatPaymentMethodLabel(transaction.payment_method)}
            sublabel={
              transaction.payment_reference ? (
                <span {...stylex.props(u.font_money)}>Ref: {transaction.payment_reference}</span>
              ) : (
                <>
                  Diterima <MoneyText amount={transaction.amount_received} />
                </>
              )
            }
          />
          <DetailSummaryItem
            label="Sinkronisasi"
            numeric={false}
            fullSpanOnMobile
            value={
              <Badge variant={getSyncBadgeVariant(transaction.sync_status)} size="sm">
                {formatSyncStatusLabel(transaction.sync_status)}
              </Badge>
            }
            sublabel={
              transaction.member_name_snapshot
                ? `Member: ${transaction.member_name_snapshot}`
                : transaction.credit_customer_name_snapshot
                  ? `Utang: ${transaction.credit_customer_name_snapshot}`
                  : 'Tersimpan lokal di perangkat'
            }
          />
        </DetailSummaryGrid>

        {/* Daftar Item Transaksi (Snapshot saat dijual) */}
        <DetailSection title="Daftar Barang" count={items.length} countUnit="jenis">
          {items.map((item) => {
            const refundedQty = refundedQtyByItemId.get(item.id) ?? 0;
            const packDisplay = resolveTransactionItemPackDisplay(item);
            const baseUnit = normalizeBaseUnit(item.base_unit_snapshot);
            return (
              <div
                key={item.id}
                {...stylex.props(
                  u.flex,
                  u.items_start,
                  u.justify_between,
                  u.gap_3,
                  u.px_3_5,
                  u.py_2_5,
                  u.text_sm,
                )}
              >
                <div {...stylex.props(u.min_w_0)}>
                  <div {...stylex.props(u.flex_center_y, u.flex_wrap, u.gap_1_5)}>
                    <p {...stylex.props(u.font_medium, u.text_base_content)}>
                      {item.product_name_snapshot}
                    </p>
                    {item.price_type === 'wholesale' && (
                      <Badge variant="info" size="xs">
                        Grosir
                      </Badge>
                    )}
                  </div>
                  <p {...stylex.props(u.text_xs, u.text_base_content_65, u.font_money)}>
                    {item.sku_snapshot} · {packDisplay.qtySummary} ×{' '}
                    <MoneyText amount={packDisplay.displayPrice} />
                    {item.discount_amount > 0 ? (
                      <>
                        {' '}
                        · Diskon -<MoneyText amount={item.discount_amount} />
                      </>
                    ) : null}
                  </p>
                  {refundedQty > 0 && (
                    <p {...stylex.props(u.mt_0_5, u.text_xs, u.font_medium, u.text_error)}>
                      Direfund: {formatNumberId(refundedQty)} {baseUnit} dari{' '}
                      {formatNumberId(item.quantity)} {baseUnit}
                    </p>
                  )}
                </div>
                <MoneyText amount={item.line_total} className={[u.font_semibold, u.shrink_0]} />
              </div>
            );
          })}
        </DetailSection>

        {/* Ringkasan Keuangan */}
        <DetailSection title="Ringkasan Pembayaran" divided={false}>
          <div
            {...stylex.props(u.rounded_box, u.border_default, u.bg_base_200_40, u.p_3_5, u.text_sm)}
            data-sx="space-y-1.5"
          >
            <div {...stylex.props(u.flex_between, u.text_base_content_75)}>
              <span>Subtotal</span>
              <MoneyText amount={transaction.subtotal} />
            </div>
            {transaction.discount_total - (transaction.points_discount_amount ?? 0) > 0 && (
              <div {...stylex.props(u.flex_between, u.text_warning)}>
                <span>Total Diskon</span>
                <span>
                  -
                  <MoneyText
                    amount={transaction.discount_total - (transaction.points_discount_amount ?? 0)}
                  />
                </span>
              </div>
            )}
            {(transaction.points_discount_amount ?? 0) > 0 && (
              <div {...stylex.props(u.flex_between, u.text_success)}>
                <span>
                  Potongan Poin Member ({formatNumberId(transaction.points_redeemed ?? 0)} poin)
                </span>
                <span>
                  -<MoneyText amount={transaction.points_discount_amount ?? 0} />
                </span>
              </div>
            )}
            {transaction.member_name_snapshot && (
              <div {...stylex.props(u.flex_between, u.text_base_content_75)}>
                <span>Member</span>
                <span>
                  {transaction.member_name_snapshot} · +
                  {formatNumberId(transaction.points_earned ?? 0)} poin
                </span>
              </div>
            )}
            {transaction.tax_total > 0 && (
              <div {...stylex.props(u.flex_between, u.text_base_content_75)}>
                <span>Pajak</span>
                <MoneyText amount={transaction.tax_total} />
              </div>
            )}
            <div
              {...stylex.props(
                u.flex_between,
                u.font_bold,
                u.text_base,
                u.text_base_content,
                u.pt_1_5,
                u.border_t_default,
              )}
            >
              <span>Total Transaksi Awal</span>
              <MoneyText amount={transaction.grand_total} />
            </div>
            {(transaction.rounding_amount ?? 0) !== 0 && (
              <>
                <div {...stylex.props(u.flex_between, u.text_xs, u.text_base_content_70)}>
                  <span>Pembulatan Tunai</span>
                  <span>
                    {transaction.rounding_amount! > 0 ? '+' : '-'}
                    <MoneyText amount={Math.abs(transaction.rounding_amount!)} />
                  </span>
                </div>
                <div {...stylex.props(u.flex_between, u.text_sm, u.font_semibold, u.text_base_content)}>
                  <span>Total Bayar Tunai</span>
                  <MoneyText amount={transaction.grand_total + transaction.rounding_amount!} />
                </div>
              </>
            )}
            {transaction.order_note && (
              <div {...stylex.props(u.flex_between, u.gap_3, u.text_xs, u.text_base_content_75)}>
                <span>Catatan Pesanan</span>
                <span {...stylex.props(u.text_right, u.font_medium)}>{transaction.order_note}</span>
              </div>
            )}
            {isSplit &&
              payments.map((leg) => (
                <div key={leg.id} {...stylex.props(u.flex_between, u.text_xs, u.text_base_content_70)}>
                  <span>{formatPaymentMethodLabel(leg.payment_method)}</span>
                  <MoneyText amount={leg.amount_applied} />
                </div>
              ))}
            <div {...stylex.props(u.flex_between, u.text_xs, u.text_base_content_70)}>
              <span>Uang Diterima</span>
              <MoneyText amount={transaction.amount_received} />
            </div>
            {(transaction.credit_amount ?? 0) > 0 ? (
              <div {...stylex.props(u.flex_between, u.text_sm, u.font_semibold, u.text_warning)}>
                <span>
                  Sisa Utang {transaction.credit_customer_name_snapshot ?? 'Pelanggan'}
                </span>
                <MoneyText amount={transaction.credit_amount ?? 0} />
              </div>
            ) : (
              transaction.payment_method === 'cash' && (
                <div {...stylex.props(u.flex_between, u.text_xs, u.text_base_content_70)}>
                  <span>Kembalian</span>
                  <MoneyText amount={transaction.change_amount} />
                </div>
              )
            )}
            {refundTotal > 0 && (
              <>
                <div
                  {...stylex.props(
                    u.flex_between,
                    u.text_sm,
                    u.font_semibold,
                    u.text_error,
                    u.pt_1_5,
                    u.border_t_default,
                  )}
                >
                  <span>Total Refund</span>
                  <span>
                    -<MoneyText amount={refundTotal} />
                  </span>
                </div>
                {totalRefundByMethod.map((alloc) => (
                  <div key={alloc.paymentMethod} {...stylex.props(u.flex_between, u.text_xs, u.text_base_content_70)}>
                    <span>Pengembalian {formatPaymentMethodLabel(alloc.paymentMethod)}</span>
                    <span>
                      -<MoneyText amount={alloc.amount} />
                    </span>
                  </div>
                ))}
                <div
                  {...stylex.props(u.flex_between, u.text_base, u.font_bold, u.text_base_content)}
                >
                  <span>Total Bersih Setelah Refund</span>
                  <MoneyText amount={netTotal} />
                </div>
              </>
            )}
          </div>
        </DetailSection>

        {/* Riwayat Refund Terkait */}
        {refunds.length > 0 && (
          <DetailSection title="Riwayat Refund" count={refunds.length} divided={false}>
            <div data-sx="space-y-2">
              {refunds.map((r) => (
                <div
                  key={r.id}
                  {...stylex.props(
                    u.rounded_box,
                    u.border,
                    u.border_error_30,
                    u.bg_error_5,
                    u.p_3,
                    u.text_xs,
                  )}
                  data-sx="space-y-1.5"
                >
                  <div {...stylex.props(u.flex_between, u.flex_wrap, u.gap_2)}>
                    <span {...stylex.props(u.font_semibold, u.text_base_content)}>
                      {formatDateTimeId(r.created_at)}
                    </span>
                    <div {...stylex.props(u.flex_center_y, u.gap_2)}>
                      <Badge variant={getSyncBadgeVariant(r.sync_status)} size="xs">
                        {formatSyncStatusLabel(r.sync_status)}
                      </Badge>
                      <span {...stylex.props(u.font_bold, u.text_error, u.font_money)}>
                        -<MoneyText amount={r.refund_total} />
                      </span>
                    </div>
                  </div>
                  <p {...stylex.props(u.text_base_content_80)}>
                    <span {...stylex.props(u.font_medium)}>Alasan:</span> {r.reason}
                  </p>
                  {isSplit && (
                    <p {...stylex.props(u.text_base_content_75)}>
                      Rincian pengembalian:{' '}
                      {allocateSplitRefundByMethod(payments, r.refund_total)
                        .map((alloc) => `${formatPaymentMethodLabel(alloc.paymentMethod)} -${alloc.amount.toLocaleString('id-ID')}`)
                        .join(', ')}
                    </p>
                  )}
                  {r.items && r.items.length > 0 && (
                    <p {...stylex.props(u.text_base_content_70)}>
                      Barang dikembalikan:{' '}
                      {r.items
                        .map(
                          (ri) =>
                            `${ri.product_name_snapshot} (${formatNumberId(ri.quantity)} ${unitByItemId.get(ri.transaction_item_id) ?? 'pcs'})`,
                        )
                        .join(', ')}
                    </p>
                  )}
                </div>
              ))}
            </div>
          </DetailSection>
        )}
      </div>
    </Modal>
  );
}

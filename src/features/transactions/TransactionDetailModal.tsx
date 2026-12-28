import * as stylex from '@stylexjs/stylex';
import { u } from '@/styles/utilities';
import { Printer, RotateCcw } from 'lucide-react';
import { Badge, Button, Modal, MoneyText } from '@/components/ui';
import type {
  RefundRecord,
  TransactionItemRecord,
  TransactionRecord,
} from '@/lib/db/schema';
import {
  formatDateTimeId,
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
  canRefund = true,
  onOpenReceipt,
  onOpenRefund,
}: TransactionDetailModalProps) {
  if (!transaction) return null;

  const refundTotal = refunds.reduce((sum, r) => sum + Math.max(0, Math.trunc(r.refund_total)), 0);
  const netTotal = Math.max(0, transaction.grand_total - refundTotal);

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
          <Button
            variant="outline"
            leftIcon={<Printer {...stylex.props(u.w_4, u.h_4)} aria-hidden="true" />}
            onClick={() => onOpenReceipt(transaction.id)}
          >
            Struk
          </Button>
          {canRefund && transaction.status !== 'refunded' && (
            <Button
              variant="error"
              leftIcon={<RotateCcw {...stylex.props(u.w_4, u.h_4)} aria-hidden="true" />}
              onClick={() => onOpenRefund(transaction)}
            >
              Refund
            </Button>
          )}
        </>
      }
    >
      <div data-sx="space-y-4">
        {/* Status & Metode Pembayaran */}
        <div {...stylex.props(u.grid, u.grid_cols_1, u.sm_grid_cols_3, u.gap_3, u.combo_grid_cols_1_sm_grid_cols_3)}>
          <div {...stylex.props(u.rounded_box, u.border, u.border_base_300, u.bg_base_200_40, u.p_3)}>
            <p {...stylex.props(u.text_xs, u.text_base_content_65)}>Status Transaksi</p>
            <div {...stylex.props(u.mt_1_5)}>
              <Badge variant={getStatusBadgeVariant(transaction.status)} size="sm">
                {formatTransactionStatusLabel(transaction.status)}
              </Badge>
            </div>
          </div>

          <div {...stylex.props(u.rounded_box, u.border, u.border_base_300, u.bg_base_200_40, u.p_3)}>
            <p {...stylex.props(u.text_xs, u.text_base_content_65)}>Status Sinkronisasi</p>
            <div {...stylex.props(u.mt_1_5)}>
              <Badge variant={getSyncBadgeVariant(transaction.sync_status)} size="sm">
                {formatSyncStatusLabel(transaction.sync_status)}
              </Badge>
            </div>
          </div>

          <div {...stylex.props(u.rounded_box, u.border, u.border_base_300, u.bg_base_200_40, u.p_3)}>
            <p {...stylex.props(u.text_xs, u.text_base_content_65)}>Metode Pembayaran</p>
            <p {...stylex.props(u.mt_1, u.text_sm, u.font_semibold, u.text_base_content)}>
              {formatPaymentMethodLabel(transaction.payment_method)}
            </p>
            {transaction.payment_reference && (
              <p {...stylex.props(u.text_xs, u.text_base_content_65, u.font_money, u.truncate)}>
                Ref: {transaction.payment_reference}
              </p>
            )}
          </div>
        </div>

        {/* Daftar Item Transaksi (Snapshot saat dijual) */}
        <div data-sx="space-y-2">
          <h4 {...stylex.props(u.text_sm, u.font_semibold, u.text_base_content)}>
            Daftar Barang ({items.length} jenis)
          </h4>
          <div {...stylex.props(u.rounded_box, u.border, u.border_base_300, u.bg_base_100)} data-sx="divide-y divide-base-300">
            {items.map((item) => {
              const refundedQty = refundedQtyByItemId.get(item.id) ?? 0;
              const packDisplay = resolveTransactionItemPackDisplay(item);
              const baseUnit = normalizeBaseUnit(item.base_unit_snapshot);
              return (
                <div
                  key={item.id}
                  {...stylex.props(u.flex, u.items_start, u.justify_between, u.gap_3, u.px_3_5, u.py_2_5, u.text_sm)}
                >
                  <div {...stylex.props(u.min_w_0)}>
                    <div {...stylex.props(u.flex, u.flex_wrap, u.items_center, u.gap_1_5)}>
                      <p {...stylex.props(u.font_medium, u.text_base_content)}>{item.product_name_snapshot}</p>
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
                        Direfund: {refundedQty} {baseUnit} dari {item.quantity} {baseUnit}
                      </p>
                    )}
                  </div>
                  <MoneyText amount={item.line_total} className={[u.font_semibold, u.shrink_0]} />
                </div>
              );
            })}
          </div>
        </div>

        {/* Ringkasan Keuangan */}
        <div {...stylex.props(u.rounded_box, u.border, u.border_base_300, u.bg_base_200_40, u.p_3_5, u.text_sm)} data-sx="space-y-1.5">
          <div {...stylex.props(u.flex, u.items_center, u.justify_between, u.text_base_content_75)}>
            <span>Subtotal</span>
            <MoneyText amount={transaction.subtotal} />
          </div>
          {transaction.discount_total - (transaction.points_discount_amount ?? 0) > 0 && (
            <div {...stylex.props(u.flex, u.items_center, u.justify_between, u.text_warning)}>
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
            <div {...stylex.props(u.flex, u.items_center, u.justify_between, u.text_success)}>
              <span>
                Potongan Poin Member ({(transaction.points_redeemed ?? 0).toLocaleString('id-ID')}{' '}
                poin)
              </span>
              <span>
                -<MoneyText amount={transaction.points_discount_amount ?? 0} />
              </span>
            </div>
          )}
          {transaction.member_name_snapshot && (
            <div {...stylex.props(u.flex, u.items_center, u.justify_between, u.text_base_content_75)}>
              <span>Member</span>
              <span>
                {transaction.member_name_snapshot} · +
                {(transaction.points_earned ?? 0).toLocaleString('id-ID')} poin
              </span>
            </div>
          )}
          {transaction.tax_total > 0 && (
            <div {...stylex.props(u.flex, u.items_center, u.justify_between, u.text_base_content_75)}>
              <span>Pajak</span>
              <MoneyText amount={transaction.tax_total} />
            </div>
          )}
          <div {...stylex.props(u.flex, u.items_center, u.justify_between, u.font_bold, u.text_base, u.text_base_content, u.pt_1_5, u.border_t, u.border_base_300)}>
            <span>Total Transaksi Awal</span>
            <MoneyText amount={transaction.grand_total} />
          </div>
          <div {...stylex.props(u.flex, u.items_center, u.justify_between, u.text_xs, u.text_base_content_70)}>
            <span>Uang Diterima</span>
            <MoneyText amount={transaction.amount_received} />
          </div>
          {(transaction.credit_amount ?? 0) > 0 ? (
            <div {...stylex.props(u.flex, u.items_center, u.justify_between, u.text_sm, u.font_semibold, u.text_warning)}>
              <span>
                Sisa Utang {transaction.credit_customer_name_snapshot ?? 'Pelanggan'}
              </span>
              <MoneyText amount={transaction.credit_amount ?? 0} />
            </div>
          ) : (
            transaction.payment_method === 'cash' && (
              <div {...stylex.props(u.flex, u.items_center, u.justify_between, u.text_xs, u.text_base_content_70)}>
                <span>Kembalian</span>
                <MoneyText amount={transaction.change_amount} />
              </div>
            )
          )}
          {refundTotal > 0 && (
            <>
              <div {...stylex.props(u.flex, u.items_center, u.justify_between, u.text_sm, u.font_semibold, u.text_error, u.pt_1_5, u.border_t, u.border_base_300)}>
                <span>Total Refund</span>
                <span>
                  -<MoneyText amount={refundTotal} />
                </span>
              </div>
              <div {...stylex.props(u.flex, u.items_center, u.justify_between, u.text_base, u.font_bold, u.text_base_content)}>
                <span>Total Bersih Setelah Refund</span>
                <MoneyText amount={netTotal} />
              </div>
            </>
          )}
        </div>

        {/* Riwayat Refund Terkait */}
        {refunds.length > 0 && (
          <div data-sx="space-y-2">
            <h4 {...stylex.props(u.text_sm, u.font_semibold, u.text_base_content)}>
              Riwayat Refund ({refunds.length})
            </h4>
            <div data-sx="space-y-2">
              {refunds.map((r) => (
                <div
                  key={r.id}
                  {...stylex.props(u.rounded_box, u.border, u.border_error_30, u.bg_error_5, u.p_3, u.text_xs)} data-sx="space-y-1.5"
                >
                  <div {...stylex.props(u.flex, u.flex_wrap, u.items_center, u.justify_between, u.gap_2)}>
                    <span {...stylex.props(u.font_semibold, u.text_base_content)}>
                      {formatDateTimeId(r.created_at)}
                    </span>
                    <div {...stylex.props(u.flex, u.items_center, u.gap_2)}>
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
                  {r.items && r.items.length > 0 && (
                    <p {...stylex.props(u.text_base_content_70)}>
                      Barang dikembalikan:{' '}
                      {r.items
                        .map(
                          (ri) =>
                            `${ri.product_name_snapshot} (${ri.quantity} ${unitByItemId.get(ri.transaction_item_id) ?? 'pcs'})`,
                        )
                        .join(', ')}
                    </p>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}

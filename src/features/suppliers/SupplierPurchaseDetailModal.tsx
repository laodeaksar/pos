import * as stylex from '@stylexjs/stylex';
import { History } from 'lucide-react';
import {
  Badge,
  Button,
  DetailFooter,
  DetailSection,
  DetailSummaryGrid,
  DetailSummaryItem,
  EmptyState,
  Modal,
  MoneyText,
} from '@/components/ui';
import type {
  SupplierPaymentRecord,
  SupplierPurchaseItemRecord,
  SupplierPurchaseRecord,
} from '@/lib/db/schema';
import { dueStatusLabel, evaluateDueStatus, formatDueDateId } from '@/lib/due-date';
import {
  formatDateOnlyId,
  formatDateTimeId,
  formatNumberId,
  formatPaymentMethodLabel,
} from '@/lib/format';
import { formatSupplierPurchaseStatusLabel } from '@/lib/supplier-purchases';
import { u } from '@/styles/utilities';

function statusBadgeVariant(status: SupplierPurchaseRecord['status']) {
  return status === 'settled' ? 'success' : status === 'partially_paid' ? 'warning' : 'error';
}

export interface SupplierPurchaseDetailModalProps {
  purchase: SupplierPurchaseRecord | null;
  items: SupplierPurchaseItemRecord[];
  payments: SupplierPaymentRecord[];
  onClose: () => void;
  onStartPayment: (purchase: SupplierPurchaseRecord) => void;
}

export function SupplierPurchaseDetailModal({
  purchase,
  items,
  payments,
  onClose,
  onStartPayment,
}: SupplierPurchaseDetailModalProps) {
  const detailDue = purchase
    ? evaluateDueStatus({
        dueDate: purchase.due_date,
        outstandingAmount: purchase.outstanding_amount,
      })
    : null;

  return (
    <Modal
      open={purchase !== null}
      onClose={onClose}
      title={purchase ? `Detail Pembelian · ${purchase.supplier_name_snapshot}` : 'Detail Pembelian'}
      description={
        purchase ? `Tanggal pembelian ${formatDateOnlyId(purchase.purchase_date)}` : undefined
      }
      size="lg"
      footer={
        <DetailFooter
          right={
            <>
              {purchase && purchase.outstanding_amount > 0 && (
                <Button
                  variant="primary"
                  size="sm"
                  onClick={() => {
                    onClose();
                    onStartPayment(purchase);
                  }}
                >
                  Bayar Utang
                </Button>
              )}
              <Button variant="ghost" size="sm" onClick={onClose}>
                Tutup
              </Button>
            </>
          }
        />
      }
    >
      {purchase && (
        <div data-sx="space-y-4">
          <DetailSummaryGrid columns={3}>
            <DetailSummaryItem
              label="Total Pembelian"
              value={<MoneyText amount={purchase.total_amount} />}
              sublabel={`${formatNumberId(items.length)} item`}
            />
            <DetailSummaryItem
              label="Sudah Dibayar"
              tone="success"
              value={<MoneyText amount={purchase.paid_amount} />}
            />
            <DetailSummaryItem
              label="Sisa Utang"
              tone={purchase.outstanding_amount > 0 ? 'warning' : 'success'}
              fullSpanOnMobile
              badge={
                <Badge variant={statusBadgeVariant(purchase.status)} size="xs">
                  {formatSupplierPurchaseStatusLabel(purchase.status)}
                </Badge>
              }
              value={<MoneyText amount={purchase.outstanding_amount} />}
            />
          </DetailSummaryGrid>

          {(purchase.note || purchase.due_date || purchase.sync_status !== 'synced') && (
            <div
              {...stylex.props(u.rounded_box, u.border_default, u.bg_base_200_40, u.p_3)}
              data-sx="space-y-1.5"
            >
              {purchase.due_date && (
                <div {...stylex.props(u.flex_between, u.flex_wrap, u.gap_2)}>
                  <p {...stylex.props(u.text_xs, u.text_base_content_75)}>
                    Jatuh Tempo:{' '}
                    <strong {...stylex.props(u.text_base_content)}>
                      {formatDueDateId(purchase.due_date)}
                    </strong>
                  </p>
                  {detailDue &&
                    (detailDue.status === 'overdue' || detailDue.status === 'due_soon') && (
                      <Badge
                        variant={detailDue.status === 'overdue' ? 'error' : 'warning'}
                        size="xs"
                      >
                        {dueStatusLabel(detailDue.status, detailDue.days)}
                      </Badge>
                    )}
                </div>
              )}
              {purchase.note && (
                <p {...stylex.props(u.text_xs, u.text_base_content_75)}>
                  Catatan:{' '}
                  <strong {...stylex.props(u.text_base_content)}>{purchase.note}</strong>
                </p>
              )}
              {purchase.sync_status !== 'synced' && (
                <div>
                  <Badge variant="info" size="xs">
                    Menunggu Sinkronisasi
                  </Badge>
                </div>
              )}
            </div>
          )}

          <DetailSection title="Daftar Item" count={items.length}>
            {items.map((item) => (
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
                  <p {...stylex.props(u.font_medium, u.text_base_content)}>
                    {item.product_name_snapshot}
                  </p>
                  <p {...stylex.props(u.text_xs, u.text_base_content_65, u.font_money)}>
                    {item.sku_snapshot} · {formatNumberId(item.quantity)} ×{' '}
                    <MoneyText amount={item.unit_cost} />
                  </p>
                </div>
                <MoneyText amount={item.line_total} className={[u.font_semibold, u.shrink_0]} />
              </div>
            ))}
          </DetailSection>

          <DetailSection
            title="Riwayat Pembayaran"
            count={payments.length}
            isEmpty={payments.length === 0}
            empty={
              <EmptyState
                icon={<History {...stylex.props(u.size_6)} aria-hidden="true" />}
                title="Belum ada pembayaran"
                description="Pembayaran awal atau cicilan utang supplier akan tampil di sini."
              />
            }
          >
            {payments.map((payment) => (
              <div
                key={payment.id}
                {...stylex.props(u.flex_between, u.gap_3, u.px_3_5, u.py_2_5, u.text_sm)}
              >
                <div {...stylex.props(u.min_w_0)}>
                  <p {...stylex.props(u.font_medium, u.text_base_content)}>
                    {payment.kind === 'initial' ? 'Pembayaran awal' : 'Cicilan'} ·{' '}
                    {formatPaymentMethodLabel(payment.payment_method)}
                  </p>
                  <p {...stylex.props(u.text_xs, u.text_base_content_65)}>
                    {formatDateTimeId(payment.created_at)}
                    {payment.note ? ` · ${payment.note}` : ''}
                  </p>
                </div>
                <div {...stylex.props(u.text_right, u.shrink_0)}>
                  <MoneyText
                    amount={payment.amount}
                    className={[u.font_semibold, u.text_success]}
                  />
                  <p {...stylex.props(u.text_xs, u.text_base_content_60)}>
                    Sisa <MoneyText amount={payment.outstanding_after} />
                  </p>
                </div>
              </div>
            ))}
          </DetailSection>
        </div>
      )}
    </Modal>
  );
}

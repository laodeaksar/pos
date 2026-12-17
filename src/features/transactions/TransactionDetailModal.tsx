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
            leftIcon={<Printer className="w-4 h-4" aria-hidden="true" />}
            onClick={() => onOpenReceipt(transaction.id)}
          >
            Struk 58 mm
          </Button>
          {canRefund && transaction.status !== 'refunded' && (
            <Button
              variant="error"
              leftIcon={<RotateCcw className="w-4 h-4" aria-hidden="true" />}
              onClick={() => onOpenRefund(transaction)}
            >
              Refund (Admin)
            </Button>
          )}
          <Button variant="primary" onClick={onClose}>
            Tutup
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {/* Status & Metode Pembayaran */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="rounded-box border border-base-300 bg-base-200/40 p-3">
            <p className="text-xs text-base-content/65">Status Transaksi</p>
            <div className="mt-1.5">
              <Badge variant={getStatusBadgeVariant(transaction.status)} size="sm">
                {formatTransactionStatusLabel(transaction.status)}
              </Badge>
            </div>
          </div>

          <div className="rounded-box border border-base-300 bg-base-200/40 p-3">
            <p className="text-xs text-base-content/65">Status Sinkronisasi</p>
            <div className="mt-1.5">
              <Badge variant={getSyncBadgeVariant(transaction.sync_status)} size="sm">
                {formatSyncStatusLabel(transaction.sync_status)}
              </Badge>
            </div>
          </div>

          <div className="rounded-box border border-base-300 bg-base-200/40 p-3">
            <p className="text-xs text-base-content/65">Metode Pembayaran</p>
            <p className="mt-1 text-sm font-semibold text-base-content">
              {formatPaymentMethodLabel(transaction.payment_method)}
            </p>
            {transaction.payment_reference && (
              <p className="text-xs text-base-content/65 font-money truncate">
                Ref: {transaction.payment_reference}
              </p>
            )}
          </div>
        </div>

        {/* Daftar Item Transaksi (Snapshot saat dijual) */}
        <div className="space-y-2">
          <h4 className="text-sm font-semibold text-base-content">
            Daftar Barang ({items.reduce((sum, i) => sum + i.quantity, 0)} item)
          </h4>
          <div className="divide-y divide-base-300 rounded-box border border-base-300 bg-base-100">
            {items.map((item) => {
              const refundedQty = refundedQtyByItemId.get(item.id) ?? 0;
              return (
                <div
                  key={item.id}
                  className="flex items-start justify-between gap-3 px-3.5 py-2.5 text-sm"
                >
                  <div className="min-w-0">
                    <p className="font-medium text-base-content">{item.product_name_snapshot}</p>
                    <p className="text-xs text-base-content/65 font-money">
                      {item.sku_snapshot} · {item.quantity} ×{' '}
                      <MoneyText amount={item.unit_price_snapshot} />
                      {item.discount_amount > 0 ? (
                        <>
                          {' '}
                          · Diskon -<MoneyText amount={item.discount_amount} />
                        </>
                      ) : null}
                    </p>
                    {refundedQty > 0 && (
                      <p className="mt-0.5 text-xs font-medium text-error">
                        Direfund: {refundedQty} dari {item.quantity}
                      </p>
                    )}
                  </div>
                  <MoneyText amount={item.line_total} className="font-semibold shrink-0" />
                </div>
              );
            })}
          </div>
        </div>

        {/* Ringkasan Keuangan */}
        <div className="rounded-box border border-base-300 bg-base-200/40 p-3.5 space-y-1.5 text-sm">
          <div className="flex items-center justify-between text-base-content/75">
            <span>Subtotal</span>
            <MoneyText amount={transaction.subtotal} />
          </div>
          {transaction.discount_total > 0 && (
            <div className="flex items-center justify-between text-warning">
              <span>Total Diskon</span>
              <span>
                -<MoneyText amount={transaction.discount_total} />
              </span>
            </div>
          )}
          {transaction.tax_total > 0 && (
            <div className="flex items-center justify-between text-base-content/75">
              <span>Pajak</span>
              <MoneyText amount={transaction.tax_total} />
            </div>
          )}
          <div className="flex items-center justify-between font-bold text-base text-base-content pt-1.5 border-t border-base-300">
            <span>Total Transaksi Awal</span>
            <MoneyText amount={transaction.grand_total} />
          </div>
          <div className="flex items-center justify-between text-xs text-base-content/70">
            <span>Uang Diterima</span>
            <MoneyText amount={transaction.amount_received} />
          </div>
          {transaction.payment_method === 'cash' && (
            <div className="flex items-center justify-between text-xs text-base-content/70">
              <span>Kembalian</span>
              <MoneyText amount={transaction.change_amount} />
            </div>
          )}
          {refundTotal > 0 && (
            <>
              <div className="flex items-center justify-between text-sm font-semibold text-error pt-1.5 border-t border-base-300">
                <span>Total Refund</span>
                <span>
                  -<MoneyText amount={refundTotal} />
                </span>
              </div>
              <div className="flex items-center justify-between text-base font-bold text-base-content">
                <span>Total Bersih Setelah Refund</span>
                <MoneyText amount={netTotal} />
              </div>
            </>
          )}
        </div>

        {/* Riwayat Refund Terkait */}
        {refunds.length > 0 && (
          <div className="space-y-2">
            <h4 className="text-sm font-semibold text-base-content">
              Riwayat Refund ({refunds.length})
            </h4>
            <div className="space-y-2">
              {refunds.map((r) => (
                <div
                  key={r.id}
                  className="rounded-box border border-error/30 bg-error/5 p-3 space-y-1.5 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-base-content">
                      {formatDateTimeId(r.created_at)}
                    </span>
                    <div className="flex items-center gap-2">
                      <Badge variant={getSyncBadgeVariant(r.sync_status)} size="xs">
                        {formatSyncStatusLabel(r.sync_status)}
                      </Badge>
                      <span className="font-bold text-error font-money">
                        -<MoneyText amount={r.refund_total} />
                      </span>
                    </div>
                  </div>
                  <p className="text-base-content/80">
                    <span className="font-medium">Alasan:</span> {r.reason}
                  </p>
                  {r.items && r.items.length > 0 && (
                    <p className="text-base-content/70">
                      Item dikembalikan:{' '}
                      {r.items.map((ri) => `${ri.product_name_snapshot} (${ri.quantity})`).join(', ')}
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

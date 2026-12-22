import { isFeatureEnabled } from '@/lib/feature-flags';
import type { StoreSettingsRecord } from '@/lib/db/schema';
import type { CompletedTransactionDetail } from '@/lib/db/transactions.repo';

/** Lebar struk efektif: 80 mm hanya bila saklar receipt_80mm aktif. */
export function effectiveReceiptWidthMm(
  settings?: Pick<StoreSettingsRecord, 'receipt_width_mm' | 'feature_flags'> | null,
): 58 | 80 {
  return settings?.receipt_width_mm === 80 && isFeatureEnabled(settings, 'receipt_80mm')
    ? 80
    : 58;
}

export interface ReceiptItemRefundSummary {
  refundedQty: number;
  refundedAmount: number;
  remainingQty: number;
}

export interface ReceiptRefundSummary {
  hasRefund: boolean;
  isFullRefund: boolean;
  refundStatusLabel: 'REFUND SEBAGIAN' | 'REFUND PENUH' | null;
  refundTotal: number;
  netTotal: number;
  refundedUnitsTotal: number;
  itemRefundsById: Record<string, ReceiptItemRefundSummary>;
}

/**
 * Menghitung ringkasan nilai refund untuk ditampilkan pada struk 58 mm dan banner modal struk.
 * Menangani refund tunggal, refund sebagian bertahap (ganda), hingga refund penuh.
 */
export function computeReceiptRefundSummary(
  detail: Pick<CompletedTransactionDetail, 'transaction' | 'items' | 'refunds'>,
): ReceiptRefundSummary {
  const { transaction, items } = detail;
  const refunds = detail.refunds ?? [];

  const qtyByItemId = new Map<string, number>();
  const amountByItemId = new Map<string, number>();
  let rawRefundTotal = 0;

  for (const refund of refunds) {
    rawRefundTotal += Math.max(0, Math.trunc(refund.refund_total));
    for (const ri of refund.items ?? []) {
      qtyByItemId.set(
        ri.transaction_item_id,
        (qtyByItemId.get(ri.transaction_item_id) ?? 0) + Math.max(0, Math.trunc(ri.quantity)),
      );
      amountByItemId.set(
        ri.transaction_item_id,
        (amountByItemId.get(ri.transaction_item_id) ?? 0) +
          Math.max(0, Math.trunc(ri.refund_amount)),
      );
    }
  }

  const grandTotal = Math.max(0, Math.trunc(transaction.grand_total));
  const refundTotal = Math.min(grandTotal, rawRefundTotal);
  const netTotal = Math.max(0, grandTotal - refundTotal);

  const itemRefundsById: Record<string, ReceiptItemRefundSummary> = {};
  let refundedUnitsTotal = 0;

  for (const item of items) {
    const refundedQty = Math.min(item.quantity, qtyByItemId.get(item.id) ?? 0);
    const refundedAmount = amountByItemId.get(item.id) ?? 0;
    const remainingQty = Math.max(0, item.quantity - refundedQty);
    if (refundedQty > 0 || refundedAmount > 0) {
      itemRefundsById[item.id] = {
        refundedQty,
        refundedAmount,
        remainingQty,
      };
      refundedUnitsTotal += refundedQty;
    }
  }

  const hasRefund =
    refundTotal > 0 ||
    transaction.status === 'partially_refunded' ||
    transaction.status === 'refunded';
  const isFullRefund =
    transaction.status === 'refunded' || (hasRefund && netTotal === 0 && grandTotal > 0);
  const refundStatusLabel = !hasRefund
    ? null
    : isFullRefund
      ? 'REFUND PENUH'
      : 'REFUND SEBAGIAN';

  return {
    hasRefund,
    isFullRefund,
    refundStatusLabel,
    refundTotal,
    netTotal,
    refundedUnitsTotal,
    itemRefundsById,
  };
}

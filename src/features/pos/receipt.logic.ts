import {
  formatPaymentMethodLabel,
  formatReceiptDateTimeId,
  formatRupiah,
} from '@/lib/format';
import { resolveTransactionItemPackDisplay } from '@/lib/pack';
import { formatPhoneDisplay, toWhatsAppNumberId } from '@/lib/phone';
import type { StoreSettingsRecord } from '@/lib/db/schema';
import type { CompletedTransactionDetail } from '@/lib/db/transactions.repo';
import {
  allocateSplitRefundByMethod,
  type SplitRefundAllocation,
} from './split-payment.logic';

/** Lebar struk standar aplikasi (selalu 58 mm, termasuk untuk data lama 80 mm). */
export function effectiveReceiptWidthMm(
  _settings?: Pick<StoreSettingsRecord, 'receipt_width_mm' | 'feature_flags'> | null,
): 58 {
  return 58;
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
  refundByMethod: SplitRefundAllocation[];
}

/**
 * Menghitung ringkasan nilai refund untuk ditampilkan pada struk 58 mm dan banner modal struk.
 * Menangani refund tunggal, refund sebagian bertahap (ganda), hingga refund penuh.
 */
export function computeReceiptRefundSummary(
  detail: Pick<CompletedTransactionDetail, 'transaction' | 'items' | 'refunds' | 'payments'>,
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
        (qtyByItemId.get(ri.transaction_item_id) ?? 0) + Math.max(0, ri.quantity),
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

  const refundByMethod =
    transaction.is_split_payment && (detail.payments?.length ?? 0) > 0 && refundTotal > 0
      ? allocateSplitRefundByMethod(detail.payments!, refundTotal)
      : [];

  return {
    hasRefund,
    isFullRefund,
    refundStatusLabel,
    refundTotal,
    netTotal,
    refundedUnitsTotal,
    itemRefundsById,
    refundByMethod,
  };
}

/**
 * Menyusun teks struk lengkap yang ramah dibagikan lewat WhatsApp atau disalin ke clipboard.
 * Mencakup rincian item, diskon/poin/pajak, status refund, nilai awal, potongan refund, dan total bersih.
 */
export function buildReceiptShareText(
  detail: CompletedTransactionDetail,
  settings?: StoreSettingsRecord,
  cashierName = 'Kasir Utama',
): string {
  const { transaction, items } = detail;
  const refundSummary = computeReceiptRefundSummary(detail);
  const storeName = settings?.store_name ?? 'Toko Sembako Berkah';
  const storeAddress = settings?.store_address ?? '';
  const storePhone = formatPhoneDisplay(settings?.store_phone);
  const receiptFooter =
    settings?.receipt_footer ?? 'Terima kasih sudah berbelanja di toko kami.';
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

  const lines: string[] = [];
  lines.push(`*${storeName.toUpperCase()}*`);
  if (storeAddress) lines.push(storeAddress);
  if (storePhone) lines.push(`Telp: ${storePhone}`);
  lines.push('------------------------');
  lines.push(`No. Struk: ${transaction.receipt_number}`);
  lines.push(`Waktu: ${formatReceiptDateTimeId(transaction.created_at)}`);
  lines.push(`Kasir: ${cashierName}`);
  lines.push(
    `Bayar: ${
      transaction.is_split_payment && (detail.payments?.length ?? 0) > 0
        ? 'Campuran'
        : formatPaymentMethodLabel(transaction.payment_method)
    }`,
  );
  if (transaction.member_name_snapshot) {
    lines.push(`Member: ${transaction.member_name_snapshot}`);
  }
  if (transaction.credit_customer_name_snapshot) {
    lines.push(`Pelanggan Utang: ${transaction.credit_customer_name_snapshot}`);
  }
  if (transaction.payment_reference) {
    lines.push(`Ref: ${transaction.payment_reference}`);
  }
  if (transaction.order_note) {
    lines.push(`Catatan: ${transaction.order_note}`);
  }
  if (refundSummary.refundStatusLabel) {
    lines.push(`Status: *${refundSummary.refundStatusLabel}*`);
  }

  lines.push('------------------------');
  for (const item of items) {
    const packDisplay = resolveTransactionItemPackDisplay(item);
    const wholesaleTag = item.price_type === 'wholesale' ? ' (Grosir)' : '';
    lines.push(item.product_name_snapshot);
    lines.push(
      `${packDisplay.qtySummary} x ${formatRupiah(packDisplay.displayPrice)}${wholesaleTag} = ${formatRupiah(item.line_total)}`,
    );
    if (item.discount_amount > 0) {
      lines.push(
        `  ${item.bundle_id ? 'Diskon paket' : 'Diskon item'}: -${formatRupiah(item.discount_amount)}`,
      );
    }
    const itemRefund = refundSummary.itemRefundsById[item.id];
    if (itemRefund && itemRefund.refundedQty > 0) {
      lines.push(
        `  Refund ${itemRefund.refundedQty} item: -${formatRupiah(itemRefund.refundedAmount)}`,
      );
    }
  }

  lines.push('------------------------');
  lines.push(`Subtotal: ${formatRupiah(transaction.subtotal)}`);
  if (nonPointsDiscount > 0) {
    lines.push(`Total Diskon: -${formatRupiah(nonPointsDiscount)}`);
  }
  if (pointsDiscountAmount > 0) {
    lines.push(
      `Potongan Poin (${(transaction.points_redeemed ?? 0).toLocaleString('id-ID')} poin): -${formatRupiah(pointsDiscountAmount)}`,
    );
  }
  if (transaction.tax_total > 0) {
    lines.push(`Pajak: ${formatRupiah(transaction.tax_total)}`);
  }
  lines.push(
    refundSummary.hasRefund
      ? `Total Awal: ${formatRupiah(transaction.grand_total)}`
      : `*TOTAL: ${formatRupiah(transaction.grand_total)}*`,
  );
  if ((transaction.rounding_amount ?? 0) !== 0) {
    const rounding = transaction.rounding_amount!;
    lines.push(`Pembulatan Tunai: ${rounding > 0 ? '+' : '-'}${formatRupiah(Math.abs(rounding))}`);
    lines.push(`Total Bayar: ${formatRupiah(transaction.grand_total + rounding)}`);
  }
  if (transaction.is_split_payment && (detail.payments?.length ?? 0) > 0) {
    for (const leg of detail.payments!) {
      lines.push(`  ${formatPaymentMethodLabel(leg.payment_method)}: ${formatRupiah(leg.amount_applied)}`);
    }
  }
  lines.push(`Diterima: ${formatRupiah(transaction.amount_received)}`);
  if ((transaction.credit_amount ?? 0) > 0) {
    lines.push(`Sisa Utang: ${formatRupiah(transaction.credit_amount ?? 0)}`);
  } else {
    lines.push(`Kembalian: ${formatRupiah(transaction.change_amount)}`);
  }
  if (transaction.member_id) {
    const balanceNote = lastPointEntry
      ? ` (Saldo ${lastPointEntry.balance_after.toLocaleString('id-ID')})`
      : '';
    lines.push(
      `Poin Didapat: +${(transaction.points_earned ?? 0).toLocaleString('id-ID')} poin${balanceNote}`,
    );
  }

  if (refundSummary.hasRefund) {
    if (refundPointsEarnedReversed > 0) {
      lines.push(
        `Poin Refund Dikurangi: -${refundPointsEarnedReversed.toLocaleString('id-ID')} poin`,
      );
    }
    if (refundPointsRedeemedReturned > 0) {
      lines.push(
        `Poin Tukar Dikembalikan: +${refundPointsRedeemedReturned.toLocaleString('id-ID')} poin`,
      );
    }
    const unitNote =
      refundSummary.refundedUnitsTotal > 0
        ? ` (${refundSummary.refundedUnitsTotal} item)`
        : '';
    lines.push(`Refund${unitNote}: -${formatRupiah(refundSummary.refundTotal)}`);
    for (const alloc of refundSummary.refundByMethod) {
      lines.push(`  ${formatPaymentMethodLabel(alloc.paymentMethod)}: -${formatRupiah(alloc.amount)}`);
    }
    lines.push(`*TOTAL BERSIH: ${formatRupiah(refundSummary.netTotal)}*`);
  }

  lines.push('------------------------');
  lines.push(receiptFooter);
  return lines.join('\n');
}

/**
 * Membangun tautan `wa.me` aman untuk membagikan teks struk ke WhatsApp.
 */
export function buildWhatsAppShareUrl(text: string, rawPhone?: string | null): string {
  const waNumber = toWhatsAppNumberId(rawPhone);
  const encoded = encodeURIComponent(text);
  return waNumber ? `https://wa.me/${waNumber}?text=${encoded}` : `https://wa.me/?text=${encoded}`;
}

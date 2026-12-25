import type {
  CreditPaymentRecord,
  CustomerCreditRecord,
  CustomerCreditStatus,
} from '@/lib/db/schema';

/**
 * Aturan utang pelanggan (fitur `customer_credit`, status stabil, mati secara bawaan).
 *
 * - Transaksi hanya boleh dibayar sebagian (uang diterima < total) dalam
 *   mode utang resmi: pelanggan dipilih/dibuat di pembayaran Kasir dan
 *   sisa persis `grand_total - amount_received` tercatat sebagai utang
 *   terpisah yang merujuk transaksi. Tanpa utang resmi, pembayaran kurang
 *   tetap ditolak klien maupun server.
 * - Utang manual hanya Admin. Kasir boleh mencatat utang dari transaksi
 *   dan pembayaran cicilan, tidak boleh menghapus/mengoreksi/manual.
 * - Cicilan tidak boleh melebihi sisa; sisa nol berarti lunas.
 * - Refund transaksi berutang mengurangi sisa sebesar nominal refund,
 *   tidak pernah negatif; kelebihan refund dicatat jelas sebagai bagian
 *   yang dikembalikan tunai ke pelanggan. Transaksi asli tidak diubah.
 */

export function creditStatusFor(
  principalAmount: number,
  outstandingAmount: number,
): CustomerCreditStatus {
  if (outstandingAmount <= 0) return 'settled';
  if (outstandingAmount < principalAmount) return 'partially_paid';
  return 'unpaid';
}

/** Sisa utang terhitung dari pokok dikurangi seluruh pembayaran tercatat. */
export function computeCreditOutstanding(
  principalAmount: number,
  payments: Array<Pick<CreditPaymentRecord, 'amount'>>,
): number {
  const paid = payments.reduce((sum, payment) => sum + Math.max(0, payment.amount), 0);
  return Math.max(0, principalAmount - paid);
}

export interface RefundCreditAdjustment {
  /** Pengurangan sisa utang pada refund ini. */
  adjustmentAmount: number;
  /** Kelebihan refund di atas sisa utang (dikembalikan tunai). */
  excessAmount: number;
  outstandingAfter: number;
}

export function computeRefundCreditAdjustment(input: {
  outstandingBefore: number;
  refundTotal: number;
}): RefundCreditAdjustment {
  const outstanding = Math.max(0, Math.trunc(input.outstandingBefore));
  const refund = Math.max(0, Math.trunc(input.refundTotal));
  const adjustmentAmount = Math.min(outstanding, refund);
  return {
    adjustmentAmount,
    excessAmount: refund - adjustmentAmount,
    outstandingAfter: outstanding - adjustmentAmount,
  };
}

export interface CreditCustomerSummary {
  customerId: string;
  customerName: string;
  creditCount: number;
  settledCount: number;
  unsettledCount: number;
  principalTotal: number;
  outstandingTotal: number;
}

export interface CreditReportSummary {
  /** Total sisa seluruh utang belum lunas (tidak termasuk terhapus). */
  totalOutstanding: number;
  totalPrincipal: number;
  unsettledCount: number;
  settledCount: number;
  perCustomer: CreditCustomerSummary[];
}

/**
 * Laporan utang terpisah dari laporan penjualan: total sisa, per
 * pelanggan, dan jumlah lunas/belum. Utang terhapus (soft delete Admin)
 * tidak dihitung.
 */
export function buildCreditReportSummary(
  credits: CustomerCreditRecord[],
): CreditReportSummary {
  const active = credits.filter((credit) => credit.deleted_at === null);
  const byCustomer = new Map<string, CreditCustomerSummary>();
  for (const credit of active) {
    const row = byCustomer.get(credit.customer_id) ?? {
      customerId: credit.customer_id,
      customerName: credit.customer_name_snapshot,
      creditCount: 0,
      settledCount: 0,
      unsettledCount: 0,
      principalTotal: 0,
      outstandingTotal: 0,
    };
    row.creditCount += 1;
    row.principalTotal += credit.principal_amount;
    row.outstandingTotal += credit.outstanding_amount;
    if (credit.status === 'settled') row.settledCount += 1;
    else row.unsettledCount += 1;
    byCustomer.set(credit.customer_id, row);
  }
  return {
    totalOutstanding: active.reduce((sum, credit) => sum + credit.outstanding_amount, 0),
    totalPrincipal: active.reduce((sum, credit) => sum + credit.principal_amount, 0),
    unsettledCount: active.filter((credit) => credit.status !== 'settled').length,
    settledCount: active.filter((credit) => credit.status === 'settled').length,
    perCustomer: Array.from(byCustomer.values()).sort(
      (a, b) =>
        b.outstandingTotal - a.outstandingTotal ||
        a.customerName.localeCompare(b.customerName, 'id'),
    ),
  };
}

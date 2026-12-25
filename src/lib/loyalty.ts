/**
 * Aturan poin loyalitas (fitur `loyalty`, status stabil, mati secara bawaan).
 *
 * - Poin bertambah otomatis saat transaksi selesai: 1 poin per
 *   Rp10.000 total bersih (`grand_total`, yaitu total akhir yang dibayar
 *   setelah semua diskon termasuk potongan poin, ditambah pajak).
 * - Poin dapat ditukar menjadi potongan transaksi: 1 poin = Rp100.
 *   Potongan poin tidak boleh melebihi total sebelum potongan poin dan
 *   tidak boleh melebihi saldo poin member.
 * - Potongan poin resmi yang diverifikasi server adalah pengecualian
 *   terdefinisi dari aturan "diskon hanya Admin/PIN Admin", sama seperti
 *   diskon paket bundle resmi: kasir boleh menerapkannya tanpa PIN Admin
 *   selama server dapat memverifikasi saldo dan nominalnya. Diskon bebas
 *   di luar potongan poin/paket tetap menunggu Admin.
 */

export const POINTS_EARN_DIVISOR_RUPIAH = 10_000;
export const POINT_VALUE_RUPIAH = 100;

export function computePointsEarned(grandTotal: number): number {
  if (!Number.isSafeInteger(grandTotal) || grandTotal <= 0) return 0;
  return Math.floor(grandTotal / POINTS_EARN_DIVISOR_RUPIAH);
}

export function computePointsDiscountAmount(pointsRedeemed: number): number {
  if (!Number.isSafeInteger(pointsRedeemed) || pointsRedeemed <= 0) return 0;
  return pointsRedeemed * POINT_VALUE_RUPIAH;
}

/** Poin terbanyak yang boleh ditukar untuk total sebelum potongan poin. */
export function maxRedeemablePoints(memberPoints: number, totalBeforePoints: number): number {
  if (!Number.isSafeInteger(memberPoints) || memberPoints <= 0) return 0;
  if (!Number.isSafeInteger(totalBeforePoints) || totalBeforePoints <= 0) return 0;
  return Math.min(memberPoints, Math.floor(totalBeforePoints / POINT_VALUE_RUPIAH));
}

export interface RefundPointAdjustment {
  /** Poin hasil transaksi yang dikurangi pada refund ini. */
  pointsEarnedReversed: number;
  /** Poin yang pernah ditukar dan dikembalikan pada refund ini. */
  pointsRedeemedReturned: number;
}

/**
 * Penyesuaian poin untuk satu refund, dihitung kumulatif agar refund
 * sebagian beberapa kali tidak drift karena pembulatan:
 * target kumulatif = proporsi nominal refund kumulatif terhadap
 * `grand_total` transaksi asli (refund penuh = seluruh poin), lalu
 * penyesuaian refund ini = target kumulatif - yang sudah disesuaikan
 * refund sebelumnya. Transaksi asli tidak pernah diubah.
 */
export function computeRefundPointAdjustment(input: {
  grandTotal: number;
  pointsEarned: number;
  pointsRedeemed: number;
  priorRefundTotal: number;
  priorEarnedReversed: number;
  priorRedeemedReturned: number;
  thisRefundTotal: number;
  isFullRefund: boolean;
}): RefundPointAdjustment {
  const earned = Math.max(0, Math.trunc(input.pointsEarned));
  const redeemed = Math.max(0, Math.trunc(input.pointsRedeemed));
  if (earned === 0 && redeemed === 0) {
    return { pointsEarnedReversed: 0, pointsRedeemedReturned: 0 };
  }
  const cumulativeRefund = Math.max(0, input.priorRefundTotal) + Math.max(0, input.thisRefundTotal);
  const isFull =
    input.isFullRefund || (input.grandTotal > 0 && cumulativeRefund >= input.grandTotal);
  const targetEarnedReversed = isFull
    ? earned
    : input.grandTotal > 0
      ? Math.round((earned * cumulativeRefund) / input.grandTotal)
      : 0;
  const targetRedeemedReturned = isFull
    ? redeemed
    : input.grandTotal > 0
      ? Math.round((redeemed * cumulativeRefund) / input.grandTotal)
      : 0;
  return {
    pointsEarnedReversed: Math.max(
      0,
      Math.min(earned, targetEarnedReversed) - Math.max(0, input.priorEarnedReversed),
    ),
    pointsRedeemedReturned: Math.max(
      0,
      Math.min(redeemed, targetRedeemedReturned) - Math.max(0, input.priorRedeemedReturned),
    ),
  };
}

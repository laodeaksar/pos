import type { PaymentMethod } from '@/lib/db/schema';

export const CASH_ROUNDING_STEP = 100;

export interface CashRoundingResult {
  payableTotal: number;
  roundingAmount: number;
}

/**
 * Pembulatan kelipatan Rp100 terdekat khusus pembayaran tunai lunas tunggal.
 * Non-tunai, pembayaran campuran, atau utang pelanggan tidak dibulatkan.
 */
export function computeCashRounding(
  grandTotal: number,
  options: {
    enabled: boolean;
    paymentMethod: PaymentMethod;
    isSplitPayment?: boolean;
    creditMode?: boolean;
  },
): CashRoundingResult {
  const safeTotal = Math.max(0, Math.trunc(grandTotal));
  if (
    !options.enabled ||
    options.paymentMethod !== 'cash' ||
    options.isSplitPayment ||
    options.creditMode ||
    safeTotal === 0
  ) {
    return { payableTotal: safeTotal, roundingAmount: 0 };
  }
  const payableTotal = Math.max(
    0,
    Math.round(safeTotal / CASH_ROUNDING_STEP) * CASH_ROUNDING_STEP,
  );
  return {
    payableTotal,
    roundingAmount: payableTotal - safeTotal,
  };
}

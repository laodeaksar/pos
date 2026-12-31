import type { PaymentMethod, TransactionPaymentRecord } from '@/lib/db/schema';
import { formatRupiah } from '@/lib/format';

export interface SplitPaymentLegInput {
  paymentMethod: PaymentMethod;
  amountApplied: number;
  amountReceived?: number;
  proofChecked?: boolean;
  paymentReference?: string;
}

export interface NormalizedSplitPaymentResult {
  primaryPaymentMethod: PaymentMethod;
  totalApplied: number;
  totalReceived: number;
  changeAmount: number;
  creditAmount: number;
  legs: Array<{
    paymentMethod: PaymentMethod;
    amountApplied: number;
    amountReceived: number;
    paymentReference: string | null;
  }>;
}

export const MAX_SPLIT_PAYMENT_LEGS = 3;

export function validateAndNormalizeSplitPayments(
  legs: SplitPaymentLegInput[],
  grandTotal: number,
  options: { allowCreditRemainder?: boolean } = {},
): NormalizedSplitPaymentResult {
  if (!Number.isSafeInteger(grandTotal) || grandTotal < 0) {
    throw new Error('Total transaksi tidak valid untuk pembayaran campuran.');
  }

  if (!Array.isArray(legs) || legs.length < 2) {
    throw new Error('Pembayaran campuran membutuhkan minimal 2 metode pembayaran.');
  }
  if (legs.length > MAX_SPLIT_PAYMENT_LEGS) {
    throw new Error(`Pembayaran campuran maksimal ${MAX_SPLIT_PAYMENT_LEGS} metode pembayaran.`);
  }

  let totalApplied = 0;
  let totalReceived = 0;
  let changeAmount = 0;
  let primaryPaymentMethod: PaymentMethod = legs[0]!.paymentMethod;
  let primaryAmount = -1;

  const normalizedLegs: NormalizedSplitPaymentResult['legs'] = [];
  const seenMethods = new Set<PaymentMethod>();

  for (let i = 0; i < legs.length; i++) {
    const leg = legs[i]!;
    if (seenMethods.has(leg.paymentMethod)) {
      throw new Error('Setiap baris pembayaran campuran harus memakai metode yang berbeda.');
    }
    seenMethods.add(leg.paymentMethod);

    if (!Number.isSafeInteger(leg.amountApplied) || leg.amountApplied <= 0) {
      throw new Error(`Nominal metode ke-${i + 1} harus bilangan bulat lebih dari 0.`);
    }

    const rawReceived =
      leg.paymentMethod === 'cash'
        ? (leg.amountReceived ?? leg.amountApplied)
        : leg.amountApplied;

    if (!Number.isSafeInteger(rawReceived) || rawReceived < 0) {
      throw new Error(`Uang diterima metode ke-${i + 1} harus bilangan bulat minimal 0.`);
    }

    if (leg.paymentMethod === 'cash') {
      if (rawReceived < leg.amountApplied) {
        throw new Error(
          `Uang tunai diterima (${formatRupiah(rawReceived)}) kurang dari nominal tunai (${formatRupiah(leg.amountApplied)}).`,
        );
      }
      changeAmount += rawReceived - leg.amountApplied;
    } else {
      if (!leg.proofChecked) {
        throw new Error(
          `Pastikan bukti pembayaran ${
            leg.paymentMethod === 'qris_manual' ? 'QRIS' : 'transfer bank'
          } pada pembayaran campuran sudah diperiksa.`,
        );
      }
    }

    totalApplied += leg.amountApplied;
    totalReceived += rawReceived;

    if (leg.amountApplied > primaryAmount) {
      primaryAmount = leg.amountApplied;
      primaryPaymentMethod = leg.paymentMethod;
    }

    normalizedLegs.push({
      paymentMethod: leg.paymentMethod,
      amountApplied: leg.amountApplied,
      amountReceived: rawReceived,
      paymentReference: leg.paymentReference?.trim() || null,
    });
  }

  let creditAmount = 0;
  if (options.allowCreditRemainder) {
    if (totalApplied >= grandTotal) {
      throw new Error(
        'Jumlah pembayaran campuran sudah mencapai total; matikan mode utang untuk transaksi lunas.',
      );
    }
    creditAmount = grandTotal - totalApplied;
  } else if (totalApplied !== grandTotal) {
    const diff = grandTotal - totalApplied;
    throw new Error(
      diff > 0
        ? `Total pembayaran campuran kurang ${formatRupiah(diff)} dari tagihan.`
        : `Total pembayaran campuran melebihi tagihan sebesar ${formatRupiah(Math.abs(diff))}.`,
    );
  }

  return {
    primaryPaymentMethod,
    totalApplied,
    totalReceived,
    changeAmount,
    creditAmount,
    legs: normalizedLegs,
  };
}

export interface SplitRefundAllocation {
  paymentMethod: PaymentMethod;
  amount: number;
}

/**
 * Membagi nominal refund secara otomatis proporsional sesuai porsi metode
 * bayar awal (integer Rupiah deterministik; sisa pembulatan masuk ke metode
 * terakhir dan setiap metode dibatasi tidak melebihi porsi awalnya).
 */
export function allocateSplitRefundByMethod(
  payments: ReadonlyArray<Pick<TransactionPaymentRecord, 'payment_method' | 'amount_applied'>>,
  refundAmount: number,
): SplitRefundAllocation[] {
  const safeRefund = Math.max(0, Math.trunc(refundAmount));
  if (safeRefund === 0 || payments.length === 0) return [];

  const totalApplied = payments.reduce(
    (sum, leg) => sum + Math.max(0, Math.trunc(leg.amount_applied)),
    0,
  );
  if (totalApplied === 0) return [];

  const targetRefund = Math.min(safeRefund, totalApplied);
  const allocations: SplitRefundAllocation[] = payments.map((leg) => ({
    paymentMethod: leg.payment_method,
    amount: 0,
  }));

  let assigned = 0;
  for (let i = 0; i < payments.length; i++) {
    const share = Math.max(0, Math.trunc(payments[i]!.amount_applied));
    const rawPortion =
      i === payments.length - 1
        ? targetRefund - assigned
        : Math.floor((targetRefund * share) / totalApplied);
    const capped = Math.min(share, Math.max(0, rawPortion));
    allocations[i]!.amount = capped;
    assigned += capped;
  }

  // Pastikan sisa akibat capping (bila ada) dialokasikan ke leg yang masih punya ruang.
  let remainder = targetRefund - assigned;
  if (remainder > 0) {
    for (let i = payments.length - 1; i >= 0 && remainder > 0; i--) {
      const share = Math.max(0, Math.trunc(payments[i]!.amount_applied));
      const room = share - allocations[i]!.amount;
      if (room <= 0) continue;
      const add = Math.min(room, remainder);
      allocations[i]!.amount += add;
      remainder -= add;
    }
  }

  return allocations.filter((item) => item.amount > 0);
}

/** Mengagregasi total refund per metode bayar untuk satu atau lebih refund bertahap. */
export function aggregateSplitRefundsByMethod(
  payments: ReadonlyArray<Pick<TransactionPaymentRecord, 'payment_method' | 'amount_applied'>>,
  refundAmounts: ReadonlyArray<number>,
): SplitRefundAllocation[] {
  if (payments.length === 0 || refundAmounts.length === 0) return [];
  const totalRefund = refundAmounts.reduce((sum, amt) => sum + Math.max(0, Math.trunc(amt)), 0);
  return allocateSplitRefundByMethod(payments, totalRefund);
}

export function buildSplitPaymentRecords(
  normalized: NormalizedSplitPaymentResult,
  transactionId: string,
  createdAt: string,
  generateId: () => string,
): TransactionPaymentRecord[] {
  return normalized.legs.map((leg) => ({
    id: generateId(),
    transaction_id: transactionId,
    payment_method: leg.paymentMethod,
    amount_applied: leg.amountApplied,
    amount_received: leg.amountReceived,
    payment_reference: leg.paymentReference,
    created_at: createdAt,
  }));
}

export interface SupplierReturnSplit {
  debtReductionAmount: number;
  refundAmount: number;
}

/**
 * Membagi nilai retur barang supplier ke pengurangan sisa utang terlebih dahulu.
 * Bila utang sudah lunas atau nilai retur lebih besar dari sisa utang, selisihnya
 * dicatat sebagai pengembalian dana dari supplier.
 */
export function computeSupplierReturnSplit(
  returnTotal: number,
  currentOutstanding: number,
): SupplierReturnSplit {
  const safeTotal = Math.max(0, Math.trunc(returnTotal));
  const safeOutstanding = Math.max(0, Math.trunc(currentOutstanding));
  const debtReductionAmount = Math.min(safeTotal, safeOutstanding);
  const refundAmount = Math.max(0, safeTotal - debtReductionAmount);
  return { debtReductionAmount, refundAmount };
}

import type {
  SupplierPaymentRecord,
  SupplierPurchaseRecord,
  SupplierPurchaseStatus,
} from '@/lib/db/schema';

/**
 * Aturan pembelian supplier (fitur `supplier_purchases`, status stabil, mati
 * secara bawaan, khusus Admin):
 *
 * - Pembelian tercatat menambah stok lewat `stock_movements` alasan
 *   `purchase` dan menyimpan harga beli per item; harga beli terakhir
 *   produk (`products.last_purchase_cost`) mengikuti item pembelian
 *   paling akhir agar kelak dapat dipakai menghitung margin.
 * - Sisa belum lunas adalah utang supplier: `outstanding_amount` =
 *   total pembelian dikurangi seluruh pembayaran tercatat
 *   (`supplier_payments`, append-only). Pembayaran melebihi sisa
 *   ditolak klien maupun server.
 * - Pembelian yang sudah tercatat tidak dapat diubah atau dihapus
 *   (riwayat stok/utang tidak diubah diam-diam). Koreksi kesalahan
 *   dilakukan lewat penyesuaian stok manual Admin beralasan dan/atau
 *   pembelian baru; pembayaran yang sudah tercatat juga tidak diubah.
 */

export function supplierPurchaseStatusFor(
  totalAmount: number,
  outstandingAmount: number,
): SupplierPurchaseStatus {
  if (outstandingAmount <= 0) return 'settled';
  if (outstandingAmount < totalAmount) return 'partially_paid';
  return 'unpaid';
}

/** Sisa utang supplier terhitung dari total dikurangi seluruh pembayaran. */
export function computeSupplierOutstanding(
  totalAmount: number,
  payments: Array<Pick<SupplierPaymentRecord, 'amount'>>,
): number {
  const paid = payments.reduce((sum, payment) => sum + Math.max(0, payment.amount), 0);
  return Math.max(0, totalAmount - paid);
}

export function formatSupplierPurchaseStatusLabel(status: SupplierPurchaseStatus): string {
  switch (status) {
    case 'unpaid':
      return 'Belum Lunas';
    case 'partially_paid':
      return 'Sebagian';
    case 'settled':
      return 'Lunas';
  }
}

export interface SupplierDebtSummary {
  supplierId: string;
  supplierName: string;
  purchaseCount: number;
  settledCount: number;
  unsettledCount: number;
  totalAmount: number;
  outstandingTotal: number;
}

export interface SupplierPurchaseSummary {
  /** Total sisa utang supplier yang belum lunas. */
  totalOutstanding: number;
  totalAmount: number;
  unsettledCount: number;
  settledCount: number;
  perSupplier: SupplierDebtSummary[];
}

/** Ringkasan utang supplier per supplier, terpisah dari laporan penjualan. */
export function buildSupplierPurchaseSummary(
  purchases: SupplierPurchaseRecord[],
): SupplierPurchaseSummary {
  const bySupplier = new Map<string, SupplierDebtSummary>();
  for (const purchase of purchases) {
    const row = bySupplier.get(purchase.supplier_id) ?? {
      supplierId: purchase.supplier_id,
      supplierName: purchase.supplier_name_snapshot,
      purchaseCount: 0,
      settledCount: 0,
      unsettledCount: 0,
      totalAmount: 0,
      outstandingTotal: 0,
    };
    row.purchaseCount += 1;
    row.totalAmount += purchase.total_amount;
    row.outstandingTotal += purchase.outstanding_amount;
    if (purchase.status === 'settled') row.settledCount += 1;
    else row.unsettledCount += 1;
    bySupplier.set(purchase.supplier_id, row);
  }
  return {
    totalOutstanding: purchases.reduce((sum, purchase) => sum + purchase.outstanding_amount, 0),
    totalAmount: purchases.reduce((sum, purchase) => sum + purchase.total_amount, 0),
    unsettledCount: purchases.filter((purchase) => purchase.status !== 'settled').length,
    settledCount: purchases.filter((purchase) => purchase.status === 'settled').length,
    perSupplier: Array.from(bySupplier.values()).sort(
      (a, b) =>
        b.outstandingTotal - a.outstandingTotal ||
        a.supplierName.localeCompare(b.supplierName, 'id'),
    ),
  };
}

import type {
  ProductRecord,
  RefundRecord,
  TransactionItemRecord,
  TransactionRecord,
  UserCacheRecord,
} from '@/lib/db/schema';

/**
 * Laporan lanjutan (fitur `advanced_reports`, status stabil, mati secara bawaan):
 * murni membaca data lokal yang sudah ada (transaksi, item, refund,
 * produk, pengguna tersimpan), tanpa tabel/migrasi/sinkronisasi baru.
 * Selama saklar mati tab Laporan Lanjutan tidak dirender dan laporan
 * harian MVP tidak berubah.
 *
 * Definisi perhitungan (semua fungsi di berkas ini murni dan teruji):
 *
 * - Periode adalah rentang tanggal lokal perangkat yang inklusif
 *   (`startDateKey` s.d. `endDateKey`, format `YYYY-MM-DD`). Transaksi
 *   masuk periode bila tanggal lokal `created_at`-nya di dalam rentang;
 *   jam penjualan juga memakai zona waktu perangkat.
 * - Refund diatribusikan ke transaksi asalnya (tanggal, jam, kasir, dan
 *   produk transaksi itu), sama seperti laporan harian MVP, walau refund
 *   dicatat pada hari lain. Jadi angka bersih periode selalu
 *   "penjualan periode dikurangi refund atas penjualan itu".
 * - Produk terlaris: qty bersih = qty terjual - qty direfund; omzet
 *   bersih = jumlah `line_total` item - nominal refund item (dijepit
 *   per item agar tidak negatif). `line_total` sudah sesudah diskon per
 *   item, tetapi diskon per transaksi dan pajak tidak dialokasikan ke
 *   produk.
 * - Margin per produk hanya dihitung bila harga beli terakhir produk
 *   (`products.last_purchase_cost`, dari pembelian supplier tercatat)
 *   tersedia: margin = omzet bersih - qty bersih x harga beli terakhir.
 *   Harga jual rata-rata = omzet bersih / qty bersih (dibulatkan ke
 *   Rupiah terdekat). Bila harga beli tidak ada, margin `null` dan UI
 *   menampilkan "tidak tersedia" — tidak pernah mengarang angka. Karena
 *   memakai harga beli terakhir (bukan harga beli historis saat stok
 *   terjual dibeli), margin adalah perkiraan, bukan laba akuntansi.
 * - Penjualan per jam/kasir: total bersih = `grand_total` transaksi
 *   pada jam/kasir itu dikurangi refund atas transaksi tersebut
 *   (dijepit tidak negatif per transaksi).
 * - Prediksi stok menipis sederhana: rata-rata penjualan harian =
 *   qty bersih terjual selama periode / jumlah hari kalender periode;
 *   perkiraan hari stok habis = stok saat ini / rata-rata harian.
 *   Produk aktif tanpa penjualan bersih pada periode ditandai
 *   `no_sales_data` (perkiraan `null`), bukan dianggap aman selamanya.
 */

export interface AdvancedReportPeriod {
  /** Tanggal lokal awal (inklusif), `YYYY-MM-DD`. */
  startDateKey: string;
  /** Tanggal lokal akhir (inklusif), `YYYY-MM-DD`. */
  endDateKey: string;
}

export interface AdvancedProductRow {
  productId: string;
  productName: string;
  sku: string;
  /** Qty terjual sebelum refund. */
  grossQuantity: number;
  refundedQuantity: number;
  /** Qty bersih = terjual - direfund; hanya baris > 0 yang ditampilkan. */
  quantitySold: number;
  /** Omzet sebelum refund (jumlah line_total). */
  grossRevenue: number;
  refundAmount: number;
  /** Omzet bersih setelah refund. */
  netRevenue: number;
  /** Omzet bersih / qty bersih, dibulatkan; null bila qty bersih 0. */
  averageUnitPrice: number | null;
  /** Harga beli terakhir; null = tidak tersedia. */
  lastPurchaseCost: number | null;
  /** Omzet bersih - qty bersih x harga beli terakhir; null bila harga beli tidak ada. */
  margin: number | null;
  /** Margin / omzet bersih x 100 (1 desimal); null bila margin/omzet tidak ada. */
  marginPercent: number | null;
}

export interface AdvancedHourlyRow {
  /** Jam lokal perangkat 0-23. */
  hour: number;
  transactionCount: number;
  grossTotal: number;
  refundTotal: number;
  netTotal: number;
}

export interface AdvancedCashierRow {
  cashierId: string;
  cashierName: string;
  transactionCount: number;
  /** Item bersih terjual (qty - refund). */
  itemsSold: number;
  grossTotal: number;
  refundTotal: number;
  netTotal: number;
}

export type StockForecastStatus = 'no_sales_data' | 'out_of_stock' | 'runs_out_soon' | 'ok';

/** Batas perkiraan habis yang ditandai perlu perhatian (hari). */
export const STOCK_FORECAST_WARNING_DAYS = 7;

export interface StockForecastRow {
  productId: string;
  productName: string;
  sku: string;
  stockOnHand: number;
  lowStockThreshold: number;
  /** Qty bersih terjual selama periode. */
  quantitySold: number;
  /** Qty bersih / hari kalender periode (2 desimal). */
  averageDailySales: number;
  /** Stok / rata-rata harian (1 desimal); null bila tidak ada data penjualan. */
  estimatedDaysLeft: number | null;
  status: StockForecastStatus;
}

export interface AdvancedReportSummary {
  period: AdvancedReportPeriod;
  /** Jumlah hari kalender inklusif pada periode. */
  dayCount: number;
  transactionCount: number;
  grossSales: number;
  refundTotal: number;
  netSales: number;
  /** Terlaris dulu: qty bersih desc, lalu omzet bersih desc. */
  products: AdvancedProductRow[];
  /** Selalu 24 baris (jam 0-23), termasuk jam tanpa transaksi. */
  hourly: AdvancedHourlyRow[];
  /** Total bersih terbesar dulu. */
  cashiers: AdvancedCashierRow[];
  /**
   * Prediksi stok produk aktif: perkiraan habis tercepat dulu,
   * produk tanpa data penjualan di akhir.
   */
  stockForecast: StockForecastRow[];
  /** Produk dengan perkiraan habis <= 7 hari (termasuk stok sudah 0). */
  runsOutSoonCount: number;
}

type ReportTransaction = Pick<
  TransactionRecord,
  'id' | 'cashier_id' | 'grand_total' | 'created_at'
>;
type ReportItem = Pick<
  TransactionItemRecord,
  'id' | 'transaction_id' | 'product_id' | 'product_name_snapshot' | 'sku_snapshot' | 'quantity' | 'line_total'
>;
type ReportRefund = Pick<RefundRecord, 'transaction_id' | 'refund_total' | 'items'>;
type ReportProduct = Pick<
  ProductRecord,
  'id' | 'name' | 'sku' | 'stock_on_hand' | 'low_stock_threshold' | 'is_active' | 'deleted_at' | 'last_purchase_cost'
>;
type ReportCashier = Pick<UserCacheRecord, 'id' | 'name'>;

export interface AdvancedReportInput {
  period: AdvancedReportPeriod;
  transactions: readonly ReportTransaction[];
  items: readonly ReportItem[];
  refunds: readonly ReportRefund[];
  products: readonly ReportProduct[];
  /** Nama kasir dari cache pengguna lokal; boleh kosong. */
  cashiers?: readonly ReportCashier[];
}

function localDateKey(date: Date): string {
  const yyyy = date.getFullYear();
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const dd = String(date.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

function parseDateKey(dateKey: string): { year: number; month: number; day: number } | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateKey);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const probe = new Date(year, month - 1, day);
  if (
    probe.getFullYear() !== year ||
    probe.getMonth() !== month - 1 ||
    probe.getDate() !== day
  ) {
    return null;
  }
  return { year, month, day };
}

/** Menggeser kunci tanggal lokal sejumlah hari (negatif = mundur). */
export function shiftAdvancedReportDateKey(dateKey: string, deltaDays: number): string {
  const parsed = parseDateKey(dateKey);
  if (!parsed) return dateKey;
  return localDateKey(new Date(parsed.year, parsed.month - 1, parsed.day + deltaDays));
}

/**
 * Periode `days` hari kalender yang berakhir pada `endDateKey`
 * (mis. 7 = tanggal terpilih dan 6 hari sebelumnya).
 */
export function resolveAdvancedReportPeriod(
  endDateKey: string,
  days: number,
): AdvancedReportPeriod {
  const safeDays = Math.max(1, Math.trunc(days) || 1);
  return {
    startDateKey: shiftAdvancedReportDateKey(endDateKey, -(safeDays - 1)),
    endDateKey,
  };
}

/** Jumlah hari kalender inklusif; periode terbalik/tidak valid dianggap 1 hari. */
export function countAdvancedReportDays(period: AdvancedReportPeriod): number {
  const start = parseDateKey(period.startDateKey);
  const end = parseDateKey(period.endDateKey);
  if (!start || !end) return 1;
  // UTC tengah hari agar selisih hari tidak digeser DST zona perangkat.
  const startUtc = Date.UTC(start.year, start.month - 1, start.day, 12);
  const endUtc = Date.UTC(end.year, end.month - 1, end.day, 12);
  const diff = Math.round((endUtc - startUtc) / 86_400_000);
  return diff >= 0 ? diff + 1 : 1;
}

function normalizePeriod(period: AdvancedReportPeriod): AdvancedReportPeriod {
  if (
    parseDateKey(period.startDateKey) &&
    parseDateKey(period.endDateKey) &&
    period.startDateKey > period.endDateKey
  ) {
    return { startDateKey: period.endDateKey, endDateKey: period.startDateKey };
  }
  return period;
}

function roundTo(value: number, decimals: number): number {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

function safeNonNegativeInt(value: number): number {
  return Number.isFinite(value) ? Math.max(0, Math.trunc(value)) : 0;
}

export function buildAdvancedReport(input: AdvancedReportInput): AdvancedReportSummary {
  const period = normalizePeriod(input.period);
  const dayCount = countAdvancedReportDays(period);

  const periodTransactions = input.transactions.filter((tx) => {
    const created = new Date(tx.created_at);
    if (Number.isNaN(created.getTime())) return false;
    const key = localDateKey(created);
    return key >= period.startDateKey && key <= period.endDateKey;
  });
  const txById = new Map(periodTransactions.map((tx) => [tx.id, tx]));

  const refundTotalByTx = new Map<string, number>();
  const refundedQtyByItemId = new Map<string, number>();
  const refundedAmountByItemId = new Map<string, number>();
  for (const refund of input.refunds) {
    if (!txById.has(refund.transaction_id)) continue;
    refundTotalByTx.set(
      refund.transaction_id,
      (refundTotalByTx.get(refund.transaction_id) ?? 0) + safeNonNegativeInt(refund.refund_total),
    );
    for (const refundItem of refund.items ?? []) {
      refundedQtyByItemId.set(
        refundItem.transaction_item_id,
        (refundedQtyByItemId.get(refundItem.transaction_item_id) ?? 0) +
          safeNonNegativeInt(refundItem.quantity),
      );
      refundedAmountByItemId.set(
        refundItem.transaction_item_id,
        (refundedAmountByItemId.get(refundItem.transaction_item_id) ?? 0) +
          safeNonNegativeInt(refundItem.refund_amount),
      );
    }
  }

  const productById = new Map(input.products.map((product) => [product.id, product]));
  const cashierNameById = new Map(
    (input.cashiers ?? []).map((cashier) => [cashier.id, cashier.name]),
  );

  // --- Agregasi per produk (terlaris + margin) ---
  interface ProductAgg {
    productId: string;
    productName: string;
    sku: string;
    grossQuantity: number;
    refundedQuantity: number;
    grossRevenue: number;
    refundAmount: number;
  }
  const productAgg = new Map<string, ProductAgg>();
  const netQtyByProduct = new Map<string, number>();
  const netItemsByTx = new Map<string, number>();

  for (const item of input.items) {
    if (!txById.has(item.transaction_id)) continue;
    const quantity = safeNonNegativeInt(item.quantity);
    const lineTotal = safeNonNegativeInt(item.line_total);
    const refundedQty = Math.min(quantity, refundedQtyByItemId.get(item.id) ?? 0);
    const refundedAmount = Math.min(lineTotal, refundedAmountByItemId.get(item.id) ?? 0);
    const netQty = quantity - refundedQty;

    netItemsByTx.set(item.transaction_id, (netItemsByTx.get(item.transaction_id) ?? 0) + netQty);
    netQtyByProduct.set(item.product_id, (netQtyByProduct.get(item.product_id) ?? 0) + netQty);

    const existing = productAgg.get(item.product_id);
    if (existing) {
      existing.grossQuantity += quantity;
      existing.refundedQuantity += refundedQty;
      existing.grossRevenue += lineTotal;
      existing.refundAmount += refundedAmount;
    } else {
      productAgg.set(item.product_id, {
        productId: item.product_id,
        productName: item.product_name_snapshot,
        sku: item.sku_snapshot,
        grossQuantity: quantity,
        refundedQuantity: refundedQty,
        grossRevenue: lineTotal,
        refundAmount: refundedAmount,
      });
    }
  }

  const products: AdvancedProductRow[] = [...productAgg.values()]
    .map((agg) => {
      const quantitySold = agg.grossQuantity - agg.refundedQuantity;
      const netRevenue = Math.max(0, agg.grossRevenue - agg.refundAmount);
      const rawCost = productById.get(agg.productId)?.last_purchase_cost;
      const lastPurchaseCost =
        rawCost !== null && rawCost !== undefined && Number.isFinite(rawCost) && rawCost >= 0
          ? Math.trunc(rawCost)
          : null;
      const margin =
        lastPurchaseCost === null ? null : netRevenue - quantitySold * lastPurchaseCost;
      return {
        productId: agg.productId,
        productName: agg.productName,
        sku: agg.sku,
        grossQuantity: agg.grossQuantity,
        refundedQuantity: agg.refundedQuantity,
        quantitySold,
        grossRevenue: agg.grossRevenue,
        refundAmount: agg.refundAmount,
        netRevenue,
        averageUnitPrice: quantitySold > 0 ? Math.round(netRevenue / quantitySold) : null,
        lastPurchaseCost,
        margin,
        marginPercent:
          margin === null || netRevenue <= 0 ? null : roundTo((margin / netRevenue) * 100, 1),
      };
    })
    .filter((row) => row.quantitySold > 0)
    .sort(
      (a, b) =>
        b.quantitySold - a.quantitySold ||
        b.netRevenue - a.netRevenue ||
        a.productName.localeCompare(b.productName, 'id-ID'),
    );

  // --- Per jam (zona waktu perangkat) dan per kasir ---
  const hourly: AdvancedHourlyRow[] = Array.from({ length: 24 }, (_, hour) => ({
    hour,
    transactionCount: 0,
    grossTotal: 0,
    refundTotal: 0,
    netTotal: 0,
  }));
  const cashierAgg = new Map<string, AdvancedCashierRow>();

  let grossSales = 0;
  let refundTotal = 0;
  let netSales = 0;

  for (const tx of periodTransactions) {
    const gross = safeNonNegativeInt(tx.grand_total);
    const refunded = refundTotalByTx.get(tx.id) ?? 0;
    const net = Math.max(0, gross - refunded);
    grossSales += gross;
    refundTotal += refunded;
    netSales += net;

    const hourRow = hourly[new Date(tx.created_at).getHours()]!;
    hourRow.transactionCount += 1;
    hourRow.grossTotal += gross;
    hourRow.refundTotal += refunded;
    hourRow.netTotal += net;

    const cashierRow = cashierAgg.get(tx.cashier_id) ?? {
      cashierId: tx.cashier_id,
      cashierName:
        cashierNameById.get(tx.cashier_id) ?? `Kasir (${tx.cashier_id.slice(0, 8)})`,
      transactionCount: 0,
      itemsSold: 0,
      grossTotal: 0,
      refundTotal: 0,
      netTotal: 0,
    };
    cashierRow.transactionCount += 1;
    cashierRow.itemsSold += netItemsByTx.get(tx.id) ?? 0;
    cashierRow.grossTotal += gross;
    cashierRow.refundTotal += refunded;
    cashierRow.netTotal += net;
    cashierAgg.set(tx.cashier_id, cashierRow);
  }

  const cashiers = [...cashierAgg.values()].sort(
    (a, b) => b.netTotal - a.netTotal || a.cashierName.localeCompare(b.cashierName, 'id-ID'),
  );

  // --- Prediksi stok menipis (produk aktif saja) ---
  const stockForecast: StockForecastRow[] = input.products
    .filter((product) => product.is_active && !product.deleted_at)
    .map((product) => {
      const quantitySold = Math.max(0, netQtyByProduct.get(product.id) ?? 0);
      const stockOnHand = Number.isFinite(product.stock_on_hand)
        ? Math.trunc(product.stock_on_hand)
        : 0;
      const averageDailySalesRaw = quantitySold / dayCount;
      const estimatedDaysLeft =
        quantitySold > 0
          ? roundTo(Math.max(0, stockOnHand) / averageDailySalesRaw, 1)
          : null;
      const status: StockForecastStatus =
        quantitySold <= 0
          ? 'no_sales_data'
          : stockOnHand <= 0
            ? 'out_of_stock'
            : estimatedDaysLeft !== null && estimatedDaysLeft <= STOCK_FORECAST_WARNING_DAYS
              ? 'runs_out_soon'
              : 'ok';
      return {
        productId: product.id,
        productName: product.name,
        sku: product.sku,
        stockOnHand,
        lowStockThreshold: safeNonNegativeInt(product.low_stock_threshold),
        quantitySold,
        averageDailySales: roundTo(averageDailySalesRaw, 2),
        estimatedDaysLeft,
        status,
      };
    })
    .sort((a, b) => {
      if (a.estimatedDaysLeft === null && b.estimatedDaysLeft === null) {
        return (
          a.stockOnHand - b.stockOnHand ||
          a.productName.localeCompare(b.productName, 'id-ID')
        );
      }
      if (a.estimatedDaysLeft === null) return 1;
      if (b.estimatedDaysLeft === null) return -1;
      return (
        a.estimatedDaysLeft - b.estimatedDaysLeft ||
        a.productName.localeCompare(b.productName, 'id-ID')
      );
    });

  return {
    period,
    dayCount,
    transactionCount: periodTransactions.length,
    grossSales,
    refundTotal,
    netSales,
    products,
    hourly,
    cashiers,
    stockForecast,
    runsOutSoonCount: stockForecast.filter(
      (row) => row.status === 'out_of_stock' || row.status === 'runs_out_soon',
    ).length,
  };
}

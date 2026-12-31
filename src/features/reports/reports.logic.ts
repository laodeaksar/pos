import type {
  DailyExpenseRecord,
  PaymentMethod,
  RefundRecord,
  TransactionItemRecord,
  TransactionPaymentRecord,
  TransactionRecord,
} from '@/lib/db/schema';
import {
  formatDateTimeId,
  formatPaymentMethodLabel,
  formatSyncStatusLabel,
  formatTransactionStatusLabel,
} from '@/lib/format';
import { allocateSplitRefundByMethod } from '@/features/pos/split-payment.logic';

export interface DailyPaymentBreakdownRow {
  method: PaymentMethod;
  label: string;
  transactionCount: number;
  grossTotal: number;
  refundTotal: number;
  netTotal: number;
}

export interface DailyTopProductRow {
  productId: string;
  productName: string;
  sku: string;
  quantitySold: number;
  revenueTotal: number;
}

export interface DailyReportTransactionRow {
  transaction: TransactionRecord;
  itemCount: number;
  refundTotal: number;
  netTotal: number;
  items: TransactionItemRecord[];
  refunds: RefundRecord[];
}

export interface DailySyncBreakdown {
  total: number;
  pending: number;
  synced: number;
  failed: number;
}

export interface DailyReportSummary {
  dateKey: string;
  transactionCount: number;
  completedCount: number;
  partiallyRefundedCount: number;
  refundedCount: number;
  totalItemsSold: number;
  grossSales: number;
  discountTotal: number;
  taxTotal: number;
  refundTotal: number;
  netSales: number;
  paymentBreakdown: DailyPaymentBreakdownRow[];
  syncSummary: DailySyncBreakdown;
  topProducts: DailyTopProductRow[];
  rows: DailyReportTransactionRow[];
}

const PAYMENT_METHOD_ORDER: PaymentMethod[] = ['cash', 'bank_transfer_manual', 'qris_manual'];

/**
 * Mengubah Date atau ISO UTC string menjadi kunci tanggal lokal `YYYY-MM-DD`.
 * Semua waktu disimpan UTC, namun dikelompokkan per hari mengikuti zona waktu perangkat kasir.
 */
export function getLocalDateKey(input: Date | string = new Date()): string {
  const date = typeof input === 'string' ? new Date(input) : input;
  if (Number.isNaN(date.getTime())) return '';
  const yyyy = date.getFullYear();
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const dd = String(date.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

export function shiftLocalDateKey(dateKey: string, deltaDays: number): string {
  const parts = dateKey.split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => Number.isNaN(n))) {
    return getLocalDateKey(new Date());
  }
  const date = new Date(parts[0]!, parts[1]! - 1, parts[2]! + deltaDays);
  return getLocalDateKey(date);
}

/**
 * Fungsi murni (dapat diuji tanpa UI/IndexedDB) untuk menyusun ringkasan laporan harian lokal.
 */
export function buildDailyReportSummary(
  dateKey: string,
  allTransactions: TransactionRecord[],
  allItems: TransactionItemRecord[],
  allRefunds: RefundRecord[],
): DailyReportSummary {
  const dayTransactions = allTransactions
    .filter((tx) => getLocalDateKey(tx.created_at) === dateKey)
    .sort((a, b) => b.created_at.localeCompare(a.created_at));

  const txIdSet = new Set(dayTransactions.map((tx) => tx.id));

  const itemsByTx = new Map<string, TransactionItemRecord[]>();
  for (const item of allItems) {
    if (!txIdSet.has(item.transaction_id)) continue;
    const list = itemsByTx.get(item.transaction_id) ?? [];
    list.push(item);
    itemsByTx.set(item.transaction_id, list);
  }

  const refundsByTx = new Map<string, RefundRecord[]>();
  for (const refund of allRefunds) {
    if (!txIdSet.has(refund.transaction_id)) continue;
    const list = refundsByTx.get(refund.transaction_id) ?? [];
    list.push(refund);
    refundsByTx.set(refund.transaction_id, list);
  }

  const paymentMap = new Map<PaymentMethod, DailyPaymentBreakdownRow>();
  for (const method of PAYMENT_METHOD_ORDER) {
    paymentMap.set(method, {
      method,
      label: formatPaymentMethodLabel(method),
      transactionCount: 0,
      grossTotal: 0,
      refundTotal: 0,
      netTotal: 0,
    });
  }

  const productAgg = new Map<string, DailyTopProductRow>();

  let completedCount = 0;
  let partiallyRefundedCount = 0;
  let refundedCount = 0;
  let grossSales = 0;
  let discountTotal = 0;
  let taxTotal = 0;
  let refundTotal = 0;
  let totalItemsSold = 0;

  const syncSummary: DailySyncBreakdown = {
    total: dayTransactions.length,
    pending: 0,
    synced: 0,
    failed: 0,
  };

  const rows: DailyReportTransactionRow[] = dayTransactions.map((tx) => {
    const txItems = itemsByTx.get(tx.id) ?? [];
    const txRefunds = refundsByTx.get(tx.id) ?? [];

    const txRefundTotal = txRefunds.reduce(
      (sum, r) => sum + Math.max(0, Math.trunc(r.refund_total)),
      0,
    );
    const txNetTotal = Math.max(0, tx.grand_total - txRefundTotal);

    const refundedQtyByItemId = new Map<string, number>();
    const refundedAmountByItemId = new Map<string, number>();
    for (const r of txRefunds) {
      for (const ri of r.items ?? []) {
        refundedQtyByItemId.set(
          ri.transaction_item_id,
          (refundedQtyByItemId.get(ri.transaction_item_id) ?? 0) + ri.quantity,
        );
        refundedAmountByItemId.set(
          ri.transaction_item_id,
          (refundedAmountByItemId.get(ri.transaction_item_id) ?? 0) + ri.refund_amount,
        );
      }
    }

    let txNetQty = 0;
    for (const item of txItems) {
      const refundedQty = Math.min(item.quantity, refundedQtyByItemId.get(item.id) ?? 0);
      const netQty = Math.max(0, item.quantity - refundedQty);
      const refundedAmt = Math.min(item.line_total, refundedAmountByItemId.get(item.id) ?? 0);
      const netRevenue = Math.max(0, item.line_total - refundedAmt);

      txNetQty += netQty;
      if (netQty > 0) {
        const existing = productAgg.get(item.product_id);
        if (existing) {
          existing.quantitySold += netQty;
          existing.revenueTotal += netRevenue;
        } else {
          productAgg.set(item.product_id, {
            productId: item.product_id,
            productName: item.product_name_snapshot,
            sku: item.sku_snapshot,
            quantitySold: netQty,
            revenueTotal: netRevenue,
          });
        }
      }
    }

    if (tx.status === 'completed') completedCount += 1;
    else if (tx.status === 'partially_refunded') partiallyRefundedCount += 1;
    else refundedCount += 1;

    if (tx.sync_status === 'synced') syncSummary.synced += 1;
    else if (tx.sync_status === 'failed') syncSummary.failed += 1;
    else syncSummary.pending += 1;

    grossSales += tx.grand_total;
    discountTotal += tx.discount_total;
    taxTotal += tx.tax_total;
    refundTotal += txRefundTotal;
    totalItemsSold += txNetQty;

    const paymentRow = paymentMap.get(tx.payment_method);
    if (paymentRow) {
      paymentRow.transactionCount += 1;
      paymentRow.grossTotal += tx.grand_total;
      paymentRow.refundTotal += txRefundTotal;
      paymentRow.netTotal += txNetTotal;
    }

    const totalRawUnits = txItems.reduce((sum, i) => sum + i.quantity, 0);

    return {
      transaction: tx,
      itemCount: totalRawUnits,
      refundTotal: txRefundTotal,
      netTotal: txNetTotal,
      items: txItems,
      refunds: txRefunds,
    };
  });

  const topProducts = [...productAgg.values()]
    .sort((a, b) => b.quantitySold - a.quantitySold || b.revenueTotal - a.revenueTotal)
    .slice(0, 8);

  return {
    dateKey,
    transactionCount: dayTransactions.length,
    completedCount,
    partiallyRefundedCount,
    refundedCount,
    totalItemsSold,
    grossSales,
    discountTotal,
    taxTotal,
    refundTotal,
    netSales: Math.max(0, grossSales - refundTotal),
    paymentBreakdown: PAYMENT_METHOD_ORDER.map((m) => paymentMap.get(m)!),
    syncSummary,
    topProducts,
    rows,
  };
}

export function escapeCsvCell(value: string | number | null | undefined): string {
  const raw = value === null || value === undefined ? '' : String(value);
  const str = typeof value === 'number' ? raw : /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/**
 * Menghasilkan konten CSV UTF-8 (dengan BOM agar terbuka rapi di Excel/Google Sheets)
 * secara 100% lokal / offline.
 */
export function generateDailyReportCsv(
  summary: DailyReportSummary,
  storeName: string,
): string {
  const lines: string[] = [];
  const pushRow = (cells: Array<string | number | null | undefined>) => {
    lines.push(cells.map(escapeCsvCell).join(','));
  };

  pushRow(['Laporan Penjualan Harian', storeName]);
  pushRow(['Tanggal', summary.dateKey]);
  pushRow(['Jumlah Transaksi', summary.transactionCount]);
  pushRow(['Total Item Terjual (Bersih)', summary.totalItemsSold]);
  pushRow(['Penjualan Kotor (Rp)', summary.grossSales]);
  pushRow(['Total Diskon (Rp)', summary.discountTotal]);
  pushRow(['Total Pajak (Rp)', summary.taxTotal]);
  pushRow(['Total Refund (Rp)', summary.refundTotal]);
  pushRow(['Penjualan Bersih (Rp)', summary.netSales]);
  pushRow([]);

  pushRow(['Ringkasan per Metode Pembayaran']);
  pushRow(['Metode Pembayaran', 'Jumlah Transaksi', 'Kotor (Rp)', 'Refund (Rp)', 'Bersih (Rp)']);
  for (const pm of summary.paymentBreakdown) {
    pushRow([pm.label, pm.transactionCount, pm.grossTotal, pm.refundTotal, pm.netTotal]);
  }
  pushRow([]);

  pushRow(['Daftar Transaksi']);
  pushRow([
    'Nomor Struk',
    'Waktu',
    'Metode Pembayaran',
    'Status Transaksi',
    'Status Sinkronisasi',
    'Jumlah Item',
    'Subtotal (Rp)',
    'Diskon (Rp)',
    'Pajak (Rp)',
    'Total Awal (Rp)',
    'Refund (Rp)',
    'Total Bersih (Rp)',
    'Referensi Pembayaran',
  ]);

  for (const row of summary.rows) {
    const tx = row.transaction;
    pushRow([
      tx.receipt_number,
      formatDateTimeId(tx.created_at),
      formatPaymentMethodLabel(tx.payment_method),
      formatTransactionStatusLabel(tx.status),
      formatSyncStatusLabel(tx.sync_status),
      row.itemCount,
      tx.subtotal,
      tx.discount_total,
      tx.tax_total,
      tx.grand_total,
      row.refundTotal,
      row.netTotal,
      tx.payment_reference ?? '',
    ]);
  }

  return `\uFEFF${lines.join('\r\n')}`;
}

export interface RangeReportSummary extends DailyReportSummary {
  startDateKey: string;
  endDateKey: string;
  totalExpenses: number;
  expenseCount: number;
  simpleNetProfit: number;
}

/**
 * Menyusun ringkasan laporan untuk rentang tanggal bebas (inklusif)
 * beserta dukungan split payment dan pengurangan pengeluaran harian sederhana.
 */
export function buildRangeReportSummary(
  startDateKey: string,
  endDateKey: string,
  allTransactions: TransactionRecord[],
  allItems: TransactionItemRecord[],
  allRefunds: RefundRecord[],
  splitPayments: TransactionPaymentRecord[] = [],
  expenses: DailyExpenseRecord[] = [],
): RangeReportSummary {
  const low = startDateKey <= endDateKey ? startDateKey : endDateKey;
  const high = startDateKey <= endDateKey ? endDateKey : startDateKey;

  const rangeTransactions = allTransactions
    .filter((tx) => {
      const key = getLocalDateKey(tx.created_at);
      return key >= low && key <= high;
    })
    .sort((a, b) => b.created_at.localeCompare(a.created_at));

  const txIdSet = new Set(rangeTransactions.map((tx) => tx.id));
  const itemsByTx = new Map<string, TransactionItemRecord[]>();
  for (const item of allItems) {
    if (!txIdSet.has(item.transaction_id)) continue;
    const list = itemsByTx.get(item.transaction_id) ?? [];
    list.push(item);
    itemsByTx.set(item.transaction_id, list);
  }
  const refundsByTx = new Map<string, RefundRecord[]>();
  for (const refund of allRefunds) {
    if (!txIdSet.has(refund.transaction_id)) continue;
    const list = refundsByTx.get(refund.transaction_id) ?? [];
    list.push(refund);
    refundsByTx.set(refund.transaction_id, list);
  }
  const paymentsByTx = new Map<string, TransactionPaymentRecord[]>();
  for (const pay of splitPayments) {
    if (!txIdSet.has(pay.transaction_id)) continue;
    const list = paymentsByTx.get(pay.transaction_id) ?? [];
    list.push(pay);
    paymentsByTx.set(pay.transaction_id, list);
  }

  const paymentMap = new Map<PaymentMethod, DailyPaymentBreakdownRow>();
  for (const method of PAYMENT_METHOD_ORDER) {
    paymentMap.set(method, {
      method,
      label: formatPaymentMethodLabel(method),
      transactionCount: 0,
      grossTotal: 0,
      refundTotal: 0,
      netTotal: 0,
    });
  }

  const productAgg = new Map<string, DailyTopProductRow>();
  let completedCount = 0;
  let partiallyRefundedCount = 0;
  let refundedCount = 0;
  let grossSales = 0;
  let discountTotal = 0;
  let taxTotal = 0;
  let refundTotal = 0;
  let totalItemsSold = 0;
  const syncSummary: DailySyncBreakdown = {
    total: rangeTransactions.length,
    pending: 0,
    synced: 0,
    failed: 0,
  };

  const rows: DailyReportTransactionRow[] = rangeTransactions.map((tx) => {
    const txItems = itemsByTx.get(tx.id) ?? [];
    const txRefunds = refundsByTx.get(tx.id) ?? [];
    const txRefundTotal = txRefunds.reduce(
      (sum, r) => sum + Math.max(0, Math.trunc(r.refund_total)),
      0,
    );
    const txNetTotal = Math.max(0, tx.grand_total - txRefundTotal);

    const refundedQtyByItemId = new Map<string, number>();
    const refundedAmountByItemId = new Map<string, number>();
    for (const r of txRefunds) {
      for (const ri of r.items ?? []) {
        refundedQtyByItemId.set(
          ri.transaction_item_id,
          (refundedQtyByItemId.get(ri.transaction_item_id) ?? 0) + ri.quantity,
        );
        refundedAmountByItemId.set(
          ri.transaction_item_id,
          (refundedAmountByItemId.get(ri.transaction_item_id) ?? 0) + ri.refund_amount,
        );
      }
    }

    let txNetQty = 0;
    for (const item of txItems) {
      const refundedQty = Math.min(item.quantity, refundedQtyByItemId.get(item.id) ?? 0);
      const netQty = Math.max(0, item.quantity - refundedQty);
      const refundedAmt = Math.min(item.line_total, refundedAmountByItemId.get(item.id) ?? 0);
      const netRevenue = Math.max(0, item.line_total - refundedAmt);
      txNetQty += netQty;
      if (netQty > 0) {
        const existing = productAgg.get(item.product_id);
        if (existing) {
          existing.quantitySold += netQty;
          existing.revenueTotal += netRevenue;
        } else {
          productAgg.set(item.product_id, {
            productId: item.product_id,
            productName: item.product_name_snapshot,
            sku: item.sku_snapshot,
            quantitySold: netQty,
            revenueTotal: netRevenue,
          });
        }
      }
    }

    if (tx.status === 'completed') completedCount += 1;
    else if (tx.status === 'partially_refunded') partiallyRefundedCount += 1;
    else refundedCount += 1;

    if (tx.sync_status === 'synced') syncSummary.synced += 1;
    else if (tx.sync_status === 'failed') syncSummary.failed += 1;
    else syncSummary.pending += 1;

    grossSales += tx.grand_total;
    discountTotal += tx.discount_total;
    taxTotal += tx.tax_total;
    refundTotal += txRefundTotal;
    totalItemsSold += txNetQty;

    const txPayments = paymentsByTx.get(tx.id);
    if (tx.is_split_payment && txPayments && txPayments.length > 0) {
      const refundByMethod = new Map(
        allocateSplitRefundByMethod(txPayments, txRefundTotal).map((a) => [a.paymentMethod, a.amount]),
      );
      for (const pay of txPayments) {
        const row = paymentMap.get(pay.payment_method);
        if (!row) continue;
        const share = Math.max(0, Math.trunc(pay.amount_applied));
        const refundPortion = refundByMethod.get(pay.payment_method) ?? 0;
        row.transactionCount += 1;
        row.grossTotal += share;
        row.refundTotal += refundPortion;
        row.netTotal += Math.max(0, share - refundPortion);
      }
    } else {
      const paymentRow = paymentMap.get(tx.payment_method);
      if (paymentRow) {
        paymentRow.transactionCount += 1;
        paymentRow.grossTotal += tx.grand_total;
        paymentRow.refundTotal += txRefundTotal;
        paymentRow.netTotal += txNetTotal;
      }
    }

    return {
      transaction: tx,
      itemCount: txItems.reduce((sum, i) => sum + i.quantity, 0),
      refundTotal: txRefundTotal,
      netTotal: txNetTotal,
      items: txItems,
      refunds: txRefunds,
    };
  });

  const activeExpenses = expenses.filter(
    (e) => e.deleted_at === null && e.expense_date >= low && e.expense_date <= high,
  );
  const totalExpenses = activeExpenses.reduce((sum, e) => sum + Math.max(0, Math.trunc(e.amount)), 0);
  const netSales = Math.max(0, grossSales - refundTotal);

  return {
    dateKey: low === high ? low : `${low} s.d. ${high}`,
    startDateKey: low,
    endDateKey: high,
    transactionCount: rangeTransactions.length,
    completedCount,
    partiallyRefundedCount,
    refundedCount,
    totalItemsSold,
    grossSales,
    discountTotal,
    taxTotal,
    refundTotal,
    netSales,
    totalExpenses,
    expenseCount: activeExpenses.length,
    simpleNetProfit: netSales - totalExpenses,
    paymentBreakdown: PAYMENT_METHOD_ORDER.map((m) => paymentMap.get(m)!),
    syncSummary,
    topProducts: [...productAgg.values()]
      .sort((a, b) => b.quantitySold - a.quantitySold || b.revenueTotal - a.revenueTotal)
      .slice(0, 8),
    rows,
  };
}

export function generateRangeReportCsv(
  summary: RangeReportSummary,
  storeName: string,
  expenses: DailyExpenseRecord[] = [],
): string {
  const base = generateDailyReportCsv(summary, storeName).replace(/^\uFEFF/, '');
  const lines = [base];
  lines.push('');
  lines.push(
    [
      'Total Pengeluaran Operasional (Rp)',
      summary.totalExpenses,
    ]
      .map(escapeCsvCell)
      .join(','),
  );
  lines.push(
    [
      'Laba Operasional Sederhana (Penjualan Bersih - Pengeluaran)',
      summary.simpleNetProfit,
    ]
      .map(escapeCsvCell)
      .join(','),
  );
  if (expenses.length > 0) {
    lines.push('');
    lines.push('Rincian Pengeluaran Harian');
    lines.push(['Tanggal', 'Kategori', 'Metode Bayar', 'Nominal (Rp)', 'Keterangan'].join(','));
    for (const exp of expenses) {
      if (exp.deleted_at !== null) continue;
      lines.push(
        [
          exp.expense_date,
          exp.category,
          formatPaymentMethodLabel(exp.payment_method),
          exp.amount,
          exp.note,
        ]
          .map(escapeCsvCell)
          .join(','),
      );
    }
  }
  return `\uFEFF${lines.join('\r\n')}`;
}

export interface DailyTrendPoint {
  dateKey: string;
  label: string;
  transactionCount: number;
  grossSales: number;
  refundTotal: number;
  netSales: number;
  expenses: number;
}

export interface ReportInsights {
  dayCount: number;
  averageOrderValue: number;
  averageDailySales: number;
  refundRatePercent: number;
  expenseRatioPercent: number;
  peakDay: DailyTrendPoint | null;
}

/** Label nominal ringkas untuk sumbu grafik (mis. 0, 50rb, 1,2jt). */
export function formatCompactRupiah(amount: number): string {
  const safe = Number.isFinite(amount) ? Math.trunc(amount) : 0;
  const abs = Math.abs(safe);
  const sign = safe < 0 ? '-' : '';
  if (abs >= 1_000_000_000) {
    const val = (abs / 1_000_000_000).toFixed(abs >= 10_000_000_000 ? 0 : 1).replace('.', ',');
    return `${sign}${val.replace(/,0$/, '')}M`;
  }
  if (abs >= 1_000_000) {
    const val = (abs / 1_000_000).toFixed(abs >= 10_000_000 ? 0 : 1).replace('.', ',');
    return `${sign}${val.replace(/,0$/, '')}jt`;
  }
  if (abs >= 1_000) {
    const val = (abs / 1_000).toFixed(abs >= 100_000 ? 0 : 1).replace('.', ',');
    return `${sign}${val.replace(/,0$/, '')}rb`;
  }
  return `${sign}${abs}`;
}

function enumerateDateKeys(startDateKey: string, endDateKey: string, maxDays = 62): string[] {
  const low = startDateKey <= endDateKey ? startDateKey : endDateKey;
  const high = startDateKey <= endDateKey ? endDateKey : startDateKey;
  const keys: string[] = [];
  let cursor = low;
  while (cursor <= high && keys.length < maxDays) {
    keys.push(cursor);
    const next = shiftLocalDateKey(cursor, 1);
    if (next === cursor) break;
    cursor = next;
  }
  return keys;
}

function shortDayAxisLabel(dateKey: string): string {
  const parts = dateKey.split('-');
  if (parts.length !== 3) return dateKey;
  return `${Number(parts[2])}/${Number(parts[1])}`;
}

/**
 * Menyusun deret tren harian lengkap (tanpa celah tanggal) untuk grafik
 * Penjualan Bersih vs Pengeluaran Operasional.
 */
export function buildSalesTrendSeries(params: {
  startDateKey: string;
  endDateKey: string;
  rows: DailyReportTransactionRow[];
  expenses?: DailyExpenseRecord[];
}): DailyTrendPoint[] {
  const keys = enumerateDateKeys(params.startDateKey, params.endDateKey);
  const byDate = new Map<string, DailyTrendPoint>();
  for (const key of keys) {
    byDate.set(key, {
      dateKey: key,
      label: shortDayAxisLabel(key),
      transactionCount: 0,
      grossSales: 0,
      refundTotal: 0,
      netSales: 0,
      expenses: 0,
    });
  }

  for (const row of params.rows) {
    const key = getLocalDateKey(row.transaction.created_at);
    const point = byDate.get(key);
    if (!point) continue;
    point.transactionCount += 1;
    point.grossSales += row.transaction.grand_total;
    point.refundTotal += row.refundTotal;
    point.netSales += row.netTotal;
  }

  for (const exp of params.expenses ?? []) {
    if (exp.deleted_at !== null) continue;
    const point = byDate.get(exp.expense_date);
    if (!point) continue;
    point.expenses += Math.max(0, Math.trunc(exp.amount));
  }

  return keys.map((key) => byDate.get(key)!);
}

/**
 * Menghitung ringkasan cepat dari hasil laporan untuk membantu Admin
 * membaca kesehatan penjualan toko dalam sekali lihat.
 */
export function buildReportInsights(
  summary: DailyReportSummary,
  trendSeries: DailyTrendPoint[],
  totalExpenses = 0,
): ReportInsights {
  const dayCount = Math.max(1, trendSeries.length);
  const averageOrderValue =
    summary.transactionCount > 0 ? Math.round(summary.netSales / summary.transactionCount) : 0;
  const averageDailySales = Math.round(summary.netSales / dayCount);
  const refundRatePercent =
    summary.grossSales > 0 ? Math.round((summary.refundTotal / summary.grossSales) * 1000) / 10 : 0;
  const expenseRatioPercent =
    summary.netSales > 0 ? Math.round((totalExpenses / summary.netSales) * 1000) / 10 : 0;

  let peakDay: DailyTrendPoint | null = null;
  for (const point of trendSeries) {
    if (point.netSales <= 0) continue;
    if (!peakDay || point.netSales > peakDay.netSales) {
      peakDay = point;
    }
  }

  return {
    dayCount,
    averageOrderValue,
    averageDailySales,
    refundRatePercent,
    expenseRatioPercent,
    peakDay,
  };
}


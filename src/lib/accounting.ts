import { allocateSplitRefundByMethod } from '@/features/pos/split-payment.logic';
import type {
  CreditPaymentRecord,
  CustomerCreditRecord,
  DailyExpenseRecord,
  JournalEntryRecord,
  PaymentMethod,
  ProductRecord,
  RefundRecord,
  SupplierPaymentRecord,
  SupplierPurchaseRecord,
  SupplierReturnRecord,
  TransactionItemRecord,
  TransactionPaymentRecord,
  TransactionRecord,
} from '@/lib/db/schema';

/**
 * Akuntansi lengkap (fitur `full_accounting`, status stabil, mati secara bawaan).
 *
 * Jurnal manual Admin disimpan append-only di `journal_entries` dan
 * tersinkron; pembatalannya memakai entri pembalik (reversal), bukan
 * edit/hapus. Jurnal otomatis TIDAK disimpan: diturunkan saat dibaca
 * dari transaksi, refund, utang pelanggan transaksi, pembelian dan
 * pembayaran supplier yang sudah ada, sehingga tidak ada hitung ganda
 * dengan data sumbernya.
 *
 * Batasan MVP yang disengaja:
 * - HPP memakai harga beli terakhir produk (`last_purchase_cost`),
 *   bukan FIFO/rata-rata/harga beli historis. Item tanpa harga beli
 *   tidak dijurnal HPP-nya dan ditandai tidak lengkap.
 * - Pajak penjualan belum dijurnal terpisah: penjualan dikredit
 *   sebesar subtotal + pajak agar jurnal tetap seimbang.
 * - Persediaan/modal awal tidak otomatis; Admin mencatat jurnal
 *   manual saldo awal (mis. Debit Persediaan, Kredit Modal Pemilik).
 * - Utang pelanggan manual (tanpa transaksi) tidak dijurnal otomatis
 *   karena asal ekonominya tidak diketahui aplikasi; cicilannya juga
 *   dikecualikan agar piutang tidak negatif. Admin dapat mencatatnya
 *   lewat jurnal manual bila perlu.
 * - Ini alat bantu pencatatan toko, bukan pengganti akuntan.
 */

export type AccountCode =
  | 'cash'
  | 'bank'
  | 'receivable'
  | 'inventory'
  | 'payable'
  | 'capital'
  | 'sales'
  | 'sales_discount'
  | 'other_income'
  | 'cogs'
  | 'operating_expense'
  | 'other_expense';

export type AccountType = 'asset' | 'liability' | 'equity' | 'revenue' | 'expense';

export interface AccountDefinition {
  code: AccountCode;
  number: string;
  label: string;
  type: AccountType;
  /** Sisi saldo normal akun. */
  normalBalance: 'debit' | 'credit';
}

export const ACCOUNT_CHART: readonly AccountDefinition[] = [
  { code: 'cash', number: '1001', label: 'Kas', type: 'asset', normalBalance: 'debit' },
  { code: 'bank', number: '1002', label: 'Bank/QRIS/Transfer', type: 'asset', normalBalance: 'debit' },
  { code: 'receivable', number: '1003', label: 'Piutang Pelanggan', type: 'asset', normalBalance: 'debit' },
  { code: 'inventory', number: '1004', label: 'Persediaan', type: 'asset', normalBalance: 'debit' },
  { code: 'payable', number: '2001', label: 'Utang Supplier', type: 'liability', normalBalance: 'credit' },
  { code: 'capital', number: '3001', label: 'Modal Pemilik', type: 'equity', normalBalance: 'credit' },
  { code: 'sales', number: '4001', label: 'Penjualan', type: 'revenue', normalBalance: 'credit' },
  { code: 'sales_discount', number: '4002', label: 'Potongan Penjualan', type: 'revenue', normalBalance: 'debit' },
  { code: 'other_income', number: '4003', label: 'Pendapatan Lain', type: 'revenue', normalBalance: 'credit' },
  { code: 'cogs', number: '5001', label: 'Harga Pokok Penjualan', type: 'expense', normalBalance: 'debit' },
  { code: 'operating_expense', number: '5002', label: 'Beban Operasional', type: 'expense', normalBalance: 'debit' },
  { code: 'other_expense', number: '5003', label: 'Beban Lain', type: 'expense', normalBalance: 'debit' },
] as const;

const ACCOUNT_BY_CODE = new Map(ACCOUNT_CHART.map((account) => [account.code, account]));

export function getAccount(code: string): AccountDefinition | undefined {
  return ACCOUNT_BY_CODE.get(code as AccountCode);
}

export function isAccountCode(value: string): value is AccountCode {
  return ACCOUNT_BY_CODE.has(value as AccountCode);
}

export type JournalSource = 'manual' | 'automatic';

export interface AccountingJournalLine {
  account: AccountCode;
  debit: number;
  credit: number;
}

export interface AccountingJournalEntry {
  id: string;
  /** Tanggal lokal perangkat `YYYY-MM-DD`. */
  dateKey: string;
  occurredAt: string;
  source: JournalSource;
  /** Label sumber rinci, mis. Penjualan, Refund, Jurnal Manual. */
  sourceLabel: string;
  description: string;
  lines: AccountingJournalLine[];
  /** ID jurnal manual asal; null untuk jurnal otomatis. */
  manualEntryId: string | null;
  /** Jurnal manual ini adalah pembalik dari jurnal manual lain. */
  reversalOfId: string | null;
  /** Jurnal manual ini sudah dibatalkan entri pembalik. */
  reversedById: string | null;
}

export interface AccountingInput {
  transactions: TransactionRecord[];
  items: TransactionItemRecord[];
  refunds: RefundRecord[];
  products: ProductRecord[];
  customerCredits?: CustomerCreditRecord[];
  creditPayments?: CreditPaymentRecord[];
  supplierPurchases?: SupplierPurchaseRecord[];
  supplierPayments?: SupplierPaymentRecord[];
  supplierReturns?: SupplierReturnRecord[];
  manualEntries?: JournalEntryRecord[];
  dailyExpenses?: DailyExpenseRecord[];
  transactionPayments?: TransactionPaymentRecord[];
}

export interface AccountingPeriod {
  startDateKey: string;
  endDateKey: string;
}

export interface AccountingWarnings {
  /** Qty item terjual/direfund yang harga belinya tidak tersedia. */
  cogsUnavailableQuantity: number;
  cogsIncomplete: boolean;
  /** Utang manual + cicilannya yang dikecualikan dari jurnal otomatis. */
  excludedManualCreditCount: number;
  excludedManualCreditPaymentCount: number;
  /** Refund yang transaksi asalnya tidak ada di perangkat ini. */
  refundWithoutTransactionCount: number;
  taxIncludedInSales: boolean;
}

export interface AccountingJournalResult {
  entries: AccountingJournalEntry[];
  warnings: AccountingWarnings;
}

function localDateKey(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso.slice(0, 10);
  const yyyy = date.getFullYear();
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const dd = String(date.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

function paymentAccount(method: PaymentMethod): AccountCode {
  return method === 'cash' ? 'cash' : 'bank';
}

function line(account: AccountCode, debit: number, credit: number): AccountingJournalLine {
  return { account, debit, credit };
}

function compactLines(lines: AccountingJournalLine[]): AccountingJournalLine[] {
  return lines.filter((row) => row.debit > 0 || row.credit > 0);
}

export function validateManualJournalInput(input: {
  entryDate: string;
  debitAccount: string;
  creditAccount: string;
  amount: number;
  description: string;
}): { ok: true } | { ok: false; message: string } {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.entryDate)) {
    return { ok: false, message: 'Tanggal jurnal tidak valid.' };
  }
  const [year, month, day] = input.entryDate.split('-').map(Number);
  const parsed = new Date(Date.UTC(year!, month! - 1, day!));
  if (
    parsed.getUTCFullYear() !== year ||
    parsed.getUTCMonth() !== month! - 1 ||
    parsed.getUTCDate() !== day
  ) {
    return { ok: false, message: 'Tanggal jurnal tidak valid.' };
  }
  if (!isAccountCode(input.debitAccount) || !isAccountCode(input.creditAccount)) {
    return { ok: false, message: 'Akun debit dan kredit wajib dipilih dari bagan akun.' };
  }
  if (input.debitAccount === input.creditAccount) {
    return { ok: false, message: 'Akun debit dan kredit tidak boleh sama.' };
  }
  if (!Number.isSafeInteger(input.amount) || input.amount <= 0) {
    return { ok: false, message: 'Nominal jurnal harus bilangan bulat Rupiah lebih dari 0.' };
  }
  if (input.description.trim().length < 3) {
    return { ok: false, message: 'Keterangan jurnal wajib diisi (minimal 3 karakter).' };
  }
  if (input.description.trim().length > 400) {
    return { ok: false, message: 'Keterangan jurnal maksimal 400 karakter.' };
  }
  return { ok: true };
}

/**
 * Menurunkan seluruh jurnal (manual tersimpan + otomatis turunan).
 * Setiap entri seimbang debit = kredit; sumber yang sama tidak
 * dijurnal dua kali (pembayaran awal supplier masuk di pembelian,
 * penyesuaian refund utang masuk di refund, cicilan utang hanya
 * untuk utang dari transaksi penjualan).
 */
export function buildAccountingJournal(input: AccountingInput): AccountingJournalResult {
  const entries: AccountingJournalEntry[] = [];
  const warnings: AccountingWarnings = {
    cogsUnavailableQuantity: 0,
    cogsIncomplete: false,
    excludedManualCreditCount: 0,
    excludedManualCreditPaymentCount: 0,
    refundWithoutTransactionCount: 0,
    taxIncludedInSales: false,
  };

  const productById = new Map(input.products.map((product) => [product.id, product]));
  const itemsByTx = new Map<string, TransactionItemRecord[]>();
  for (const item of input.items) {
    const rows = itemsByTx.get(item.transaction_id) ?? [];
    rows.push(item);
    itemsByTx.set(item.transaction_id, rows);
  }
  const txById = new Map(input.transactions.map((tx) => [tx.id, tx]));
  const paymentsByTx = new Map<string, TransactionPaymentRecord[]>();
  for (const pay of input.transactionPayments ?? []) {
    const list = paymentsByTx.get(pay.transaction_id) ?? [];
    list.push(pay);
    paymentsByTx.set(pay.transaction_id, list);
  }

  const cogsFor = (
    rows: Array<{ product_id: string; quantity: number }>,
  ): number => {
    let total = 0;
    for (const row of rows) {
      const cost = productById.get(row.product_id)?.last_purchase_cost;
      if (cost === null || cost === undefined) {
        warnings.cogsUnavailableQuantity += row.quantity;
        warnings.cogsIncomplete = true;
      } else {
        total += cost * row.quantity;
      }
    }
    return total;
  };

  for (const tx of input.transactions) {
    const creditAmount = tx.credit_amount ?? 0;
    const paidAmount = Math.max(0, tx.grand_total - creditAmount);
    if (tx.tax_total > 0) warnings.taxIncludedInSales = true;
    const txPayments = paymentsByTx.get(tx.id);
    const debitLines: AccountingJournalLine[] = [];
    const roundingAmount =
      !tx.is_split_payment && tx.payment_method === 'cash'
        ? Math.trunc(tx.rounding_amount ?? 0)
        : 0;
    const effectiveRounding =
      roundingAmount < 0 ? -Math.min(paidAmount, Math.abs(roundingAmount)) : roundingAmount;
    const adjustedPaidAmount = paidAmount + effectiveRounding;
    if (tx.is_split_payment && txPayments && txPayments.length > 0) {
      let cashDebit = 0;
      let bankDebit = 0;
      for (const leg of txPayments) {
        const applied = Math.max(0, Math.trunc(leg.amount_applied));
        if (leg.payment_method === 'cash') cashDebit += applied;
        else bankDebit += applied;
      }
      if (cashDebit + bankDebit === paidAmount) {
        if (cashDebit > 0) debitLines.push(line('cash', cashDebit, 0));
        if (bankDebit > 0) debitLines.push(line('bank', bankDebit, 0));
      } else {
        debitLines.push(line(paymentAccount(tx.payment_method), paidAmount, 0));
      }
    } else {
      debitLines.push(line(paymentAccount(tx.payment_method), adjustedPaidAmount, 0));
    }
    entries.push({
      id: `auto:sale:${tx.id}`,
      dateKey: localDateKey(tx.created_at),
      occurredAt: tx.created_at,
      source: 'automatic',
      sourceLabel: creditAmount > 0 ? 'Penjualan Kredit' : 'Penjualan',
      description: `Penjualan ${tx.receipt_number}`,
      lines: compactLines([
        ...debitLines,
        line('receivable', creditAmount, 0),
        line('sales_discount', tx.discount_total, 0),
        line('other_expense', effectiveRounding < 0 ? Math.abs(effectiveRounding) : 0, 0),
        line('other_income', 0, effectiveRounding > 0 ? effectiveRounding : 0),
        line('sales', 0, tx.subtotal + tx.tax_total),
      ]),
      manualEntryId: null,
      reversalOfId: null,
      reversedById: null,
    });

    const cogs = cogsFor(itemsByTx.get(tx.id) ?? []);
    if (cogs > 0) {
      entries.push({
        id: `auto:cogs:${tx.id}`,
        dateKey: localDateKey(tx.created_at),
        occurredAt: tx.created_at,
        source: 'automatic',
        sourceLabel: 'Harga Pokok Penjualan',
        description: `HPP penjualan ${tx.receipt_number} (harga beli terakhir)`,
        lines: [line('cogs', cogs, 0), line('inventory', 0, cogs)],
        manualEntryId: null,
        reversalOfId: null,
        reversedById: null,
      });
    }
  }

  for (const refund of input.refunds) {
    const tx = txById.get(refund.transaction_id);
    if (!tx) warnings.refundWithoutTransactionCount += 1;
    const receivableReduction = Math.min(
      refund.credit_adjustment_amount ?? 0,
      refund.refund_total,
    );
    const cashBack = refund.refund_total - receivableReduction;
    const txPayments = tx ? paymentsByTx.get(tx.id) : undefined;
    const refundCreditLines: AccountingJournalLine[] = [];
    if (tx?.is_split_payment && txPayments && txPayments.length > 0 && cashBack > 0) {
      const allocs = allocateSplitRefundByMethod(txPayments, cashBack);
      let cashCredit = 0;
      let bankCredit = 0;
      for (const alloc of allocs) {
        if (alloc.paymentMethod === 'cash') cashCredit += alloc.amount;
        else bankCredit += alloc.amount;
      }
      if (cashCredit + bankCredit === cashBack) {
        if (cashCredit > 0) refundCreditLines.push(line('cash', 0, cashCredit));
        if (bankCredit > 0) refundCreditLines.push(line('bank', 0, bankCredit));
      } else {
        refundCreditLines.push(line(paymentAccount(tx.payment_method), 0, cashBack));
      }
    } else {
      refundCreditLines.push(line(paymentAccount(tx?.payment_method ?? 'cash'), 0, cashBack));
    }
    entries.push({
      id: `auto:refund:${refund.id}`,
      dateKey: localDateKey(refund.created_at),
      occurredAt: refund.created_at,
      source: 'automatic',
      sourceLabel: 'Refund',
      description: tx
        ? `Refund penjualan ${tx.receipt_number}: ${refund.reason}`
        : `Refund: ${refund.reason}`,
      lines: compactLines([
        line('sales', refund.refund_total, 0),
        line('receivable', 0, receivableReduction),
        ...refundCreditLines,
      ]),
      manualEntryId: null,
      reversalOfId: null,
      reversedById: null,
    });

    const cogsBack = cogsFor(refund.items ?? []);
    if (cogsBack > 0) {
      entries.push({
        id: `auto:refund-cogs:${refund.id}`,
        dateKey: localDateKey(refund.created_at),
        occurredAt: refund.created_at,
        source: 'automatic',
        sourceLabel: 'Refund',
        description: 'Persediaan kembali dari refund (harga beli terakhir)',
        lines: [line('inventory', cogsBack, 0), line('cogs', 0, cogsBack)],
        manualEntryId: null,
        reversalOfId: null,
        reversedById: null,
      });
    }
  }

  const creditById = new Map(
    (input.customerCredits ?? []).map((credit) => [credit.id, credit]),
  );
  warnings.excludedManualCreditCount = (input.customerCredits ?? []).filter(
    (credit) => credit.source === 'manual' && credit.deleted_at === null,
  ).length;
  for (const payment of input.creditPayments ?? []) {
    // Penyesuaian refund sudah dijurnal pada entri refund.
    if (payment.kind !== 'installment') continue;
    const credit = creditById.get(payment.credit_id);
    if (!credit || credit.source !== 'transaction') {
      warnings.excludedManualCreditPaymentCount += 1;
      continue;
    }
    entries.push({
      id: `auto:credit-payment:${payment.id}`,
      dateKey: localDateKey(payment.created_at),
      occurredAt: payment.created_at,
      source: 'automatic',
      sourceLabel: 'Pembayaran Utang Pelanggan',
      description: `Cicilan utang ${credit.customer_name_snapshot}`,
      lines: [
        line(paymentAccount(payment.payment_method ?? 'cash'), payment.amount, 0),
        line('receivable', 0, payment.amount),
      ],
      manualEntryId: null,
      reversalOfId: null,
      reversedById: null,
    });
  }

  const supplierPurchases = input.supplierPurchases ?? [];
  const supplierPayments = input.supplierPayments ?? [];
  const purchaseById = new Map(supplierPurchases.map((purchase) => [purchase.id, purchase]));
  const initialPaymentByPurchaseId = new Map<string, SupplierPaymentRecord>();
  for (const payment of supplierPayments) {
    if (payment.kind === 'initial' && !initialPaymentByPurchaseId.has(payment.purchase_id)) {
      initialPaymentByPurchaseId.set(payment.purchase_id, payment);
    }
  }

  for (const purchase of supplierPurchases) {
    const initialPayment = initialPaymentByPurchaseId.get(purchase.id);
    const paidAccount = paymentAccount(initialPayment?.payment_method ?? 'cash');
    entries.push({
      id: `auto:supplier-purchase:${purchase.id}`,
      dateKey: purchase.purchase_date,
      occurredAt: `${purchase.purchase_date}T12:00:00.000Z`,
      source: 'automatic',
      sourceLabel: 'Pembelian Supplier',
      description: `Pembelian dari ${purchase.supplier_name_snapshot}`,
      lines: compactLines([
        line('inventory', purchase.total_amount, 0),
        line(paidAccount, 0, purchase.paid_amount),
        line('payable', 0, purchase.outstanding_amount),
      ]),
      manualEntryId: null,
      reversalOfId: null,
      reversedById: null,
    });
  }

  for (const payment of supplierPayments) {
    // Pembayaran awal sudah dijurnal pada entri pembelian.
    if (payment.kind !== 'installment') continue;
    const purchase = purchaseById.get(payment.purchase_id);
    entries.push({
      id: `auto:supplier-payment:${payment.id}`,
      dateKey: localDateKey(payment.created_at),
      occurredAt: payment.created_at,
      source: 'automatic',
      sourceLabel: 'Pembayaran Utang Supplier',
      description: purchase
        ? `Cicilan utang supplier ${purchase.supplier_name_snapshot}`
        : 'Cicilan utang supplier',
      lines: [
        line('payable', payment.amount, 0),
        line(paymentAccount(payment.payment_method), 0, payment.amount),
      ],
      manualEntryId: null,
      reversalOfId: null,
      reversedById: null,
    });
  }

  for (const ret of input.supplierReturns ?? []) {
    const total = Math.max(0, Math.trunc(ret.total_amount));
    if (total === 0) continue;
    const debtCut = Math.max(0, Math.trunc(ret.debt_reduction_amount));
    const refundAmt = Math.max(0, Math.trunc(ret.refund_amount));
    entries.push({
      id: `auto:supplier-return:${ret.id}`,
      dateKey: ret.return_date,
      occurredAt: ret.created_at,
      source: 'automatic',
      sourceLabel: 'Retur Supplier',
      description: `Retur ke ${ret.supplier_name_snapshot}: ${ret.reason}`,
      lines: compactLines([
        line('payable', debtCut, 0),
        line(paymentAccount(ret.refund_method ?? 'cash'), refundAmt, 0),
        line('inventory', 0, total),
      ]),
      manualEntryId: null,
      reversalOfId: null,
      reversedById: null,
    });
  }

  const manualEntries = input.manualEntries ?? [];
  const reversalByOriginal = new Map<string, string>();
  for (const entry of manualEntries) {
    if (entry.reversal_of_id) reversalByOriginal.set(entry.reversal_of_id, entry.id);
  }
  for (const entry of manualEntries) {
    entries.push({
      id: `manual:${entry.id}`,
      dateKey: entry.entry_date,
      occurredAt: entry.created_at,
      source: 'manual',
      sourceLabel: entry.reversal_of_id ? 'Jurnal Pembalik' : 'Jurnal Manual',
      description: entry.description,
      lines: [
        line(entry.debit_account as AccountCode, entry.amount, 0),
        line(entry.credit_account as AccountCode, 0, entry.amount),
      ],
      manualEntryId: entry.id,
      reversalOfId: entry.reversal_of_id,
      reversedById: reversalByOriginal.get(entry.id) ?? null,
    });
  }

  for (const expense of input.dailyExpenses ?? []) {
    if (expense.deleted_at !== null) continue;
    const amount = Math.max(0, Math.trunc(expense.amount));
    if (amount === 0) continue;
    entries.push({
      id: `auto:expense:${expense.id}`,
      dateKey: expense.expense_date,
      occurredAt: expense.created_at,
      source: 'automatic',
      sourceLabel: 'Pengeluaran Harian',
      description: `${expense.category}: ${expense.note}`,
      lines: [
        line('operating_expense', amount, 0),
        line(paymentAccount(expense.payment_method), 0, amount),
      ],
      manualEntryId: null,
      reversalOfId: null,
      reversedById: null,
    });
  }

  entries.sort(
    (a, b) =>
      a.dateKey.localeCompare(b.dateKey) ||
      a.occurredAt.localeCompare(b.occurredAt) ||
      a.id.localeCompare(b.id),
  );
  return { entries, warnings };
}

export interface CogsCompletenessProduct {
  product: ProductRecord;
  /** Qty terjual pada periode laporan (produk ini belum punya harga beli). */
  soldQuantityInPeriod: number;
  /** Qty direfund pada periode laporan. */
  refundedQuantityInPeriod: number;
}

export interface CogsCompleteness {
  /** Produk belum terhapus yang harga beli terakhirnya kosong. */
  productsWithoutCost: CogsCompletenessProduct[];
  /** Ada penjualan/refund item tanpa HPP pada periode laporan. */
  periodIncomplete: boolean;
  /** Total qty terjual + direfund tanpa HPP pada periode laporan. */
  periodUnavailableQuantity: number;
  /** Jumlah produk berbeda yang menyumbang qty tanpa HPP pada periode. */
  periodProductCount: number;
}

/**
 * Kelengkapan HPP: produk mana yang belum punya harga beli, dan apakah
 * laba kotor periode ini belum lengkap karena ada item terjual/direfund
 * tanpa HPP pada periode itu. Penjualan di luar periode tidak menandai
 * periode ini. Harga beli 0 dianggap tercatat (barang gratis), sama
 * seperti perlakuan jurnal HPP di atas.
 */
export function buildCogsCompleteness(input: {
  products: ProductRecord[];
  transactions: TransactionRecord[];
  items: TransactionItemRecord[];
  refunds: RefundRecord[];
  period: AccountingPeriod;
}): CogsCompleteness {
  const { period } = input;
  const inPeriod = (iso: string) => {
    const key = localDateKey(iso);
    return key >= period.startDateKey && key <= period.endDateKey;
  };
  const productById = new Map(input.products.map((product) => [product.id, product]));
  const missingCost = (productId: string) => {
    const cost = productById.get(productId)?.last_purchase_cost;
    return cost === null || cost === undefined;
  };

  const soldByProduct = new Map<string, number>();
  const refundedByProduct = new Map<string, number>();
  const txDateById = new Map(input.transactions.map((tx) => [tx.id, tx.created_at]));
  let periodUnavailableQuantity = 0;
  const periodProductIds = new Set<string>();

  for (const item of input.items) {
    const txDate = txDateById.get(item.transaction_id);
    if (!txDate || !inPeriod(txDate) || !missingCost(item.product_id)) continue;
    soldByProduct.set(item.product_id, (soldByProduct.get(item.product_id) ?? 0) + item.quantity);
    periodUnavailableQuantity += item.quantity;
    periodProductIds.add(item.product_id);
  }
  for (const refund of input.refunds) {
    if (!inPeriod(refund.created_at)) continue;
    for (const item of refund.items ?? []) {
      if (!missingCost(item.product_id)) continue;
      refundedByProduct.set(
        item.product_id,
        (refundedByProduct.get(item.product_id) ?? 0) + item.quantity,
      );
      periodUnavailableQuantity += item.quantity;
      periodProductIds.add(item.product_id);
    }
  }

  const productsWithoutCost = input.products
    .filter(
      (product) =>
        product.deleted_at === null &&
        (product.last_purchase_cost === null || product.last_purchase_cost === undefined),
    )
    .map((product) => ({
      product,
      soldQuantityInPeriod: soldByProduct.get(product.id) ?? 0,
      refundedQuantityInPeriod: refundedByProduct.get(product.id) ?? 0,
    }))
    .sort(
      (a, b) =>
        b.soldQuantityInPeriod +
          b.refundedQuantityInPeriod -
          (a.soldQuantityInPeriod + a.refundedQuantityInPeriod) ||
        a.product.name.localeCompare(b.product.name, 'id-ID'),
    );

  return {
    productsWithoutCost,
    periodIncomplete: periodUnavailableQuantity > 0,
    periodUnavailableQuantity,
    periodProductCount: periodProductIds.size,
  };
}

export interface AccountBalanceRow {
  account: AccountDefinition;
  openingDebit: number;
  openingCredit: number;
  /** Saldo awal bertanda mengikuti sisi normal akun. */
  openingBalance: number;
  periodDebit: number;
  periodCredit: number;
  closingDebit: number;
  closingCredit: number;
  /** Saldo akhir bertanda mengikuti sisi normal akun. */
  closingBalance: number;
}

function signedBalance(account: AccountDefinition, debit: number, credit: number): number {
  return account.normalBalance === 'debit' ? debit - credit : credit - debit;
}

/** Buku besar + neraca saldo: saldo awal sebelum periode, mutasi periode, saldo akhir. */
export function buildAccountBalances(
  entries: AccountingJournalEntry[],
  period: AccountingPeriod,
): AccountBalanceRow[] {
  const totals = new Map<
    AccountCode,
    { openingDebit: number; openingCredit: number; periodDebit: number; periodCredit: number }
  >();
  for (const account of ACCOUNT_CHART) {
    totals.set(account.code, {
      openingDebit: 0,
      openingCredit: 0,
      periodDebit: 0,
      periodCredit: 0,
    });
  }
  for (const entry of entries) {
    if (entry.dateKey > period.endDateKey) continue;
    const inPeriod = entry.dateKey >= period.startDateKey;
    for (const row of entry.lines) {
      const total = totals.get(row.account);
      if (!total) continue;
      if (inPeriod) {
        total.periodDebit += row.debit;
        total.periodCredit += row.credit;
      } else {
        total.openingDebit += row.debit;
        total.openingCredit += row.credit;
      }
    }
  }
  return ACCOUNT_CHART.map((account) => {
    const total = totals.get(account.code)!;
    const closingDebit = total.openingDebit + total.periodDebit;
    const closingCredit = total.openingCredit + total.periodCredit;
    return {
      account,
      openingDebit: total.openingDebit,
      openingCredit: total.openingCredit,
      openingBalance: signedBalance(account, total.openingDebit, total.openingCredit),
      periodDebit: total.periodDebit,
      periodCredit: total.periodCredit,
      closingDebit,
      closingCredit,
      closingBalance: signedBalance(account, closingDebit, closingCredit),
    };
  });
}

export interface TrialBalanceRow {
  account: AccountDefinition;
  debit: number;
  credit: number;
}

export interface TrialBalance {
  rows: TrialBalanceRow[];
  totalDebit: number;
  totalCredit: number;
  balanced: boolean;
  difference: number;
}

/** Neraca saldo per akhir periode (kumulatif s.d. tanggal akhir). */
export function buildTrialBalance(balances: AccountBalanceRow[]): TrialBalance {
  const rows: TrialBalanceRow[] = [];
  for (const row of balances) {
    const netDebit = row.closingDebit - row.closingCredit;
    if (netDebit > 0) rows.push({ account: row.account, debit: netDebit, credit: 0 });
    else if (netDebit < 0) rows.push({ account: row.account, debit: 0, credit: -netDebit });
  }
  const totalDebit = rows.reduce((sum, row) => sum + row.debit, 0);
  const totalCredit = rows.reduce((sum, row) => sum + row.credit, 0);
  return {
    rows,
    totalDebit,
    totalCredit,
    balanced: totalDebit === totalCredit,
    difference: totalDebit - totalCredit,
  };
}

export interface ProfitLoss {
  sales: number;
  salesDiscount: number;
  /** Penjualan bersih = Penjualan - Potongan Penjualan. */
  netSales: number;
  otherIncome: number;
  /** Total pendapatan = Penjualan Bersih + Pendapatan Lain. */
  totalIncome: number;
  cogs: number;
  /** Laba kotor = Penjualan Bersih - HPP (tidak mencampur pendapatan lain). */
  grossProfit: number;
  operatingExpense: number;
  /** Laba usaha = Laba Kotor - Beban Operasional. */
  operatingProfit: number;
  otherExpense: number;
  /** Laba bersih = Laba Usaha + Pendapatan Lain - Beban Lain. */
  netProfit: number;
}

function periodNet(
  entries: AccountingJournalEntry[],
  period: AccountingPeriod,
  accountCode: AccountCode,
): number {
  const account = getAccount(accountCode)!;
  let debit = 0;
  let credit = 0;
  for (const entry of entries) {
    if (entry.dateKey < period.startDateKey || entry.dateKey > period.endDateKey) continue;
    for (const row of entry.lines) {
      if (row.account !== accountCode) continue;
      debit += row.debit;
      credit += row.credit;
    }
  }
  return signedBalance(account, debit, credit);
}

/**
 * Laba rugi periode sesuai struktur akuntansi UMKM (SAK EMKM):
 * Penjualan Bersih = Penjualan - Potongan Penjualan
 * Laba Kotor       = Penjualan Bersih - HPP
 * Laba Usaha       = Laba Kotor - Beban Operasional
 * Laba Bersih      = Laba Usaha + Pendapatan Lain - Beban Lain
 */
export function buildProfitLoss(
  entries: AccountingJournalEntry[],
  period: AccountingPeriod,
): ProfitLoss {
  const sales = periodNet(entries, period, 'sales');
  const salesDiscount = periodNet(entries, period, 'sales_discount');
  const netSales = sales - salesDiscount;
  const otherIncome = periodNet(entries, period, 'other_income');
  const totalIncome = netSales + otherIncome;
  const cogs = periodNet(entries, period, 'cogs');
  const grossProfit = netSales - cogs;
  const operatingExpense = periodNet(entries, period, 'operating_expense');
  const operatingProfit = grossProfit - operatingExpense;
  const otherExpense = periodNet(entries, period, 'other_expense');
  const netProfit = operatingProfit + otherIncome - otherExpense;
  return {
    sales,
    salesDiscount,
    netSales,
    otherIncome,
    totalIncome,
    cogs,
    grossProfit,
    operatingExpense,
    operatingProfit,
    otherExpense,
    netProfit,
  };
}

export interface BalanceSheet {
  cash: number;
  bank: number;
  receivable: number;
  inventory: number;
  totalAssets: number;
  payable: number;
  totalLiabilities: number;
  capital: number;
  /** Laba ditahan kumulatif s.d. akhir periode (termasuk periode berjalan). */
  retainedEarnings: number;
  totalEquity: number;
  totalLiabilitiesAndEquity: number;
  balanced: boolean;
  difference: number;
}

/** Neraca sederhana per akhir periode dari saldo kumulatif. */
export function buildBalanceSheet(balances: AccountBalanceRow[]): BalanceSheet {
  const balanceOf = (code: AccountCode) =>
    balances.find((row) => row.account.code === code)?.closingBalance ?? 0;
  const cash = balanceOf('cash');
  const bank = balanceOf('bank');
  const receivable = balanceOf('receivable');
  const inventory = balanceOf('inventory');
  const totalAssets = cash + bank + receivable + inventory;
  const payable = balanceOf('payable');
  const capital = balanceOf('capital');
  const retainedEarnings =
    balanceOf('sales') -
    balanceOf('sales_discount') +
    balanceOf('other_income') -
    balanceOf('cogs') -
    balanceOf('operating_expense') -
    balanceOf('other_expense');
  const totalEquity = capital + retainedEarnings;
  const totalLiabilitiesAndEquity = payable + totalEquity;
  return {
    cash,
    bank,
    receivable,
    inventory,
    totalAssets,
    payable,
    totalLiabilities: payable,
    capital,
    retainedEarnings,
    totalEquity,
    totalLiabilitiesAndEquity,
    balanced: totalAssets === totalLiabilitiesAndEquity,
    difference: totalAssets - totalLiabilitiesAndEquity,
  };
}

export interface YearEndClosingRow {
  account: AccountDefinition;
  /** Saldo akhir 31 Desember (bertanda mengikuti sisi normal akun). */
  closingBalance: number;
  /** Saldo awal 1 Januari tahun berikutnya; akun laba rugi mulai dari 0. */
  openingBalance: number;
  /** Jumlah jurnal s.d. 31 Desember yang menyentuh akun ini. */
  sourceEntryCount: number;
  /** ID jurnal sumber (dibatasi 50 pertama) untuk penelusuran. */
  sourceEntryIds: string[];
}

export interface YearEndClosingPreview {
  year: number;
  /** Tanggal snapshot, mis. 2026-12-31. */
  closingDateKey: string;
  /** Tanggal saldo awal, mis. 2027-01-01. */
  openingDateKey: string;
  rows: YearEndClosingRow[];
  balanceSheet: BalanceSheet;
  /** Laba/rugi bersih kumulatif yang berpindah ke laba ditahan. */
  retainedEarnings: number;
  totalOpeningDebit: number;
  totalOpeningCredit: number;
  balanced: boolean;
}

/**
 * Pratinjau tutup buku tahunan: snapshot Neraca per 31 Desember dan
 * saldo awal 1 Januari berikutnya. Akun aset, kewajiban, dan modal
 * diteruskan apa adanya; akun pendapatan dan beban mulai lagi dari 0
 * dan laba/rugi kumulatifnya menjadi laba ditahan. Saldo awal tidak
 * dijurnal ulang (saldo kumulatif jurnal lama sudah membawanya),
 * sehingga tidak ada hitung dobel dan jurnal lama tidak diubah.
 */
export function buildYearEndClosingPreview(
  entries: AccountingJournalEntry[],
  year: number,
): YearEndClosingPreview {
  const closingDateKey = `${year}-12-31`;
  const openingDateKey = `${year + 1}-01-01`;
  const period = { startDateKey: `${year}-01-01`, endDateKey: closingDateKey };
  const balances = buildAccountBalances(entries, period);
  const balanceSheet = buildBalanceSheet(balances);

  const sourceIdsByAccount = new Map<AccountCode, string[]>();
  for (const entry of entries) {
    if (entry.dateKey > closingDateKey) continue;
    for (const accountCode of new Set(entry.lines.map((row) => row.account))) {
      const ids = sourceIdsByAccount.get(accountCode) ?? [];
      ids.push(entry.id);
      sourceIdsByAccount.set(accountCode, ids);
    }
  }

  const carryForward: AccountType[] = ['asset', 'liability', 'equity'];
  const rows = balances.map((row) => {
    const ids = sourceIdsByAccount.get(row.account.code) ?? [];
    return {
      account: row.account,
      closingBalance: row.closingBalance,
      openingBalance: carryForward.includes(row.account.type)
        ? row.closingBalance
        : 0,
      sourceEntryCount: ids.length,
      sourceEntryIds: ids.slice(0, 50),
    };
  });

  let totalOpeningDebit = 0;
  let totalOpeningCredit = 0;
  for (const row of rows) {
    if (row.openingBalance === 0) continue;
    const debitSide =
      row.account.normalBalance === 'debit'
        ? row.openingBalance > 0
        : row.openingBalance < 0;
    if (debitSide) totalOpeningDebit += Math.abs(row.openingBalance);
    else totalOpeningCredit += Math.abs(row.openingBalance);
  }
  // Laba ditahan adalah sisi kredit ekuitas (debit bila rugi).
  if (balanceSheet.retainedEarnings >= 0) {
    totalOpeningCredit += balanceSheet.retainedEarnings;
  } else {
    totalOpeningDebit += Math.abs(balanceSheet.retainedEarnings);
  }

  return {
    year,
    closingDateKey,
    openingDateKey,
    rows,
    balanceSheet,
    retainedEarnings: balanceSheet.retainedEarnings,
    totalOpeningDebit,
    totalOpeningCredit,
    balanced: balanceSheet.balanced && totalOpeningDebit === totalOpeningCredit,
  };
}

export interface AccountingRatios {
  /** Margin laba kotor = Laba Kotor / Penjualan Bersih (%). */
  grossMarginPct: number | null;
  /** Margin laba usaha = Laba Usaha / Penjualan Bersih (%). */
  operatingMarginPct: number | null;
  /** Margin laba bersih = Laba Bersih / Penjualan Bersih (%). */
  netMarginPct: number | null;
  /** Rasio beban operasional = Beban Operasional / Penjualan Bersih (%). */
  operatingExpenseRatioPct: number | null;
  /** Rasio potongan penjualan = Potongan / Penjualan (%). */
  discountRatioPct: number | null;
  /** Rasio lancar = Total Aset / Utang Supplier (x). Null bila tidak ada utang. */
  currentRatio: number | null;
  /** Rasio cepat = (Kas + Bank + Piutang) / Utang Supplier (x). Null bila tidak ada utang. */
  quickRatio: number | null;
  /** Rasio utang terhadap ekuitas (DER) = Utang Supplier / Total Ekuitas (x). */
  debtToEquityRatio: number | null;
  /** Modal kerja bersih = Total Aset - Utang Supplier (Rupiah). */
  workingCapital: number;
  /** Total dana likuid = Kas + Bank/QRIS/Transfer (Rupiah). */
  liquidCash: number;
}

function roundRatio(value: number, digits = 2): number {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

/** Menghitung rasio profitabilitas, likuiditas, solvabilitas, dan modal kerja. */
export function buildAccountingRatios(
  profitLoss: ProfitLoss,
  balanceSheet: BalanceSheet,
): AccountingRatios {
  const grossMarginPct =
    profitLoss.netSales > 0 ? roundRatio((profitLoss.grossProfit / profitLoss.netSales) * 100, 1) : null;
  const operatingMarginPct =
    profitLoss.netSales > 0
      ? roundRatio((profitLoss.operatingProfit / profitLoss.netSales) * 100, 1)
      : null;
  const netMarginPct =
    profitLoss.netSales > 0 ? roundRatio((profitLoss.netProfit / profitLoss.netSales) * 100, 1) : null;
  const operatingExpenseRatioPct =
    profitLoss.netSales > 0
      ? roundRatio((profitLoss.operatingExpense / profitLoss.netSales) * 100, 1)
      : null;
  const discountRatioPct =
    profitLoss.sales > 0 ? roundRatio((profitLoss.salesDiscount / profitLoss.sales) * 100, 1) : null;

  const currentRatio =
    balanceSheet.payable > 0 ? roundRatio(balanceSheet.totalAssets / balanceSheet.payable, 2) : null;
  const quickAssets = balanceSheet.cash + balanceSheet.bank + balanceSheet.receivable;
  const quickRatio =
    balanceSheet.payable > 0 ? roundRatio(quickAssets / balanceSheet.payable, 2) : null;
  const debtToEquityRatio =
    balanceSheet.totalEquity > 0
      ? roundRatio(balanceSheet.payable / balanceSheet.totalEquity, 2)
      : null;

  return {
    grossMarginPct,
    operatingMarginPct,
    netMarginPct,
    operatingExpenseRatioPct,
    discountRatioPct,
    currentRatio,
    quickRatio,
    debtToEquityRatio,
    workingCapital: balanceSheet.totalAssets - balanceSheet.payable,
    liquidCash: balanceSheet.cash + balanceSheet.bank,
  };
}

export interface AccountingCashFlow {
  openingCashAndBank: number;
  salesInflow: number;
  receivableInflow: number;
  manualInflow: number;
  otherInflow: number;
  totalInflow: number;
  supplierPurchaseOutflow: number;
  supplierPaymentOutflow: number;
  refundOutflow: number;
  manualOutflow: number;
  otherOutflow: number;
  totalOutflow: number;
  netCashFlow: number;
  closingCashAndBank: number;
  reconciled: boolean;
}

/**
 * Ringkasan arus kas masuk & keluar periode dari mutasi akun Kas (1001)
 * dan Bank/QRIS/Transfer (1002), lengkap dengan rekonsiliasi saldo awal ke akhir.
 */
export function buildAccountingCashFlow(
  entries: AccountingJournalEntry[],
  balances: AccountBalanceRow[],
  period: AccountingPeriod,
): AccountingCashFlow {
  const cashRow = balances.find((row) => row.account.code === 'cash');
  const bankRow = balances.find((row) => row.account.code === 'bank');
  const openingCashAndBank = (cashRow?.openingBalance ?? 0) + (bankRow?.openingBalance ?? 0);
  const closingCashAndBank = (cashRow?.closingBalance ?? 0) + (bankRow?.closingBalance ?? 0);

  let salesInflow = 0;
  let receivableInflow = 0;
  let manualInflow = 0;
  let otherInflow = 0;
  let supplierPurchaseOutflow = 0;
  let supplierPaymentOutflow = 0;
  let refundOutflow = 0;
  let manualOutflow = 0;
  let otherOutflow = 0;

  for (const entry of entries) {
    if (entry.dateKey < period.startDateKey || entry.dateKey > period.endDateKey) continue;
    for (const row of entry.lines) {
      if (row.account !== 'cash' && row.account !== 'bank') continue;
      if (row.debit > 0) {
        if (entry.id.startsWith('auto:sale:')) salesInflow += row.debit;
        else if (entry.id.startsWith('auto:credit-payment:')) receivableInflow += row.debit;
        else if (entry.source === 'manual') manualInflow += row.debit;
        else otherInflow += row.debit;
      }
      if (row.credit > 0) {
        if (entry.id.startsWith('auto:supplier-purchase:')) supplierPurchaseOutflow += row.credit;
        else if (entry.id.startsWith('auto:supplier-payment:')) supplierPaymentOutflow += row.credit;
        else if (entry.id.startsWith('auto:refund:')) refundOutflow += row.credit;
        else if (entry.source === 'manual') manualOutflow += row.credit;
        else otherOutflow += row.credit;
      }
    }
  }

  const totalInflow = salesInflow + receivableInflow + manualInflow + otherInflow;
  const totalOutflow =
    supplierPurchaseOutflow + supplierPaymentOutflow + refundOutflow + manualOutflow + otherOutflow;
  const netCashFlow = totalInflow - totalOutflow;

  return {
    openingCashAndBank,
    salesInflow,
    receivableInflow,
    manualInflow,
    otherInflow,
    totalInflow,
    supplierPurchaseOutflow,
    supplierPaymentOutflow,
    refundOutflow,
    manualOutflow,
    otherOutflow,
    totalOutflow,
    netCashFlow,
    closingCashAndBank,
    reconciled: openingCashAndBank + netCashFlow === closingCashAndBank,
  };
}

export interface AccountingPeriodMetricDelta {
  key: 'netSales' | 'cogs' | 'grossProfit' | 'operatingExpense' | 'operatingProfit' | 'netProfit';
  label: string;
  current: number;
  previous: number;
  delta: number;
  /** Perubahan persentase terhadap periode sebelumnya; null bila basis sebelumnya 0. */
  deltaPct: number | null;
  /** Arah perubahan yang dianggap membaik secara bisnis. */
  favorableDirection: 'up' | 'down';
}

export interface AccountingPeriodComparison {
  currentPeriod: AccountingPeriod;
  previousPeriod: AccountingPeriod;
  currentProfitLoss: ProfitLoss;
  previousProfitLoss: ProfitLoss;
  metrics: AccountingPeriodMetricDelta[];
}

function shiftDateKeyUtc(dateKey: string, deltaDays: number): string {
  const [year, month, day] = dateKey.split('-').map(Number);
  const dt = new Date(Date.UTC(year!, month! - 1, day! + deltaDays));
  const yyyy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

/** Menghitung periode sebelumnya dengan panjang hari yang persis sama. */
export function resolvePreviousAccountingPeriod(
  period: AccountingPeriod,
  daySpan: number,
): AccountingPeriod {
  const safeSpan = Math.max(1, Math.floor(daySpan));
  const previousEndDateKey = shiftDateKeyUtc(period.startDateKey, -1);
  const previousStartDateKey = shiftDateKeyUtc(period.startDateKey, -safeSpan);
  return {
    startDateKey: previousStartDateKey,
    endDateKey: previousEndDateKey,
  };
}

/** Membandingkan kinerja laba rugi periode berjalan terhadap periode sebelumnya. */
export function buildAccountingPeriodComparison(
  entries: AccountingJournalEntry[],
  currentPeriod: AccountingPeriod,
  previousPeriod: AccountingPeriod,
  precomputedCurrent?: ProfitLoss,
): AccountingPeriodComparison {
  const currentProfitLoss = precomputedCurrent ?? buildProfitLoss(entries, currentPeriod);
  const previousProfitLoss = buildProfitLoss(entries, previousPeriod);

  const makeDelta = (
    key: AccountingPeriodMetricDelta['key'],
    label: string,
    favorableDirection: 'up' | 'down',
  ): AccountingPeriodMetricDelta => {
    const current = currentProfitLoss[key];
    const previous = previousProfitLoss[key];
    const delta = current - previous;
    const deltaPct = previous !== 0 ? roundRatio((delta / Math.abs(previous)) * 100, 1) : null;
    return { key, label, current, previous, delta, deltaPct, favorableDirection };
  };

  return {
    currentPeriod,
    previousPeriod,
    currentProfitLoss,
    previousProfitLoss,
    metrics: [
      makeDelta('netSales', 'Penjualan Bersih', 'up'),
      makeDelta('cogs', 'Harga Pokok Penjualan', 'down'),
      makeDelta('grossProfit', 'Laba Kotor', 'up'),
      makeDelta('operatingExpense', 'Beban Operasional', 'down'),
      makeDelta('operatingProfit', 'Laba Usaha', 'up'),
      makeDelta('netProfit', 'Laba Bersih', 'up'),
    ],
  };
}

export type AccountingDiagnosticSeverity = 'ok' | 'info' | 'warning' | 'error';

export interface AccountingDiagnosticItem {
  id: string;
  severity: AccountingDiagnosticSeverity;
  title: string;
  detail: string;
  recommendation: string;
}

/**
 * Diagnosis deterministik kesehatan pembukuan & anomali saldo berdasarkan
 * data jurnal dan neraca aktual (bukan skor semu).
 */
export function buildAccountingDiagnostics(input: {
  trialBalance: TrialBalance;
  balanceSheet: BalanceSheet;
  profitLoss: ProfitLoss;
  ratios: AccountingRatios;
  cashFlow: AccountingCashFlow;
  warnings: AccountingWarnings;
  periodEntryCount: number;
}): AccountingDiagnosticItem[] {
  const {
    trialBalance,
    balanceSheet,
    profitLoss,
    ratios,
    cashFlow,
    warnings,
    periodEntryCount,
  } = input;
  const items: AccountingDiagnosticItem[] = [];

  if (!trialBalance.balanced || !balanceSheet.balanced) {
    items.push({
      id: 'balance-mismatch',
      severity: 'error',
      title: 'Neraca atau neraca saldo tidak seimbang',
      detail: `Terdapat selisih neraca saldo Rp${trialBalance.difference.toLocaleString('id-ID')} dan selisih neraca Rp${balanceSheet.difference.toLocaleString('id-ID')}.`,
      recommendation: 'Periksa jurnal manual saldo awal dan pastikan sinkronisasi seluruh perangkat sudah tuntas.',
    });
  } else {
    items.push({
      id: 'balance-ok',
      severity: 'ok',
      title: 'Keseimbangan pembukuan terjaga',
      detail: 'Total debit sama dengan total kredit pada neraca saldo, dan total aset sama dengan kewajiban + ekuitas.',
      recommendation: 'Pertahankan pencatatan transaksi dan jurnal manual secara konsisten.',
    });
  }

  if (warnings.cogsIncomplete) {
    items.push({
      id: 'cogs-incomplete',
      severity: 'warning',
      title: 'Sebagian HPP belum terhitung',
      detail: `${warnings.cogsUnavailableQuantity.toLocaleString('id-ID')} satuan item terjual/direfund belum memiliki harga beli terakhir sehingga HPP tidak dijurnal.`,
      recommendation: 'Catat pembelian supplier atau lengkapi harga beli produk agar margin laba kotor dan saldo persediaan akurat.',
    });
  } else if (periodEntryCount > 0) {
    items.push({
      id: 'cogs-complete',
      severity: 'ok',
      title: 'HPP periode tercatat lengkap',
      detail: 'Seluruh item terjual dan direfund sudah memiliki acuan harga beli terakhir.',
      recommendation: 'Perbarui pembelian supplier secara berkala saat harga kulakan berubah.',
    });
  }

  const negativeAccounts: string[] = [];
  if (balanceSheet.cash < 0) negativeAccounts.push('Kas');
  if (balanceSheet.bank < 0) negativeAccounts.push('Bank/QRIS/Transfer');
  if (balanceSheet.inventory < 0) negativeAccounts.push('Persediaan');
  if (negativeAccounts.length > 0) {
    items.push({
      id: 'negative-asset-balance',
      severity: 'warning',
      title: `Anomali saldo negatif pada ${negativeAccounts.join(', ')}`,
      detail: 'Pengeluaran atau HPP melebihi saldo tercatat karena saldo awal belum dicatat atau metode pembayaran tidak sesuai.',
      recommendation: 'Catat saldo awal Kas, Bank, atau Persediaan melalui Jurnal Manual Admin (Debit Aset, Kredit Modal Pemilik).',
    });
  }

  if (warnings.excludedManualCreditCount > 0 || warnings.excludedManualCreditPaymentCount > 0) {
    items.push({
      id: 'manual-credit-excluded',
      severity: 'info',
      title: 'Utang pelanggan manual belum masuk jurnal',
      detail: `${warnings.excludedManualCreditCount.toLocaleString('id-ID')} utang manual dan ${warnings.excludedManualCreditPaymentCount.toLocaleString('id-ID')} cicilannya dikecualikan otomatis.`,
      recommendation: 'Jika ingin piutang manual masuk neraca, buat jurnal manual Admin (Debit Piutang Pelanggan, Kredit Modal/Pendapatan terkait).',
    });
  }

  if (warnings.refundWithoutTransactionCount > 0) {
    items.push({
      id: 'orphan-refund',
      severity: 'warning',
      title: 'Refund tanpa transaksi induk di perangkat ini',
      detail: `${warnings.refundWithoutTransactionCount.toLocaleString('id-ID')} refund tidak menemukan transaksi asalnya dan dijurnal lewat akun Kas.`,
      recommendation: 'Jalankan sinkronisasi penuh agar transaksi asal terunduh dan metode pembayaran refund terbaca tepat.',
    });
  }

  if (periodEntryCount > 0 && profitLoss.netProfit < 0) {
    items.push({
      id: 'net-loss',
      severity: 'warning',
      title: 'Periode berjalan mengalami rugi bersih',
      detail: `Laba bersih periode tercatat minus Rp${Math.abs(profitLoss.netProfit).toLocaleString('id-ID')}.`,
      recommendation: 'Tinjau rasio beban operasional, besaran potongan penjualan, serta kelengkapan pencatatan penjualan pada periode ini.',
    });
  }

  if (
    ratios.workingCapital < 0 ||
    (balanceSheet.payable > 0 &&
      balanceSheet.cash + balanceSheet.bank + balanceSheet.receivable < balanceSheet.payable)
  ) {
    items.push({
      id: 'liquidity-pressure',
      severity: 'warning',
      title: 'Tekanan likuiditas terhadap utang supplier',
      detail: `Utang supplier Rp${balanceSheet.payable.toLocaleString('id-ID')} melampaui dana cepat (Kas + Bank + Piutang) sebesar Rp${(balanceSheet.cash + balanceSheet.bank + balanceSheet.receivable).toLocaleString('id-ID')}.`,
      recommendation: 'Prioritaskan penagihan piutang pelanggan dan jadwalkan pembayaran cicilan supplier sesuai arus kas masuk.',
    });
  }

  if (!cashFlow.reconciled) {
    items.push({
      id: 'cashflow-unreconciled',
      severity: 'error',
      title: 'Arus kas periode belum terekonsiliasi',
      detail: 'Saldo Kas & Bank awal ditambah arus kas bersih tidak sama dengan saldo akhir.',
      recommendation: 'Muat ulang laporan dan periksa apakah ada jurnal manual dengan format tanggal tidak standar.',
    });
  }

  return items;
}

function csvCell(value: string | number): string {
  const text = String(value);
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/** CSV jurnal umum periode: satu baris per baris jurnal (debit/kredit). */
export function generateJournalCsv(
  entries: AccountingJournalEntry[],
  period: AccountingPeriod,
): string {
  const rows: string[] = [
    'Tanggal,Sumber,Keterangan,Kode Akun,Akun,Debit,Kredit',
  ];
  for (const entry of entries) {
    if (entry.dateKey < period.startDateKey || entry.dateKey > period.endDateKey) continue;
    for (const row of entry.lines) {
      const account = getAccount(row.account);
      rows.push(
        [
          entry.dateKey,
          entry.source === 'manual' ? 'Manual' : 'Otomatis',
          entry.description,
          account?.number ?? '',
          account?.label ?? row.account,
          row.debit,
          row.credit,
        ]
          .map(csvCell)
          .join(','),
      );
    }
  }
  return rows.join('\n');
}

export function generateProfitLossCsv(
  profitLoss: ProfitLoss,
  period: AccountingPeriod,
): string {
  const rows: Array<[string, number]> = [
    ['Penjualan', profitLoss.sales],
    ['Potongan Penjualan', -profitLoss.salesDiscount],
    ['Penjualan Bersih', profitLoss.netSales],
    ['Harga Pokok Penjualan', -profitLoss.cogs],
    ['Laba Kotor', profitLoss.grossProfit],
    ['Beban Operasional', -profitLoss.operatingExpense],
    ['Laba Usaha', profitLoss.operatingProfit],
    ['Pendapatan Lain', profitLoss.otherIncome],
    ['Beban Lain', -profitLoss.otherExpense],
    ['Laba Bersih', profitLoss.netProfit],
  ];
  return [
    `Laba Rugi,${period.startDateKey} s.d. ${period.endDateKey}`,
    'Keterangan,Nominal',
    ...rows.map(([label, amount]) => `${csvCell(label)},${amount}`),
  ].join('\n');
}

export function generateBalanceSheetCsv(
  balanceSheet: BalanceSheet,
  asOfDateKey: string,
): string {
  const rows: Array<[string, string, number]> = [
    ['Aset', 'Kas', balanceSheet.cash],
    ['Aset', 'Bank/QRIS/Transfer', balanceSheet.bank],
    ['Aset', 'Piutang Pelanggan', balanceSheet.receivable],
    ['Aset', 'Persediaan', balanceSheet.inventory],
    ['Aset', 'Total Aset', balanceSheet.totalAssets],
    ['Kewajiban', 'Utang Supplier', balanceSheet.payable],
    ['Kewajiban', 'Total Kewajiban', balanceSheet.totalLiabilities],
    ['Ekuitas', 'Modal Pemilik', balanceSheet.capital],
    ['Ekuitas', 'Laba Ditahan', balanceSheet.retainedEarnings],
    ['Ekuitas', 'Total Ekuitas', balanceSheet.totalEquity],
    ['Total', 'Total Kewajiban + Ekuitas', balanceSheet.totalLiabilitiesAndEquity],
  ];
  return [
    `Neraca Sederhana,Per ${asOfDateKey}`,
    'Kelompok,Pos,Nominal',
    ...rows.map(([group, label, amount]) => [group, label, amount].map(csvCell).join(',')),
  ].join('\n');
}

export function generateAccountingAnalysisCsv(input: {
  period: AccountingPeriod;
  ratios: AccountingRatios;
  cashFlow: AccountingCashFlow;
  comparison: AccountingPeriodComparison | null;
  diagnostics: AccountingDiagnosticItem[];
}): string {
  const { period, ratios, cashFlow, comparison, diagnostics } = input;
  const pct = (value: number | null) => (value === null ? 'Belum tersedia' : `${value}%`);
  const ratioX = (value: number | null, emptyLabel: string) =>
    value === null ? emptyLabel : `${value}x`;

  const lines: string[] = [
    `Analisa Keuangan,${period.startDateKey} s.d. ${period.endDateKey}`,
    '',
    'Bagian,Indikator,Nilai,Keterangan',
    ['Rasio', 'Margin Laba Kotor', pct(ratios.grossMarginPct), 'Laba Kotor / Penjualan Bersih']
      .map(csvCell)
      .join(','),
    ['Rasio', 'Margin Laba Usaha', pct(ratios.operatingMarginPct), 'Laba Usaha / Penjualan Bersih']
      .map(csvCell)
      .join(','),
    ['Rasio', 'Margin Laba Bersih', pct(ratios.netMarginPct), 'Laba Bersih / Penjualan Bersih']
      .map(csvCell)
      .join(','),
    [
      'Rasio',
      'Rasio Beban Operasional',
      pct(ratios.operatingExpenseRatioPct),
      'Beban Operasional / Penjualan Bersih',
    ]
      .map(csvCell)
      .join(','),
    ['Rasio', 'Rasio Potongan Penjualan', pct(ratios.discountRatioPct), 'Potongan / Penjualan']
      .map(csvCell)
      .join(','),
    [
      'Rasio',
      'Rasio Lancar (Current Ratio)',
      ratioX(ratios.currentRatio, 'Tanpa utang'),
      'Total Aset / Utang Supplier',
    ]
      .map(csvCell)
      .join(','),
    [
      'Rasio',
      'Rasio Cepat (Quick Ratio)',
      ratioX(ratios.quickRatio, 'Tanpa utang'),
      '(Kas + Bank + Piutang) / Utang Supplier',
    ]
      .map(csvCell)
      .join(','),
    [
      'Rasio',
      'Utang terhadap Ekuitas (DER)',
      ratioX(ratios.debtToEquityRatio, 'Belum tersedia'),
      'Utang Supplier / Total Ekuitas',
    ]
      .map(csvCell)
      .join(','),
    ['Rasio', 'Modal Kerja Bersih', ratios.workingCapital, 'Total Aset - Utang Supplier']
      .map(csvCell)
      .join(','),
    ['Rasio', 'Dana Likuid (Kas + Bank)', ratios.liquidCash, 'Kas + Bank/QRIS/Transfer']
      .map(csvCell)
      .join(','),
    '',
    'Arus Kas Periode,Nominal',
    ['Saldo Awal Kas & Bank', cashFlow.openingCashAndBank].map(csvCell).join(','),
    ['Masuk - Penjualan Tunai/Bank/QRIS', cashFlow.salesInflow].map(csvCell).join(','),
    ['Masuk - Cicilan Piutang Pelanggan', cashFlow.receivableInflow].map(csvCell).join(','),
    ['Masuk - Jurnal Manual', cashFlow.manualInflow].map(csvCell).join(','),
    ['Total Kas Masuk', cashFlow.totalInflow].map(csvCell).join(','),
    ['Keluar - Pembelian Supplier', -cashFlow.supplierPurchaseOutflow].map(csvCell).join(','),
    ['Keluar - Cicilan Utang Supplier', -cashFlow.supplierPaymentOutflow].map(csvCell).join(','),
    ['Keluar - Refund Pelanggan', -cashFlow.refundOutflow].map(csvCell).join(','),
    ['Keluar - Jurnal Manual', -cashFlow.manualOutflow].map(csvCell).join(','),
    ['Total Kas Keluar', -cashFlow.totalOutflow].map(csvCell).join(','),
    ['Arus Kas Bersih Periode', cashFlow.netCashFlow].map(csvCell).join(','),
    ['Saldo Akhir Kas & Bank', cashFlow.closingCashAndBank].map(csvCell).join(','),
  ];

  if (comparison) {
    lines.push(
      '',
      `Perbandingan Periode (${comparison.previousPeriod.startDateKey} s.d. ${comparison.previousPeriod.endDateKey})`,
      'Metrik,Periode Berjalan,Periode Sebelumnya,Selisih,Perubahan (%)',
    );
    for (const row of comparison.metrics) {
      lines.push(
        [
          row.label,
          row.current,
          row.previous,
          row.delta,
          row.deltaPct === null ? '—' : `${row.deltaPct}%`,
        ]
          .map(csvCell)
          .join(','),
      );
    }
  }

  lines.push('', 'Diagnosis Pembukuan,Tingkat,Ringkasan,Rekomendasi');
  for (const item of diagnostics) {
    lines.push(
      [item.title, item.severity, item.detail, item.recommendation].map(csvCell).join(','),
    );
  }

  return lines.join('\n');
}

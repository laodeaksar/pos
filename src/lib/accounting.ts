import type {
  CreditPaymentRecord,
  CustomerCreditRecord,
  JournalEntryRecord,
  PaymentMethod,
  ProductRecord,
  RefundRecord,
  SupplierPaymentRecord,
  SupplierPurchaseRecord,
  TransactionItemRecord,
  TransactionRecord,
} from '@/lib/db/schema';

/**
 * Akuntansi lengkap (fitur beta `full_accounting`, mati secara bawaan).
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
  manualEntries?: JournalEntryRecord[];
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
    entries.push({
      id: `auto:sale:${tx.id}`,
      dateKey: localDateKey(tx.created_at),
      occurredAt: tx.created_at,
      source: 'automatic',
      sourceLabel: creditAmount > 0 ? 'Penjualan Kredit' : 'Penjualan',
      description: `Penjualan ${tx.receipt_number}`,
      lines: compactLines([
        line(paymentAccount(tx.payment_method), paidAmount, 0),
        line('receivable', creditAmount, 0),
        line('sales_discount', tx.discount_total, 0),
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
        line(paymentAccount(tx?.payment_method ?? 'cash'), 0, cashBack),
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

  for (const purchase of input.supplierPurchases ?? []) {
    const initialPayment = (input.supplierPayments ?? []).find(
      (payment) => payment.purchase_id === purchase.id && payment.kind === 'initial',
    );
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

  for (const payment of input.supplierPayments ?? []) {
    // Pembayaran awal sudah dijurnal pada entri pembelian.
    if (payment.kind !== 'installment') continue;
    const purchase = (input.supplierPurchases ?? []).find(
      (row) => row.id === payment.purchase_id,
    );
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

  entries.sort(
    (a, b) =>
      a.dateKey.localeCompare(b.dateKey) ||
      a.occurredAt.localeCompare(b.occurredAt) ||
      a.id.localeCompare(b.id),
  );
  return { entries, warnings };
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
  otherIncome: number;
  totalIncome: number;
  cogs: number;
  grossProfit: number;
  operatingExpense: number;
  otherExpense: number;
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

/** Laba rugi periode: pendapatan - potongan - HPP - beban. */
export function buildProfitLoss(
  entries: AccountingJournalEntry[],
  period: AccountingPeriod,
): ProfitLoss {
  const sales = periodNet(entries, period, 'sales');
  const salesDiscount = periodNet(entries, period, 'sales_discount');
  const otherIncome = periodNet(entries, period, 'other_income');
  const cogs = periodNet(entries, period, 'cogs');
  const operatingExpense = periodNet(entries, period, 'operating_expense');
  const otherExpense = periodNet(entries, period, 'other_expense');
  const totalIncome = sales - salesDiscount + otherIncome;
  const grossProfit = totalIncome - cogs;
  return {
    sales,
    salesDiscount,
    otherIncome,
    totalIncome,
    cogs,
    grossProfit,
    operatingExpense,
    otherExpense,
    netProfit: grossProfit - operatingExpense - otherExpense,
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
    ['Pendapatan Lain', profitLoss.otherIncome],
    ['Total Pendapatan', profitLoss.totalIncome],
    ['Harga Pokok Penjualan', -profitLoss.cogs],
    ['Laba Kotor', profitLoss.grossProfit],
    ['Beban Operasional', -profitLoss.operatingExpense],
    ['Beban Lain', -profitLoss.otherExpense],
    ['Laba Bersih', profitLoss.netProfit],
  ];
  return [
    `Laba Rugi,${period.startDateKey} s.d. ${period.endDateKey}`,
    'Keterangan,Nominal',
    ...rows.map(([label, amount]) => `${csvCell(label)},${amount}`),
  ].join('\n');
}

import { useMemo } from 'react';
import {
  buildAccountBalances,
  buildAccountingCashFlow,
  buildAccountingDiagnostics,
  buildAccountingJournal,
  buildAccountingPeriodComparison,
  buildAccountingRatios,
  buildBalanceSheet,
  buildCogsCompleteness,
  buildProfitLoss,
  buildTrialBalance,
  resolvePreviousAccountingPeriod,
} from '@/lib/accounting';
import { resolveAdvancedReportPeriod } from '@/lib/advanced-reports';
import type {
  CreditPaymentRecord,
  CustomerCreditRecord,
  DailyExpenseRecord,
  JournalEntryRecord,
  ProductRecord,
  RefundRecord,
  SupplierPaymentRecord,
  SupplierPurchaseRecord,
  SupplierReturnRecord,
  TransactionItemRecord,
  TransactionPaymentRecord,
  TransactionRecord,
} from '@/lib/db/schema';
import { flattenJournalLines } from './accounting.columns';

export type AccountingPeriodPreset = '1' | '7' | '30' | 'all';

export type CogsModalScope = 'period' | 'year' | null;

export type AccountingSection =
  | 'jurnal'
  | 'buku-besar'
  | 'neraca-saldo'
  | 'laba-rugi'
  | 'neraca'
  | 'analisa'
  | 'tutup-buku';

export interface AccountingDatasetInput {
  transactions: TransactionRecord[];
  items: TransactionItemRecord[];
  refunds: RefundRecord[];
  products: ProductRecord[];
  customerCredits: CustomerCreditRecord[];
  creditPayments: CreditPaymentRecord[];
  supplierPurchases: SupplierPurchaseRecord[];
  supplierPayments: SupplierPaymentRecord[];
  supplierReturns?: SupplierReturnRecord[];
  manualEntries: JournalEntryRecord[];
  dailyExpenses?: DailyExpenseRecord[];
  transactionPayments?: TransactionPaymentRecord[];
  selectedDate: string;
  preset: AccountingPeriodPreset;
}

export function useAccountingReportModel({
  transactions,
  items,
  refunds,
  products,
  customerCredits,
  creditPayments,
  supplierPurchases,
  supplierPayments,
  supplierReturns,
  manualEntries,
  dailyExpenses,
  transactionPayments,
  selectedDate,
  preset,
}: AccountingDatasetInput) {
  const journal = useMemo(
    () =>
      buildAccountingJournal({
        transactions,
        items,
        refunds,
        products,
        customerCredits,
        creditPayments,
        supplierPurchases,
        supplierPayments,
        supplierReturns,
        manualEntries,
        dailyExpenses,
        transactionPayments,
      }),
    [
      transactions,
      items,
      refunds,
      products,
      customerCredits,
      creditPayments,
      supplierPurchases,
      supplierPayments,
      supplierReturns,
      manualEntries,
      dailyExpenses,
      transactionPayments,
    ],
  );

  const period = useMemo(() => {
    if (preset === 'all') {
      const first = journal.entries[0]?.dateKey;
      return {
        startDateKey: first && first < selectedDate ? first : selectedDate,
        endDateKey: selectedDate,
      };
    }
    return resolveAdvancedReportPeriod(selectedDate, Number(preset));
  }, [journal.entries, preset, selectedDate]);

  const balances = useMemo(
    () => buildAccountBalances(journal.entries, period),
    [journal.entries, period],
  );
  const trialBalance = useMemo(() => buildTrialBalance(balances), [balances]);
  const profitLoss = useMemo(
    () => buildProfitLoss(journal.entries, period),
    [journal.entries, period],
  );
  const balanceSheet = useMemo(() => buildBalanceSheet(balances), [balances]);
  const ratios = useMemo(
    () => buildAccountingRatios(profitLoss, balanceSheet),
    [profitLoss, balanceSheet],
  );
  const cashFlow = useMemo(
    () => buildAccountingCashFlow(journal.entries, balances, period),
    [journal.entries, balances, period],
  );
  const periodComparison = useMemo(() => {
    if (preset === 'all') return null;
    const previousPeriod = resolvePreviousAccountingPeriod(period, Number(preset));
    return buildAccountingPeriodComparison(journal.entries, period, previousPeriod, profitLoss);
  }, [journal.entries, period, preset, profitLoss]);

  const periodEntries = useMemo(
    () =>
      journal.entries.filter(
        (entry) => entry.dateKey >= period.startDateKey && entry.dateKey <= period.endDateKey,
      ),
    [journal.entries, period],
  );
  const diagnostics = useMemo(
    () =>
      buildAccountingDiagnostics({
        trialBalance,
        balanceSheet,
        profitLoss,
        ratios,
        cashFlow,
        warnings: journal.warnings,
        periodEntryCount: periodEntries.length,
      }),
    [
      trialBalance,
      balanceSheet,
      profitLoss,
      ratios,
      cashFlow,
      journal.warnings,
      periodEntries.length,
    ],
  );
  const cogsCompleteness = useMemo(
    () => buildCogsCompleteness({ products, transactions, items, refunds, period }),
    [products, transactions, items, refunds, period],
  );
  const yearCogsCompleteness = useMemo(() => {
    const year = selectedDate.slice(0, 4);
    return buildCogsCompleteness({
      products,
      transactions,
      items,
      refunds,
      period: { startDateKey: `${year}-01-01`, endDateKey: `${year}-12-31` },
    });
  }, [products, transactions, items, refunds, selectedDate]);
  const journalRows = useMemo(() => flattenJournalLines(periodEntries), [periodEntries]);
  const ledgerRows = useMemo(
    () =>
      balances.filter(
        (row) =>
          row.openingBalance !== 0 || row.periodDebit !== 0 || row.periodCredit !== 0,
      ),
    [balances],
  );

  return {
    journal,
    period,
    balances,
    trialBalance,
    profitLoss,
    balanceSheet,
    ratios,
    cashFlow,
    periodComparison,
    periodEntries,
    diagnostics,
    cogsCompleteness,
    yearCogsCompleteness,
    journalRows,
    ledgerRows,
  };
}

export type AccountingReportModel = ReturnType<typeof useAccountingReportModel>;

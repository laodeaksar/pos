import * as stylex from '@stylexjs/stylex';
import { useCallback, useMemo } from 'react';
import { BookOpenCheck, Scale } from 'lucide-react';
import {
  Alert,
  Badge,
  Button,
  Calendar,
  Card,
  DataTable,
  EmptyState,
  GuideButton,
  MoneyText,
  Tabs,
  useConfirm,
  useToast,
} from '@/components/ui';
import { useAuth } from '@/features/auth/AuthProvider';
import {
  buildAccountBalances,
  buildAccountingCashFlow,
  buildAccountingDiagnostics,
  buildAccountingJournal,
  buildAccountingPeriodComparison,
  buildAccountingRatios,
  buildCogsCompleteness,
  buildBalanceSheet,
  buildProfitLoss,
  buildTrialBalance,
  resolvePreviousAccountingPeriod,
  type AccountingJournalEntry,
} from '@/lib/accounting';
import { resolveAdvancedReportPeriod } from '@/lib/advanced-reports';
import { getPosDatabase } from '@/lib/db/database';
import { reverseJournalEntry } from '@/lib/db/journal.repo';
import type {
  CreditPaymentRecord,
  CustomerCreditRecord,
  JournalEntryRecord,
  ProductRecord,
  RefundRecord,
  SupplierPaymentRecord,
  SupplierPurchaseRecord,
  TransactionItemRecord,
  TransactionRecord,
} from '@/lib/db/schema';
import { formatDateOnlyId, formatNumberId, formatShortDateId } from '@/lib/format';
import { reportToolbarStyles as toolbarStyles } from '@/styles/controls/card';
import { u } from '@/styles/utilities';
import {
  createJournalColumns,
  createLedgerColumns,
  createTrialBalanceColumns,
  flattenJournalLines,
} from './accounting.columns';
import { AccountingAnalysisPanel } from './AccountingAnalysisPanel';
import { CogsCompletenessModal } from './CogsCompletenessModal';
import { ManualJournalModal } from './ManualJournalModal';
import { YearEndClosingCard } from './YearEndClosingCard';
import { getLocalDateKey } from './reports.logic';

const ACCOUNTING_GUIDE_ITEMS = [
  'Jurnal otomatis diturunkan dari penjualan, refund, utang pelanggan dari transaksi, dan pembelian supplier di perangkat ini.',
  'HPP memakai harga beli terakhir produk, bukan FIFO. Pembelian supplier berikutnya memperbarui harga beli secara otomatis.',
  'Persediaan awal dan modal awal tidak dicatat otomatis; catat lewat jurnal manual (khusus Admin).',
  'Pajak belum dijurnal terpisah. Fitur ini adalah alat bantu pencatatan harian, bukan pengganti akuntan.',
] as const;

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
  manualEntries: JournalEntryRecord[];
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
  manualEntries,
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
        manualEntries,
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
      manualEntries,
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

export interface AccountingTabProps {
  reportModel: AccountingReportModel;
  selectedDate: string;
  todayKey: string;
  onSelectDate: (dateKey: string) => void;
  preset: AccountingPeriodPreset;
  onSelectPreset: (preset: AccountingPeriodPreset) => void;
  activeSection: AccountingSection;
  onSelectSection: (section: AccountingSection) => void;
  journalModalOpen: boolean;
  onJournalModalOpenChange: (open: boolean) => void;
  cogsModalScope: CogsModalScope;
  onCogsModalScopeChange: (scope: CogsModalScope) => void;
}

function SummaryRow({
  label,
  amount,
  strong = false,
  badge,
}: {
  label: string;
  amount: number;
  strong?: boolean;
  badge?: string;
}) {
  return (
    <div
      {...stylex.props(
        u.list_item_py_2_5_flush,
        u.flex_between,
        u.gap_3,
      )}
    >
      <span
        {...stylex.props(
          u.text_sm,
          strong ? u.font_bold : u.font_medium,
          u.text_base_content,
          u.flex_center_y,
          u.gap_2,
          u.min_w_0,
        )}
      >
        {label}
        {badge && (
          <Badge variant="warning" size="xs">
            {badge}
          </Badge>
        )}
      </span>
      <MoneyText
        amount={amount}
        className={[u.text_sm, strong ? u.font_bold : u.font_semibold, u.shrink_0]}
      />
    </div>
  );
}

/**
 * Tab Akuntansi (fitur `full_accounting`, status stabil). Hanya dirender saat
 * saklar aktif. Jurnal otomatis diturunkan dari data lokal; jurnal
 * manual Admin tersimpan append-only dan dibatalkan lewat entri
 * pembalik.
 */
export function AccountingTab({
  reportModel,
  selectedDate,
  todayKey,
  onSelectDate,
  preset,
  onSelectPreset,
  activeSection,
  onSelectSection,
  journalModalOpen,
  onJournalModalOpenChange,
  cogsModalScope,
  onCogsModalScopeChange,
}: AccountingTabProps) {
  const { user, isAdmin } = useAuth();
  const { showToast } = useToast();
  const confirm = useConfirm();
  const db = getPosDatabase();

  const {
    journal,
    period,
    trialBalance,
    profitLoss,
    balanceSheet,
    ratios,
    cashFlow,
    periodComparison,
    diagnostics,
    cogsCompleteness,
    yearCogsCompleteness,
    journalRows,
    ledgerRows,
  } = reportModel;

  const handleReverse = useCallback(
    async (entry: AccountingJournalEntry) => {
      if (!entry.manualEntryId) return;
      const ok = await confirm({
        title: 'Batalkan jurnal manual?',
        message: `Jurnal "${entry.description}" akan dibatalkan dengan entri pembalik bertanggal hari ini. Jurnal asal tetap tampil dan ditandai sudah dibatalkan.`,
        confirmLabel: 'Batalkan Jurnal',
        cancelLabel: 'Kembali',
        confirmVariant: 'error',
      });
      if (!ok) return;
      try {
        await reverseJournalEntry(
          {
            entryId: entry.manualEntryId,
            entryDate: getLocalDateKey(new Date()),
            reason: 'Dibatalkan dari tab Akuntansi',
            actor_role: user?.role,
            actor_id: user?.id,
          },
          db,
        );
        showToast('Jurnal dibatalkan dengan entri pembalik.', 'success');
      } catch (err) {
        showToast(
          err instanceof Error ? err.message : 'Gagal membatalkan jurnal.',
          'error',
        );
      }
    },
    [confirm, db, showToast, user?.id, user?.role],
  );

  const journalColumns = useMemo(
    () =>
      createJournalColumns({
        isAdmin,
        onReverse: (entry) => void handleReverse(entry),
      }),
    [handleReverse, isAdmin],
  );
  const ledgerColumns = useMemo(() => createLedgerColumns(), []);
  const trialColumns = useMemo(() => createTrialBalanceColumns(), []);

  const periodKey = `${period.startDateKey}_${period.endDateKey}`;
  const shortPeriodLabel =
    period.startDateKey === period.endDateKey
      ? formatShortDateId(period.endDateKey)
      : `${formatShortDateId(period.startDateKey)} s.d. ${formatShortDateId(period.endDateKey)}`;
  const fullPeriodLabel =
    period.startDateKey === period.endDateKey
      ? formatDateOnlyId(period.endDateKey)
      : `${formatDateOnlyId(period.startDateKey)} s.d. ${formatDateOnlyId(period.endDateKey)}`;
  const { warnings } = journal;
  const profitLossActiveCount = [
    profitLoss.sales,
    profitLoss.salesDiscount,
    profitLoss.otherIncome,
    profitLoss.cogs,
    profitLoss.operatingExpense,
    profitLoss.otherExpense,
  ].filter((value) => value !== 0).length;
  const balanceSheetActiveCount = [
    balanceSheet.cash,
    balanceSheet.bank,
    balanceSheet.receivable,
    balanceSheet.inventory,
    balanceSheet.payable,
    balanceSheet.capital,
    balanceSheet.retainedEarnings,
  ].filter((value) => value !== 0).length;

  return (
    <div data-sx="space-y-4">
      {cogsCompleteness.periodIncomplete && (
        <Alert
          variant="warning"
          title="HPP periode ini belum lengkap"
          action={
            <Button
              type="button"
              size="xs"
              variant="primary"
              onClick={() => onCogsModalScopeChange('period')}
            >
              {isAdmin
                ? `Lengkapi HPP (${formatNumberId(cogsCompleteness.periodProductCount)})`
                : `Lihat Daftar (${formatNumberId(cogsCompleteness.periodProductCount)})`}
            </Button>
          }
        >
          {formatNumberId(cogsCompleteness.periodUnavailableQuantity)} item dari{' '}
          {formatNumberId(cogsCompleteness.periodProductCount)} produk terjual/direfund pada
          periode ini belum punya harga beli, sehingga HPP tidak terhitung dan laba kotor ditandai
          belum lengkap.
        </Alert>
      )}
      {(warnings.excludedManualCreditCount > 0 ||
        warnings.excludedManualCreditPaymentCount > 0) && (
        <Alert variant="warning" title="Utang manual tidak dijurnal otomatis">
          {formatNumberId(warnings.excludedManualCreditCount)} utang pelanggan manual dan{' '}
          {formatNumberId(warnings.excludedManualCreditPaymentCount)} cicilannya dikecualikan
          karena asal ekonominya tidak diketahui aplikasi. Catat lewat jurnal manual bila perlu
          agar piutang lengkap.
        </Alert>
      )}
      {warnings.refundWithoutTransactionCount > 0 && (
        <Alert variant="warning" title="Refund tanpa transaksi asal">
          {formatNumberId(warnings.refundWithoutTransactionCount)} refund transaksi asalnya
          belum ada di perangkat ini; jurnalnya memakai akun Kas. Sinkronkan data terlebih dahulu
          agar metode pembayaran asalnya terbaca.
        </Alert>
      )}

      <div {...stylex.props(toolbarStyles.bar)}>
        <div {...stylex.props(u.flex_center_y, u.flex_wrap, u.gap_2, u.min_w_0)}>
          <Calendar
            value={selectedDate}
            onChange={onSelectDate}
            maxDate={todayKey}
            todayKey={todayKey}
            showDayNavigation
            ariaLabel="Pilih tanggal akhir periode akuntansi"
          />
          <Tabs
            ariaLabel="Panjang periode akuntansi"
            size="xs"
            value={preset}
            onChange={onSelectPreset}
            items={[
              { value: '1', label: 'Tanggal terpilih' },
              { value: '7', label: '7 hari' },
              { value: '30', label: '30 hari' },
              { value: 'all', label: 'Semua' },
            ]}
          />
        </div>
        <div {...stylex.props(u.flex_center_y, u.gap_1_5)}>
          <Badge variant="neutral" size="sm" wrap title={`Periode: ${fullPeriodLabel}`}>
            Periode: {shortPeriodLabel}
          </Badge>
          <GuideButton
            label="Info panduan akuntansi"
            title="Panduan Akuntansi Lengkap"
            description="Ringkasan cara kerja pencatatan otomatis dan batasan fitur akuntansi lokal."
            items={ACCOUNTING_GUIDE_ITEMS}
            extraContent={
              cogsCompleteness.productsWithoutCost.length > 0
                ? (closeGuide) => (
                    <div {...stylex.props(u.flex_between, u.flex_wrap, u.gap_2)}>
                      <span>
                        Masih ada{' '}
                        <strong>
                          {formatNumberId(cogsCompleteness.productsWithoutCost.length)} produk
                        </strong>{' '}
                        di katalog yang belum memiliki harga beli tercatat.
                      </span>
                      <Button
                        type="button"
                        size="xs"
                        variant="outline"
                        onClick={() => {
                          closeGuide();
                          onCogsModalScopeChange('period');
                        }}
                      >
                        {isAdmin ? 'Lengkapi HPP' : 'Lihat Daftar HPP'}
                      </Button>
                    </div>
                  )
                : undefined
            }
          />
        </div>
      </div>

      <div
        {...stylex.props(
          u.grid,
          u.grid_cols_3,
          u.lg_grid_cols_5,
          u.gap_3,
          u.combo_grid_cols_3_lg_grid_cols_5,
        )}
      >
        <div {...stylex.props(u.rounded_box, u.border_default, u.bg_base_100, u.p_4, u.combo_col_span_3_lg_col_span_2)}>
          <p {...stylex.props(u.text_xs, u.font_medium, u.text_base_content_65)}>
            Laba Bersih Periode
          </p>
          <p
            {...stylex.props(
              u.mt_1,
              u.text_xl,
              u.sm_text_2xl,
              u.font_bold,
              profitLoss.netProfit >= 0 ? u.text_success : u.text_error,
              u.truncate,
              u.combo_text_xl_sm_text_2xl,
            )}
          >
            <MoneyText amount={profitLoss.netProfit} />
          </p>
          <p {...stylex.props(u.mt_0_5, u.text_xs, u.text_base_content_65)}>
            Penjualan bersih <MoneyText amount={profitLoss.netSales} /> · HPP{' '}
            <MoneyText amount={profitLoss.cogs} />
          </p>
        </div>
        <div {...stylex.props(u.rounded_box, u.border_default, u.bg_base_100, u.p_4)}>
          <p {...stylex.props(u.text_xs, u.font_medium, u.text_base_content_65)}>
            Total Aset (akhir periode)
          </p>
          <p
            {...stylex.props(
              u.mt_1,
              u.text_xl,
              u.sm_text_2xl,
              u.font_bold,
              u.text_primary,
              u.truncate,
              u.combo_text_xl_sm_text_2xl,
            )}
          >
            <MoneyText amount={balanceSheet.totalAssets} />
          </p>
          <p {...stylex.props(u.mt_0_5, u.text_xs, u.text_base_content_65)}>
            Kas + Bank + Piutang + Persediaan
          </p>
        </div>
        <div {...stylex.props(u.rounded_box, u.border_default, u.bg_base_100, u.p_4)}>
          <p {...stylex.props(u.text_xs, u.font_medium, u.text_base_content_65)}>
            Kewajiban + Ekuitas
          </p>
          <p
            {...stylex.props(
              u.mt_1,
              u.text_xl,
              u.sm_text_2xl,
              u.font_bold,
              u.text_base_content,
              u.truncate,
              u.combo_text_xl_sm_text_2xl,
            )}
          >
            <MoneyText amount={balanceSheet.totalLiabilitiesAndEquity} />
          </p>
          <p {...stylex.props(u.mt_0_5, u.text_xs, u.text_base_content_65)}>
            Utang supplier + modal + laba ditahan
          </p>
        </div>
        <div {...stylex.props(u.rounded_box, u.border_default, u.bg_base_100, u.p_4)}>
          <p {...stylex.props(u.text_xs, u.font_medium, u.text_base_content_65)}>
            Neraca Saldo
          </p>
          <p {...stylex.props(u.mt_1)}>
            <Badge variant={trialBalance.balanced ? 'success' : 'error'} size="sm">
              {trialBalance.balanced ? 'Seimbang' : 'Tidak seimbang'}
            </Badge>
          </p>
          <p {...stylex.props(u.mt_1, u.text_xs, u.text_base_content_65)}>
            Debit <MoneyText amount={trialBalance.totalDebit} /> · Kredit{' '}
            <MoneyText amount={trialBalance.totalCredit} />
          </p>
        </div>
      </div>

      {!balanceSheet.balanced && (
        <Alert variant="error" title="Neraca tidak seimbang">
          Selisih aset terhadap kewajiban + ekuitas sebesar{' '}
          <MoneyText amount={balanceSheet.difference} />. Periksa jurnal manual saldo awal dan
          data yang belum tersinkron ke perangkat ini.
        </Alert>
      )}

      <Tabs
        ariaLabel="Bagian akuntansi"
        value={activeSection}
        onChange={onSelectSection}
        items={[
          { value: 'jurnal', label: 'Jurnal Umum', count: journalRows.length },
          { value: 'buku-besar', label: 'Buku Besar', count: ledgerRows.length },
          { value: 'neraca-saldo', label: 'Neraca Saldo', count: trialBalance.rows.length },
          { value: 'laba-rugi', label: 'Laba Rugi', count: profitLossActiveCount },
          { value: 'neraca', label: 'Neraca Sederhana', count: balanceSheetActiveCount },
          { value: 'analisa', label: 'Analisa Keuangan', count: diagnostics.length },
          { value: 'tutup-buku', label: 'Tutup Buku' },
        ]}
      />

      <div role="tabpanel">
        {activeSection === 'jurnal' ? (
          <Card
            title="Jurnal Umum"
            subtitle="Jurnal manual dan otomatis periode terpilih. Jurnal manual tidak dapat diedit; pembatalan memakai entri pembalik."
          >
            <DataTable
              caption="Jurnal umum akuntansi periode terpilih"
              rows={journalRows}
              rowKey={(row) => row.id}
              pageSize={10}
              resetPageKey={periodKey}
              emptyState={
                <EmptyState
                  icon={<BookOpenCheck {...stylex.props(u.size_6)} aria-hidden="true" />}
                  title="Belum ada jurnal pada periode ini"
                  description="Penjualan, pembelian supplier, atau jurnal manual Admin akan muncul di sini."
                />
              }
              columns={journalColumns}
            />
          </Card>
        ) : activeSection === 'buku-besar' ? (
          <Card
            title="Buku Besar"
            subtitle="Saldo awal sebelum periode, mutasi debit/kredit periode, dan saldo akhir per akun mengikuti sisi normalnya."
          >
            <DataTable
              caption="Buku besar per akun periode terpilih"
              rows={ledgerRows}
              rowKey={(row) => row.account.code}
              pageSize={10}
              resetPageKey={periodKey}
              emptyState={
                <EmptyState
                  icon={<Scale {...stylex.props(u.size_6)} aria-hidden="true" />}
                  title="Belum ada saldo akun"
                  description="Buku besar terisi setelah ada jurnal pada atau sebelum periode ini."
                />
              }
              columns={ledgerColumns}
            />
          </Card>
        ) : activeSection === 'neraca-saldo' ? (
          <Card
            title="Neraca Saldo"
            subtitle="Saldo kumulatif seluruh akun per akhir periode."
          >
            <DataTable
              caption="Neraca saldo per akhir periode"
              rows={trialBalance.rows}
              rowKey={(row) => row.account.code}
              emptyState={
                <EmptyState
                  icon={<Scale {...stylex.props(u.size_6)} aria-hidden="true" />}
                  title="Belum ada saldo"
                  description="Neraca saldo terisi setelah ada jurnal."
                />
              }
              columns={trialColumns}
            />
            <div data-sx="divide-y divide-base-300">
              <SummaryRow label="Total Debit" amount={trialBalance.totalDebit} strong />
              <SummaryRow label="Total Kredit" amount={trialBalance.totalCredit} strong />
            </div>
          </Card>
        ) : activeSection === 'laba-rugi' ? (
          <Card
            title="Laba Rugi Periode"
            subtitle="Penjualan bersih dikurangi HPP menjadi laba kotor, dikurangi beban operasional menjadi laba usaha, lalu ditambah pos lain-lain."
          >
            <div data-sx="divide-y divide-base-300">
              <SummaryRow label="Penjualan" amount={profitLoss.sales} />
              <SummaryRow label="Potongan Penjualan" amount={-profitLoss.salesDiscount} />
              <SummaryRow label="Penjualan Bersih" amount={profitLoss.netSales} strong />
              <SummaryRow label="Harga Pokok Penjualan" amount={-profitLoss.cogs} />
              <SummaryRow
                label="Laba Kotor"
                amount={profitLoss.grossProfit}
                strong
                badge={cogsCompleteness.periodIncomplete ? 'Belum lengkap' : undefined}
              />
              <SummaryRow label="Beban Operasional" amount={-profitLoss.operatingExpense} />
              <SummaryRow label="Laba Usaha" amount={profitLoss.operatingProfit} strong />
              <SummaryRow label="Pendapatan Lain" amount={profitLoss.otherIncome} />
              <SummaryRow label="Beban Lain" amount={-profitLoss.otherExpense} />
              <SummaryRow label="Laba Bersih" amount={profitLoss.netProfit} strong />
            </div>
          </Card>
        ) : activeSection === 'neraca' ? (
          <Card
            title="Neraca Sederhana"
            subtitle="Posisi per akhir periode. Laba ditahan adalah laba kumulatif sampai akhir periode, termasuk periode berjalan."
          >
            <div
              {...stylex.props(
                u.grid,
                u.grid_cols_1,
                u.lg_grid_cols_12,
                u.gap_4,
                u.combo_grid_cols_1_lg_grid_cols_12,
              )}
            >
              <div {...stylex.props(u.lg_col_span_5)}>
                <div data-sx="divide-y divide-base-300">
                  <SummaryRow label="Kas" amount={balanceSheet.cash} />
                  <SummaryRow label="Bank/QRIS/Transfer" amount={balanceSheet.bank} />
                  <SummaryRow label="Piutang Pelanggan" amount={balanceSheet.receivable} />
                  <SummaryRow label="Persediaan" amount={balanceSheet.inventory} />
                  <SummaryRow label="Total Aset" amount={balanceSheet.totalAssets} strong />
                </div>
              </div>
              <div {...stylex.props(u.lg_col_span_7)}>
                <div data-sx="divide-y divide-base-300">
                  <SummaryRow label="Utang Supplier" amount={balanceSheet.payable} />
                  <SummaryRow label="Modal Pemilik" amount={balanceSheet.capital} />
                  <SummaryRow label="Laba Ditahan" amount={balanceSheet.retainedEarnings} />
                  <SummaryRow label="Total Ekuitas" amount={balanceSheet.totalEquity} />
                  <SummaryRow
                    label="Total Kewajiban + Ekuitas"
                    amount={balanceSheet.totalLiabilitiesAndEquity}
                    strong
                  />
                </div>
              </div>
            </div>
            <p {...stylex.props(u.mt_3, u.text_xs, u.text_base_content_65)}>
              {balanceSheet.balanced
                ? 'Neraca seimbang: total aset sama dengan kewajiban + ekuitas.'
                : 'Neraca belum seimbang; lihat selisih di atas.'}{' '}
              Saldo persediaan hanya benar bila saldo awal dicatat Admin dan HPP lengkap.
            </p>
          </Card>
        ) : activeSection === 'tutup-buku' ? (
          <YearEndClosingCard
            entries={journal.entries}
            year={Number(selectedDate.slice(0, 4))}
            cogsCompleteness={yearCogsCompleteness}
            onOpenCogsModal={() => onCogsModalScopeChange('year')}
          />
        ) : (
          <AccountingAnalysisPanel
            period={period}
            ratios={ratios}
            cashFlow={cashFlow}
            comparison={periodComparison}
            diagnostics={diagnostics}
          />
        )}
      </div>

      <ManualJournalModal open={journalModalOpen} onClose={() => onJournalModalOpenChange(false)} />
      <CogsCompletenessModal
        open={cogsModalScope !== null}
        onClose={() => onCogsModalScopeChange(null)}
        completeness={cogsModalScope === 'year' ? yearCogsCompleteness : cogsCompleteness}
        periodLabel={
          cogsModalScope === 'year' ? `Tahun ${selectedDate.slice(0, 4)}` : shortPeriodLabel
        }
      />
    </div>
  );
}

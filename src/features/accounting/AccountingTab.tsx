import * as stylex from '@stylexjs/stylex';
import { useCallback, useMemo } from 'react';
import {
  Alert,
  Badge,
  Button,
  Calendar,
  GuideButton,
  MoneyText,
  StatCard,
  Tabs,
  useConfirm,
  useToast,
} from '@/components/ui';
import { useAuth } from '@/features/auth/AuthProvider';
import { getLocalDateKey } from '@/features/reports/reports.logic';
import type { AccountingJournalEntry } from '@/lib/accounting';
import { getPosDatabase } from '@/lib/db/database';
import { reverseJournalEntry } from '@/lib/db/journal.repo';
import { formatDateOnlyId, formatNumberId, formatShortDateId } from '@/lib/format';
import { reportToolbarStyles as toolbarStyles } from '@/styles/controls/card';
import { u } from '@/styles/utilities';
import {
  createJournalColumns,
  createLedgerColumns,
  createTrialBalanceColumns,
} from './accounting.columns';
import { AccountingAnalysisPanel } from './AccountingAnalysisPanel';
import { AccountingStatementPanels } from './AccountingStatementPanels';
import { CogsCompletenessModal } from './CogsCompletenessModal';
import { ManualJournalModal } from './ManualJournalModal';
import {
  useAccountingReportModel,
  type AccountingDatasetInput,
  type AccountingPeriodPreset,
  type AccountingReportModel,
  type AccountingSection,
  type CogsModalScope,
} from './useAccountingReportModel';
import { YearEndClosingCard } from './YearEndClosingCard';

export {
  useAccountingReportModel,
  type AccountingDatasetInput,
  type AccountingPeriodPreset,
  type AccountingReportModel,
  type AccountingSection,
  type CogsModalScope,
};

const ACCOUNTING_GUIDE_ITEMS = [
  'Jurnal otomatis diturunkan dari penjualan, refund, utang pelanggan dari transaksi, dan pembelian supplier di perangkat ini.',
  'HPP memakai harga beli terakhir produk, bukan FIFO. Pembelian supplier berikutnya memperbarui harga beli secara otomatis.',
  'Persediaan awal dan modal awal tidak dicatat otomatis; catat lewat jurnal manual (khusus Admin).',
  'Pajak belum dijurnal terpisah. Fitur ini adalah alat bantu pencatatan harian, bukan pengganti akuntan.',
] as const;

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
          u.grid_cols_2,
          u.lg_grid_cols_4,
          u.gap_3,
          u.combo_grid_cols_2_lg_grid_cols_4,
        )}
      >
        <StatCard
          label="Laba Bersih Periode"
          tone={profitLoss.netProfit >= 0 ? 'success' : 'error'}
          value={<MoneyText amount={profitLoss.netProfit} />}
          sublabel={
            <>
              Penjualan bersih <MoneyText amount={profitLoss.netSales} /> · HPP{' '}
              <MoneyText amount={profitLoss.cogs} />
            </>
          }
        />
        <StatCard
          label="Total Aset (akhir periode)"
          tone="primary"
          value={<MoneyText amount={balanceSheet.totalAssets} />}
          sublabel="Kas + Bank + Piutang + Persediaan"
        />
        <StatCard
          label="Kewajiban + Ekuitas"
          value={<MoneyText amount={balanceSheet.totalLiabilitiesAndEquity} />}
          sublabel="Utang supplier + modal + laba ditahan"
        />
        <StatCard
          label="Neraca Saldo"
          numeric={false}
          value={
            <Badge variant={trialBalance.balanced ? 'success' : 'error'} size="sm">
              {trialBalance.balanced ? 'Seimbang' : 'Tidak seimbang'}
            </Badge>
          }
          sublabel={
            <>
              Debit <MoneyText amount={trialBalance.totalDebit} /> · Kredit{' '}
              <MoneyText amount={trialBalance.totalCredit} />
            </>
          }
        />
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
        {activeSection === 'tutup-buku' ? (
          <YearEndClosingCard
            entries={journal.entries}
            year={Number(selectedDate.slice(0, 4))}
            cogsCompleteness={yearCogsCompleteness}
            onOpenCogsModal={() => onCogsModalScopeChange('year')}
          />
        ) : activeSection === 'analisa' ? (
          <AccountingAnalysisPanel
            period={period}
            ratios={ratios}
            cashFlow={cashFlow}
            comparison={periodComparison}
            diagnostics={diagnostics}
          />
        ) : (
          <AccountingStatementPanels
            activeSection={activeSection}
            reportModel={reportModel}
            periodKey={periodKey}
            journalColumns={journalColumns}
            ledgerColumns={ledgerColumns}
            trialColumns={trialColumns}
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

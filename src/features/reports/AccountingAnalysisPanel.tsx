import * as stylex from '@stylexjs/stylex';
import { useMemo } from 'react';
import { Card, DataTable, MoneyText } from '@/components/ui';
import type {
  AccountingCashFlow,
  AccountingDiagnosticItem,
  AccountingDiagnosticSeverity,
  AccountingPeriod,
  AccountingPeriodComparison,
  AccountingRatios,
} from '@/lib/accounting';
import { formatShortDateId } from '@/lib/format';
import { u } from '@/styles/utilities';
import { createAccountingComparisonColumns } from './accounting.columns';

const analysisStyles = stylex.create({
  section: {
    paddingTop: '1.25rem',
    marginTop: '1.25rem',
    borderTopWidth: '1px',
    borderTopStyle: 'solid',
    borderTopColor: 'var(--color-base-300)',
  },
  sectionHeading: {
    fontSize: '0.875rem',
    fontWeight: 600,
    color: 'var(--color-base-content)',
    margin: 0,
  },
  sectionMeta: {
    fontSize: '0.75rem',
    color: 'color-mix(in oklab, var(--color-base-content) 62%, transparent)',
    marginTop: '0.2rem',
  },
  twoColGrid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(1, minmax(0, 1fr))',
    gap: '1.5rem',
    '@media (min-width: 1024px)': {
      gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
    },
  },
  subHeading: {
    fontSize: '0.75rem',
    fontWeight: 600,
    color: 'color-mix(in oklab, var(--color-base-content) 72%, transparent)',
    marginBottom: '0.5rem',
  },
  row: {
    display: 'flex',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    gap: '0.75rem',
    paddingTop: '0.625rem',
    paddingBottom: '0.625rem',
  },
  rowLabelWrap: {
    minWidth: 0,
    flex: 1,
  },
  rowHint: {
    display: 'block',
    fontSize: '0.7rem',
    color: 'color-mix(in oklab, var(--color-base-content) 58%, transparent)',
    marginTop: '0.125rem',
  },
  tabular: {
    fontVariantNumeric: 'tabular-nums',
    whiteSpace: 'nowrap',
    flexShrink: 0,
  },
  tableWrap: {
    marginTop: '0.75rem',
  },
  diagList: {
    marginTop: '0.75rem',
  },
  diagItem: {
    paddingTop: '0.75rem',
    paddingBottom: '0.75rem',
  },
  diagHeader: {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    gap: '0.5rem',
  },
  diagStatusOk: {
    fontSize: '0.75rem',
    fontWeight: 600,
    color: 'var(--color-success)',
    whiteSpace: 'nowrap',
  },
  diagStatusInfo: {
    fontSize: '0.75rem',
    fontWeight: 600,
    color: 'var(--color-info)',
    whiteSpace: 'nowrap',
  },
  diagStatusWarning: {
    fontSize: '0.75rem',
    fontWeight: 600,
    color: 'var(--color-warning)',
    whiteSpace: 'nowrap',
  },
  diagStatusError: {
    fontSize: '0.75rem',
    fontWeight: 600,
    color: 'var(--color-error)',
    whiteSpace: 'nowrap',
  },
  diagDetail: {
    fontSize: '0.8125rem',
    color: 'color-mix(in oklab, var(--color-base-content) 82%, transparent)',
    marginTop: '0.25rem',
    lineHeight: 1.5,
  },
  diagRec: {
    fontSize: '0.75rem',
    color: 'color-mix(in oklab, var(--color-base-content) 64%, transparent)',
    marginTop: '0.2rem',
    lineHeight: 1.45,
  },
});

export interface AccountingAnalysisPanelProps {
  period: AccountingPeriod;
  ratios: AccountingRatios;
  cashFlow: AccountingCashFlow;
  comparison: AccountingPeriodComparison | null;
  diagnostics: AccountingDiagnosticItem[];
}

function formatPercent(value: number | null): string {
  if (value === null) return 'Belum tersedia';
  return `${value.toLocaleString('id-ID', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`;
}

function formatRatioMultiple(value: number | null, emptyLabel: string): string {
  if (value === null) return emptyLabel;
  return `${value.toLocaleString('id-ID', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}x`;
}

function severityLabel(severity: AccountingDiagnosticSeverity): string {
  switch (severity) {
    case 'ok':
      return 'Aman';
    case 'info':
      return 'Catatan';
    case 'warning':
      return 'Perlu Perhatian';
    case 'error':
      return 'Kritis';
  }
}

function severityStyle(severity: AccountingDiagnosticSeverity) {
  switch (severity) {
    case 'ok':
      return analysisStyles.diagStatusOk;
    case 'info':
      return analysisStyles.diagStatusInfo;
    case 'warning':
      return analysisStyles.diagStatusWarning;
    case 'error':
      return analysisStyles.diagStatusError;
  }
}

function RatioRow({
  label,
  hint,
  valueText,
  moneyAmount,
  strong = false,
}: {
  label: string;
  hint: string;
  valueText?: string;
  moneyAmount?: number;
  strong?: boolean;
}) {
  return (
    <div {...stylex.props(analysisStyles.row)}>
      <div {...stylex.props(analysisStyles.rowLabelWrap)}>
        <span
          {...stylex.props(
            u.text_sm,
            strong ? u.font_bold : u.font_medium,
            u.text_base_content,
          )}
        >
          {label}
        </span>
        <span {...stylex.props(analysisStyles.rowHint)}>{hint}</span>
      </div>
      {moneyAmount !== undefined ? (
        <MoneyText
          amount={moneyAmount}
          className={[
            u.text_sm,
            strong ? u.font_bold : u.font_semibold,
            analysisStyles.tabular,
          ]}
        />
      ) : (
        <span
          {...stylex.props(
            u.text_sm,
            strong ? u.font_bold : u.font_semibold,
            u.text_base_content,
            analysisStyles.tabular,
          )}
        >
          {valueText}
        </span>
      )}
    </div>
  );
}

function CashFlowRow({
  label,
  amount,
  strong = false,
}: {
  label: string;
  amount: number;
  strong?: boolean;
}) {
  return (
    <div {...stylex.props(analysisStyles.row)}>
      <span
        {...stylex.props(
          u.text_sm,
          strong ? u.font_bold : u.font_medium,
          u.text_base_content,
        )}
      >
        {label}
      </span>
      <MoneyText
        amount={amount}
        className={[u.text_sm, strong ? u.font_bold : u.font_semibold, analysisStyles.tabular]}
      />
    </div>
  );
}

/**
 * Panel Analisa Keuangan di bawah sub-tab `Akuntansi > Analisa Keuangan`.
 * Menampilkan diagnosis kesehatan pembukuan, perbandingan periode, rasio
 * profitabilitas & likuiditas, serta ringkasan arus kas masuk-keluar.
 */
export function AccountingAnalysisPanel({
  period,
  ratios,
  cashFlow,
  comparison,
  diagnostics,
}: AccountingAnalysisPanelProps) {
  const comparisonColumns = useMemo(() => createAccountingComparisonColumns(), []);
  const prevRangeLabel = comparison
    ? comparison.previousPeriod.startDateKey === comparison.previousPeriod.endDateKey
      ? formatShortDateId(comparison.previousPeriod.endDateKey)
      : `${formatShortDateId(comparison.previousPeriod.startDateKey)} s.d. ${formatShortDateId(comparison.previousPeriod.endDateKey)}`
    : null;

  const attentionCount = diagnostics.filter(
    (item) => item.severity === 'warning' || item.severity === 'error',
  ).length;

  return (
    <Card
      title="Analisa Keuangan"
      subtitle="Diagnosis pembukuan, perbandingan periode, rasio profitabilitas & likuiditas, serta ringkasan arus kas lokal."
    >
      {/* 1. Diagnosis Kesehatan Pembukuan */}
      <div>
        <h3 {...stylex.props(analysisStyles.sectionHeading)}>
          Diagnosis Kesehatan Pembukuan
        </h3>
        <p {...stylex.props(analysisStyles.sectionMeta)}>
          {diagnostics.length} pemeriksaan otomatis ·{' '}
          {attentionCount === 0
            ? 'Semua indikator utama dalam kondisi aman'
            : `${attentionCount} hal memerlukan perhatian Admin`}
        </p>
        <div data-sx="divide-y divide-base-300" {...stylex.props(analysisStyles.diagList)}>
          {diagnostics.map((item) => (
            <div key={item.id} {...stylex.props(analysisStyles.diagItem)}>
              <div {...stylex.props(analysisStyles.diagHeader)}>
                <span {...stylex.props(u.text_sm, u.font_semibold, u.text_base_content)}>
                  {item.title}
                </span>
                <span {...stylex.props(severityStyle(item.severity))}>
                  {severityLabel(item.severity)}
                </span>
              </div>
              <p {...stylex.props(analysisStyles.diagDetail)}>{item.detail}</p>
              <p {...stylex.props(analysisStyles.diagRec)}>Saran: {item.recommendation}</p>
            </div>
          ))}
        </div>
      </div>

      {/* 2. Perbandingan Periode Sebelumnya */}
      <div {...stylex.props(analysisStyles.section)}>
        <h3 {...stylex.props(analysisStyles.sectionHeading)}>
          Perbandingan Periode Berjalan vs Sebelumnya
        </h3>
        {comparison && prevRangeLabel ? (
          <>
            <p {...stylex.props(analysisStyles.sectionMeta)}>
              Periode pembanding: {prevRangeLabel} (durasi hari setara)
            </p>
            <div {...stylex.props(analysisStyles.tableWrap)}>
              <DataTable
                caption="Perbandingan laba rugi periode berjalan terhadap periode sebelumnya"
                rows={comparison.metrics}
                rowKey={(row) => row.key}
                columns={comparisonColumns}
              />
            </div>
          </>
        ) : (
          <p {...stylex.props(analysisStyles.sectionMeta)}>
            Pilih rentang 1 hari, 7 hari, atau 30 hari pada filter di atas untuk membandingkan kinerja terhadap periode sebelumnya.
          </p>
        )}
      </div>

      {/* 3. Rasio Profitabilitas & Likuiditas */}
      <div {...stylex.props(analysisStyles.section)}>
        <h3 {...stylex.props(analysisStyles.sectionHeading)}>
          Rasio Keuangan & Modal Kerja
        </h3>
        <p {...stylex.props(analysisStyles.sectionMeta)}>
          Profitabilitas dihitung untuk periode {formatShortDateId(period.startDateKey)} s.d.{' '}
          {formatShortDateId(period.endDateKey)} · Likuiditas & modal kerja per akhir periode
        </p>
        <div {...stylex.props(analysisStyles.twoColGrid, u.mt_3)}>
          <div>
            <p {...stylex.props(analysisStyles.subHeading)}>Profitabilitas & Efisiensi</p>
            <div data-sx="divide-y divide-base-300">
              <RatioRow
                label="Margin Laba Kotor"
                hint="Laba Kotor / Penjualan Bersih"
                valueText={formatPercent(ratios.grossMarginPct)}
                strong
              />
              <RatioRow
                label="Margin Laba Usaha"
                hint="Laba Usaha / Penjualan Bersih"
                valueText={formatPercent(ratios.operatingMarginPct)}
              />
              <RatioRow
                label="Margin Laba Bersih"
                hint="Laba Bersih / Penjualan Bersih"
                valueText={formatPercent(ratios.netMarginPct)}
                strong
              />
              <RatioRow
                label="Rasio Beban Operasional"
                hint="Beban Operasional / Penjualan Bersih"
                valueText={formatPercent(ratios.operatingExpenseRatioPct)}
              />
              <RatioRow
                label="Rasio Potongan Penjualan"
                hint="Potongan Penjualan / Penjualan Kotor"
                valueText={formatPercent(ratios.discountRatioPct)}
              />
            </div>
          </div>

          <div>
            <p {...stylex.props(analysisStyles.subHeading)}>Likuiditas, Solvabilitas & Modal Kerja</p>
            <div data-sx="divide-y divide-base-300">
              <RatioRow
                label="Rasio Lancar (Current Ratio)"
                hint="Total Aset / Utang Supplier"
                valueText={formatRatioMultiple(ratios.currentRatio, 'Tanpa utang')}
                strong
              />
              <RatioRow
                label="Rasio Cepat (Quick Ratio)"
                hint="(Kas + Bank + Piutang) / Utang Supplier"
                valueText={formatRatioMultiple(ratios.quickRatio, 'Tanpa utang')}
              />
              <RatioRow
                label="Utang terhadap Ekuitas (DER)"
                hint="Utang Supplier / Total Ekuitas"
                valueText={formatRatioMultiple(ratios.debtToEquityRatio, 'Belum tersedia')}
              />
              <RatioRow
                label="Modal Kerja Bersih"
                hint="Total Aset dikurangi Utang Supplier"
                moneyAmount={ratios.workingCapital}
                strong
              />
              <RatioRow
                label="Dana Likuid (Kas + Bank)"
                hint="Total saldo akun Kas & Bank/QRIS/Transfer"
                moneyAmount={ratios.liquidCash}
              />
            </div>
          </div>
        </div>
      </div>

      {/* 4. Ringkasan Arus Kas Masuk & Keluar Periode */}
      <div {...stylex.props(analysisStyles.section)}>
        <h3 {...stylex.props(analysisStyles.sectionHeading)}>
          Ringkasan Arus Kas Periode (Kas & Bank)
        </h3>
        <p {...stylex.props(analysisStyles.sectionMeta)}>
          Rekonsiliasi mutasi kas & bank periode terpilih ·{' '}
          {cashFlow.reconciled
            ? 'Terekonsiliasi dengan neraca akhir'
            : 'Perlu pemeriksaan ulang saldo'}
        </p>
        <div {...stylex.props(analysisStyles.twoColGrid, u.mt_3)}>
          <div>
            <p {...stylex.props(analysisStyles.subHeading)}>Arus Kas Masuk</p>
            <div data-sx="divide-y divide-base-300">
              <CashFlowRow label="Penjualan Tunai / Bank / QRIS" amount={cashFlow.salesInflow} />
              <CashFlowRow label="Cicilan Piutang Pelanggan" amount={cashFlow.receivableInflow} />
              <CashFlowRow label="Pemasukan Jurnal Manual" amount={cashFlow.manualInflow} />
              {cashFlow.otherInflow > 0 && (
                <CashFlowRow label="Kas Masuk Lainnya" amount={cashFlow.otherInflow} />
              )}
              <CashFlowRow label="Total Kas Masuk" amount={cashFlow.totalInflow} strong />
            </div>
          </div>

          <div>
            <p {...stylex.props(analysisStyles.subHeading)}>Arus Kas Keluar</p>
            <div data-sx="divide-y divide-base-300">
              <CashFlowRow
                label="Pembelian Supplier (Tunai/Bank)"
                amount={-cashFlow.supplierPurchaseOutflow}
              />
              <CashFlowRow
                label="Cicilan Utang Supplier"
                amount={-cashFlow.supplierPaymentOutflow}
              />
              <CashFlowRow label="Refund Pelanggan" amount={-cashFlow.refundOutflow} />
              <CashFlowRow label="Pengeluaran Jurnal Manual" amount={-cashFlow.manualOutflow} />
              {cashFlow.otherOutflow > 0 && (
                <CashFlowRow label="Kas Keluar Lainnya" amount={-cashFlow.otherOutflow} />
              )}
              <CashFlowRow label="Total Kas Keluar" amount={-cashFlow.totalOutflow} strong />
            </div>
          </div>
        </div>

        <div data-sx="divide-y divide-base-300" {...stylex.props(u.mt_3)}>
          <CashFlowRow label="Saldo Awal Kas & Bank" amount={cashFlow.openingCashAndBank} />
          <CashFlowRow label="Arus Kas Bersih Periode" amount={cashFlow.netCashFlow} strong />
          <CashFlowRow label="Saldo Akhir Kas & Bank" amount={cashFlow.closingCashAndBank} strong />
        </div>
      </div>
    </Card>
  );
}

import * as stylex from '@stylexjs/stylex';
import { BookOpenCheck, Scale } from 'lucide-react';
import { Badge, Card, DataTable, EmptyState, MoneyText } from '@/components/ui';
import { u } from '@/styles/utilities';
import type {
  createJournalColumns,
  createLedgerColumns,
  createTrialBalanceColumns,
} from './accounting.columns';
import type { AccountingReportModel, AccountingSection } from './useAccountingReportModel';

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
    <div {...stylex.props(u.list_item_py_2_5_flush, u.flex_between, u.gap_3)}>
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

export interface AccountingStatementPanelsProps {
  activeSection: Exclude<AccountingSection, 'analisa' | 'tutup-buku'>;
  reportModel: AccountingReportModel;
  periodKey: string;
  journalColumns: ReturnType<typeof createJournalColumns>;
  ledgerColumns: ReturnType<typeof createLedgerColumns>;
  trialColumns: ReturnType<typeof createTrialBalanceColumns>;
}

export function AccountingStatementPanels({
  activeSection,
  reportModel,
  periodKey,
  journalColumns,
  ledgerColumns,
  trialColumns,
}: AccountingStatementPanelsProps) {
  const { trialBalance, profitLoss, balanceSheet, cogsCompleteness, journalRows, ledgerRows } =
    reportModel;

  if (activeSection === 'jurnal') {
    return (
      <Card
        title="Jurnal Umum"
        subtitle="Jurnal manual dan otomatis periode terpilih. Jurnal manual tidak dapat diedit; pembatalan memakai entri pembalik."
      >
        <DataTable
          key="jurnal"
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
    );
  }

  if (activeSection === 'buku-besar') {
    return (
      <Card
        title="Buku Besar"
        subtitle="Saldo awal sebelum periode, mutasi debit/kredit periode, dan saldo akhir per akun mengikuti sisi normalnya."
      >
        <DataTable
          key="buku-besar"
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
    );
  }

  if (activeSection === 'neraca-saldo') {
    return (
      <Card
        title="Neraca Saldo"
        subtitle="Saldo kumulatif seluruh akun per akhir periode."
      >
        <DataTable
          key="neraca-saldo"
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
    );
  }

  if (activeSection === 'laba-rugi') {
    return (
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
    );
  }

  return (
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
  );
}

import * as stylex from '@stylexjs/stylex';
import { u } from '@/styles/utilities';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearch } from '@tanstack/react-router';
import {
  Banknote,
  BarChart3,
  Download,
  FileText,
  Landmark,
  Plus,
  QrCode,
} from 'lucide-react';
import {
  ActionMenu,
  Alert,
  Badge,
  Button,
  Calendar,
  Card,
  DataTable,
  EmptyState,
  LoadingState,
  MoneyText,
  PageHeader,
  StatCard,
  Tabs,
  useToast,
} from '@/components/ui';
import { useAuth } from '@/features/auth/AuthProvider';
import { ReceiptModal } from '@/features/pos/ReceiptModal';
import { listCachedUsers } from '@/lib/db/auth.repo';
import { getPosDatabase } from '@/lib/db/database';
import { listProducts } from '@/lib/db/products.repo';
import { usePosLiveQueryState } from '@/lib/db/usePosLiveQuery';
import { listExpensesByDateRange } from '@/lib/db/expenses.repo';
import type {
  DailyExpenseRecord,
  PaymentMethod,
  ProductRecord,
  TransactionPaymentRecord,
  UserCacheRecord,
} from '@/lib/db/schema';
import {
  getStoreSettings,
  getTransactionDetail,
  listHistorySnapshotByDateRange,
  type CompletedTransactionDetail,
} from '@/lib/db/transactions.repo';
import {
  formatDateOnlyId,
  formatNumberId,
} from '@/lib/format';
import { isFeatureEnabled } from '@/lib/feature-flags';
import {
  LAPORAN_LANJUTAN_SECTION_VALUES,
  legacyLaporanRedirect,
} from '@/lib/route-search';
import {
  AdvancedReportsTab,
  type AdvancedReportPeriodPreset,
  type AdvancedReportSection,
} from './AdvancedReportsTab';
import { DailyExpensesTab } from './DailyExpensesTab';
import { DailyReportPrintSheet } from './DailyReportPrintSheet';
import { createReportColumns } from './reports.columns';
import { PaymentShareBar, QuickReportInsights } from './QuickReportInsights';
import { SalesTrendChart } from './SalesTrendChart';
import {
  buildDailyReportSummary,
  buildRangeReportSummary,
  buildReportInsights,
  buildSalesTrendSeries,
  generateDailyReportCsv,
  generateRangeReportCsv,
  getLocalDateKey,
  shiftLocalDateKey,
} from './reports.logic';

function getPaymentIcon(method: PaymentMethod) {
  switch (method) {
    case 'cash':
      return <Banknote {...stylex.props(u.size_4, u.text_base_content_60, u.shrink_0)} aria-hidden="true" />;
    case 'bank_transfer_manual':
      return <Landmark {...stylex.props(u.size_4, u.text_base_content_60, u.shrink_0)} aria-hidden="true" />;
    case 'qris_manual':
      return <QrCode {...stylex.props(u.size_4, u.text_base_content_60, u.shrink_0)} aria-hidden="true" />;
  }
}

export function ReportsPage() {
  const { showToast } = useToast();
  const { can } = useAuth();
  const canManageExpenses = can('expenses:manage');
  const db = getPosDatabase();

  const todayKey = getLocalDateKey(new Date());
  const routeSearch = useSearch({ from: '/_app/laporan' });
  const navigate = useNavigate({ from: '/laporan' });
  const legacyRedirect = legacyLaporanRedirect(routeSearch);
  useEffect(() => {
    if (legacyRedirect) {
      void navigate({ to: legacyRedirect.to, search: legacyRedirect.search, replace: true });
    }
    // Hanya sekali per tautan lama yang dibuka.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [legacyRedirect?.to]);
  const selectedDate =
    routeSearch.date && routeSearch.date <= todayKey ? routeSearch.date : todayKey;
  const endDate =
    routeSearch.endDate && routeSearch.endDate <= todayKey ? routeSearch.endDate : selectedDate;
  const startDate =
    routeSearch.startDate && routeSearch.startDate <= endDate ? routeSearch.startDate : selectedDate;

  const setDateRange = useCallback(
    (nextStart: string, nextEnd: string) => {
      const clampedEnd = nextEnd > todayKey ? todayKey : nextEnd;
      const clampedStart = nextStart > clampedEnd ? clampedEnd : nextStart;
      void navigate({
        search: {
          ...(clampedEnd === todayKey ? {} : { date: clampedEnd }),
          ...(clampedStart === clampedEnd ? {} : { startDate: clampedStart, endDate: clampedEnd }),
          ...(routeSearch.tab ? { tab: routeSearch.tab } : {}),
          ...(routeSearch.section ? { section: routeSearch.section } : {}),
        },
        replace: true,
        resetScroll: false,
      });
    },
    [navigate, routeSearch.section, routeSearch.tab, todayKey],
  );

  const setSelectedDate = useCallback(
    (nextDate: string) => {
      const clamped = nextDate > todayKey ? todayKey : nextDate;
      void navigate({
        search: {
          ...(clamped === todayKey ? {} : { date: clamped }),
          ...(routeSearch.tab ? { tab: routeSearch.tab } : {}),
          ...(routeSearch.section ? { section: routeSearch.section } : {}),
        },
        replace: true,
        resetScroll: false,
      });
    },
    [navigate, routeSearch.section, routeSearch.tab, todayKey],
  );
  const [receiptDetail, setReceiptDetail] = useState<CompletedTransactionDetail | null>(null);
  const [advancedPreset, setAdvancedPreset] = useState<AdvancedReportPeriodPreset>('7');
  const [createExpenseOpen, setCreateExpenseOpen] = useState(false);

  const { data, error: dataError } = usePosLiveQueryState(async () => {
    const settings = await getStoreSettings(db);
    const advancedEnabledNow = isFeatureEnabled(settings, 'advanced_reports');
    const flexExpensesEnabledNow = isFeatureEnabled(settings, 'flexible_reports_expenses');
    const isAdvancedView = advancedEnabledNow && routeSearch.tab === 'lanjutan';
    const rangeStart = isAdvancedView
      ? shiftLocalDateKey(selectedDate, -(Number(advancedPreset) - 1))
      : flexExpensesEnabledNow
        ? startDate
        : selectedDate;
    const rangeEnd = isAdvancedView
      ? selectedDate
      : flexExpensesEnabledNow
        ? endDate
        : selectedDate;

    const snapshot = await listHistorySnapshotByDateRange(
      { startDateKey: rangeStart, endDateKey: rangeEnd },
      db,
    );

    const splitTxIds = snapshot.transactions.filter((tx) => tx.is_split_payment).map((tx) => tx.id);
    // Data produk & kasir hanya dibaca saat tab Laporan Lanjutan benar-benar aktif,
    // sehingga tab Ringkasan Harian tidak ikut membaca seluruh katalog produk.
    const [splitPayments, expenses, products, cashiers] = await Promise.all([
      splitTxIds.length > 0
        ? db.transaction_payments.where('transaction_id').anyOf(splitTxIds).toArray()
        : Promise.resolve<TransactionPaymentRecord[]>([]),
      flexExpensesEnabledNow
        ? listExpensesByDateRange(rangeStart, rangeEnd, db)
        : Promise.resolve<DailyExpenseRecord[]>([]),
      isAdvancedView
        ? listProducts({ includeInactive: true, includeDeleted: true }, db)
        : Promise.resolve<ProductRecord[]>([]),
      isAdvancedView ? listCachedUsers(db) : Promise.resolve<UserCacheRecord[]>([]),
    ]);
    return {
      ...snapshot,
      settings,
      products,
      cashiers,
      splitPayments,
      expenses,
      rangeStart,
      rangeEnd,
    };
  }, [selectedDate, startDate, endDate, routeSearch.tab, advancedPreset]);

  const flexExpensesEnabled = isFeatureEnabled(data?.settings, 'flexible_reports_expenses');
  const rangeSummary = useMemo(() => {
    if (!data || !flexExpensesEnabled) return null;
    return buildRangeReportSummary(
      data.rangeStart,
      data.rangeEnd,
      data.transactions,
      data.items,
      data.refunds,
      data.splitPayments,
      data.expenses,
    );
  }, [data, flexExpensesEnabled]);
  const summary = useMemo(() => {
    if (!data) return null;
    if (rangeSummary) return rangeSummary;
    return buildDailyReportSummary(
      selectedDate,
      data.transactions,
      data.items,
      data.refunds,
    );
  }, [data, selectedDate, rangeSummary]);

  const trendSeries = useMemo(() => {
    if (!data || !summary) return [];
    return buildSalesTrendSeries({
      startDateKey: data.rangeStart,
      endDateKey: data.rangeEnd,
      rows: summary.rows,
      expenses: flexExpensesEnabled ? data.expenses : undefined,
    });
  }, [data, summary, flexExpensesEnabled]);

  const insights = useMemo(() => {
    if (!summary) return null;
    return buildReportInsights(summary, trendSeries, rangeSummary?.totalExpenses ?? 0);
  }, [summary, trendSeries, rangeSummary?.totalExpenses]);

  // Didefinisikan sebelum return awal LoadingState: closure kolom di bawah
  // dibuat pada render pertama, jadi handler tidak boleh berada setelah
  // return awal (binding-nya belum terinisialisasi -> ReferenceError saat klik).
  const handleOpenReceipt = useCallback(
    async (transactionId: string) => {
      const detail = await getTransactionDetail(transactionId, db);
      if (detail) {
        setReceiptDetail(detail);
      }
    },
    [db],
  );

  const reportColumns = useMemo(
    () =>
      createReportColumns({
        onOpenReceipt: (transactionId) => void handleOpenReceipt(transactionId),
      }),
    [handleOpenReceipt],
  );

  if (dataError && !data) {
    return (
      <Alert
        variant="error"
        title="Gagal Membaca Data Laporan Lokal"
        action={
          <Button size="xs" variant="primary" onClick={() => window.location.reload()}>
            Muat Ulang
          </Button>
        }
      >
        {dataError.message}
      </Alert>
    );
  }

  if (!data || !summary) {
    return <LoadingState label="Menghitung laporan harian dari database lokal..." />;
  }

  const storeName = data.settings?.store_name ?? 'POS Kasir Offline';
  // Tab Utang Pelanggan dan Laporan Lanjutan hanya ada saat saklar
  // fiturnya aktif; selama keduanya mati halaman Laporan persis seperti
  // MVP (tanpa tab, tanpa UI fitur).
  const advancedEnabled = isFeatureEnabled(data.settings, 'advanced_reports');
  type LaporanTab = 'penjualan' | 'lanjutan' | 'pengeluaran';
  const activeTab: LaporanTab =
    advancedEnabled && routeSearch.tab === 'lanjutan'
      ? 'lanjutan'
      : flexExpensesEnabled && routeSearch.tab === 'pengeluaran'
        ? 'pengeluaran'
        : 'penjualan';
  const setActiveTab = (next: LaporanTab) => {
    void navigate({
      search: {
        ...(selectedDate === todayKey ? {} : { date: selectedDate }),
        ...(flexExpensesEnabled && startDate !== endDate ? { startDate, endDate } : {}),
        ...(next === 'penjualan' ? {} : { tab: next }),
      },
      replace: true,
      resetScroll: false,
    });
  };

  const activeAdvancedSection: AdvancedReportSection =
    activeTab === 'lanjutan' &&
    routeSearch.section &&
    (LAPORAN_LANJUTAN_SECTION_VALUES as readonly string[]).includes(routeSearch.section)
      ? (routeSearch.section as AdvancedReportSection)
      : 'produk';

  const setAdvancedSection = (next: AdvancedReportSection) => {
    void navigate({
      search: {
        ...(selectedDate === todayKey ? {} : { date: selectedDate }),
        tab: 'lanjutan',
        ...(next === 'produk' ? {} : { section: next }),
      },
      replace: true,
      resetScroll: false,
    });
  };

  const handleExportCsv = () => {
    try {
      const csvContent = rangeSummary
        ? generateRangeReportCsv(rangeSummary, storeName, data.expenses)
        : generateDailyReportCsv(summary, storeName);
      const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      const slug =
        flexExpensesEnabled && data.rangeStart !== data.rangeEnd
          ? `${data.rangeStart}_sd_${data.rangeEnd}`
          : summary.dateKey;
      link.download = `laporan-penjualan-${slug}.csv`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
      showToast(`Laporan CSV (${slug}) berhasil diunduh.`, 'success');
    } catch {
      showToast('Gagal membuat file CSV laporan.', 'error');
    }
  };

  const handleExportPdf = () => {
    if (typeof window === 'undefined') return;
    document.body.dataset.printMode = 'report';
    const cleanup = () => {
      delete document.body.dataset.printMode;
      window.removeEventListener('afterprint', cleanup);
    };
    window.addEventListener('afterprint', cleanup);
    window.print();
    // Fallback cleanup jika browser tidak memicu event afterprint
    window.setTimeout(() => {
      if (document.body.dataset.printMode === 'report') {
        cleanup();
      }
    }, 1500);
  };

  const [todayYear, todayMonth] = todayKey.split('-').map(Number);
  const prevMonthStart = getLocalDateKey(new Date(todayYear!, todayMonth! - 2, 1));
  const prevMonthEnd = getLocalDateKey(new Date(todayYear!, todayMonth! - 1, 0));
  const thisMonthStart = `${todayKey.slice(0, 7)}-01`;
  const sevenDaysStart = shiftLocalDateKey(todayKey, -6);

  type ReportDatePreset = 'today' | '7d' | 'this_month' | 'last_month' | '';
  const activeDatePreset: ReportDatePreset =
    startDate === todayKey && endDate === todayKey
      ? 'today'
      : startDate === sevenDaysStart && endDate === todayKey
        ? '7d'
        : startDate === thisMonthStart && endDate === todayKey
          ? 'this_month'
          : startDate === prevMonthStart && endDate === prevMonthEnd
            ? 'last_month'
            : '';

  const handleDatePresetChange = (preset: ReportDatePreset) => {
    if (preset === 'today') setDateRange(todayKey, todayKey);
    else if (preset === '7d') setDateRange(sevenDaysStart, todayKey);
    else if (preset === 'this_month') setDateRange(thisMonthStart, todayKey);
    else if (preset === 'last_month') setDateRange(prevMonthStart, prevMonthEnd);
  };

  const isMultiDayRange = flexExpensesEnabled && data.rangeStart !== data.rangeEnd;
  const periodLabel = isMultiDayRange
    ? `${formatDateOnlyId(data.rangeStart)} – ${formatDateOnlyId(data.rangeEnd)}`
    : formatDateOnlyId(selectedDate);

  return (
    <div data-sx="space-y-5">
      <PageHeader
        title={
          activeTab === 'lanjutan'
            ? 'Laporan Lanjutan'
            : activeTab === 'pengeluaran'
              ? 'Pengeluaran Operasional'
              : isMultiDayRange
                ? 'Laporan Penjualan'
                : 'Laporan Harian'
        }
        description={
          activeTab === 'lanjutan'
            ? 'Produk terlaris dan margin, penjualan per jam/kasir, dan prediksi stok dari data lokal perangkat ini.'
            : activeTab === 'pengeluaran'
              ? `Catatan pengeluaran operasional untuk ${periodLabel}.`
              : isMultiDayRange
                ? `Rekap penjualan lokal untuk periode ${periodLabel}. Dapat dibuat dan diekspor tanpa internet.`
                : `Rekap penjualan lokal untuk ${periodLabel}. Dapat dibuat dan diekspor tanpa internet.`
        }
        actions={
          activeTab === 'lanjutan' ? undefined : (
            <>
              {activeTab === 'pengeluaran' && canManageExpenses && (
                <Button
                  variant="primary"
                  leftIcon={<Plus {...stylex.props(u.size_4)} aria-hidden="true" />}
                  onClick={() => setCreateExpenseOpen(true)}
                >
                  Catat Pengeluaran
                </Button>
              )}
              <ActionMenu
                triggerText="Ekspor"
                triggerLabel="Menu ekspor laporan"
                menuLabel="Pilih format ekspor laporan"
                triggerIcon={<Download {...stylex.props(u.size_4)} aria-hidden="true" />}
                variant="outline"
                menuWidth={224}
                items={[
                  {
                    id: 'csv',
                    label: 'Ekspor CSV',
                    icon: <Download {...stylex.props(u.size_4)} aria-hidden="true" />,
                    onSelect: handleExportCsv,
                  },
                  {
                    id: 'pdf',
                    label: 'Simpan PDF / Cetak',
                    icon: <FileText {...stylex.props(u.size_4)} aria-hidden="true" />,
                    onSelect: handleExportPdf,
                  },
                ]}
              />
            </>
          )
        }
      />

      {(advancedEnabled || flexExpensesEnabled) && (
        <Tabs
          ariaLabel="Jenis laporan"
          value={activeTab}
          onChange={setActiveTab}
          items={[
            {
              value: 'penjualan' as const,
              label: flexExpensesEnabled ? 'Penjualan' : 'Penjualan Harian',
            },
            ...(flexExpensesEnabled
              ? [{ value: 'pengeluaran' as const, label: 'Pengeluaran' }]
              : []),
            ...(advancedEnabled
              ? [{ value: 'lanjutan' as const, label: 'Laporan Lanjutan' }]
              : []),
          ]}
        />
      )}

      {activeTab === 'lanjutan' ? (
        <AdvancedReportsTab
          transactions={data.transactions}
          items={data.items}
          refunds={data.refunds}
          products={data.products}
          cashiers={data.cashiers}
          selectedDate={selectedDate}
          todayKey={todayKey}
          onSelectDate={setSelectedDate}
          preset={advancedPreset}
          onSelectPreset={setAdvancedPreset}
          activeSection={activeAdvancedSection}
          onSelectSection={setAdvancedSection}
        />
      ) : activeTab === 'pengeluaran' ? (
        <>
          <div {...stylex.props(u.flex_center_y, u.flex_wrap, u.gap_2)}>
            <Calendar
              value={startDate}
              onChange={(d) => setDateRange(d, endDate < d ? d : endDate)}
              maxDate={endDate}
              todayKey={todayKey}
              ariaLabel="Dari tanggal"
            />
            <span {...stylex.props(u.text_xs, u.text_base_content_65)}>s.d.</span>
            <Calendar
              value={endDate}
              onChange={(d) => setDateRange(startDate > d ? d : startDate, d)}
              maxDate={todayKey}
              todayKey={todayKey}
              ariaLabel="Sampai tanggal"
            />
          </div>
          <DailyExpensesTab
            startDate={data.rangeStart}
            endDate={data.rangeEnd}
            todayKey={todayKey}
            expenses={data.expenses}
            netSales={summary.netSales}
            createOpen={createExpenseOpen}
            onCreateOpenChange={setCreateExpenseOpen}
          />
        </>
      ) : (
        <>

      {/* Navigasi Tanggal & Indikator Sinkronisasi Harian */}
      <div {...stylex.props(u.flex, u.flex_col, u.gap_3, u.sm_flex_row, u.sm_items_center, u.sm_justify_between, u.combo_flex_col_sm_flex_row)}>
        <div {...stylex.props(u.flex_center_y, u.flex_wrap, u.gap_2)}>
          {flexExpensesEnabled ? (
            <>
              <Calendar
                value={startDate}
                onChange={(d) => setDateRange(d, endDate < d ? d : endDate)}
                maxDate={endDate}
                todayKey={todayKey}
                ariaLabel="Dari tanggal laporan"
              />
              <span {...stylex.props(u.text_xs, u.text_base_content_65)}>s.d.</span>
              <Calendar
                value={endDate}
                onChange={(d) => setDateRange(startDate > d ? d : startDate, d)}
                maxDate={todayKey}
                todayKey={todayKey}
                ariaLabel="Sampai tanggal laporan"
              />
              <Tabs<ReportDatePreset>
                size="xs"
                ariaLabel="Preset rentang tanggal laporan"
                value={activeDatePreset}
                onChange={handleDatePresetChange}
                items={[
                  { value: 'today', label: 'Hari Ini' },
                  { value: '7d', label: '7 Hari' },
                  { value: 'this_month', label: 'Bulan Ini' },
                  { value: 'last_month', label: 'Bulan Lalu' },
                ]}
              />
            </>
          ) : (
            <>
              <Calendar
                value={selectedDate}
                onChange={setSelectedDate}
                maxDate={todayKey}
                todayKey={todayKey}
                showDayNavigation
                ariaLabel="Pilih tanggal laporan"
              />

              {selectedDate !== todayKey && (
                <Button size="sm" variant="ghost" onClick={() => setSelectedDate(todayKey)}>
                  Hari Ini
                </Button>
              )}
            </>
          )}
        </div>

        <div {...stylex.props(u.flex_center_y, u.flex_wrap, u.gap_2, u.text_xs)}>
          <Badge variant={summary.syncSummary.pending > 0 ? 'warning' : 'ghost'} size="sm">
            {summary.syncSummary.pending > 0
              ? `${summary.syncSummary.pending} Menunggu Sinkronisasi`
              : 'Semua Transaksi Periode Ini Siap'}
          </Badge>
          {summary.syncSummary.synced > 0 && (
            <Badge variant="ghost" size="sm">
              {summary.syncSummary.synced} Tersinkron
            </Badge>
          )}
        </div>
      </div>

      {/* Ringkasan KPI Harian */}
      <div {...stylex.props(u.grid, u.grid_cols_2, u.lg_grid_cols_4, u.gap_3, u.combo_grid_cols_2_lg_grid_cols_4)}>
        <StatCard
          label="Penjualan Bersih"
          size="hero"
          value={<MoneyText variant="large" amount={summary.netSales} />}
          sublabel={
            <>
              Kotor: <MoneyText amount={summary.grossSales} />
            </>
          }
        />
        <StatCard
          label="Jumlah Transaksi"
          size="compact"
          value={formatNumberId(summary.transactionCount)}
          sublabel={`${formatNumberId(summary.totalItemsSold)} item bersih terjual`}
        />
        <StatCard
          label="Total Diskon"
          size="compact"
          tone={summary.discountTotal > 0 ? 'warning' : 'default'}
          value={<MoneyText variant="large" amount={summary.discountTotal} />}
          sublabel={
            <>
              Pajak: <MoneyText amount={summary.taxTotal} />
            </>
          }
        />
        <StatCard
          label="Total Refund"
          size="compact"
          tone={summary.refundTotal > 0 ? 'error' : 'default'}
          value={<MoneyText variant="large" amount={summary.refundTotal} />}
          sublabel={`${formatNumberId(summary.partiallyRefundedCount + summary.refundedCount)} transaksi terdampak`}
        />
      </div>

      {rangeSummary && (
        <div
          {...stylex.props(
            u.grid,
            u.grid_cols_1,
            u.sm_grid_cols_2,
            u.gap_3,
            u.combo_grid_cols_1_sm_grid_cols_2,
          )}
        >
          <StatCard
            label="Pengeluaran Operasional"
          size="compact"
            tone={rangeSummary.totalExpenses > 0 ? 'warning' : 'default'}
            value={<MoneyText amount={rangeSummary.totalExpenses} />}
            sublabel={`${formatNumberId(rangeSummary.expenseCount)} catatan pengeluaran`}
          />
          <StatCard
            label="Laba Operasional Sederhana"
          size="compact"
            tone={rangeSummary.simpleNetProfit < 0 ? 'error' : rangeSummary.simpleNetProfit > 0 ? 'success' : 'default'}
            value={<MoneyText amount={rangeSummary.simpleNetProfit} />}
            sublabel="Penjualan bersih dikurangi pengeluaran harian"
          />
        </div>
      )}

      {insights && (
        <QuickReportInsights
          insights={insights}
          showExpenseRatio={Boolean(rangeSummary)}
        />
      )}

      {trendSeries.length > 0 && (
        <SalesTrendChart
          points={trendSeries}
          showExpenses={Boolean(rangeSummary)}
        />
      )}

      {/* Grid: Rincian per Metode Pembayaran & Produk Terlaris */}
      <div {...stylex.props(u.grid, u.grid_cols_1, u.lg_grid_cols_12, u.gap_4, u.combo_grid_cols_1_lg_grid_cols_12)}>
        <div {...stylex.props(u.lg_col_span_7)}>
          <Card
            title="Total per Metode Pembayaran"
            subtitle={
              isMultiDayRange
                ? 'Rekap penerimaan Tunai, Transfer Bank Manual, dan QRIS Manual pada periode terpilih.'
                : 'Rekap penerimaan Tunai, Transfer Bank Manual, dan QRIS Manual pada tanggal terpilih.'
            }
          >
            <PaymentShareBar
              breakdown={summary.paymentBreakdown}
              netSales={summary.netSales}
            />
            <div data-sx="divide-y divide-base-300">
              {summary.paymentBreakdown.map((pm) => {
                const sharePercent =
                  summary.netSales > 0 ? Math.round((pm.netTotal / summary.netSales) * 100) : 0;
                return (
                  <div
                    key={pm.method}
                    {...stylex.props(u.list_item_py_3_flush, u.flex_between, u.gap_3)}
                  >
                    <div {...stylex.props(u.flex_center_y, u.gap_2_5, u.min_w_0)}>
                      {getPaymentIcon(pm.method)}
                      <div {...stylex.props(u.min_w_0)}>
                        <p {...stylex.props(u.text_sm, u.font_semibold, u.text_base_content, u.truncate)}>
                          {pm.label}
                        </p>
                        <p {...stylex.props(u.text_xs, u.text_base_content_65, u.font_money)}>
                          {formatNumberId(pm.transactionCount)} transaksi
                          {summary.netSales > 0 ? ` · ${sharePercent}%` : ''}
                        </p>
                      </div>
                    </div>

                    <div {...stylex.props(u.text_right, u.shrink_0)}>
                      <MoneyText amount={pm.netTotal} className={[u.text_base, u.font_bold, u.text_base_content]} />
                      {pm.refundTotal > 0 && (
                        <p {...stylex.props(u.text_xs, u.text_error, u.font_money)}>
                          Refund -<MoneyText amount={pm.refundTotal} />
                        </p>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </Card>
        </div>

        <div {...stylex.props(u.lg_col_span_5)}>
          <Card
            title={isMultiDayRange ? 'Produk Terlaris Periode Ini' : 'Produk Terlaris Hari Ini'}
            subtitle="Berdasarkan jumlah satuan bersih yang terjual."
          >
            {summary.topProducts.length === 0 ? (
              <EmptyState
                icon={<BarChart3 {...stylex.props(u.size_6)} aria-hidden="true" />}
                title="Belum ada penjualan produk"
                description={
                  isMultiDayRange
                    ? 'Produk terlaris akan tampil di sini setelah ada transaksi pada periode ini.'
                    : 'Produk terlaris akan tampil di sini setelah ada transaksi pada tanggal ini.'
                }
              />
            ) : (
              <div data-sx="divide-y divide-base-300">
                {summary.topProducts.map((item, idx) => (
                  <div
                    key={item.productId}
                    {...stylex.props(u.list_item_py_2_5_flush, u.flex_between, u.gap_3)}
                  >
                    <div {...stylex.props(u.flex_center_y, u.gap_2_5, u.min_w_0)}>
                      <span {...stylex.props(u.size_6, u.rounded_md, u.bg_base_200, u.text_xs, u.font_bold, u.font_money, u.flex_center, u.shrink_0, u.text_base_content_75)}>
                        {idx + 1}
                      </span>
                      <div {...stylex.props(u.min_w_0)}>
                        <p {...stylex.props(u.text_sm, u.font_medium, u.text_base_content, u.truncate)}>
                          {item.productName}
                        </p>
                        <p {...stylex.props(u.text_xs, u.text_base_content_60, u.font_money)}>
                          {formatNumberId(item.quantitySold)} terjual
                        </p>
                      </div>
                    </div>
                    <MoneyText amount={item.revenueTotal} className={[u.text_sm, u.font_semibold, u.shrink_0]} />
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>
      </div>

      {/* Daftar Transaksi Hari Ini */}
      <div data-sx="space-y-2.5">
        <div
          {...stylex.props(
            u.flex,
            u.combo_flex_col_sm_flex_row_items_start_sm_items_center,
            u.sm_justify_between,
            u.combo_gap_1_sm_gap_3,
          )}
        >
          <h2 {...stylex.props(u.text_base, u.font_semibold, u.text_base_content, u.shrink_0)}>
            Rincian Transaksi ({formatNumberId(summary.transactionCount)})
          </h2>
          <span {...stylex.props(u.text_xs, u.text_base_content_65)}>
            {isMultiDayRange
              ? 'Total bersih sama dengan penjumlahan seluruh transaksi pada periode terpilih'
              : 'Total bersih sama dengan penjumlahan seluruh transaksi pada tanggal terpilih'}
          </span>
        </div>

        <DataTable
          caption={
            isMultiDayRange
              ? 'Rincian transaksi laporan penjualan'
              : 'Rincian transaksi laporan harian'
          }
          rows={summary.rows}
          rowKey={(r) => r.transaction.id}
          emptyState={
            <EmptyState
              icon={<BarChart3 {...stylex.props(u.size_6)} aria-hidden="true" />}
              title={
                isMultiDayRange
                  ? 'Belum ada transaksi pada periode ini'
                  : 'Belum ada transaksi pada tanggal ini'
              }
              description={
                isMultiDayRange
                  ? 'Selesaikan transaksi di layar Kasir agar angka penjualan periode ini muncul di sini.'
                  : 'Selesaikan transaksi di layar Kasir agar angka penjualan harian muncul di sini.'
              }
            />
          }
          columns={reportColumns}
        />
      </div>

        </>
      )}

      {/* Lembar Cetak / PDF Laporan Harian (selalu terang) */}
      <DailyReportPrintSheet summary={summary} settings={data.settings} />

      {/* Struk 58 mm Modal */}
      <ReceiptModal
        open={receiptDetail !== null}
        onClose={() => setReceiptDetail(null)}
        detail={receiptDetail}
        settings={data.settings}
        isNewCheckout={false}
      />
    </div>
  );
}

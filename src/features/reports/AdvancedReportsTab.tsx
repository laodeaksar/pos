import * as stylex from '@stylexjs/stylex';
import { useMemo, useState } from 'react';
import { BarChart3, Clock3, PackageSearch, TrendingUp, Users } from 'lucide-react';
import {
  Badge,
  Calendar,
  Card,
  DataTable,
  EmptyState,
  GuideButton,
  MoneyText,
  Tabs,
} from '@/components/ui';
import {
  buildAdvancedReport,
  resolveAdvancedReportPeriod,
} from '@/lib/advanced-reports';
import type {
  ProductRecord,
  RefundRecord,
  TransactionItemRecord,
  TransactionRecord,
  UserCacheRecord,
} from '@/lib/db/schema';
import { formatDateOnlyId, formatNumberId, formatShortDateId } from '@/lib/format';
import { reportToolbarStyles as toolbarStyles } from '@/styles/controls/card';
import { u } from '@/styles/utilities';
import {
  createAdvancedCashierColumns,
  createAdvancedHourlyColumns,
  createAdvancedProductColumns,
  createStockForecastColumns,
} from './advanced-reports.columns';

type PeriodPreset = '1' | '7' | '30';

export type AdvancedReportSection = 'produk' | 'jam' | 'kasir' | 'stok';

export interface AdvancedReportsTabProps {
  transactions: TransactionRecord[];
  items: TransactionItemRecord[];
  refunds: RefundRecord[];
  products: ProductRecord[];
  cashiers: UserCacheRecord[];
  /** Tanggal akhir periode; mengikuti filter tanggal laporan harian. */
  selectedDate: string;
  todayKey: string;
  onSelectDate: (dateKey: string) => void;
  activeSection?: AdvancedReportSection;
  onSelectSection?: (section: AdvancedReportSection) => void;
}

/**
 * Tab Laporan Lanjutan (fitur `advanced_reports`, status stabil). Hanya dirender
 * saat saklar aktif; murni membaca data lokal yang diteruskan halaman
 * Laporan, tanpa menulis apa pun.
 */
export function AdvancedReportsTab({
  transactions,
  items,
  refunds,
  products,
  cashiers,
  selectedDate,
  todayKey,
  onSelectDate,
  activeSection: controlledSection,
  onSelectSection,
}: AdvancedReportsTabProps) {
  const [preset, setPreset] = useState<PeriodPreset>('7');
  const [localSection, setLocalSection] = useState<AdvancedReportSection>('produk');
  const activeSection = controlledSection ?? localSection;
  const handleSelectSection = (next: AdvancedReportSection) => {
    if (onSelectSection) {
      onSelectSection(next);
    } else {
      setLocalSection(next);
    }
  };

  const period = useMemo(
    () => resolveAdvancedReportPeriod(selectedDate, Number(preset)),
    [preset, selectedDate],
  );
  const report = useMemo(
    () =>
      buildAdvancedReport({
        period,
        transactions,
        items,
        refunds,
        products,
        cashiers,
      }),
    [period, transactions, items, refunds, products, cashiers],
  );

  const productColumns = useMemo(() => createAdvancedProductColumns(), []);
  const hourlyColumns = useMemo(() => createAdvancedHourlyColumns(), []);
  const cashierColumns = useMemo(() => createAdvancedCashierColumns(), []);
  const forecastColumns = useMemo(() => createStockForecastColumns(), []);

  const activeHours = report.hourly.filter((row) => row.transactionCount > 0);
  const shortPeriodLabel =
    report.period.startDateKey === report.period.endDateKey
      ? formatShortDateId(report.period.endDateKey)
      : `${formatShortDateId(report.period.startDateKey)} s.d. ${formatShortDateId(report.period.endDateKey)}`;
  const fullPeriodLabel =
    report.period.startDateKey === report.period.endDateKey
      ? formatDateOnlyId(report.period.endDateKey)
      : `${formatDateOnlyId(report.period.startDateKey)} s.d. ${formatDateOnlyId(report.period.endDateKey)}`;
  const periodKey = `${report.period.startDateKey}_${report.period.endDateKey}`;

  return (
    <div data-sx="space-y-4">
      <div {...stylex.props(toolbarStyles.bar)}>
        <div {...stylex.props(u.flex_center_y, u.flex_wrap, u.gap_2, u.min_w_0)}>
          <Calendar
            value={selectedDate}
            onChange={onSelectDate}
            maxDate={todayKey}
            todayKey={todayKey}
            showDayNavigation
            ariaLabel="Pilih tanggal akhir periode laporan lanjutan"
          />
          <Tabs
            ariaLabel="Panjang periode laporan lanjutan"
            size="xs"
            value={preset}
            onChange={setPreset}
            items={[
              { value: '1', label: 'Tanggal terpilih' },
              { value: '7', label: '7 hari terakhir' },
              { value: '30', label: '30 hari terakhir' },
            ]}
          />
        </div>
        <div {...stylex.props(u.flex_center_y, u.gap_1_5)}>
          <Badge
            variant="neutral"
            size="sm"
            wrap
            title={`Periode: ${fullPeriodLabel} (${formatNumberId(report.dayCount)} hari)`}
          >
            Periode: {shortPeriodLabel} ({formatNumberId(report.dayCount)} hari)
          </Badge>
          <GuideButton
            label="Info panduan laporan lanjutan"
            title="Panduan Laporan Lanjutan"
            description="Ringkasan sumber data dan metode perhitungan laporan lanjutan."
            items={[
              'Seluruh angka dihitung dari data lokal perangkat ini untuk rentang periode terpilih.',
              'Jumlah item, omzet, dan total per kasir/jam sudah bersih setelah dikurangi refund atas transaksi periode tersebut.',
              'Margin memakai harga beli terakhir produk dari pembelian supplier atau daftar Kelengkapan HPP; bila belum tercatat tampil "tidak tersedia".',
              'Prediksi stok dihitung dari rata-rata penjualan harian pada periode terpilih; produk tanpa penjualan ditandai tidak ada data.',
            ]}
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
            Penjualan Bersih Periode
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
            <MoneyText amount={report.netSales} />
          </p>
          <p {...stylex.props(u.mt_0_5, u.text_xs, u.text_base_content_65)}>
            Kotor: <MoneyText amount={report.grossSales} /> · Refund:{' '}
            <MoneyText amount={report.refundTotal} />
          </p>
        </div>
        <div {...stylex.props(u.rounded_box, u.border_default, u.bg_base_100, u.p_4)}>
          <p {...stylex.props(u.text_xs, u.font_medium, u.text_base_content_65)}>
            Jumlah Transaksi
          </p>
          <p
            {...stylex.props(
              u.mt_1,
              u.text_xl,
              u.font_bold,
              u.font_money,
              u.tabular_nums,
              u.text_base_content,
            )}
          >
            {formatNumberId(report.transactionCount)}
          </p>
          <p {...stylex.props(u.mt_0_5, u.text_xs, u.text_base_content_65)}>
            {formatNumberId(report.products.length)} produk terjual bersih
          </p>
        </div>
        <div {...stylex.props(u.rounded_box, u.border_default, u.bg_base_100, u.p_4)}>
          <p {...stylex.props(u.text_xs, u.font_medium, u.text_base_content_65)}>
            Perkiraan Habis ≤ 7 Hari
          </p>
          <p
            {...stylex.props(
              u.mt_1,
              u.text_xl,
              u.font_bold,
              u.font_money,
              u.tabular_nums,
              report.runsOutSoonCount > 0 ? u.text_warning : u.text_base_content,
            )}
          >
            {formatNumberId(report.runsOutSoonCount)} produk
          </p>
          <p {...stylex.props(u.mt_0_5, u.text_xs, u.text_base_content_65)}>
            Dari rata-rata penjualan harian periode ini
          </p>
        </div>
        <div {...stylex.props(u.rounded_box, u.border_default, u.bg_base_100, u.p_4)}>
          <p {...stylex.props(u.text_xs, u.font_medium, u.text_base_content_65)}>
            Produk Tanpa Data Penjualan
          </p>
          <p
            {...stylex.props(
              u.mt_1,
              u.text_xl,
              u.font_bold,
              u.font_money,
              u.tabular_nums,
              u.text_base_content,
            )}
          >
            {formatNumberId(
              report.stockForecast.filter((row) => row.status === 'no_sales_data').length,
            )}{' '}
            produk
          </p>
          <p {...stylex.props(u.mt_0_5, u.text_xs, u.text_base_content_65)}>
            Tidak terjual bersih pada periode ini
          </p>
        </div>
      </div>

      <Tabs
        ariaLabel="Bagian laporan lanjutan"
        value={activeSection}
        onChange={handleSelectSection}
        items={[
          { value: 'produk', label: 'Produk & Margin', count: report.products.length },
          { value: 'jam', label: 'Per Jam', count: activeHours.length },
          { value: 'kasir', label: 'Per Kasir', count: report.cashiers.length },
          { value: 'stok', label: 'Prediksi Stok', count: report.stockForecast.length },
        ]}
      />

      <div role="tabpanel">
        {activeSection === 'produk' ? (
          <Card
            title="Produk Terlaris & Margin"
            subtitle="Jumlah dan omzet bersih setelah refund. Margin = omzet bersih − jumlah bersih × harga beli terakhir; perkiraan karena harga beli terakhir, bukan harga beli historis. Diskon per transaksi dan pajak tidak dialokasikan ke produk."
          >
            <DataTable
              caption="Produk terlaris dan margin periode terpilih"
              rows={report.products}
              rowKey={(row) => row.productId}
              pageSize={10}
              resetPageKey={periodKey}
              emptyState={
                <EmptyState
                  icon={<TrendingUp {...stylex.props(u.size_6)} aria-hidden="true" />}
                  title="Belum ada penjualan bersih pada periode ini"
                  description="Pilih periode lain atau selesaikan transaksi di layar Kasir."
                />
              }
              columns={productColumns}
            />
          </Card>
        ) : activeSection === 'jam' ? (
          <Card
            title="Penjualan per Jam"
            subtitle="Jam mengikuti zona waktu perangkat; total bersih setelah refund. Jam tanpa transaksi tidak ditampilkan."
          >
            <DataTable
              caption="Penjualan per jam periode terpilih"
              rows={activeHours}
              rowKey={(row) => String(row.hour)}
              emptyState={
                <EmptyState
                  icon={<Clock3 {...stylex.props(u.size_6)} aria-hidden="true" />}
                  title="Belum ada transaksi pada periode ini"
                  description="Penjualan per jam muncul setelah ada transaksi pada periode terpilih."
                />
              }
              columns={hourlyColumns}
            />
          </Card>
        ) : activeSection === 'kasir' ? (
          <Card
            title="Penjualan per Kasir"
            subtitle="Total bersih setelah refund atas transaksi kasir tersebut."
          >
            <DataTable
              caption="Penjualan per kasir periode terpilih"
              rows={report.cashiers}
              rowKey={(row) => row.cashierId}
              emptyState={
                <EmptyState
                  icon={<Users {...stylex.props(u.size_6)} aria-hidden="true" />}
                  title="Belum ada transaksi pada periode ini"
                  description="Penjualan per kasir muncul setelah ada transaksi pada periode terpilih."
                />
              }
              columns={cashierColumns}
            />
          </Card>
        ) : (
          <Card
            title="Prediksi Stok Menipis"
            subtitle="Perkiraan hari habis = stok saat ini ÷ rata-rata penjualan bersih harian periode terpilih. Produk tanpa penjualan ditandai tidak ada data, bukan berarti stok aman."
          >
            <DataTable
              caption="Prediksi stok menipis berdasarkan periode terpilih"
              rows={report.stockForecast}
              rowKey={(row) => row.productId}
              pageSize={10}
              resetPageKey={periodKey}
              emptyState={
                <EmptyState
                  icon={<PackageSearch {...stylex.props(u.size_6)} aria-hidden="true" />}
                  title="Belum ada produk aktif"
                  description="Tambahkan produk aktif agar prediksi stok dapat dihitung."
                />
              }
              columns={forecastColumns}
            />
          </Card>
        )}
      </div>

      <p {...stylex.props(u.flex_center_y, u.gap_2, u.text_xs, u.text_base_content_65)}>
        <BarChart3 {...stylex.props(u.size_4, u.shrink_0)} aria-hidden="true" />
        Angka hanya dari transaksi yang sudah ada di perangkat ini; transaksi perangkat lain yang
        belum tersinkron ke sini tidak ikut terhitung.
      </p>
    </div>
  );
}

import * as stylex from '@stylexjs/stylex';
import { CalendarDays, Percent, ShoppingBag, TrendingUp } from 'lucide-react';
import { MoneyText } from '@/components/ui';
import type { PaymentMethod } from '@/lib/db/schema';
import { formatShortDateId } from '@/lib/format';
import { reportInsightStyles } from '@/styles/controls/reports';
import { u } from '@/styles/utilities';
import type { DailyPaymentBreakdownRow, ReportInsights } from './reports.logic';

function methodSegmentStyle(method: PaymentMethod) {
  switch (method) {
    case 'cash':
      return reportInsightStyles.segCash;
    case 'bank_transfer_manual':
      return reportInsightStyles.segTransfer;
    case 'qris_manual':
      return reportInsightStyles.segQris;
  }
}

function methodDotStyle(method: PaymentMethod) {
  switch (method) {
    case 'cash':
      return reportInsightStyles.dotCash;
    case 'bank_transfer_manual':
      return reportInsightStyles.dotTransfer;
    case 'qris_manual':
      return reportInsightStyles.dotQris;
  }
}

export interface QuickReportInsightsProps {
  insights: ReportInsights;
  showExpenseRatio?: boolean;
}

/** Strip ringkasan cepat agar performa penjualan dan rasio refund terbaca sekilas. */
export function QuickReportInsights({
  insights,
  showExpenseRatio = false,
}: QuickReportInsightsProps) {
  const refundRateText = `${insights.refundRatePercent.toLocaleString('id-ID')}%`;
  const expenseRatioText = `${insights.expenseRatioPercent.toLocaleString('id-ID')}%`;

  return (
    <div {...stylex.props(reportInsightStyles.strip)}>
      <div {...stylex.props(reportInsightStyles.tile)}>
        <span {...stylex.props(reportInsightStyles.tileHeader)}>
          <ShoppingBag {...stylex.props(u.size_3_5, u.shrink_0)} aria-hidden="true" />
          Rata-rata / Transaksi
        </span>
        <span {...stylex.props(reportInsightStyles.tileValue)}>
          <MoneyText amount={insights.averageOrderValue} />
        </span>
        <span {...stylex.props(reportInsightStyles.tileSub)}>Nilai bersih per keranjang</span>
      </div>

      <div {...stylex.props(reportInsightStyles.tile)}>
        <span {...stylex.props(reportInsightStyles.tileHeader)}>
          <TrendingUp {...stylex.props(u.size_3_5, u.shrink_0)} aria-hidden="true" />
          Rata-rata / Hari
        </span>
        <span {...stylex.props(reportInsightStyles.tileValue)}>
          <MoneyText amount={insights.averageDailySales} />
        </span>
        <span {...stylex.props(reportInsightStyles.tileSub)}>
          Dari {insights.dayCount} hari terpilih
        </span>
      </div>

      <div {...stylex.props(reportInsightStyles.tile)}>
        <span {...stylex.props(reportInsightStyles.tileHeader)}>
          <CalendarDays {...stylex.props(u.size_3_5, u.shrink_0)} aria-hidden="true" />
          {insights.dayCount > 1 ? 'Hari Penjualan Terbaik' : 'Hari Terpilih'}
        </span>
        <span {...stylex.props(reportInsightStyles.tileValue, u.truncate)}>
          {insights.peakDay ? formatShortDateId(insights.peakDay.dateKey) : '—'}
        </span>
        <span {...stylex.props(reportInsightStyles.tileSub)}>
          {insights.peakDay ? (
            <MoneyText amount={insights.peakDay.netSales} />
          ) : (
            'Belum ada penjualan'
          )}
        </span>
      </div>

      <div {...stylex.props(reportInsightStyles.tile)}>
        <span {...stylex.props(reportInsightStyles.tileHeader)}>
          <Percent {...stylex.props(u.size_3_5, u.shrink_0)} aria-hidden="true" />
          {showExpenseRatio ? 'Rasio Refund / Keluar' : 'Rasio Refund'}
        </span>
        <span
          {...stylex.props(
            reportInsightStyles.tileValue,
            u.font_money,
            insights.refundRatePercent >= 10 && u.text_error,
          )}
        >
          {refundRateText}
          {showExpenseRatio ? ` · ${expenseRatioText}` : ''}
        </span>
        <span {...stylex.props(reportInsightStyles.tileSub)}>
          {showExpenseRatio ? 'Dari kotor · beban dari bersih' : 'Terhadap penjualan kotor'}
        </span>
      </div>
    </div>
  );
}

export interface PaymentShareBarProps {
  breakdown: DailyPaymentBreakdownRow[];
  netSales: number;
}

/** Batang proporsi metode pembayaran visual di atas rincian Tunai/Transfer/QRIS. */
export function PaymentShareBar({ breakdown, netSales }: PaymentShareBarProps) {
  if (netSales <= 0) return null;
  const active = breakdown.filter((pm) => pm.netTotal > 0);
  if (active.length === 0) return null;

  return (
    <div {...stylex.props(u.mb_3)} data-sx="space-y-2">
      <div
        {...stylex.props(reportInsightStyles.barTrack)}
        role="img"
        aria-label={active
          .map((pm) => `${pm.label} ${Math.round((pm.netTotal / netSales) * 100)}%`)
          .join(', ')}
      >
        {active.map((pm) => {
          const pct = Math.max(0, (pm.netTotal / netSales) * 100);
          return (
            <div
              key={pm.method}
              style={{ width: `${pct}%` }}
              {...stylex.props(methodSegmentStyle(pm.method))}
            />
          );
        })}
      </div>
      <div {...stylex.props(reportInsightStyles.legendRow)}>
        {active.map((pm) => {
          const pct = Math.round((pm.netTotal / netSales) * 100);
          return (
            <span key={pm.method} {...stylex.props(u.inline_flex_center_y, u.gap_1_5)}>
              <span
                {...stylex.props(reportInsightStyles.dot, methodDotStyle(pm.method))}
                aria-hidden="true"
              />
              <span>
                {pm.label.replace(' (Manual)', '')}{' '}
                <strong {...stylex.props(u.font_money, u.text_base_content)}>{pct}%</strong>
              </span>
            </span>
          );
        })}
      </div>
    </div>
  );
}

import * as stylex from '@stylexjs/stylex';
import { CalendarDays, Percent, ShoppingBag, TrendingUp } from 'lucide-react';
import { MoneyText } from '@/components/ui';
import type { PaymentMethod } from '@/lib/db/schema';
import { formatShortDateId } from '@/lib/format';
import { colors, radii } from '@/styles/tokens.stylex';
import { u } from '@/styles/utilities';
import type { DailyPaymentBreakdownRow, ReportInsights } from './reports.logic';

const insightStyles = stylex.create({
  strip: {
    display: 'grid',
    gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
    gap: '0.625rem',
    '@media (min-width: 64rem)': {
      gridTemplateColumns: 'repeat(4, minmax(0, 1fr))',
    },
  },
  tile: {
    display: 'flex',
    flexDirection: 'column',
    gap: '0.25rem',
    borderRadius: radii.box,
    borderWidth: 1,
    borderStyle: 'solid',
    borderColor: colors.base300,
    backgroundColor: colors.base100,
    paddingBlock: '0.75rem',
    paddingInline: '0.875rem',
    minWidth: 0,
  },
  tileHeader: {
    display: 'flex',
    alignItems: 'center',
    gap: '0.375rem',
    fontSize: '0.75rem',
    fontWeight: 500,
    color: `color-mix(in oklch, ${colors.baseContent} 65%, transparent)`,
  },
  tileValue: {
    fontSize: '1rem',
    fontWeight: 700,
    color: colors.baseContent,
    lineHeight: 1.25,
  },
  tileSub: {
    fontSize: '0.7rem',
    color: `color-mix(in oklch, ${colors.baseContent} 58%, transparent)`,
  },
  barTrack: {
    display: 'flex',
    width: '100%',
    height: '0.625rem',
    borderRadius: '9999px',
    overflow: 'hidden',
    backgroundColor: colors.base200,
    borderWidth: 1,
    borderStyle: 'solid',
    borderColor: colors.base300,
  },
  segCash: {
    backgroundColor: colors.success,
    height: '100%',
  },
  segTransfer: {
    backgroundColor: colors.info,
    height: '100%',
  },
  segQris: {
    backgroundColor: colors.primary,
    height: '100%',
  },
  legendRow: {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: '0.5rem 1rem',
    fontSize: '0.75rem',
    color: `color-mix(in oklch, ${colors.baseContent} 72%, transparent)`,
  },
  dot: {
    width: '0.5rem',
    height: '0.5rem',
    borderRadius: '9999px',
    flexShrink: 0,
  },
  dotCash: { backgroundColor: colors.success },
  dotTransfer: { backgroundColor: colors.info },
  dotQris: { backgroundColor: colors.primary },
});

function methodSegmentStyle(method: PaymentMethod) {
  switch (method) {
    case 'cash':
      return insightStyles.segCash;
    case 'bank_transfer_manual':
      return insightStyles.segTransfer;
    case 'qris_manual':
      return insightStyles.segQris;
  }
}

function methodDotStyle(method: PaymentMethod) {
  switch (method) {
    case 'cash':
      return insightStyles.dotCash;
    case 'bank_transfer_manual':
      return insightStyles.dotTransfer;
    case 'qris_manual':
      return insightStyles.dotQris;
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
    <div {...stylex.props(insightStyles.strip)}>
      <div {...stylex.props(insightStyles.tile)}>
        <span {...stylex.props(insightStyles.tileHeader)}>
          <ShoppingBag {...stylex.props(u.size_3_5, u.shrink_0)} aria-hidden="true" />
          Rata-rata / Transaksi
        </span>
        <span {...stylex.props(insightStyles.tileValue)}>
          <MoneyText amount={insights.averageOrderValue} />
        </span>
        <span {...stylex.props(insightStyles.tileSub)}>Nilai bersih per keranjang</span>
      </div>

      <div {...stylex.props(insightStyles.tile)}>
        <span {...stylex.props(insightStyles.tileHeader)}>
          <TrendingUp {...stylex.props(u.size_3_5, u.shrink_0)} aria-hidden="true" />
          Rata-rata / Hari
        </span>
        <span {...stylex.props(insightStyles.tileValue)}>
          <MoneyText amount={insights.averageDailySales} />
        </span>
        <span {...stylex.props(insightStyles.tileSub)}>
          Dari {insights.dayCount} hari terpilih
        </span>
      </div>

      <div {...stylex.props(insightStyles.tile)}>
        <span {...stylex.props(insightStyles.tileHeader)}>
          <CalendarDays {...stylex.props(u.size_3_5, u.shrink_0)} aria-hidden="true" />
          {insights.dayCount > 1 ? 'Hari Penjualan Terbaik' : 'Hari Terpilih'}
        </span>
        <span {...stylex.props(insightStyles.tileValue, u.truncate)}>
          {insights.peakDay ? formatShortDateId(insights.peakDay.dateKey) : '—'}
        </span>
        <span {...stylex.props(insightStyles.tileSub)}>
          {insights.peakDay ? (
            <MoneyText amount={insights.peakDay.netSales} />
          ) : (
            'Belum ada penjualan'
          )}
        </span>
      </div>

      <div {...stylex.props(insightStyles.tile)}>
        <span {...stylex.props(insightStyles.tileHeader)}>
          <Percent {...stylex.props(u.size_3_5, u.shrink_0)} aria-hidden="true" />
          {showExpenseRatio ? 'Rasio Refund / Keluar' : 'Rasio Refund'}
        </span>
        <span
          {...stylex.props(
            insightStyles.tileValue,
            u.font_money,
            insights.refundRatePercent >= 10 && u.text_error,
          )}
        >
          {refundRateText}
          {showExpenseRatio ? ` · ${expenseRatioText}` : ''}
        </span>
        <span {...stylex.props(insightStyles.tileSub)}>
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
        {...stylex.props(insightStyles.barTrack)}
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
      <div {...stylex.props(insightStyles.legendRow)}>
        {active.map((pm) => {
          const pct = Math.round((pm.netTotal / netSales) * 100);
          return (
            <span key={pm.method} {...stylex.props(u.inline_flex_center_y, u.gap_1_5)}>
              <span
                {...stylex.props(insightStyles.dot, methodDotStyle(pm.method))}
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

import * as stylex from '@stylexjs/stylex';
import { useMemo, useState } from 'react';
import { BarChart3, Clock3 } from 'lucide-react';
import { Card, EmptyState, MoneyText } from '@/components/ui';
import type { AdvancedHourlyRow } from '@/lib/advanced-reports';
import { formatNumberId, formatShortDateId } from '@/lib/format';
import { colors, radii } from '@/styles/tokens.stylex';
import { u } from '@/styles/utilities';
import { formatCompactRupiah, type DailyTrendPoint } from './reports.logic';

const chartStyles = stylex.create({
  wrapper: {
    width: '100%',
    minWidth: 0,
  },
  svg: {
    display: 'block',
    width: '100%',
    height: 'auto',
    overflow: 'visible',
  },
  gridLine: {
    stroke: colors.base300,
    strokeWidth: 1,
    strokeDasharray: '3 3',
  },
  axisLine: {
    stroke: colors.base300,
    strokeWidth: 1,
  },
  axisText: {
    fill: `color-mix(in oklch, ${colors.baseContent} 58%, transparent)`,
    fontSize: '10.5px',
    fontVariantNumeric: 'tabular-nums',
  },
  salesBar: {
    fill: colors.primary,
    transitionProperty: 'opacity',
    transitionDuration: '140ms',
  },
  salesBarMuted: {
    fill: `color-mix(in oklch, ${colors.primary} 38%, transparent)`,
    transitionProperty: 'opacity',
    transitionDuration: '140ms',
  },
  expenseBar: {
    fill: colors.warning,
    transitionProperty: 'opacity',
    transitionDuration: '140ms',
  },
  expenseBarMuted: {
    fill: `color-mix(in oklch, ${colors.warning} 38%, transparent)`,
    transitionProperty: 'opacity',
    transitionDuration: '140ms',
  },
  hitTarget: {
    fill: 'transparent',
    cursor: 'pointer',
    outlineStyle: 'none',
  },
  hitTargetFocused: {
    fill: `color-mix(in oklch, ${colors.baseContent} 5%, transparent)`,
  },
  legendRow: {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: '0.875rem',
    fontSize: '0.75rem',
    color: `color-mix(in oklch, ${colors.baseContent} 70%, transparent)`,
  },
  legendDotSales: {
    width: '0.625rem',
    height: '0.625rem',
    borderRadius: '0.1875rem',
    backgroundColor: colors.primary,
    flexShrink: 0,
  },
  legendDotExpense: {
    width: '0.625rem',
    height: '0.625rem',
    borderRadius: '0.1875rem',
    backgroundColor: colors.warning,
    flexShrink: 0,
  },
  detailBar: {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: '0.5rem 1rem',
    borderRadius: radii.field,
    backgroundColor: colors.base200,
    borderWidth: 1,
    borderStyle: 'solid',
    borderColor: colors.base300,
    paddingBlock: '0.5rem',
    paddingInline: '0.75rem',
    fontSize: '0.75rem',
  },
});

const SVG_WIDTH = 640;
const SVG_HEIGHT = 210;
const PAD_LEFT = 54;
const PAD_RIGHT = 12;
const PAD_TOP = 12;
const PAD_BOTTOM = 28;
const PLOT_W = SVG_WIDTH - PAD_LEFT - PAD_RIGHT;
const PLOT_H = SVG_HEIGHT - PAD_TOP - PAD_BOTTOM;

function niceMax(rawMax: number): number {
  if (rawMax <= 0) return 100_000;
  const exp = Math.pow(10, Math.floor(Math.log10(rawMax)));
  const fraction = rawMax / exp;
  if (fraction <= 1) return exp;
  if (fraction <= 2) return 2 * exp;
  if (fraction <= 5) return 5 * exp;
  return 10 * exp;
}

export interface SalesTrendChartProps {
  points: DailyTrendPoint[];
  showExpenses?: boolean;
}

/**
 * Grafik batang tren harian Penjualan Bersih (dan opsional Pengeluaran)
 * memakai SVG responsif + token tema semantik StyleX agar ringan offline
 * dan otomatis serasi di mode terang maupun gelap.
 */
export function SalesTrendChart({ points, showExpenses = false }: SalesTrendChartProps) {
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);

  const hasData = useMemo(
    () => points.some((p) => p.netSales > 0 || (showExpenses && p.expenses > 0)),
    [points, showExpenses],
  );

  const maxValue = useMemo(() => {
    let peak = 0;
    for (const p of points) {
      if (p.netSales > peak) peak = p.netSales;
      if (showExpenses && p.expenses > peak) peak = p.expenses;
    }
    return niceMax(peak);
  }, [points, showExpenses]);

  const activePoint =
    selectedIndex !== null && points[selectedIndex]
      ? points[selectedIndex]!
      : points.reduce<DailyTrendPoint | null>(
          (best, cur) => (!best || cur.netSales > best.netSales ? cur : best),
          null,
        );

  const gridTicks = [0, 0.5, 1];
  const labelStride = Math.max(1, Math.ceil(points.length / 8));
  const slotWidth = points.length > 0 ? PLOT_W / points.length : PLOT_W;

  return (
    <Card
      title="Grafik Tren Penjualan"
      subtitle={
        showExpenses
          ? 'Perbandingan harian penjualan bersih dan pengeluaran operasional. Sentuh atau arahkan kursor pada batang untuk melihat rincian.'
          : 'Perkembangan harian penjualan bersih pada periode terpilih. Sentuh atau arahkan kursor pada batang untuk melihat rincian.'
      }
      actions={
        <div {...stylex.props(chartStyles.legendRow)}>
          <span {...stylex.props(u.inline_flex_center_y, u.gap_1_5)}>
            <span {...stylex.props(chartStyles.legendDotSales)} aria-hidden="true" />
            Penjualan Bersih
          </span>
          {showExpenses && (
            <span {...stylex.props(u.inline_flex_center_y, u.gap_1_5)}>
              <span {...stylex.props(chartStyles.legendDotExpense)} aria-hidden="true" />
              Pengeluaran
            </span>
          )}
        </div>
      }
    >
      {!hasData ? (
        <EmptyState
          icon={<BarChart3 {...stylex.props(u.size_6)} aria-hidden="true" />}
          title="Belum ada data tren pada periode ini"
          description="Grafik batang akan tampil otomatis setelah ada transaksi penjualan atau catatan pengeluaran."
        />
      ) : (
        <div {...stylex.props(chartStyles.wrapper)} data-sx="space-y-3">
          {activePoint && (
            <div {...stylex.props(chartStyles.detailBar)} aria-live="polite">
              <div {...stylex.props(u.flex_center_y, u.flex_wrap, u.gap_2)}>
                <span {...stylex.props(u.font_semibold, u.text_base_content)}>
                  {selectedIndex !== null ? formatShortDateId(activePoint.dateKey) : `Puncak: ${formatShortDateId(activePoint.dateKey)}`}
                </span>
                <span {...stylex.props(u.text_base_content_65)}>
                  {formatNumberId(activePoint.transactionCount)} transaksi
                </span>
              </div>
              <div {...stylex.props(u.flex_center_y, u.flex_wrap, u.gap_3, u.font_money)}>
                <span>
                  Bersih:{' '}
                  <MoneyText
                    amount={activePoint.netSales}
                    className={[u.font_bold, u.text_primary]}
                  />
                </span>
                {activePoint.refundTotal > 0 && (
                  <span>
                    Refund:{' '}
                    <MoneyText
                      amount={activePoint.refundTotal}
                      className={[u.font_semibold, u.text_error]}
                    />
                  </span>
                )}
                {showExpenses && (
                  <span>
                    Keluar:{' '}
                    <MoneyText
                      amount={activePoint.expenses}
                      className={[u.font_semibold, u.text_warning]}
                    />
                  </span>
                )}
              </div>
            </div>
          )}

          <svg
            viewBox={`0 0 ${SVG_WIDTH} ${SVG_HEIGHT}`}
            role="img"
            aria-label={`Grafik batang tren penjualan bersih untuk ${points.length} hari`}
            {...stylex.props(chartStyles.svg)}
          >
            {gridTicks.map((ratio) => {
              const y = PAD_TOP + PLOT_H - ratio * PLOT_H;
              const tickValue = Math.round(maxValue * ratio);
              return (
                <g key={ratio}>
                  <line
                    x1={PAD_LEFT}
                    y1={y}
                    x2={SVG_WIDTH - PAD_RIGHT}
                    y2={y}
                    {...stylex.props(ratio === 0 ? chartStyles.axisLine : chartStyles.gridLine)}
                  />
                  <text
                    x={PAD_LEFT - 8}
                    y={y + 3.5}
                    textAnchor="end"
                    {...stylex.props(chartStyles.axisText)}
                  >
                    {formatCompactRupiah(tickValue)}
                  </text>
                </g>
              );
            })}

            {points.map((point, index) => {
              const isSelected = selectedIndex === index;
              const isDimmed = selectedIndex !== null && !isSelected;
              const slotX = PAD_LEFT + index * slotWidth;
              const barGroupW = Math.min(showExpenses ? 34 : 28, Math.max(4, slotWidth * 0.68));
              const groupX = slotX + (slotWidth - barGroupW) / 2;
              const singleBarW = showExpenses ? Math.max(2, (barGroupW - 2) / 2) : barGroupW;

              const salesH = point.netSales > 0 ? Math.max(3, (point.netSales / maxValue) * PLOT_H) : 0;
              const salesY = PAD_TOP + PLOT_H - salesH;

              const expH =
                showExpenses && point.expenses > 0
                  ? Math.max(3, (point.expenses / maxValue) * PLOT_H)
                  : 0;
              const expY = PAD_TOP + PLOT_H - expH;

              const showXLabel = index % labelStride === 0 || index === points.length - 1;

              return (
                <g key={point.dateKey}>
                  {salesH > 0 && (
                    <rect
                      x={groupX}
                      y={salesY}
                      width={singleBarW}
                      height={salesH}
                      rx={Math.min(3, singleBarW / 2)}
                      {...stylex.props(isDimmed ? chartStyles.salesBarMuted : chartStyles.salesBar)}
                    />
                  )}
                  {showExpenses && expH > 0 && (
                    <rect
                      x={groupX + singleBarW + 2}
                      y={expY}
                      width={singleBarW}
                      height={expH}
                      rx={Math.min(3, singleBarW / 2)}
                      {...stylex.props(isDimmed ? chartStyles.expenseBarMuted : chartStyles.expenseBar)}
                    />
                  )}
                  {showXLabel && (
                    <text
                      x={slotX + slotWidth / 2}
                      y={SVG_HEIGHT - 8}
                      textAnchor="middle"
                      {...stylex.props(chartStyles.axisText)}
                    >
                      {point.label}
                    </text>
                  )}
                  <rect
                    x={slotX}
                    y={PAD_TOP}
                    width={slotWidth}
                    height={PLOT_H + 18}
                    tabIndex={0}
                    role="button"
                    aria-label={`${formatShortDateId(point.dateKey)}: penjualan bersih Rp${formatNumberId(point.netSales)}, ${formatNumberId(point.transactionCount)} transaksi`}
                    onMouseEnter={() => setSelectedIndex(index)}
                    onMouseLeave={() => setSelectedIndex(null)}
                    onFocus={() => setSelectedIndex(index)}
                    onBlur={() => setSelectedIndex(null)}
                    onClick={() => setSelectedIndex(isSelected ? null : index)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setSelectedIndex(isSelected ? null : index);
                      }
                    }}
                    {...stylex.props(
                      chartStyles.hitTarget,
                      isSelected && chartStyles.hitTargetFocused,
                    )}
                  />
                </g>
              );
            })}
          </svg>
        </div>
      )}
    </Card>
  );
}

export interface HourlySalesChartProps {
  rows: AdvancedHourlyRow[];
}

/**
 * Grafik batang penjualan per jam untuk tab Laporan Lanjutan > Per Jam.
 */
export function HourlySalesChart({ rows }: HourlySalesChartProps) {
  const [selectedHour, setSelectedHour] = useState<number | null>(null);
  const maxSales = useMemo(
    () => niceMax(rows.reduce((max, row) => Math.max(max, row.netTotal), 0)),
    [rows],
  );
  const peakRow = useMemo(
    () =>
      rows.reduce<AdvancedHourlyRow | null>(
        (best, cur) => (!best || cur.netTotal > best.netTotal ? cur : best),
        null,
      ),
    [rows],
  );
  const activeRow =
    selectedHour !== null ? rows.find((r) => r.hour === selectedHour) ?? peakRow : peakRow;

  if (rows.length === 0) {
    return (
      <EmptyState
        icon={<Clock3 {...stylex.props(u.size_6)} aria-hidden="true" />}
        title="Belum ada transaksi per jam"
        description="Grafik jam ramai akan tampil setelah ada transaksi pada periode terpilih."
      />
    );
  }

  const slotWidth = PLOT_W / rows.length;
  const gridTicks = [0, 0.5, 1];

  return (
    <div {...stylex.props(chartStyles.wrapper)} data-sx="space-y-3">
      {activeRow && (
        <div {...stylex.props(chartStyles.detailBar)} aria-live="polite">
          <span {...stylex.props(u.font_semibold, u.text_base_content)}>
            {selectedHour !== null ? 'Jam' : 'Jam Tersibuk'}{' '}
            {String(activeRow.hour).padStart(2, '0')}:00
          </span>
          <div {...stylex.props(u.flex_center_y, u.gap_3, u.font_money)}>
            <span {...stylex.props(u.text_base_content_65)}>
              {formatNumberId(activeRow.transactionCount)} transaksi
            </span>
            <MoneyText amount={activeRow.netTotal} className={[u.font_bold, u.text_primary]} />
          </div>
        </div>
      )}

      <svg
        viewBox={`0 0 ${SVG_WIDTH} ${SVG_HEIGHT}`}
        role="img"
        aria-label="Grafik batang penjualan per jam"
        {...stylex.props(chartStyles.svg)}
      >
        {gridTicks.map((ratio) => {
          const y = PAD_TOP + PLOT_H - ratio * PLOT_H;
          return (
            <g key={ratio}>
              <line
                x1={PAD_LEFT}
                y1={y}
                x2={SVG_WIDTH - PAD_RIGHT}
                y2={y}
                {...stylex.props(ratio === 0 ? chartStyles.axisLine : chartStyles.gridLine)}
              />
              <text
                x={PAD_LEFT - 8}
                y={y + 3.5}
                textAnchor="end"
                {...stylex.props(chartStyles.axisText)}
              >
                {formatCompactRupiah(Math.round(maxSales * ratio))}
              </text>
            </g>
          );
        })}

        {rows.map((row, index) => {
          const isSelected = selectedHour === row.hour;
          const isDimmed = selectedHour !== null && !isSelected;
          const slotX = PAD_LEFT + index * slotWidth;
          const barW = Math.min(28, Math.max(4, slotWidth * 0.62));
          const barX = slotX + (slotWidth - barW) / 2;
          const barH = row.netTotal > 0 ? Math.max(3, (row.netTotal / maxSales) * PLOT_H) : 0;
          const barY = PAD_TOP + PLOT_H - barH;
          const labelStride = Math.max(1, Math.ceil(rows.length / 10));
          const showLabel = index % labelStride === 0 || index === rows.length - 1;

          return (
            <g key={row.hour}>
              {barH > 0 && (
                <rect
                  x={barX}
                  y={barY}
                  width={barW}
                  height={barH}
                  rx={Math.min(3, barW / 2)}
                  {...stylex.props(isDimmed ? chartStyles.salesBarMuted : chartStyles.salesBar)}
                />
              )}
              {showLabel && (
                <text
                  x={slotX + slotWidth / 2}
                  y={SVG_HEIGHT - 8}
                  textAnchor="middle"
                  {...stylex.props(chartStyles.axisText)}
                >
                  {String(row.hour).padStart(2, '0')}
                </text>
              )}
              <rect
                x={slotX}
                y={PAD_TOP}
                width={slotWidth}
                height={PLOT_H + 18}
                tabIndex={0}
                role="button"
                aria-label={`Jam ${String(row.hour).padStart(2, '0')}:00, penjualan bersih Rp${formatNumberId(row.netTotal)}, ${formatNumberId(row.transactionCount)} transaksi`}
                onMouseEnter={() => setSelectedHour(row.hour)}
                onMouseLeave={() => setSelectedHour(null)}
                onFocus={() => setSelectedHour(row.hour)}
                onBlur={() => setSelectedHour(null)}
                onClick={() => setSelectedHour(isSelected ? null : row.hour)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setSelectedHour(isSelected ? null : row.hour);
                  }
                }}
                {...stylex.props(
                  chartStyles.hitTarget,
                  isSelected && chartStyles.hitTargetFocused,
                )}
              />
            </g>
          );
        })}
      </svg>
    </div>
  );
}

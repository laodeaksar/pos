import * as stylex from '@stylexjs/stylex';
import { colors, radii } from '../tokens.stylex';

export const reportInsightStyles = stylex.create({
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
    gap: '0.125rem',
    borderRadius: radii.box,
    borderWidth: 1,
    borderStyle: 'solid',
    borderColor: colors.base300,
    backgroundColor: colors.base100,
    paddingBlock: '1rem',
    paddingInline: '1rem',
    minWidth: 0,
  },
  tileHeader: {
    display: 'flex',
    alignItems: 'center',
    gap: '0.375rem',
    fontSize: '0.75rem',
    lineHeight: '1rem',
    fontWeight: 500,
    color: `color-mix(in oklch, ${colors.baseContent} 65%, transparent)`,
  },
  tileValue: {
    marginTop: '0.125rem',
    fontSize: '1rem',
    fontWeight: 700,
    color: colors.baseContent,
    lineHeight: '1.5rem',
  },
  tileSub: {
    fontSize: '0.75rem',
    lineHeight: '1rem',
    color: `color-mix(in oklch, ${colors.baseContent} 60%, transparent)`,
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

export const reportChartStyles = stylex.create({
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

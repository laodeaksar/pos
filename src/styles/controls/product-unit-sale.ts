import * as stylex from '@stylexjs/stylex';
import { colors, radii } from '../tokens.stylex';

export const productUnitSaleOptionStyles = stylex.create({
  group: {
    display: 'grid',
    gap: '0.5rem',
  },
  card: {
    display: 'flex',
    flexDirection: 'column',
    gap: '0.125rem',
    width: '100%',
    paddingBlock: '0.625rem',
    paddingInline: '0.75rem',
    textAlign: 'left',
    borderWidth: 1,
    borderStyle: 'solid',
    borderColor: colors.base300,
    borderRadius: radii.box,
    backgroundColor: colors.base100,
    cursor: 'pointer',
    transitionProperty: 'border-color, background-color',
    transitionDuration: '150ms',
  },
  cardSelected: {
    borderColor: colors.primary,
    backgroundColor: `color-mix(in oklab, ${colors.primary} 8%, ${colors.base100})`,
  },
});

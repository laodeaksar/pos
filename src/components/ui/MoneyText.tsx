import * as stylex from '@stylexjs/stylex';
import type { StyleXStyles } from '@stylexjs/stylex';
import { u, type SxStyles } from '@/styles/utilities';
import { formatRupiah } from '@/lib/format';

export interface MoneyTextProps {
  amount: number;
  className?: SxStyles;
  showPlus?: boolean;
  /** Total/stat besar: Geist tabular, bukan mono. */
  variant?: 'default' | 'large';
}

export function MoneyText({ amount, className, showPlus = false, variant = 'default' }: MoneyTextProps) {
  const formatted = formatRupiah(amount);
  const display = showPlus && amount > 0 ? `+${formatted}` : formatted;
  return <span {...stylex.props(variant === 'large' ? u.font_money_large : u.font_money, u.tabular_nums, className as StyleXStyles)}>{display}</span>;
}

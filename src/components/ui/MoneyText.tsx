import * as stylex from '@stylexjs/stylex';
import type { StyleXStyles } from '@stylexjs/stylex';
import { u, type SxStyles } from '@/styles/utilities';
import { formatRupiah } from '@/lib/format';

export interface MoneyTextProps {
  amount: number;
  className?: SxStyles;
  showPlus?: boolean;
}

export function MoneyText({ amount, className, showPlus = false }: MoneyTextProps) {
  const formatted = formatRupiah(amount);
  const display = showPlus && amount > 0 ? `+${formatted}` : formatted;
  return <span {...stylex.props(u.font_money, u.tabular_nums, className as StyleXStyles)}>{display}</span>;
}

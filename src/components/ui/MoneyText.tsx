import { formatRupiah } from '@/lib/format';

export interface MoneyTextProps {
  amount: number;
  className?: string;
  showPlus?: boolean;
}

export function MoneyText({ amount, className = '', showPlus = false }: MoneyTextProps) {
  const formatted = formatRupiah(amount);
  const display = showPlus && amount > 0 ? `+${formatted}` : formatted;
  return <span className={`font-money tabular-nums ${className}`.trim()}>{display}</span>;
}

import * as stylex from '@stylexjs/stylex';
import type { StyleXStyles } from '@stylexjs/stylex';
import { u } from '@/styles/utilities';
import { AlertTriangle, CheckCircle2, XCircle } from 'lucide-react';
import { formatNumberId } from '@/lib/format';
import { Badge } from './Badge';

export interface StockBadgeProps {
  stock: number;
  lowStockThreshold: number;
  showLabel?: boolean;
}

export function StockBadge({
  stock,
  lowStockThreshold,
  showLabel = true,
}: StockBadgeProps) {
  if (stock <= 0) {
    return (
      <Badge variant="error" className={[u.gap_1]}>
        <XCircle {...stylex.props(u.w_3, u.h_3, u.shrink_0)} aria-hidden="true" />
        <span {...stylex.props(u.tabular_nums)}>
          {showLabel ? `Habis (${formatNumberId(stock)})` : formatNumberId(stock)}
        </span>
      </Badge>
    );
  }

  if (stock <= lowStockThreshold) {
    return (
      <Badge variant="warning" className={[u.gap_1]}>
        <AlertTriangle {...stylex.props(u.w_3, u.h_3, u.shrink_0)} aria-hidden="true" />
        <span {...stylex.props(u.tabular_nums)}>
          {showLabel ? `Menipis (${formatNumberId(stock)})` : formatNumberId(stock)}
        </span>
      </Badge>
    );
  }

  return (
    <Badge variant="success" className={[u.gap_1]}>
      <CheckCircle2 {...stylex.props(u.w_3, u.h_3, u.shrink_0)} aria-hidden="true" />
      <span {...stylex.props(u.tabular_nums)}>
        {showLabel ? `Stok ${formatNumberId(stock)}` : formatNumberId(stock)}
      </span>
    </Badge>
  );
}

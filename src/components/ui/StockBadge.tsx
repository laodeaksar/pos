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
      <Badge variant="error" className="gap-1">
        <XCircle className="w-3 h-3 shrink-0" aria-hidden="true" />
        <span className="tabular-nums">
          {showLabel ? `Habis (${formatNumberId(stock)})` : formatNumberId(stock)}
        </span>
      </Badge>
    );
  }

  if (stock <= lowStockThreshold) {
    return (
      <Badge variant="warning" className="gap-1">
        <AlertTriangle className="w-3 h-3 shrink-0" aria-hidden="true" />
        <span className="tabular-nums">
          {showLabel ? `Menipis (${formatNumberId(stock)})` : formatNumberId(stock)}
        </span>
      </Badge>
    );
  }

  return (
    <Badge variant="success" className="gap-1">
      <CheckCircle2 className="w-3 h-3 shrink-0" aria-hidden="true" />
      <span className="tabular-nums">
        {showLabel ? `Stok ${formatNumberId(stock)}` : formatNumberId(stock)}
      </span>
    </Badge>
  );
}

import * as stylex from '@stylexjs/stylex';
import { colors } from '../../styles/tokens.stylex';
import { u } from '@/styles/utilities';
import { AlertTriangle, CheckCircle2, XCircle } from 'lucide-react';
import { formatNumberId } from '@/lib/format';
import { Badge, type BadgeVariant } from './Badge';

const styles = stylex.create({
  interactiveButton: {
    display: 'inline-flex',
    alignItems: 'center',
    padding: 0,
    borderWidth: 0,
    borderStyle: 'none',
    backgroundColor: 'transparent',
    borderRadius: 'var(--radius-field)',
    cursor: 'pointer',
    transitionProperty: 'transform, filter',
    transitionDuration: '120ms',
    transitionTimingFunction: 'ease-out',
    filter: {
      default: 'none',
      ':hover': 'brightness(0.94)',
    },
    transform: {
      default: 'none',
      ':active': 'scale(0.97)',
    },
    outlineWidth: {
      default: 0,
      ':focus-visible': '2px',
    },
    outlineStyle: {
      default: 'none',
      ':focus-visible': 'solid',
    },
    outlineColor: {
      default: 'transparent',
      ':focus-visible': colors.primary,
    },
    outlineOffset: '2px',
  },
});

export interface StockBadgeProps {
  stock: number;
  lowStockThreshold: number;
  showLabel?: boolean;
  onClick?: () => void;
  title?: string;
  ariaLabel?: string;
}

export function StockBadge({
  stock,
  lowStockThreshold,
  showLabel = true,
  onClick,
  title,
  ariaLabel,
}: StockBadgeProps) {
  let variant: BadgeVariant = 'success';
  let icon = <CheckCircle2 {...stylex.props(u.w_3, u.h_3, u.shrink_0)} aria-hidden="true" />;
  let text = showLabel ? `Stok ${formatNumberId(stock)}` : formatNumberId(stock);

  if (stock <= 0) {
    variant = 'error';
    icon = <XCircle {...stylex.props(u.w_3, u.h_3, u.shrink_0)} aria-hidden="true" />;
    text = showLabel ? `Habis (${formatNumberId(stock)})` : formatNumberId(stock);
  } else if (stock <= lowStockThreshold) {
    variant = 'warning';
    icon = <AlertTriangle {...stylex.props(u.w_3, u.h_3, u.shrink_0)} aria-hidden="true" />;
    text = showLabel ? `Menipis (${formatNumberId(stock)})` : formatNumberId(stock);
  }

  const badge = (
    <Badge variant={variant} title={onClick ? undefined : title} className={[u.gap_1]}>
      {icon}
      <span {...stylex.props(u.tabular_nums)}>{text}</span>
    </Badge>
  );

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        title={title ?? 'Klik untuk sesuaikan stok'}
        aria-label={ariaLabel ?? `${text}. Klik untuk sesuaikan stok`}
        {...stylex.props(styles.interactiveButton)}
      >
        {badge}
      </button>
    );
  }

  return badge;
}

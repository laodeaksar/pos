import * as stylex from '@stylexjs/stylex';
import { colors } from '../../styles/tokens.stylex';
import { u } from '@/styles/utilities';
import { AlertTriangle, XCircle } from 'lucide-react';
import { formatNumberId } from '@/lib/format';
import { Badge } from './Badge';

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
  /** Satuan dasar produk, mis. kg untuk beras. Kosong = tanpa label satuan. */
  unit?: string;
  lowStockThreshold: number;
  showLabel?: boolean;
  onClick?: () => void;
  title?: string;
  ariaLabel?: string;
}

export function StockBadge({
  stock,
  unit,
  lowStockThreshold,
  showLabel = true,
  onClick,
  title,
  ariaLabel,
}: StockBadgeProps) {
  const isOut = stock <= 0;
  const isLow = !isOut && stock <= lowStockThreshold;
  const qty = unit ? `${formatNumberId(stock)} ${unit}` : formatNumberId(stock);
  const text = isOut
    ? showLabel
      ? `Habis (${qty})`
      : qty
    : isLow
      ? showLabel
        ? `Menipis (${qty})`
        : qty
      : showLabel
        ? `Stok ${qty}`
        : qty;

  // Stok normal senyap: teks muted tanpa pill, warna hanya untuk menipis/habis.
  const badge =
    isOut || isLow ? (
      <Badge variant={isOut ? 'error' : 'warning'} title={onClick ? undefined : title} className={[u.gap_1]}>
        {isOut ? (
          <XCircle {...stylex.props(u.w_3, u.h_3, u.shrink_0)} aria-hidden="true" />
        ) : (
          <AlertTriangle {...stylex.props(u.w_3, u.h_3, u.shrink_0)} aria-hidden="true" />
        )}
        <span {...stylex.props(u.tabular_nums)}>{text}</span>
      </Badge>
    ) : (
      <span
        title={onClick ? undefined : title}
        {...stylex.props(u.inline_flex, u.items_center, u.text_xs, u.text_base_content_65, u.tabular_nums, u.whitespace_nowrap)}
      >
        {text}
      </span>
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

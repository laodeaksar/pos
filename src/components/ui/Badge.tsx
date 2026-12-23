import * as stylex from '@stylexjs/stylex';
import type { StyleXStyles } from '@stylexjs/stylex';
import { u, type SxStyles } from '@/styles/utilities';
import type { ReactNode } from 'react';

export type BadgeVariant =
  | 'neutral'
  | 'primary'
  | 'secondary'
  | 'info'
  | 'success'
  | 'warning'
  | 'error'
  | 'ghost';

export interface BadgeProps {
  variant?: BadgeVariant;
  soft?: boolean;
  size?: 'xs' | 'sm' | 'md';
  /** Izinkan teks badge membungkus baris saat ruang container sempit agar tidak meluber. */
  wrap?: boolean;
  title?: string;
  children: ReactNode;
  className?: SxStyles;
}

const variantClasses = {
  neutral: [u.badge_neutral],
  primary: [u.badge_primary],
  secondary: [u.badge_secondary],
  info: [u.badge_info],
  success: [u.badge_success],
  warning: [u.badge_warning],
  error: [u.badge_error],
  ghost: [u.badge_ghost],
};

const sizeClasses = {
  xs: [u.badge_xs],
  sm: [u.badge_sm],
  md: [u.badge_md],
};

const badgeWrapStyles = stylex.create({
  wrap: {
    whiteSpace: 'normal',
    overflowWrap: 'anywhere',
    flexShrink: '1',
    minWidth: '0',
    maxWidth: '100%',
    height: 'auto',
    minHeight: 'var(--size)',
    paddingTop: '0.1875rem',
    paddingBottom: '0.1875rem',
    lineHeight: '1.35',
    textAlign: 'left',
  },
});

export function Badge({
  variant = 'neutral',
  soft = true,
  size = 'sm',
  wrap = false,
  title,
  children,
  className,
}: BadgeProps) {
  return (
    <span
      title={title}
      {...stylex.props(
        u.badge,
        variantClasses[variant],
        soft && u.badge_soft,
        sizeClasses[size],
        u.font_medium,
        !wrap && u.whitespace_nowrap,
        !wrap && u.shrink_0,
        wrap && badgeWrapStyles.wrap,
        className as StyleXStyles,
      )}
    >
      {children}
    </span>
  );
}

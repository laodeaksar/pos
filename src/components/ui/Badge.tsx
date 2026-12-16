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
  children: ReactNode;
  className?: string;
}

const variantClasses: Record<BadgeVariant, string> = {
  neutral: 'badge-neutral',
  primary: 'badge-primary',
  secondary: 'badge-secondary',
  info: 'badge-info',
  success: 'badge-success',
  warning: 'badge-warning',
  error: 'badge-error',
  ghost: 'badge-ghost',
};

const sizeClasses: Record<'xs' | 'sm' | 'md', string> = {
  xs: 'badge-xs',
  sm: 'badge-sm',
  md: 'badge-md',
};

export function Badge({
  variant = 'neutral',
  soft = true,
  size = 'sm',
  children,
  className = '',
}: BadgeProps) {
  return (
    <span
      className={`badge ${variantClasses[variant]} ${soft ? 'badge-soft' : ''} ${sizeClasses[size]} font-medium whitespace-nowrap shrink-0 ${className}`.trim()}
    >
      {children}
    </span>
  );
}

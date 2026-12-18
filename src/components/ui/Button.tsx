import * as stylex from '@stylexjs/stylex';
import type { StyleXStyles } from '@stylexjs/stylex';
import { u, type SxStyles } from '@/styles/utilities';
import type { ButtonHTMLAttributes, ReactNode } from 'react';

export type ButtonVariant =
  | 'primary'
  | 'secondary'
  | 'accent'
  | 'neutral'
  | 'ghost'
  | 'outline'
  | 'success'
  | 'warning'
  | 'error';

export type ButtonSize = 'xs' | 'sm' | 'md' | 'lg';

export interface ButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'className'> {
  className?: SxStyles;
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  fullWidth?: boolean;
  leftIcon?: ReactNode;
  rightIcon?: ReactNode;
}

const variantClasses = {
  primary: [u.btn_primary],
  secondary: [u.btn_secondary],
  accent: [u.btn_accent],
  neutral: [u.btn_neutral],
  ghost: [u.btn_ghost],
  outline: [u.btn_outline],
  success: [u.btn_success],
  warning: [u.btn_warning],
  error: [u.btn_error],
};

const sizeClasses = {
  xs: [u.btn_xs, u.min_h_8],
  sm: [u.btn_sm, u.min_h_10],
  md: [u.min_h_11],
  lg: [u.btn_lg, u.min_h_12],
};

export function Button({
  variant = 'primary',
  size = 'md',
  loading = false,
  fullWidth = false,
  leftIcon,
  rightIcon,
  disabled,
  className,
  children,
  type = 'button',
  ...rest
}: ButtonProps) {
  return (
    <button
      type={type}
      disabled={disabled || loading}
      {...stylex.props(u.btn, variantClasses[variant], (variant === 'ghost') && u.combo_btn_btn_ghost, (variant === 'outline') && u.combo_btn_btn_outline, sizeClasses[size], u.whitespace_nowrap, u.shrink_0, (fullWidth) && u.w_full, className as StyleXStyles)}
      {...rest}
    >
      {loading ? (
        <span {...stylex.props(u.loading, u.loading_spinner, u.loading_xs)} aria-hidden="true" />
      ) : (
        leftIcon
      )}
      <span>{children}</span>
      {!loading && rightIcon}
    </button>
  );
}

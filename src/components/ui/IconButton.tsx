import * as stylex from '@stylexjs/stylex';
import type { StyleXStyles } from '@stylexjs/stylex';
import { u, type SxStyles } from '@/styles/utilities';
import type { ButtonHTMLAttributes, ReactNode } from 'react';
import type { ButtonSize, ButtonVariant } from './Button';

export interface IconButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'className'> {
  className?: SxStyles;
  label: string;
  icon: ReactNode;
  variant?: ButtonVariant;
  size?: ButtonSize;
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
  xs: [u.btn_xs, u.h_8, u.w_8, u.min_h_8],
  sm: [u.btn_sm, u.h_10, u.w_10, u.min_h_10],
  md: [u.h_11, u.w_11, u.min_h_11],
  lg: [u.btn_lg, u.h_12, u.w_12, u.min_h_12],
};

export function IconButton({
  label,
  icon,
  variant = 'ghost',
  size = 'md',
  className,
  type = 'button',
  ...rest
}: IconButtonProps) {
  return (
    <button
      type={type}
      aria-label={label}
      title={label}
      {...stylex.props(u.btn, u.btn_square, variantClasses[variant], (variant === 'ghost') && u.combo_btn_btn_ghost, (variant === 'outline') && u.combo_btn_btn_outline, sizeClasses[size], u.shrink_0, className as StyleXStyles)}
      {...rest}
    >
      {icon}
    </button>
  );
}

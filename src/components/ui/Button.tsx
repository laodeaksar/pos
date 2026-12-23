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
  /** Di layar mobile (< 640 px), sembunyikan teks dan bentuk tombol jadi persegi simetris seperti IconButton. */
  iconOnlyOnMobile?: boolean;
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

const responsiveStyles = stylex.create({
  iconOnlyBase: {
    paddingLeft: {
      default: '0',
      '@media (min-width: 40rem)': 'var(--btn-p)',
    },
    paddingRight: {
      default: '0',
      '@media (min-width: 40rem)': 'var(--btn-p)',
    },
    gap: {
      default: '0',
      '@media (min-width: 40rem)': '.375rem',
    },
  },
  iconOnlyXs: {
    width: {
      default: '2rem',
      '@media (min-width: 40rem)': 'auto',
    },
    height: {
      default: '2rem',
      '@media (min-width: 40rem)': 'var(--size)',
    },
  },
  iconOnlySm: {
    width: {
      default: '2.5rem',
      '@media (min-width: 40rem)': 'auto',
    },
    height: {
      default: '2.5rem',
      '@media (min-width: 40rem)': 'var(--size)',
    },
  },
  iconOnlyMd: {
    width: {
      default: '2.75rem',
      '@media (min-width: 40rem)': 'auto',
    },
    height: {
      default: '2.75rem',
      '@media (min-width: 40rem)': 'var(--size)',
    },
  },
  iconOnlyLg: {
    width: {
      default: '3rem',
      '@media (min-width: 40rem)': 'auto',
    },
    height: {
      default: '3rem',
      '@media (min-width: 40rem)': 'var(--size)',
    },
  },
});

const iconOnlySizeClasses = {
  xs: responsiveStyles.iconOnlyXs,
  sm: responsiveStyles.iconOnlySm,
  md: responsiveStyles.iconOnlyMd,
  lg: responsiveStyles.iconOnlyLg,
};

export function Button({
  variant = 'primary',
  size = 'md',
  loading = false,
  fullWidth = false,
  leftIcon,
  rightIcon,
  iconOnlyOnMobile = false,
  disabled,
  className,
  children,
  type = 'button',
  'aria-label': ariaLabel,
  title,
  ...rest
}: ButtonProps) {
  const hasIcon = loading || Boolean(leftIcon) || Boolean(rightIcon);
  const isMobileIconOnly = Boolean(iconOnlyOnMobile && hasIcon && !fullWidth);
  const hasChildren =
    children !== null && children !== undefined && children !== false && children !== '';
  const fallbackLabel = isMobileIconOnly && typeof children === 'string' ? children : undefined;

  return (
    <button
      type={type}
      disabled={disabled || loading}
      aria-label={ariaLabel ?? fallbackLabel}
      title={title ?? fallbackLabel}
      {...stylex.props(
        u.btn,
        variantClasses[variant],
        sizeClasses[size],
        u.whitespace_nowrap,
        u.shrink_0,
        fullWidth && u.w_full,
        isMobileIconOnly && responsiveStyles.iconOnlyBase,
        isMobileIconOnly && iconOnlySizeClasses[size],
        className as StyleXStyles,
      )}
      {...rest}
    >
      {loading ? (
        <span {...stylex.props(u.loading, u.loading_spinner, u.loading_xs)} aria-hidden="true" />
      ) : (
        leftIcon
      )}
      {hasChildren &&
        (isMobileIconOnly ? (
          <span {...stylex.props(u.combo_hidden_sm_inline)}>{children}</span>
        ) : (
          children
        ))}
      {!loading && rightIcon}
    </button>
  );
}

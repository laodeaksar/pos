import type { ButtonHTMLAttributes, ReactNode } from 'react';
import type { ButtonSize, ButtonVariant } from './Button';

export interface IconButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  label: string;
  icon: ReactNode;
  variant?: ButtonVariant;
  size?: ButtonSize;
}

const variantClasses: Record<ButtonVariant, string> = {
  primary: 'btn-primary',
  secondary: 'btn-secondary',
  accent: 'btn-accent',
  neutral: 'btn-neutral',
  ghost: 'btn-ghost',
  outline: 'btn-outline',
  success: 'btn-success',
  warning: 'btn-warning',
  error: 'btn-error',
};

const sizeClasses: Record<ButtonSize, string> = {
  xs: 'btn-xs h-8 w-8 min-h-8',
  sm: 'btn-sm h-10 w-10 min-h-10',
  md: 'h-11 w-11 min-h-11',
  lg: 'btn-lg h-12 w-12 min-h-12',
};

export function IconButton({
  label,
  icon,
  variant = 'ghost',
  size = 'md',
  className = '',
  type = 'button',
  ...rest
}: IconButtonProps) {
  return (
    <button
      type={type}
      aria-label={label}
      title={label}
      className={`btn btn-square ${variantClasses[variant]} ${sizeClasses[size]} shrink-0 ${className}`.trim()}
      {...rest}
    >
      {icon}
    </button>
  );
}

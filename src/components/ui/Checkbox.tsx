import * as stylex from '@stylexjs/stylex';
import type { StyleXStyles } from '@stylexjs/stylex';
import { u, type SxStyles } from '@/styles/utilities';
import { forwardRef, type InputHTMLAttributes } from 'react';

export interface CheckboxProps
  extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'className'> {
  className?: SxStyles;
  variant?: 'primary' | 'default';
}

/**
 * Checkbox reusable. Penanda data-sx="checkbox" membatasi aturan centang
 * :checked::before di styles.css hanya ke komponen ini, agar tidak ikut
 * mengubah kenop toggle (yang juga input type="checkbox").
 */
export const Checkbox = forwardRef<HTMLInputElement, CheckboxProps>(function Checkbox(
  { className, variant = 'primary', ...rest },
  ref,
) {
  return (
    <input
      ref={ref}
      type="checkbox"
      data-sx="checkbox"
      {...stylex.props(u.checkbox, variant === 'primary' && u.checkbox_primary, className as StyleXStyles)}
      {...rest}
    />
  );
});

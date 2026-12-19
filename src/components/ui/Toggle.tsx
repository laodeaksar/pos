import * as stylex from '@stylexjs/stylex';
import type { StyleXStyles } from '@stylexjs/stylex';
import { u, type SxStyles } from '@/styles/utilities';
import { forwardRef, type InputHTMLAttributes, type ReactNode } from 'react';

export interface ToggleProps
  extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'className' | 'role'> {
  className?: SxStyles;
  variant?: 'primary' | 'default';
}

/**
 * Toggle (saklar) reusable untuk nilai aktif/nonaktif.
 * Berbeda dari Checkbox: tanpa data-sx="checkbox", sehingga aturan centang
 * checkbox di styles.css tidak mengubah bentuk kenop saat aktif.
 */
export const Toggle = forwardRef<HTMLInputElement, ToggleProps>(function Toggle(
  { className, variant = 'primary', ...rest },
  ref,
) {
  return (
    <input
      ref={ref}
      type="checkbox"
      role="switch"
      {...stylex.props(u.toggle, variant === 'primary' && u.toggle_primary, className as StyleXStyles)}
      {...rest}
    />
  );
});

export interface ToggleFieldProps {
  label: string;
  description?: ReactNode;
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  onBlur?: () => void;
  disabled?: boolean;
  name?: string;
  wrapperClassName?: SxStyles;
}

/** Baris label + keterangan + toggle, pola yang dipakai form produk dan pengaturan. */
export function ToggleField({
  label,
  description,
  checked,
  onCheckedChange,
  onBlur,
  disabled,
  name,
  wrapperClassName,
}: ToggleFieldProps) {
  return (
    <label
      {...stylex.props(
        u.flex,
        u.items_center,
        u.justify_between,
        u.gap_3,
        u.rounded_lg,
        u.border,
        u.border_base_300,
        u.bg_base_200_40,
        u.px_3_5,
        u.py_2_5,
        u.cursor_pointer,
        wrapperClassName as StyleXStyles,
      )}
    >
      <div>
        <p {...stylex.props(u.text_sm, u.font_medium, u.text_base_content)}>{label}</p>
        {description && (
          <p {...stylex.props(u.text_xs, u.text_base_content_65)}>{description}</p>
        )}
      </div>
      <Toggle
        name={name}
        checked={checked}
        disabled={disabled}
        onBlur={onBlur}
        onChange={(e) => onCheckedChange(e.target.checked)}
      />
    </label>
  );
}

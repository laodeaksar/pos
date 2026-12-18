import * as stylex from '@stylexjs/stylex';
import type { StyleXStyles } from '@stylexjs/stylex';
import { u, type SxStyles } from '@/styles/utilities';
import { useId, type SelectHTMLAttributes } from 'react';

export interface SelectOption {
  value: string;
  label: string;
  disabled?: boolean;
}

export interface SelectProps extends Omit<SelectHTMLAttributes<HTMLSelectElement>, 'size' | 'className'> {
  className?: SxStyles;
  label?: string;
  helperText?: string;
  validatorHint?: string;
  error?: string;
  requiredMark?: boolean;
  validator?: boolean;
  options: SelectOption[];
  placeholder?: string;
}

export function Select({
  label,
  helperText,
  validatorHint,
  error,
  requiredMark,
  validator = true,
  options,
  placeholder,
  id,
  className,
  ...rest
}: SelectProps) {
  const generatedId = useId();
  const selectId = id ?? generatedId;
  const hintMessage = error ?? validatorHint ?? 'Pilih salah satu opsi yang valid.';

  return (
    <div {...stylex.props(u.form_control, u.w_full)}>
      {label && (
        <label htmlFor={selectId} {...stylex.props(u.label, u.py_1)}>
          <span {...stylex.props(u.label_text, u.font_medium, u.text_base_content)}>
            {label}
            {requiredMark && <span {...stylex.props(u.text_error, u.ml_0_5)}>*</span>}
          </span>
        </label>
      )}
      <select
        id={selectId}
        aria-invalid={error ? true : undefined}
        {...stylex.props(u.select, u.w_full, u.min_h_11, u.bg_base_100, u.text_base_content, (!!error) && u.select_error, className as StyleXStyles)} data-sx={validator ? 'validator' : undefined}
        {...rest}
      >
        {placeholder && <option value="">{placeholder}</option>}
        {options.map((opt) => (
          <option key={opt.value} value={opt.value} disabled={opt.disabled}>
            {opt.label}
          </option>
        ))}
      </select>
      {error ? (
        <p {...stylex.props(u.mt_1, u.text_xs, u.text_error)} role="alert">
          {error}
        </p>
      ) : validator ? (
        <p {...stylex.props(u.hidden, u.mt_1, u.text_xs)} data-sx="validator-hint" role="alert">
          {hintMessage}
        </p>
      ) : null}
      {helperText && <p {...stylex.props(u.mt_1, u.text_xs, u.text_base_content_65)}>{helperText}</p>}
    </div>
  );
}

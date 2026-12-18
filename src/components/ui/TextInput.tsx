import * as stylex from '@stylexjs/stylex';
import type { StyleXStyles } from '@stylexjs/stylex';
import { u, type SxStyles } from '@/styles/utilities';
import { forwardRef, useId, type InputHTMLAttributes } from 'react';

export interface TextInputProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'size' | 'className'> {
  className?: SxStyles;
  label?: string;
  helperText?: string;
  validatorHint?: string;
  error?: string;
  requiredMark?: boolean;
  validator?: boolean;
}

export const TextInput = forwardRef<HTMLInputElement, TextInputProps>(function TextInput(
  {
    label,
    helperText,
    validatorHint,
    error,
    requiredMark,
    validator = true,
    id,
    className,
    ...rest
  },
  ref,
) {
  const generatedId = useId();
  const inputId = id ?? generatedId;
  const hintMessage = error ?? validatorHint ?? 'Periksa kembali isian ini.';

  return (
    <div {...stylex.props(u.form_control, u.w_full)}>
      {label && (
        <label htmlFor={inputId} {...stylex.props(u.label, u.py_1)}>
          <span {...stylex.props(u.label_text, u.font_medium, u.text_base_content)}>
            {label}
            {requiredMark && <span {...stylex.props(u.text_error, u.ml_0_5)}>*</span>}
          </span>
        </label>
      )}
      <input
        ref={ref}
        id={inputId}
        aria-invalid={error ? true : undefined}
        {...stylex.props(u.input, u.w_full, u.min_h_11, u.bg_base_100, u.text_base_content, (!!error) && u.input_error, className as StyleXStyles)} data-sx={validator ? 'validator' : undefined}
        {...rest}
      />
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
});

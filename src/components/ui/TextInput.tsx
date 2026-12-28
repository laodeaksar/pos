import * as stylex from '@stylexjs/stylex';
import type { StyleXStyles } from '@stylexjs/stylex';
import { u, type SxStyles } from '@/styles/utilities';
import { forwardRef, useId, type InputHTMLAttributes, type ReactNode } from 'react';

export interface TextInputProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'size' | 'className'> {
  className?: SxStyles;
  label?: string;
  helperText?: string;
  validatorHint?: string;
  error?: string;
  validator?: boolean;
  /** Aksi kecil di dalam input sebelah kanan, mis. tombol pindai barcode. */
  trailingAction?: ReactNode;
}

const styles = stylex.create({
  trailingWrap: {
    position: 'relative',
    width: '100%',
  },
  trailingInput: {
    paddingRight: '7.5rem',
  },
  trailingAction: {
    position: 'absolute',
    right: '0.375rem',
    top: '50%',
    transform: 'translateY(-50%)',
    display: 'flex',
    alignItems: 'center',
  },
});

export const TextInput = forwardRef<HTMLInputElement, TextInputProps>(function TextInput(
  {
    label,
    helperText,
    validatorHint,
    error,
    required,
    validator = true,
    trailingAction,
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
    <div data-field-control="" {...stylex.props(u.form_control, u.w_full)}>
      {label && (
        <label htmlFor={inputId} {...stylex.props(u.label, u.py_1)}>
          <span data-field-label="" {...stylex.props(u.label_text, u.font_medium, u.text_base_content)}>
            {label}
            {required && <span {...stylex.props(u.text_error, u.ml_0_5)}>*</span>}
          </span>
        </label>
      )}
      {trailingAction ? (
        <div {...stylex.props(styles.trailingWrap)}>
          <input
            ref={ref}
            id={inputId}
            aria-invalid={error ? true : undefined}
            required={required}
            aria-required={required ? true : undefined}
            data-field-input=""
            data-sx={validator ? 'validator' : undefined}
            {...stylex.props(u.input, u.w_full, u.min_h_11, u.bg_base_100, u.text_base_content, styles.trailingInput, className as StyleXStyles)}
            {...rest}
          />
          <div {...stylex.props(styles.trailingAction)}>{trailingAction}</div>
        </div>
      ) : (
        <input
          ref={ref}
          id={inputId}
          aria-invalid={error ? true : undefined}
          required={required}
          aria-required={required ? true : undefined}
          data-field-input=""
          data-sx={validator ? 'validator' : undefined}
          {...stylex.props(u.input, u.w_full, u.min_h_11, u.bg_base_100, u.text_base_content, className as StyleXStyles)}
          {...rest}
        />
      )}
      {error ? (
        <p data-field-error="" {...stylex.props(u.mt_1, u.text_xs, u.text_error)} role="alert">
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

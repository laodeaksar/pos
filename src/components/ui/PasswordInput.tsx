import * as stylex from '@stylexjs/stylex';
import type { StyleXStyles } from '@stylexjs/stylex';
import { colors } from '../../styles/tokens.stylex';
import { u, type SxStyles } from '@/styles/utilities';
import { forwardRef, useId, useState, type InputHTMLAttributes } from 'react';
import { Eye, EyeOff, KeyRound } from 'lucide-react';

const styles = stylex.create({
  eyeBtn: {
    color: {
      default: `color-mix(in oklab, ${colors.baseContent} 65%, transparent)`,
      ':hover': colors.baseContent,
    },
  },
});

export interface PasswordInputProps
  extends Omit<InputHTMLAttributes<HTMLInputElement>, 'size' | 'type' | 'className'> {
  className?: SxStyles;
  label?: string;
  helperText?: string;
  validatorHint?: string;
  error?: string;
  requiredMark?: boolean;
  validator?: boolean;
  monospace?: boolean;
}

export const PasswordInput = forwardRef<HTMLInputElement, PasswordInputProps>(
  function PasswordInput(
    {
      label,
      helperText,
      validatorHint,
      error,
      requiredMark,
      validator = true,
      monospace = false,
      id,
      className,
      disabled,
      ...rest
    },
    ref,
  ) {
    const generatedId = useId();
    const inputId = id ?? generatedId;
    const [visible, setVisible] = useState(false);

    const hintMessage = error ?? validatorHint ?? 'Periksa kembali kata sandi atau PIN Anda.';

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
        <label
          htmlFor={inputId}
          {...stylex.props(u.input, u.flex, u.items_center, u.gap_2, u.w_full, u.min_h_11, u.bg_base_100, u.text_base_content, (!!error) && u.input_error, className as StyleXStyles)} data-sx={validator ? 'validator' : undefined}
        >
          <KeyRound {...stylex.props(u.w_4, u.h_4, u.text_base_content_55, u.shrink_0)} aria-hidden="true" />
          <input
            ref={ref}
            id={inputId}
            type={visible ? 'text' : 'password'}
            disabled={disabled}
            aria-invalid={error ? true : undefined}
            {...stylex.props(u.grow, u.min_w_0, (monospace) && u.font_money, (monospace) && u.tabular_nums, (monospace) && u.tracking_wider)} data-sx="input-inner"
            {...rest}
          />
          <button
            type="button"
            disabled={disabled}
            onClick={() => setVisible((prev) => !prev)}
            aria-label={visible ? 'Sembunyikan' : 'Tampilkan'}
            title={visible ? 'Sembunyikan' : 'Tampilkan'}
            {...stylex.props(u.btn, u.btn_ghost, u.btn_xs, u.btn_circle, u.shrink_0, styles.eyeBtn)}
          >
            {visible ? (
              <EyeOff {...stylex.props(u.w_4, u.h_4)} aria-hidden="true" />
            ) : (
              <Eye {...stylex.props(u.w_4, u.h_4)} aria-hidden="true" />
            )}
          </button>
        </label>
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
  },
);

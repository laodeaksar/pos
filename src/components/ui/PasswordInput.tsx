import * as stylex from '@stylexjs/stylex';
import type { StyleXStyles } from '@stylexjs/stylex';
import { colors } from '../../styles/tokens.stylex';
import { u, type SxStyles } from '@/styles/utilities';
import { forwardRef, useId, useState, type InputHTMLAttributes } from 'react';
import { Eye, EyeOff, KeyRound } from 'lucide-react';
import { IconButton } from './IconButton';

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
  validator?: boolean;
  monospace?: boolean;
  /** PIN angka: bukan type=password agar browser tidak menawarkan rekomendasi/simpan sandi; digit ditutup lewat CSS. */
  pin?: boolean;
}

export const PasswordInput = forwardRef<HTMLInputElement, PasswordInputProps>(
  function PasswordInput(
    {
      label,
      helperText,
      validatorHint,
      error,
      required,
      validator = true,
      monospace = false,
      pin = false,
      id,
      className,
      disabled,
      name,
      autoComplete,
      autoCorrect,
      autoCapitalize,
      spellCheck,
      ...rest
    },
    ref,
  ) {
    const generatedId = useId();
    const inputId = id ?? generatedId;
    const [visible, setVisible] = useState(false);

    const hintMessage = error ?? validatorHint ?? 'Periksa kembali kata sandi atau PIN Anda.';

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
        <label
          htmlFor={inputId}
          data-field-input=""
          data-sx={validator ? 'validator' : undefined}
          {...stylex.props(u.input, u.flex, u.items_center, u.gap_2, u.w_full, u.min_h_11, u.bg_base_100, u.text_base_content, className as StyleXStyles)}
        >
          <KeyRound {...stylex.props(u.w_4, u.h_4, u.text_base_content_55, u.shrink_0)} aria-hidden="true" />
          <input
            ref={ref}
            id={inputId}
            type={pin || visible ? 'text' : 'password'}
            name={pin ? 'pin' : name}
            autoComplete={pin ? 'off' : autoComplete}
            autoCorrect={pin ? 'off' : autoCorrect}
            autoCapitalize={pin ? 'off' : autoCapitalize}
            spellCheck={pin ? false : spellCheck}
            disabled={disabled}
            aria-invalid={error ? true : undefined}
            required={required}
            aria-required={required ? true : undefined}
            {...stylex.props(u.grow, u.min_w_0, (monospace) && u.font_money, (monospace) && u.tabular_nums, (monospace) && u.tracking_wider)} data-sx={pin && !visible ? 'input-inner pin-masked' : 'input-inner'}
            {...rest}
          />
          <IconButton
            shape="circle"
            variant="ghost"
            size="xs"
            disabled={disabled}
            onClick={() => setVisible((prev) => !prev)}
            label={visible ? 'Sembunyikan' : 'Tampilkan'}
            className={styles.eyeBtn}
            icon={
              visible ? (
                <EyeOff {...stylex.props(u.w_4, u.h_4)} aria-hidden="true" />
              ) : (
                <Eye {...stylex.props(u.w_4, u.h_4)} aria-hidden="true" />
              )
            }
          />
        </label>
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
  },
);

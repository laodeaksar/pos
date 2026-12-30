import * as stylex from '@stylexjs/stylex';
import type { StyleXStyles } from '@stylexjs/stylex';
import {
  passwordInputStyles as styles,
  passwordStrengthStyles as strengthStyles,
} from '@/styles/controls/input';
import { u, type SxStyles } from '@/styles/utilities';
import {
  forwardRef,
  useId,
  useRef,
  useState,
  type FocusEvent,
  type InputHTMLAttributes,
  type KeyboardEvent,
} from 'react';
import { CheckCircle2, Circle, Eye, EyeOff, KeyRound } from 'lucide-react';
import {
  evaluatePasswordStrength,
  type PasswordStrengthLevel,
} from '@/lib/password-strength';
import { IconButton } from './IconButton';

const SEGMENT_INDICES = [0, 1, 2, 3] as const;

const strengthSegmentStyleMap: Record<Exclude<PasswordStrengthLevel, 'empty'>, StyleXStyles> = {
  weak: strengthStyles.segmentWeak,
  fair: strengthStyles.segmentFair,
  good: strengthStyles.segmentGood,
  strong: strengthStyles.segmentStrong,
};

const strengthLabelStyleMap: Record<PasswordStrengthLevel, StyleXStyles> = {
  empty: strengthStyles.labelEmpty,
  weak: strengthStyles.labelWeak,
  fair: strengthStyles.labelFair,
  good: strengthStyles.labelGood,
  strong: strengthStyles.labelStrong,
};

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
  /** Tampilkan meter kekuatan kata sandi 4 segmen & popover syarat melayang di atas input saat fokus. */
  strengthMeter?: boolean;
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
      strengthMeter = false,
      id,
      className,
      disabled,
      name,
      value,
      autoComplete,
      autoCorrect,
      autoCapitalize,
      spellCheck,
      onFocus,
      onBlur,
      onKeyDown,
      'aria-describedby': ariaDescribedBy,
      ...rest
    },
    ref,
  ) {
    const generatedId = useId();
    const inputId = id ?? generatedId;
    const popoverId = `${inputId}-requirements`;
    const controlRef = useRef<HTMLDivElement | null>(null);
    const [visible, setVisible] = useState(false);
    const [requirementsOpen, setRequirementsOpen] = useState(false);

    const hintMessage = error ?? validatorHint ?? 'Periksa kembali kata sandi atau PIN Anda.';
    const passwordText = typeof value === 'string' ? value : '';
    const strength = strengthMeter ? evaluatePasswordStrength(passwordText) : null;
    const showPopover = strengthMeter && !disabled && requirementsOpen;

    const activeSegmentTone =
      strength && strength.level !== 'empty' ? strengthSegmentStyleMap[strength.level] : null;
    const labelTone = strength ? strengthLabelStyleMap[strength.level] : null;

    const handleContainerBlur = (event: FocusEvent<HTMLDivElement>) => {
      if (!strengthMeter) return;
      const nextFocused = event.relatedTarget as Node | null;
      if (nextFocused && controlRef.current?.contains(nextFocused)) {
        return;
      }
      setRequirementsOpen(false);
    };

    const handleInputFocus = (event: FocusEvent<HTMLInputElement>) => {
      if (strengthMeter && !disabled) {
        setRequirementsOpen(true);
      }
      onFocus?.(event);
    };

    const handleInputKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
      if (strengthMeter && requirementsOpen && event.key === 'Escape') {
        setRequirementsOpen(false);
      }
      onKeyDown?.(event);
    };

    const describedBy =
      [ariaDescribedBy, showPopover ? popoverId : undefined].filter(Boolean).join(' ') || undefined;

    return (
      <div
        ref={controlRef}
        data-field-control=""
        onBlur={handleContainerBlur}
        {...stylex.props(u.form_control, u.w_full)}
      >
        <div {...stylex.props(strengthStyles.anchorWrap)}>
          {showPopover && strength && (
            <div
              id={popoverId}
              role="region"
              aria-label="Syarat kata sandi"
              data-floating-panel="up"
              data-password-requirements-popover="true"
              onMouseDown={(event) => {
                // Cegah blur input saat pengguna menyentuh/mengklik popover syarat
                event.preventDefault();
              }}
              {...stylex.props(strengthStyles.popover)}
            >
              <div {...stylex.props(strengthStyles.popoverHeader)}>
                <span {...stylex.props(strengthStyles.popoverTitle)}>Syarat Kata Sandi</span>
                <span {...stylex.props(strengthStyles.strengthLabel, labelTone)}>
                  {strength.label}
                </span>
              </div>

              <div
                {...stylex.props(strengthStyles.meterTrackPopover)}
                aria-hidden="true"
              >
                {SEGMENT_INDICES.map((idx) => (
                  <span
                    key={idx}
                    {...stylex.props(
                      strengthStyles.meterSegment,
                      idx < strength.score && activeSegmentTone,
                    )}
                  />
                ))}
              </div>

              <ul {...stylex.props(strengthStyles.rulesList)}>
                {strength.rules.map((rule) => (
                  <li
                    key={rule.id}
                    data-password-rule={rule.id}
                    data-met={rule.met ? 'true' : 'false'}
                    {...stylex.props(strengthStyles.ruleItem, rule.met && strengthStyles.ruleItemMet)}
                  >
                    {rule.met ? (
                      <CheckCircle2
                        {...stylex.props(u.size_3_5, strengthStyles.ruleIconMet)}
                        aria-hidden="true"
                      />
                    ) : (
                      <Circle
                        {...stylex.props(u.size_3_5, strengthStyles.ruleIconUnmet)}
                        aria-hidden="true"
                      />
                    )}
                    <span>
                      {rule.label}
                      {rule.required && (
                        <span {...stylex.props(strengthStyles.ruleRequiredTag)}>(wajib)</span>
                      )}
                    </span>
                  </li>
                ))}
              </ul>

              <span {...stylex.props(strengthStyles.popoverArrow)} aria-hidden="true" />
            </div>
          )}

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
            {...stylex.props(
              u.input,
              u.flex_center_y,
              u.gap_2,
              u.w_full,
              u.min_h_11,
              u.bg_base_100,
              u.text_base_content,
              className as StyleXStyles,
            )}
          >
            <KeyRound {...stylex.props(u.size_4, u.text_base_content_55, u.shrink_0)} aria-hidden="true" />
            <input
              ref={ref}
              id={inputId}
              type={pin || visible ? 'text' : 'password'}
              name={pin ? 'pin' : name}
              value={value}
              autoComplete={pin ? 'off' : autoComplete}
              autoCorrect={pin ? 'off' : autoCorrect}
              autoCapitalize={pin ? 'off' : autoCapitalize}
              spellCheck={pin ? false : spellCheck}
              disabled={disabled}
              aria-invalid={error ? true : undefined}
              aria-describedby={describedBy}
              required={required}
              aria-required={required ? true : undefined}
              onFocus={handleInputFocus}
              onBlur={onBlur}
              onKeyDown={handleInputKeyDown}
              {...stylex.props(
                u.grow,
                u.min_w_0,
                monospace && u.font_money,
                monospace && u.tabular_nums,
                monospace && u.tracking_wider,
              )}
              data-sx={pin && !visible ? 'input-inner pin-masked' : 'input-inner'}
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
                  <EyeOff {...stylex.props(u.size_4)} aria-hidden="true" />
                ) : (
                  <Eye {...stylex.props(u.size_4)} aria-hidden="true" />
                )
              }
            />
          </label>
        </div>

        {strengthMeter && strength && passwordText.length > 0 && (
          <div
            data-password-meter="true"
            data-strength-level={strength.level}
            role="status"
            aria-live="polite"
            aria-label={`Kekuatan kata sandi: ${strength.label}`}
            {...stylex.props(strengthStyles.meterWrap)}
          >
            <div {...stylex.props(strengthStyles.meterTrack)} aria-hidden="true">
              {SEGMENT_INDICES.map((idx) => (
                <span
                  key={idx}
                  {...stylex.props(
                    strengthStyles.meterSegment,
                    idx < strength.score && activeSegmentTone,
                  )}
                />
              ))}
            </div>
            <span {...stylex.props(strengthStyles.strengthLabel, labelTone)}>
              {strength.label}
            </span>
          </div>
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
  },
);

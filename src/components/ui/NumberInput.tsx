import * as stylex from '@stylexjs/stylex';
import type { StyleXStyles } from '@stylexjs/stylex';
import { u, type SxStyles } from '@/styles/utilities';
import {
  forwardRef,
  useId,
  useRef,
  useState,
  type ChangeEvent,
  type InputHTMLAttributes,
  type ReactNode,
} from 'react';

/** Format ribuan Indonesia: 10000 -> "10.000", -1500000 -> "-1.500.000". */
export function formatThousands(value: number | ''): string {
  if (value === '') return '';
  return new Intl.NumberFormat('id-ID').format(value);
}

export interface NumberInputProps
  extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'value' | 'onChange' | 'size' | 'className'> {
  className?: SxStyles;
  label?: string;
  helperText?: string;
  validatorHint?: string;
  error?: string;
  validator?: boolean;
  prefixText?: string;
  suffixText?: string;
  /** Aksi kecil di kanan input menggantikan suffixText, mis. popover pilih satuan. */
  suffixAction?: ReactNode;
  allowNegative?: boolean;
  /** Izinkan desimal koma (0,5) maksimal 3 angka di belakang koma, mis. jumlah kg/liter. */
  allowDecimal?: boolean;
  value: number | '';
  onValueChange: (value: number | '') => void;
}

export const NumberInput = forwardRef<HTMLInputElement, NumberInputProps>(function NumberInput(
  {
    label,
    helperText,
    validatorHint,
    error,
    required,
    validator = true,
    prefixText,
    suffixText,
    suffixAction,
    allowNegative = false,
    allowDecimal = false,
    value,
    onValueChange,
    id,
    className,
    onBlur,
    ...rest
  },
  ref,
) {
  const generatedId = useId();
  const inputId = id ?? generatedId;
  const innerRef = useRef<HTMLInputElement | null>(null);
  const [decimalDraft, setDecimalDraft] = useState<string | null>(null);

  const handleChange = (e: ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value;
    if (allowDecimal) {
      const draft = raw.replace(/[^\d.,-]/g, '');
      setDecimalDraft(draft);
      const trimmedDraft = draft.trim();
      if (trimmedDraft === '' || trimmedDraft === '-') {
        onValueChange('');
        return;
      }
      // Titik = pemisah ribuan, koma = pemisah desimal (format Indonesia).
      const parsed = Number(trimmedDraft.replace(/\./g, '').replace(',', '.'));
      if (Number.isFinite(parsed)) {
        onValueChange(Math.round(parsed * 1000) / 1000);
      }
      return;
    }
    // Jaga posisi kursor berdasarkan jumlah digit di kiri kursor, karena
    // titik ribuan yang muncul/hilang menggeser teks.
    const caret = e.target.selectionStart ?? raw.length;
    const digitsBeforeCaret = raw.slice(0, caret).replace(/[^\d-]/g, '').length;
    requestAnimationFrame(() => {
      const el = innerRef.current;
      if (!el || document.activeElement !== el) return;
      let seen = 0;
      let pos = el.value.length;
      for (let i = 0; i < el.value.length; i++) {
        if (seen >= digitsBeforeCaret) { pos = i; break; }
        if (/[\d-]/.test(el.value[i]!)) seen++;
        if (seen >= digitsBeforeCaret) { pos = i + 1; break; }
      }
      el.setSelectionRange(pos, pos);
    });
    const trimmed = raw.trim();
    if (trimmed === '') {
      onValueChange('');
      return;
    }
    if (allowNegative && trimmed === '-') {
      onValueChange('');
      return;
    }
    const cleaned = allowNegative
      ? trimmed.replace(/(?!^-)[^\d]/g, '')
      : trimmed.replace(/[^\d]/g, '');
    if (cleaned === '' || cleaned === '-') {
      onValueChange('');
      return;
    }
    const parsed = Number.parseInt(cleaned, 10);
    if (Number.isSafeInteger(parsed)) {
      onValueChange(parsed);
    }
  };

  const hintMessage = error ?? validatorHint ?? 'Masukkan angka bulat yang valid.';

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
        {...stylex.props(u.input, u.flex_center_y, u.gap_2, u.w_full, u.min_h_11, u.bg_base_100, u.text_base_content, className as StyleXStyles)}
      >
        {prefixText && (
          <span {...stylex.props(u.text_sm, u.font_medium, u.text_base_content_65, u.select_none, u.shrink_0)}>
            {prefixText}
          </span>
        )}
        <input
          ref={(el) => {
            innerRef.current = el;
            if (typeof ref === 'function') ref(el);
            else if (ref) (ref as { current: HTMLInputElement | null }).current = el;
          }}
          id={inputId}
          type="text"
          inputMode={allowDecimal ? 'decimal' : allowNegative ? 'text' : 'numeric'}
          pattern={allowDecimal ? '-?[0-9.,]+' : allowNegative ? '-?[0-9.]+' : '[0-9.]+'}
          aria-invalid={error ? true : undefined}
          required={required}
          aria-required={required ? true : undefined}
          value={
            allowDecimal
              ? (decimalDraft ??
                (value === ''
                  ? ''
                  : new Intl.NumberFormat('id-ID', { maximumFractionDigits: 3 }).format(value)))
              : formatThousands(value)
          }
          onChange={handleChange}
          onBlur={(event) => {
            setDecimalDraft(null);
            onBlur?.(event);
          }}
          {...stylex.props(u.grow, u.min_w_0, u.font_money, u.tabular_nums)} data-sx="input-inner"
          {...rest}
        />
        {suffixAction ? (
          <span {...stylex.props(u.shrink_0)}>{suffixAction}</span>
        ) : suffixText ? (
          <span {...stylex.props(u.text_sm, u.font_medium, u.text_base_content_65, u.select_none, u.shrink_0)}>
            {suffixText}
          </span>
        ) : null}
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
});

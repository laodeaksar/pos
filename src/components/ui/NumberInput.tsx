import { forwardRef, useId, type InputHTMLAttributes } from 'react';

export interface NumberInputProps
  extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'value' | 'onChange' | 'size'> {
  label?: string;
  helperText?: string;
  validatorHint?: string;
  error?: string;
  requiredMark?: boolean;
  validator?: boolean;
  prefixText?: string;
  suffixText?: string;
  allowNegative?: boolean;
  value: number | '';
  onValueChange: (value: number | '') => void;
}

export const NumberInput = forwardRef<HTMLInputElement, NumberInputProps>(function NumberInput(
  {
    label,
    helperText,
    validatorHint,
    error,
    requiredMark,
    validator = true,
    prefixText,
    suffixText,
    allowNegative = false,
    value,
    onValueChange,
    id,
    className = '',
    ...rest
  },
  ref,
) {
  const generatedId = useId();
  const inputId = id ?? generatedId;

  const handleChange = (raw: string) => {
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
    <div className="form-control w-full">
      {label && (
        <label htmlFor={inputId} className="label py-1">
          <span className="label-text font-medium text-base-content">
            {label}
            {requiredMark && <span className="text-error ml-0.5">*</span>}
          </span>
        </label>
      )}
      <label
        htmlFor={inputId}
        className={`input ${validator ? 'validator' : ''} flex items-center gap-2 w-full min-h-11 bg-base-100 text-base-content ${
          error ? 'input-error' : ''
        } ${className}`.trim()}
      >
        {prefixText && (
          <span className="text-sm font-medium text-base-content/65 select-none shrink-0">
            {prefixText}
          </span>
        )}
        <input
          ref={ref}
          id={inputId}
          type="text"
          inputMode={allowNegative ? 'text' : 'numeric'}
          pattern={allowNegative ? '-?[0-9]+' : '[0-9]+'}
          aria-invalid={error ? true : undefined}
          value={value === '' ? '' : String(value)}
          onChange={(e) => handleChange(e.target.value)}
          className="grow min-w-0 font-money tabular-nums"
          {...rest}
        />
        {suffixText && (
          <span className="text-sm font-medium text-base-content/65 select-none shrink-0">
            {suffixText}
          </span>
        )}
      </label>
      {error ? (
        <p className="mt-1 text-xs text-error" role="alert">
          {error}
        </p>
      ) : validator ? (
        <p className="validator-hint hidden mt-1 text-xs" role="alert">
          {hintMessage}
        </p>
      ) : null}
      {helperText && <p className="mt-1 text-xs text-base-content/65">{helperText}</p>}
    </div>
  );
});

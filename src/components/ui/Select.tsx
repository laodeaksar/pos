import { useId, type SelectHTMLAttributes } from 'react';

export interface SelectOption {
  value: string;
  label: string;
  disabled?: boolean;
}

export interface SelectProps extends Omit<SelectHTMLAttributes<HTMLSelectElement>, 'size'> {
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
  className = '',
  ...rest
}: SelectProps) {
  const generatedId = useId();
  const selectId = id ?? generatedId;
  const hintMessage = error ?? validatorHint ?? 'Pilih salah satu opsi yang valid.';

  return (
    <div className="form-control w-full">
      {label && (
        <label htmlFor={selectId} className="label py-1">
          <span className="label-text font-medium text-base-content">
            {label}
            {requiredMark && <span className="text-error ml-0.5">*</span>}
          </span>
        </label>
      )}
      <select
        id={selectId}
        aria-invalid={error ? true : undefined}
        className={`select ${validator ? 'validator' : ''} w-full min-h-11 bg-base-100 text-base-content ${
          error ? 'select-error' : ''
        } ${className}`.trim()}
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
}

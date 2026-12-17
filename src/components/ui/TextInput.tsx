import { forwardRef, useId, type InputHTMLAttributes } from 'react';

export interface TextInputProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'size'> {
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
    className = '',
    ...rest
  },
  ref,
) {
  const generatedId = useId();
  const inputId = id ?? generatedId;
  const hintMessage = error ?? validatorHint ?? 'Periksa kembali isian ini.';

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
      <input
        ref={ref}
        id={inputId}
        aria-invalid={error ? true : undefined}
        className={`input ${validator ? 'validator' : ''} w-full min-h-11 bg-base-100 text-base-content ${
          error ? 'input-error' : ''
        } ${className}`.trim()}
        {...rest}
      />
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

import { forwardRef, useId, type InputHTMLAttributes } from 'react';

export interface TextInputProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'size'> {
  label?: string;
  helperText?: string;
  error?: string;
  requiredMark?: boolean;
}

export const TextInput = forwardRef<HTMLInputElement, TextInputProps>(function TextInput(
  { label, helperText, error, requiredMark, id, className = '', ...rest },
  ref,
) {
  const generatedId = useId();
  const inputId = id ?? generatedId;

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
        aria-invalid={Boolean(error)}
        className={`input input-bordered w-full min-h-11 bg-base-100 text-base-content ${
          error ? 'input-error' : ''
        } ${className}`.trim()}
        {...rest}
      />
      {error ? (
        <p className="mt-1 text-xs text-error" role="alert">
          {error}
        </p>
      ) : helperText ? (
        <p className="mt-1 text-xs text-base-content/65">{helperText}</p>
      ) : null}
    </div>
  );
});

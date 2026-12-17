import { forwardRef, useId, useState, type InputHTMLAttributes } from 'react';
import { Eye, EyeOff, KeyRound } from 'lucide-react';

export interface PasswordInputProps
  extends Omit<InputHTMLAttributes<HTMLInputElement>, 'size' | 'type'> {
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
      className = '',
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
          <KeyRound className="w-4 h-4 text-base-content/55 shrink-0" aria-hidden="true" />
          <input
            ref={ref}
            id={inputId}
            type={visible ? 'text' : 'password'}
            disabled={disabled}
            aria-invalid={error ? true : undefined}
            className={`grow min-w-0 ${monospace ? 'font-money tabular-nums tracking-wider' : ''}`.trim()}
            {...rest}
          />
          <button
            type="button"
            disabled={disabled}
            onClick={() => setVisible((prev) => !prev)}
            aria-label={visible ? 'Sembunyikan' : 'Tampilkan'}
            title={visible ? 'Sembunyikan' : 'Tampilkan'}
            className="btn btn-ghost btn-xs btn-circle shrink-0 text-base-content/65 hover:text-base-content"
          >
            {visible ? (
              <EyeOff className="w-4 h-4" aria-hidden="true" />
            ) : (
              <Eye className="w-4 h-4" aria-hidden="true" />
            )}
          </button>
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
  },
);

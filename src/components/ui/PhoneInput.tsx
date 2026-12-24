import {
  forwardRef,
  useCallback,
  useLayoutEffect,
  useRef,
  type ChangeEvent,
  type KeyboardEvent,
} from 'react';
import {
  PHONE_PLACEHOLDER,
  computeFormattedCursorPosition,
  countNormalizedDigitsBeforeCursor,
  formatPhoneNumberId,
} from '@/lib/phone';
import { TextInput, type TextInputProps } from './TextInput';

export interface PhoneInputProps
  extends Omit<TextInputProps, 'type' | 'value' | 'onChange'> {
  value: string;
  onValueChange: (formattedValue: string) => void;
  onChange?: (e: ChangeEvent<HTMLInputElement>) => void;
}

export const PhoneInput = forwardRef<HTMLInputElement, PhoneInputProps>(function PhoneInput(
  {
    value,
    onValueChange,
    onChange,
    onKeyDown,
    placeholder = PHONE_PLACEHOLDER,
    autoComplete = 'tel',
    inputMode = 'tel',
    maxLength = 17,
    ...rest
  },
  forwardedRef,
) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const pendingCursorRef = useRef<number | null>(null);

  const setRefs = useCallback(
    (node: HTMLInputElement | null) => {
      inputRef.current = node;
      if (typeof forwardedRef === 'function') {
        forwardedRef(node);
      } else if (forwardedRef) {
        forwardedRef.current = node;
      }
    },
    [forwardedRef],
  );

  const formattedValue = formatPhoneNumberId(value);

  useLayoutEffect(() => {
    const nextCursor = pendingCursorRef.current;
    if (nextCursor === null) return;
    pendingCursorRef.current = null;
    const el = inputRef.current;
    if (!el || document.activeElement !== el) return;
    try {
      el.setSelectionRange(nextCursor, nextCursor);
    } catch {
      // Abaikan bila browser menolak setSelectionRange pada input non-fokus
    }
  }, [formattedValue]);

  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    onKeyDown?.(e);
    if (e.defaultPrevented) return;

    if (e.key === 'Backspace') {
      const el = e.currentTarget;
      const start = el.selectionStart;
      const end = el.selectionEnd;
      if (start !== null && end !== null && start === end && start > 1) {
        if (el.value[start - 1] === '-') {
          e.preventDefault();
          const withoutPrevDigit = el.value.slice(0, start - 2) + el.value.slice(start);
          const nextFormatted = formatPhoneNumberId(withoutPrevDigit);
          const digitsBefore = countNormalizedDigitsBeforeCursor(withoutPrevDigit, start - 2);
          pendingCursorRef.current = computeFormattedCursorPosition(nextFormatted, digitsBefore);
          onValueChange(nextFormatted);
        }
      }
    }
  };

  const handleChange = (e: ChangeEvent<HTMLInputElement>) => {
    const rawValue = e.target.value;
    const selectionStart = e.target.selectionStart ?? rawValue.length;
    const digitsBefore = countNormalizedDigitsBeforeCursor(rawValue, selectionStart);
    const nextFormatted = formatPhoneNumberId(rawValue);
    pendingCursorRef.current = computeFormattedCursorPosition(nextFormatted, digitsBefore);
    onValueChange(nextFormatted);
    onChange?.(e);
  };

  return (
    <TextInput
      ref={setRefs}
      type="tel"
      inputMode={inputMode}
      autoComplete={autoComplete}
      maxLength={maxLength}
      placeholder={placeholder}
      value={formattedValue}
      onKeyDown={handleKeyDown}
      onChange={handleChange}
      {...rest}
    />
  );
});

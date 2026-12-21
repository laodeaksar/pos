import * as stylex from '@stylexjs/stylex';
import type { StyleXStyles } from '@stylexjs/stylex';
import { u, type SxStyles } from '@/styles/utilities';
import {
  forwardRef,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from 'react';
import { Search, X } from 'lucide-react';
import { IconButton } from './IconButton';

const styles = stylex.create({
  wrapper: {
    display: 'block',
    position: 'relative',
    width: '100%',
  },
  form: {
    margin: 0,
    width: '100%',
  },
});

export interface SearchInputProps {
  value: string;
  onChange: (value: string) => void;
  onSubmitEnter?: (value: string) => void;
  placeholder?: string;
  ariaLabel?: string;
  className?: SxStyles;
  autoFocus?: boolean;
  /** Daftar saran pencarian bawaan HTML (`<datalist>`), mis. nama produk/SKU/nomor struk. */
  suggestions?: string[];
}

export const SearchInput = forwardRef<HTMLInputElement, SearchInputProps>(function SearchInput(
  {
    value,
    onChange,
    onSubmitEnter,
    placeholder = 'Cari nama produk, SKU, atau pindai barcode...',
    ariaLabel = 'Pencarian produk',
    className,
    autoFocus = false,
    suggestions,
  },
  ref,
) {
  // Pengamanan defensif agar nilai masuk non-string tidak pernah memicu crash.
  const safeValue = typeof value === 'string' ? value : '';

  // Teks yang sedang diketik disimpan lokal dulu. Nilai dari induk berasal
  // dari URL (?q=) dan diperbarui lewat navigasi router yang asinkron;
  // mengikat input langsung ke URL membuat ketikan cepat/Backspace berlomba
  // dengan navigasi (teks memantul atau kehilangan karakter).
  const [localValue, setLocalValue] = useState(safeValue);
  const lastSentRef = useRef(safeValue);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const internalInputRef = useRef<HTMLInputElement | null>(null);
  const inputId = useId();
  const listId = useId();

  const setInputRef = (node: HTMLInputElement | null) => {
    internalInputRef.current = node;
    if (typeof ref === 'function') {
      ref(node);
    } else if (ref) {
      ref.current = node;
    }
  };

  // Sinkronkan dari induk hanya bila perubahan berasal dari luar ketikan lokal
  // (mis. tombol "Tampilkan Semua Produk" atau navigasi URL langsung).
  useEffect(() => {
    if (safeValue !== lastSentRef.current) {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      lastSentRef.current = safeValue;
      setLocalValue(safeValue);
    }
  }, [safeValue]);

  useEffect(
    () => () => {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    },
    [],
  );

  const sendChange = (next: string, immediate = false) => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    const run = () => {
      timerRef.current = null;
      lastSentRef.current = next;
      onChange(next);
    };
    if (immediate) run();
    else timerRef.current = setTimeout(run, 200);
  };

  const datalistOptions = useMemo(() => {
    if (!Array.isArray(suggestions) || suggestions.length === 0) return [];
    const seen = new Set<string>();
    const result: string[] = [];
    for (const item of suggestions) {
      if (typeof item !== 'string') continue;
      const text = item.trim();
      if (!text) continue;
      const key = text.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      result.push(text);
      if (result.length >= 100) break;
    }
    return result;
  }, [suggestions]);

  const handleSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    sendChange(localValue, true);
    onSubmitEnter?.(localValue);
  };

  const handleClear = () => {
    setLocalValue('');
    sendChange('', true);
    internalInputRef.current?.focus();
  };

  return (
    <search {...stylex.props(styles.wrapper)}>
      <form
        role="search"
        aria-label={ariaLabel}
        onSubmit={handleSubmit}
        {...stylex.props(styles.form)}
      >
        <label htmlFor={inputId} {...stylex.props(u.sr_only)}>
          {ariaLabel}
        </label>
        <div
          onClick={(e) => {
            if (e.target instanceof Element && e.target.closest('button')) return;
            internalInputRef.current?.focus();
          }}
          {...stylex.props(
            u.input,
            u.flex,
            u.items_center,
            u.gap_2,
            u.w_full,
            u.min_h_11,
            u.bg_base_100,
            u.text_base_content,
            className as StyleXStyles,
          )}
        >
          <Search
            {...stylex.props(u.w_4, u.h_4, u.text_base_content_55, u.shrink_0)}
            aria-hidden="true"
          />
          <input
            ref={setInputRef}
            id={inputId}
            type="search"
            name="search"
            list={datalistOptions.length > 0 ? listId : undefined}
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="off"
            spellCheck={false}
            enterKeyHint="search"
            value={localValue}
            autoFocus={autoFocus}
            placeholder={placeholder}
            onChange={(e) => {
              const next = e.target.value;
              setLocalValue(next);
              sendChange(next);
            }}
            {...stylex.props(u.grow, u.min_w_0)}
            data-sx="input-inner"
          />
          {localValue && (
            <IconButton
              type="button"
              shape="circle"
              variant="ghost"
              size="xs"
              label="Hapus pencarian"
              onMouseDown={(e) => e.preventDefault()}
              onClick={handleClear}
              icon={<X {...stylex.props(u.w_3_5, u.h_3_5)} aria-hidden="true" />}
            />
          )}
        </div>
        {datalistOptions.length > 0 && (
          <datalist id={listId}>
            {datalistOptions.map((text) => (
              <option key={text} value={text} />
            ))}
          </datalist>
        )}
      </form>
    </search>
  );
});

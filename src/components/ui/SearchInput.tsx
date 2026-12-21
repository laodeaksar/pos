import * as stylex from '@stylexjs/stylex';
import type { StyleXStyles } from '@stylexjs/stylex';
import { u, type SxStyles } from '@/styles/utilities';
import { colors } from '../../styles/tokens.stylex';
import {
  forwardRef,
  startTransition,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from 'react';
import { Search, X } from 'lucide-react';
import { IconButton } from './IconButton';

const MAX_SUGGESTIONS = 8;
const DEBOUNCE_IDLE_MS = 350;
const DEBOUNCE_COMPOSING_MS = 450;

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
  clearHidden: {
    visibility: 'hidden',
    opacity: 0,
    pointerEvents: 'none',
  },
  suggestionMenu: {
    position: 'absolute',
    top: 'calc(100% + 0.375rem)',
    left: 0,
    right: 0,
    zIndex: 70,
    margin: 0,
    padding: '0.25rem',
    listStyleType: 'none',
    maxHeight: '16rem',
    overflowY: 'auto',
    overscrollBehavior: 'contain',
    backgroundColor: colors.base100,
    color: colors.baseContent,
    borderWidth: '1px',
    borderStyle: 'solid',
    borderColor: colors.base300,
    borderRadius: '0.75rem',
    boxShadow: '0 10px 25px rgb(0 0 0 / 0.15)',
  },
  suggestionItem: {
    display: 'block',
    width: '100%',
    minHeight: '2.375rem',
    paddingTop: '0.45rem',
    paddingBottom: '0.45rem',
    paddingLeft: '0.625rem',
    paddingRight: '0.625rem',
    borderRadius: '0.5rem',
    fontSize: '0.875rem',
    lineHeight: '1.25rem',
    textAlign: 'left',
    whiteSpace: 'nowrap',
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    cursor: 'pointer',
    backgroundColor: 'transparent',
    borderWidth: 0,
    color: 'inherit',
  },
  suggestionHighlighted: {
    backgroundColor: colors.base200,
  },
  clearVisible: {
    visibility: 'visible',
    opacity: 1,
    pointerEvents: 'auto',
  },
});

function normalizeSearchForSync(raw: string): string {
  return raw.trim().length > 0 ? raw : '';
}

export interface SearchInputProps {
  value: string;
  onChange: (value: string) => void;
  onSubmitEnter?: (value: string) => void;
  placeholder?: string;
  ariaLabel?: string;
  className?: SxStyles;
  autoFocus?: boolean;
  /** Daftar saran pencarian buatan sendiri, mis. nama produk/SKU/nomor struk. */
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

  // Input pencarian dikelola secara tak-terkontrol (defaultValue + ref) selama
  // pengguna mengetik/menghapus agar React tidak pernah menimpa `input.value`
  // di tengah komposisi IME keyboard virtual Android (Gboard/Samsung Keyboard),
  // yang pada Chrome Android dapat memicu crash proses renderer.
  const [hasValue, setHasValue] = useState(() => safeValue.length > 0);
  const [currentText, setCurrentText] = useState(safeValue);
  const [listOpen, setListOpen] = useState(false);
  const [highlighted, setHighlighted] = useState(-1);
  const currentValueRef = useRef(safeValue);
  const lastSentNormalizedRef = useRef(normalizeSearchForSync(safeValue));
  const isComposingRef = useRef(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const internalInputRef = useRef<HTMLInputElement | null>(null);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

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

  // Sinkronkan dari induk hanya bila nilai URL berubah dari luar (mis. tombol
  // "Tampilkan Semua Produk" atau navigasi langsung) dan IME tidak sedang aktif.
  useEffect(() => {
    const normalizedIncoming = normalizeSearchForSync(safeValue);
    if (normalizedIncoming === lastSentNormalizedRef.current) return;
    if (isComposingRef.current) return;

    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    lastSentNormalizedRef.current = normalizedIncoming;
    currentValueRef.current = safeValue;
    const node = internalInputRef.current;
    if (node && node.value !== safeValue) {
      node.value = safeValue;
    }
    setHasValue(safeValue.length > 0);
    setCurrentText(safeValue);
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

  const emitChange = (next: string, immediate = false) => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }

    const commit = () => {
      timerRef.current = null;
      const normalized = normalizeSearchForSync(next);
      if (normalized === lastSentNormalizedRef.current) return;
      lastSentNormalizedRef.current = normalized;
      startTransition(() => {
        onChangeRef.current(normalized);
      });
    };

    if (immediate) {
      commit();
    } else {
      const delay = isComposingRef.current ? DEBOUNCE_COMPOSING_MS : DEBOUNCE_IDLE_MS;
      timerRef.current = setTimeout(commit, delay);
    }
  };

  const visibleSuggestions = useMemo(() => {
    if (!Array.isArray(suggestions) || suggestions.length === 0) return [];
    const query = currentText.trim().toLowerCase();
    if (!query) return [];
    const seen = new Set<string>();
    const result: string[] = [];
    for (const item of suggestions) {
      if (typeof item !== 'string') continue;
      const text = item.trim();
      if (!text) continue;
      const key = text.toLowerCase();
      if (seen.has(key) || key === query || !key.includes(query)) continue;
      seen.add(key);
      result.push(text);
      if (result.length >= MAX_SUGGESTIONS) break;
    }
    return result;
  }, [suggestions, currentText]);

  const selectSuggestion = (text: string) => {
    currentValueRef.current = text;
    const node = internalInputRef.current;
    if (node) node.value = text;
    setCurrentText(text);
    setHasValue(true);
    setListOpen(false);
    setHighlighted(-1);
    emitChange(text, true);
    node?.focus();
  };

  const handleSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const latest = internalInputRef.current?.value ?? currentValueRef.current;
    currentValueRef.current = latest;
    isComposingRef.current = false;
    emitChange(latest, true);
    onSubmitEnter?.(latest);
  };

  const handleClear = () => {
    isComposingRef.current = false;
    currentValueRef.current = '';
    const node = internalInputRef.current;
    if (node) {
      node.value = '';
    }
    setHasValue(false);
    setCurrentText('');
    setListOpen(false);
    setHighlighted(-1);
    emitChange('', true);
    node?.focus();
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
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="off"
            spellCheck={false}
            enterKeyHint="search"
            defaultValue={safeValue}
            autoFocus={autoFocus}
            placeholder={placeholder}
            role="combobox"
            aria-expanded={listOpen && visibleSuggestions.length > 0}
            aria-controls={listId}
            aria-autocomplete="list"
            aria-activedescendant={
              highlighted >= 0 ? `${listId}-option-${highlighted}` : undefined
            }
            onFocus={() => setListOpen(true)}
            onBlur={() => {
              setListOpen(false);
              setHighlighted(-1);
            }}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                if (visibleSuggestions.length === 0) return;
                e.preventDefault();
                setListOpen(true);
                setHighlighted((prev) => {
                  const delta = e.key === 'ArrowDown' ? 1 : -1;
                  const next = prev + delta;
                  if (next < 0) return visibleSuggestions.length - 1;
                  if (next >= visibleSuggestions.length) return 0;
                  return next;
                });
              } else if (e.key === 'Enter' && listOpen && highlighted >= 0) {
                const picked = visibleSuggestions[highlighted];
                if (picked) {
                  e.preventDefault();
                  selectSuggestion(picked);
                }
              } else if (e.key === 'Escape' && listOpen) {
                e.preventDefault();
                setListOpen(false);
                setHighlighted(-1);
              }
            }}
            onCompositionStart={() => {
              isComposingRef.current = true;
              if (timerRef.current) {
                clearTimeout(timerRef.current);
                timerRef.current = null;
              }
            }}
            onCompositionEnd={(e) => {
              isComposingRef.current = false;
              const next = e.currentTarget.value;
              currentValueRef.current = next;
              const nextHasValue = next.length > 0;
              setHasValue((prev) => (prev === nextHasValue ? prev : nextHasValue));
              setCurrentText(next);
              setListOpen(true);
              setHighlighted(-1);
              emitChange(next);
            }}
            onChange={(e) => {
              const next = e.currentTarget.value;
              currentValueRef.current = next;
              const nextHasValue = next.length > 0;
              setHasValue((prev) => (prev === nextHasValue ? prev : nextHasValue));
              setCurrentText(next);
              setListOpen(true);
              setHighlighted(-1);
              emitChange(next);
            }}
            {...stylex.props(u.grow, u.min_w_0)}
            data-sx="input-inner"
          />
          <IconButton
            type="button"
            shape="circle"
            variant="ghost"
            size="xs"
            label="Hapus pencarian"
            disabled={!hasValue}
            tabIndex={hasValue ? 0 : -1}
            aria-hidden={!hasValue}
            onMouseDown={(e) => e.preventDefault()}
            onClick={handleClear}
            className={hasValue ? styles.clearVisible : styles.clearHidden}
            icon={<X {...stylex.props(u.w_3_5, u.h_3_5)} aria-hidden="true" />}
          />
        </div>
        {listOpen && visibleSuggestions.length > 0 && (
          <ul id={listId} role="listbox" {...stylex.props(styles.suggestionMenu)}>
            {visibleSuggestions.map((text, index) => (
              <li
                key={text}
                id={`${listId}-option-${index}`}
                role="option"
                aria-selected={index === highlighted}
                title={text}
                onMouseDown={(e) => {
                  e.preventDefault();
                  selectSuggestion(text);
                }}
                onMouseEnter={() => setHighlighted(index)}
                {...stylex.props(
                  styles.suggestionItem,
                  index === highlighted && styles.suggestionHighlighted,
                )}
              >
                {text}
              </li>
            ))}
          </ul>
        )}
      </form>
    </search>
  );
});

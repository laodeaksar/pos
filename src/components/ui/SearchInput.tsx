import * as stylex from '@stylexjs/stylex';
import type { StyleXStyles } from '@stylexjs/stylex';
import { u, type SxStyles } from '@/styles/utilities';
import { colors } from '../../styles/tokens.stylex';
import {
  forwardRef,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from 'react';
import { Search, X } from 'lucide-react';
import { Button } from './Button';
import { IconButton } from './IconButton';

const styles = stylex.create({
  wrapper: {
    position: 'relative',
    width: '100%',
  },
  list: {
    position: 'absolute',
    top: 'calc(100% + 0.25rem)',
    left: 0,
    right: 0,
    zIndex: 50,
    maxHeight: '16rem',
    overflowY: 'auto',
    margin: 0,
    padding: '0.25rem',
    listStyle: 'none',
    borderWidth: 1,
    borderStyle: 'solid',
    borderTopColor: colors.base300,
    borderRightColor: colors.base300,
    borderBottomColor: colors.base300,
    borderLeftColor: colors.base300,
    borderRadius: '0.75rem',
    backgroundColor: colors.base100,
    boxShadow: '0 10px 25px rgb(0 0 0 / 0.12)',
  },
  item: {
    display: 'block',
    width: '100%',
    paddingTop: '0.5rem',
    paddingBottom: '0.5rem',
    paddingLeft: '0.75rem',
    paddingRight: '0.75rem',
    borderWidth: 0,
    borderRadius: '0.5rem',
    backgroundColor: 'transparent',
    color: colors.baseContent,
    fontSize: '0.875rem',
    textAlign: 'left',
    whiteSpace: 'nowrap',
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    cursor: 'pointer',
  },
  itemActive: {
    backgroundColor: colors.base200,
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
  /** Daftar saran pencarian (search list), mis. nama produk/SKU/nomor struk. */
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
  // Teks yang sedang diketik disimpan lokal dulu. Nilai dari induk berasal
  // dari URL (?q=) dan diperbarui lewat navigasi router yang asinkron;
  // mengikat input langsung ke URL membuat ketikan cepat/Backspace berlomba
  // dengan navigasi (teks memantul, fokus hilang, halaman terasa crash).
  const [localValue, setLocalValue] = useState(value);
  const [listOpen, setListOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const lastSentRef = useRef(value);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const listId = useId();

  // Sinkronkan dari induk hanya bila perubahan bukan berasal dari ketikan kita
  // (mis. reset filter dari tombol lain).
  useEffect(() => {
    if (value !== lastSentRef.current) {
      lastSentRef.current = value;
      setLocalValue(value);
    }
  }, [value]);

  useEffect(
    () => () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    },
    [],
  );

  const sendChange = (next: string, immediate = false) => {
    if (timerRef.current) clearTimeout(timerRef.current);
    const run = () => {
      lastSentRef.current = next;
      onChange(next);
    };
    if (immediate) run();
    else timerRef.current = setTimeout(run, 200);
  };

  const filteredSuggestions = useMemo(() => {
    if (!suggestions || suggestions.length === 0) return [];
    const q = localValue.trim().toLowerCase();
    const seen = new Set<string>();
    const result: string[] = [];
    for (const item of suggestions) {
      const text = item.trim();
      if (!text || seen.has(text.toLowerCase())) continue;
      if (q && !text.toLowerCase().includes(q)) continue;
      if (text.toLowerCase() === q) continue;
      seen.add(text.toLowerCase());
      result.push(text);
      if (result.length >= 8) break;
    }
    return result;
  }, [suggestions, localValue]);

  const showList = listOpen && filteredSuggestions.length > 0;

  const pickSuggestion = (text: string) => {
    setLocalValue(text);
    setListOpen(false);
    setActiveIndex(-1);
    sendChange(text, true);
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown' && filteredSuggestions.length > 0) {
      e.preventDefault();
      setListOpen(true);
      setActiveIndex((i) => (i + 1) % filteredSuggestions.length);
      return;
    }
    if (e.key === 'ArrowUp' && filteredSuggestions.length > 0) {
      e.preventDefault();
      setListOpen(true);
      setActiveIndex((i) => (i <= 0 ? filteredSuggestions.length - 1 : i - 1));
      return;
    }
    if (e.key === 'Escape') {
      setListOpen(false);
      setActiveIndex(-1);
      return;
    }
    if (e.key === 'Enter') {
      if (showList && activeIndex >= 0 && filteredSuggestions[activeIndex]) {
        e.preventDefault();
        pickSuggestion(filteredSuggestions[activeIndex]);
        return;
      }
      if (onSubmitEnter) {
        e.preventDefault();
        sendChange(localValue, true);
        onSubmitEnter(localValue);
      }
    }
  };

  return (
    <div {...stylex.props(styles.wrapper)}>
      <label
        {...stylex.props(u.input, u.flex, u.items_center, u.gap_2, u.w_full, u.min_h_11, u.bg_base_100, u.text_base_content, className as StyleXStyles)}
      >
        <Search {...stylex.props(u.w_4, u.h_4, u.text_base_content_55, u.shrink_0)} aria-hidden="true" />
        <input
          ref={ref}
          type="search"
          name="search"
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="off"
          spellCheck={false}
          enterKeyHint="search"
          value={localValue}
          autoFocus={autoFocus}
          aria-label={ariaLabel}
          aria-expanded={showList}
          aria-controls={showList ? listId : undefined}
          aria-activedescendant={
            showList && activeIndex >= 0 ? `${listId}-${activeIndex}` : undefined
          }
          role="combobox"
          aria-autocomplete="list"
          placeholder={placeholder}
          onChange={(e) => {
            setLocalValue(e.target.value);
            setListOpen(true);
            setActiveIndex(-1);
            sendChange(e.target.value);
          }}
          onFocus={() => setListOpen(true)}
          onBlur={() => {
            // Tunda agar klik saran sempat terdaftar.
            setTimeout(() => setListOpen(false), 120);
          }}
          onKeyDown={handleKeyDown}
          {...stylex.props(u.grow, u.min_w_0)} data-sx="input-inner"
        />
        {localValue && (
          <IconButton
            shape="circle"
            variant="ghost"
            size="xs"
            label="Hapus pencarian"
            onClick={() => {
              setLocalValue('');
              setActiveIndex(-1);
              sendChange('', true);
            }}
            icon={<X {...stylex.props(u.w_3_5, u.h_3_5)} aria-hidden="true" />}
          />
        )}
      </label>
      {showList && (
        <ul id={listId} role="listbox" aria-label="Saran pencarian" {...stylex.props(styles.list)}>
          {filteredSuggestions.map((text, index) => (
            <li key={text} id={`${listId}-${index}`} role="option" aria-selected={index === activeIndex}>
              <Button
                variant="ghost"
                size="sm"
                fullWidth
                title={text}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => pickSuggestion(text)}
                onMouseEnter={() => setActiveIndex(index)}
                className={[styles.item, index === activeIndex && styles.itemActive] as SxStyles}
              >
                {text}
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
});

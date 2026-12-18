import * as stylex from '@stylexjs/stylex';
import type { StyleXStyles } from '@stylexjs/stylex';
import { u, type SxStyles } from '@/styles/utilities';
import { forwardRef, type KeyboardEvent } from 'react';
import { Search, X } from 'lucide-react';

export interface SearchInputProps {
  value: string;
  onChange: (value: string) => void;
  onSubmitEnter?: (value: string) => void;
  placeholder?: string;
  ariaLabel?: string;
  className?: SxStyles;
  autoFocus?: boolean;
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
  },
  ref,
) {
  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' && onSubmitEnter) {
      e.preventDefault();
      onSubmitEnter(value);
    }
  };

  return (
    <label
      {...stylex.props(u.input, u.flex, u.items_center, u.gap_2, u.w_full, u.min_h_11, u.bg_base_100, u.text_base_content, className as StyleXStyles)}
    >
      <Search {...stylex.props(u.w_4, u.h_4, u.text_base_content_55, u.shrink_0)} aria-hidden="true" />
      <input
        ref={ref}
        type="search"
        value={value}
        autoFocus={autoFocus}
        aria-label={ariaLabel}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={handleKeyDown}
        {...stylex.props(u.grow, u.min_w_0)} data-sx="input-inner"
      />
      {value && (
        <button
          type="button"
          onClick={() => onChange('')}
          aria-label="Hapus pencarian"
          {...stylex.props(u.btn, u.btn_ghost, u.btn_xs, u.btn_circle, u.shrink_0, u.combo_btn_btn_ghost)}
        >
          <X {...stylex.props(u.w_3_5, u.h_3_5)} aria-hidden="true" />
        </button>
      )}
    </label>
  );
});

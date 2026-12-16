import { forwardRef, type KeyboardEvent } from 'react';
import { Search, X } from 'lucide-react';

export interface SearchInputProps {
  value: string;
  onChange: (value: string) => void;
  onSubmitEnter?: (value: string) => void;
  placeholder?: string;
  ariaLabel?: string;
  className?: string;
  autoFocus?: boolean;
}

export const SearchInput = forwardRef<HTMLInputElement, SearchInputProps>(function SearchInput(
  {
    value,
    onChange,
    onSubmitEnter,
    placeholder = 'Cari nama produk, SKU, atau pindai barcode...',
    ariaLabel = 'Pencarian produk',
    className = '',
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
      className={`input input-bordered flex items-center gap-2 w-full min-h-11 bg-base-100 text-base-content ${className}`.trim()}
    >
      <Search className="w-4 h-4 text-base-content/55 shrink-0" aria-hidden="true" />
      <input
        ref={ref}
        type="search"
        value={value}
        autoFocus={autoFocus}
        aria-label={ariaLabel}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={handleKeyDown}
        className="w-full min-w-0 bg-transparent outline-none"
      />
      {value && (
        <button
          type="button"
          onClick={() => onChange('')}
          aria-label="Hapus pencarian"
          className="btn btn-ghost btn-xs btn-circle shrink-0"
        >
          <X className="w-3.5 h-3.5" aria-hidden="true" />
        </button>
      )}
    </label>
  );
});

import * as stylex from '@stylexjs/stylex';
import { SearchInput, Tabs } from '@/components/ui';
import { u } from '@/styles/utilities';

export type ProductStockFilter = 'all' | 'low' | 'out';

export interface ProductFilterBarProps {
  search: string;
  onSearchChange: (value: string) => void;
  searchSuggestions: string[];
  stockFilter: ProductStockFilter;
  onStockFilterChange: (value: ProductStockFilter) => void;
  lowCount: number;
  outCount: number;
  selectedCategory: string;
  onSelectedCategoryChange: (value: string) => void;
  categoryTabItems: Array<{ value: string; label: string; count: number }>;
}

export function ProductFilterBar({
  search,
  onSearchChange,
  searchSuggestions,
  stockFilter,
  onStockFilterChange,
  lowCount,
  outCount,
  selectedCategory,
  onSelectedCategoryChange,
  categoryTabItems,
}: ProductFilterBarProps) {
  return (
    <div data-sx="space-y-3">
      <div
        {...stylex.props(
          u.flex,
          u.flex_col,
          u.gap_3,
          u.lg_flex_row,
          u.lg_items_center,
          u.lg_justify_between,
          u.combo_flex_col_lg_flex_row,
        )}
      >
        <div {...stylex.props(u.w_full, u.lg_max_w_md)}>
          <SearchInput
            value={search}
            onChange={onSearchChange}
            placeholder="Cari produk atau SKU"
            suggestions={searchSuggestions}
          />
        </div>

        <Tabs
          ariaLabel="Filter status stok"
          size="sm"
          value={stockFilter}
          onChange={onStockFilterChange}
          items={[
            { value: 'all', label: 'Semua Stok' },
            { value: 'low', label: 'Menipis', count: lowCount },
            { value: 'out', label: 'Habis', count: outCount },
          ]}
        />
      </div>

      <Tabs
        ariaLabel="Filter kategori produk"
        size="sm"
        value={selectedCategory}
        onChange={onSelectedCategoryChange}
        items={categoryTabItems}
      />
    </div>
  );
}

import * as stylex from '@stylexjs/stylex';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { formatNumberId } from '@/lib/format';
import { u } from '@/styles/utilities';
import { Button } from './Button';

export const DEFAULT_MOBILE_LIST_STEP = 20;

export interface LoadMoreState {
  shownCount: number;
  remainingCount: number;
  nextBatchCount: number;
  hasMore: boolean;
}

/** Menghitung jumlah item yang tampil dan ukuran batch berikutnya secara murni. */
export function computeLoadMoreState(
  totalCount: number,
  visibleLimit: number,
  step: number = DEFAULT_MOBILE_LIST_STEP,
): LoadMoreState {
  const safeTotal = Number.isFinite(totalCount) ? Math.max(0, Math.floor(totalCount)) : 0;
  const safeStep = Number.isFinite(step) && step > 0 ? Math.floor(step) : DEFAULT_MOBILE_LIST_STEP;
  const safeLimit = Number.isFinite(visibleLimit) && visibleLimit > 0 ? Math.floor(visibleLimit) : safeStep;
  const shownCount = Math.min(safeTotal, safeLimit);
  const remainingCount = Math.max(0, safeTotal - shownCount);
  const nextBatchCount = Math.min(safeStep, remainingCount);
  return {
    shownCount,
    remainingCount,
    nextBatchCount,
    hasMore: remainingCount > 0,
  };
}

/**
 * Memotong daftar kartu HP secara bertahap agar rendering awal tetap ringan
 * saat data sudah ratusan baris, serta otomatis reset saat filter berubah.
 */
export function useProgressiveSlice<T>(
  items: readonly T[],
  step: number = DEFAULT_MOBILE_LIST_STEP,
  resetKey?: string | number,
) {
  const safeStep = Number.isFinite(step) && step > 0 ? Math.floor(step) : DEFAULT_MOBILE_LIST_STEP;
  const [visibleLimit, setVisibleLimit] = useState(safeStep);

  useEffect(() => {
    setVisibleLimit(safeStep);
  }, [resetKey, safeStep]);

  const state = useMemo(
    () => computeLoadMoreState(items.length, visibleLimit, safeStep),
    [items.length, visibleLimit, safeStep],
  );

  const visibleItems = useMemo(
    () => (state.hasMore ? items.slice(0, state.shownCount) : items),
    [items, state.hasMore, state.shownCount],
  );

  const loadMore = useCallback(() => {
    setVisibleLimit((prev) => prev + safeStep);
  }, [safeStep]);

  return {
    visibleItems,
    totalCount: items.length,
    shownCount: state.shownCount,
    remainingCount: state.remainingCount,
    nextBatchCount: state.nextBatchCount,
    hasMore: state.hasMore,
    loadMore,
  };
}

export interface LoadMoreFooterProps {
  shownCount: number;
  totalCount: number;
  nextBatchCount: number;
  onLoadMore: () => void;
  /** Label ringkas jenis item, mis. "produk", "transaksi", "member". */
  itemLabel?: string;
}

/** Kaki daftar kartu HP dengan indikator jumlah tampil dan tombol Muat Lebih. */
export function LoadMoreFooter({
  shownCount,
  totalCount,
  nextBatchCount,
  onLoadMore,
  itemLabel = 'data',
}: LoadMoreFooterProps) {
  if (totalCount <= shownCount || nextBatchCount <= 0) return null;

  return (
    <div
      {...stylex.props(
        u.flex_col_box,
        u.items_center,
        u.gap_2,
        u.pt_2,
        u.pb_1,
      )}
    >
      <p {...stylex.props(u.text_xs, u.text_base_content_60, u.font_money, u.tabular_nums)}>
        Menampilkan {formatNumberId(shownCount)} dari {formatNumberId(totalCount)} {itemLabel}
      </p>
      <Button type="button" size="sm" variant="outline" fullWidth onClick={onLoadMore}>
        Muat {formatNumberId(nextBatchCount)} {itemLabel} lagi
      </Button>
    </div>
  );
}

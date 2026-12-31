import { describe, expect, it } from 'vitest';
import {
  DEFAULT_MOBILE_LIST_STEP,
  computeLoadMoreState,
} from '@/components/ui/LoadMoreFooter';

describe('LoadMoreFooter (pemuatan bertahap daftar kartu HP)', () => {
  it('menghitung jumlah tampil dan sisa batch secara akurat', () => {
    expect(computeLoadMoreState(0, 20, 20)).toEqual({
      shownCount: 0,
      remainingCount: 0,
      nextBatchCount: 0,
      hasMore: false,
    });

    expect(computeLoadMoreState(12, 20, 20)).toEqual({
      shownCount: 12,
      remainingCount: 0,
      nextBatchCount: 0,
      hasMore: false,
    });

    expect(computeLoadMoreState(45, 20, 20)).toEqual({
      shownCount: 20,
      remainingCount: 25,
      nextBatchCount: 20,
      hasMore: true,
    });

    expect(computeLoadMoreState(45, 40, 20)).toEqual({
      shownCount: 40,
      remainingCount: 5,
      nextBatchCount: 5,
      hasMore: true,
    });
  });

  it('menjaga input negatif atau tidak valid tetap aman dengan langkah bawaan 20', () => {
    expect(DEFAULT_MOBILE_LIST_STEP).toBe(20);
    expect(computeLoadMoreState(-5, 0, -10)).toEqual({
      shownCount: 0,
      remainingCount: 0,
      nextBatchCount: 0,
      hasMore: false,
    });
  });
});

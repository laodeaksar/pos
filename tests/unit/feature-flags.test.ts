import { describe, expect, it } from 'vitest';
import {
  FEATURE_REGISTRY,
  isFeatureEnabled,
  normalizeFeatureFlags,
} from '@/lib/feature-flags';
import { validatePengaturanSearch } from '@/lib/route-search';

describe('saklar fitur masa depan', () => {
  it('semua fitur terdaftar mati secara bawaan', () => {
    for (const feature of FEATURE_REGISTRY) {
      expect(isFeatureEnabled(undefined, feature.key)).toBe(false);
      expect(isFeatureEnabled({ feature_flags: {} }, feature.key)).toBe(false);
    }
  });

  it('fitur planned tidak pernah menyala walau flag-nya true', () => {
    const planned = FEATURE_REGISTRY.filter((f) => f.status === 'planned');
    expect(planned.length).toBeGreaterThan(0);
    for (const feature of planned) {
      expect(isFeatureEnabled({ feature_flags: { [feature.key]: true } }, feature.key)).toBe(
        false,
      );
      expect(normalizeFeatureFlags({ [feature.key]: true })).toEqual({});
    }
  });

  it('normalize membuang kunci tak dikenal dan nilai bukan true', () => {
    expect(normalizeFeatureFlags(null)).toEqual({});
    expect(normalizeFeatureFlags('bukan objek')).toEqual({});
    expect(normalizeFeatureFlags({ tidak_dikenal: true, camera_barcode: 'ya' })).toEqual({});
  });

  it('tab Fitur valid pada validateSearch Pengaturan', () => {
    expect(validatePengaturanSearch({ tab: 'features' })).toEqual({ tab: 'features' });
  });
});

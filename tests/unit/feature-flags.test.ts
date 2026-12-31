import { describe, expect, it } from 'vitest';
import {
  FEATURE_REGISTRY,
  isFeatureEnabled,
  normalizeFeatureFlags,
} from '@/lib/feature-flags';
import { validateLaporanSearch, validatePengaturanSearch } from '@/lib/route-search';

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

  it('seluruh fitur Gelombang A berstatus stable dan bisa menyala hanya bila flag true', () => {
    const waveA = ['camera_barcode', 'price_labels', 'wholesale_price', 'bundle_promo'];
    for (const key of waveA) {
      const def = FEATURE_REGISTRY.find((f) => f.key === key);
      expect(def?.status).toBe('stable');
      expect(isFeatureEnabled({ feature_flags: {} }, key)).toBe(false);
      expect(isFeatureEnabled({ feature_flags: { [key]: true } }, key)).toBe(true);
      expect(normalizeFeatureFlags({ [key]: true })).toEqual({ [key]: true });
    }
    expect(FEATURE_REGISTRY.find((f) => f.key === 'receipt_80mm')).toBeUndefined();
    expect(normalizeFeatureFlags({ receipt_80mm: true })).toEqual({});
  });

  it('loyalitas Gelombang B berstatus stable dan mati secara bawaan', () => {
    expect(FEATURE_REGISTRY.find((f) => f.key === 'loyalty')?.status).toBe('stable');
    expect(isFeatureEnabled({ feature_flags: {} }, 'loyalty')).toBe(false);
    expect(isFeatureEnabled({ feature_flags: { loyalty: true } }, 'loyalty')).toBe(true);
    expect(normalizeFeatureFlags({ loyalty: true })).toEqual({ loyalty: true });
  });

  it('utang pelanggan Gelombang B berstatus stable dan mati secara bawaan', () => {
    expect(FEATURE_REGISTRY.find((f) => f.key === 'customer_credit')?.status).toBe('stable');
    expect(isFeatureEnabled({ feature_flags: {} }, 'customer_credit')).toBe(false);
    expect(isFeatureEnabled({ feature_flags: { customer_credit: true } }, 'customer_credit')).toBe(true);
    expect(normalizeFeatureFlags({ customer_credit: true })).toEqual({ customer_credit: true });
  });

  it('pembelian supplier Gelombang B berstatus stable dan mati secara bawaan', () => {
    expect(FEATURE_REGISTRY.find((f) => f.key === 'supplier_purchases')?.status).toBe('stable');
    expect(isFeatureEnabled({ feature_flags: {} }, 'supplier_purchases')).toBe(false);
    expect(isFeatureEnabled({ feature_flags: { supplier_purchases: true } }, 'supplier_purchases')).toBe(true);
    expect(normalizeFeatureFlags({ supplier_purchases: true })).toEqual({
      supplier_purchases: true,
    });
    expect(validatePengaturanSearch({ tab: 'supplier' })).toEqual({ tab: 'supplier' });
  });

  it('shift kasir Gelombang B berstatus stable dan mati secara bawaan', () => {
    expect(FEATURE_REGISTRY.find((f) => f.key === 'cashier_shift')?.status).toBe('stable');
    expect(isFeatureEnabled({ feature_flags: {} }, 'cashier_shift')).toBe(false);
    expect(isFeatureEnabled({ feature_flags: { cashier_shift: true } }, 'cashier_shift')).toBe(true);
    expect(normalizeFeatureFlags({ cashier_shift: true })).toEqual({ cashier_shift: true });
  });

  it('laporan lanjutan Gelombang B berstatus stable dan mati secara bawaan', () => {
    expect(FEATURE_REGISTRY.find((f) => f.key === 'advanced_reports')?.status).toBe('stable');
    expect(isFeatureEnabled({ feature_flags: {} }, 'advanced_reports')).toBe(false);
    expect(isFeatureEnabled({ feature_flags: { advanced_reports: true } }, 'advanced_reports')).toBe(true);
    expect(normalizeFeatureFlags({ advanced_reports: true })).toEqual({ advanced_reports: true });
  });

  it('akuntansi lengkap Gelombang C berstatus stable dan mati secara bawaan', () => {
    expect(FEATURE_REGISTRY.find((f) => f.key === 'full_accounting')?.status).toBe('stable');
    expect(isFeatureEnabled({ feature_flags: {} }, 'full_accounting')).toBe(false);
    expect(isFeatureEnabled({ feature_flags: { full_accounting: true } }, 'full_accounting')).toBe(true);
    expect(normalizeFeatureFlags({ full_accounting: true })).toEqual({ full_accounting: true });
    expect(validateLaporanSearch({ tab: 'akuntansi' })).toEqual({ tab: 'akuntansi' });
    for (const key of ['qris_connected', 'multi_branch', 'online_store']) {
      expect(FEATURE_REGISTRY.find((f) => f.key === key)?.status).toBe('planned');
    }
  });

  it('tab Fitur valid pada validateSearch Pengaturan', () => {
    expect(validatePengaturanSearch({ tab: 'features' })).toEqual({ tab: 'features' });
  });

  it('lima fitur operasional inti retail berstatus stable dan tetap mati secara bawaan', () => {
    const coreOpsFlags = [
      'product_csv_import_export',
      'stock_opname',
      'cash_drawer_movements',
      'split_payment',
      'flexible_reports_expenses',
    ] as const;
    for (const key of coreOpsFlags) {
      expect(FEATURE_REGISTRY.find((f) => f.key === key)?.status).toBe('stable');
      expect(isFeatureEnabled({ feature_flags: {} }, key)).toBe(false);
      expect(isFeatureEnabled({ feature_flags: { [key]: true } }, key)).toBe(true);
      expect(normalizeFeatureFlags({ [key]: true })).toEqual({ [key]: true });
    }
  });
});

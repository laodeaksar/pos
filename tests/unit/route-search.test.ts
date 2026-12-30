import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  legacyLaporanRedirect,
  legacyPengaturanRedirect,
  normalizeDateParam,
  sanitizeInternalRedirect,
  validateAkuntansiSearch,
  validateUtangSearch,
  validateKasirSearch,
  validateLaporanSearch,
  validateLoginSearch,
  validatePengaturanSearch,
  validateProdukSearch,
  validateRiwayatSearch,
  validateSupplierSearch,
} from '@/lib/route-search';

describe('Validasi URL Search Params (validateSearch)', () => {
  it('membersihkan parameter default & kosong pada /kasir, membuang q lama dari URL, dan menutup kebocoran parentSearch', () => {
    expect(validateKasirSearch({})).toEqual({});
    expect(validateKasirSearch({ q: '   ', category: 'all' })).toEqual({});
    // Teks pencarian tidak lagi di URL (state lokal halaman); q lama dibuang.
    expect(validateKasirSearch({ q: 8991, category: null })).toEqual({});
    expect(validateKasirSearch({ q: 'beras 5kg', category: 'cat-sembako' })).toEqual({
      category: 'cat-sembako',
    });

    // Mensimulasikan peleburan TanStack Router `{ ...parentSearch, ...strictSearch }`:
    // nilai mentah invalid (boolean/null/array/spasi/redirect eksternal) harus tertimpa `undefined`.
    for (const raw of [
      { q: true },
      { q: false },
      { q: null },
      { q: ['abc'] },
      { q: '   ', category: 'all' },
    ] as Record<string, unknown>[]) {
      const merged = { ...raw, ...validateKasirSearch(raw) } as Record<string, unknown>;
      expect(merged.q).toBeUndefined();
      expect(merged.category).toBeUndefined();
    }

    const rawLogin = { tab: 'online', redirect: 'https://evil.com' } as Record<string, unknown>;
    const mergedLogin = { ...rawLogin, ...validateLoginSearch(rawLogin) };
    expect(mergedLogin.tab).toBeUndefined();
    expect(mergedLogin.redirect).toBeUndefined();
  });

  it('memvalidasi filter stok & kategori pada /produk dan fallback aman untuk nilai invalid', () => {
    expect(validateProdukSearch({ q: '', category: 'all', stock: 'all' })).toEqual({});
    expect(validateProdukSearch({ stock: 'invalid-stock' })).toEqual({});
    expect(validateProdukSearch({ q: 'gula', category: 'cat-1', stock: 'low' })).toEqual({
      category: 'cat-1',
      stock: 'low',
    });
    expect(validateProdukSearch({ stock: 'out' })).toEqual({ stock: 'out' });
  });

  it('memvalidasi /riwayat termasuk tanggal kalender nyata, metode bayar, status, dan membersihkan date saat scope=all', () => {
    expect(
      validateRiwayatSearch({
        scope: 'day',
        date: '2026-02-31', // tanggal mustahil -> ditolak
        payment: 'all',
        status: 'invalid',
        q: '   ',
      }),
    ).toEqual({});

    expect(
      validateRiwayatSearch({
        date: '2026-12-19',
        payment: 'qris_manual',
        status: 'refunded',
        q: 'POS-001',
      }),
    ).toEqual({
      date: '2026-12-19',
      payment: 'qris_manual',
      status: 'refunded',
    });

    // Ketika scope = 'all', date otomatis dihapus agar URL tetap bersih
    expect(
      validateRiwayatSearch({
        scope: 'all',
        date: '2026-12-19',
        payment: 'cash',
      }),
    ).toEqual({
      scope: 'all',
      payment: 'cash',
    });
  });

  it('memvalidasi /laporan dan /pengaturan dengan penghapusan nilai bawaan & penolakan nilai rusak', () => {
    expect(normalizeDateParam('2026-12-20')).toBe('2026-12-20');
    expect(normalizeDateParam('2026-02-29')).toBeUndefined(); // 2026 bukan tahun kabisat
    expect(normalizeDateParam('20-12-2026')).toBeUndefined();

    expect(validateLaporanSearch({ date: '2026-12-18' })).toEqual({ date: '2026-12-18' });
    expect(validateLaporanSearch({ date: 'not-a-date' })).toEqual({});
    expect(validateLaporanSearch({ tab: 'utang' })).toEqual({ tab: 'utang' });
    expect(validateLaporanSearch({ tab: 'penjualan' })).toEqual({});

    // Validasi sub-tab (`section`) pada Laporan Lanjutan & Akuntansi
    expect(validateLaporanSearch({ tab: 'lanjutan', section: 'jam' })).toEqual({
      tab: 'lanjutan',
      section: 'jam',
    });
    expect(validateLaporanSearch({ tab: 'lanjutan', section: 'kasir' })).toEqual({
      tab: 'lanjutan',
      section: 'kasir',
    });
    expect(validateLaporanSearch({ tab: 'lanjutan', section: 'stok' })).toEqual({
      tab: 'lanjutan',
      section: 'stok',
    });
    expect(validateLaporanSearch({ tab: 'akuntansi', section: 'buku-besar' })).toEqual({
      tab: 'akuntansi',
      section: 'buku-besar',
    });
    expect(validateLaporanSearch({ tab: 'akuntansi', section: 'neraca-saldo' })).toEqual({
      tab: 'akuntansi',
      section: 'neraca-saldo',
    });
    expect(validateLaporanSearch({ tab: 'akuntansi', section: 'laba-rugi' })).toEqual({
      tab: 'akuntansi',
      section: 'laba-rugi',
    });
    expect(validateLaporanSearch({ tab: 'akuntansi', section: 'neraca' })).toEqual({
      tab: 'akuntansi',
      section: 'neraca',
    });
    // Nilai default, lintas tab, atau tidak dikenal harus dibersihkan tanpa kebocoran
    expect(validateLaporanSearch({ tab: 'lanjutan', section: 'produk' })).toEqual({
      tab: 'lanjutan',
    });
    expect(validateLaporanSearch({ tab: 'lanjutan', section: 'buku-besar' })).toEqual({
      tab: 'lanjutan',
    });
    expect(validateLaporanSearch({ tab: 'akuntansi', section: 'jurnal' })).toEqual({
      tab: 'akuntansi',
    });
    expect(validateLaporanSearch({ tab: 'akuntansi', section: 'jam' })).toEqual({
      tab: 'akuntansi',
    });
    expect(validateLaporanSearch({ tab: 'utang', section: 'jam' })).toEqual({
      tab: 'utang',
    });
    const rawCrossTab = { tab: 'lanjutan', section: 'neraca' } as Record<string, unknown>;
    const mergedCrossTab = { ...rawCrossTab, ...validateLaporanSearch(rawCrossTab) };
    expect(mergedCrossTab.section).toBeUndefined();

    expect(validatePengaturanSearch({ tab: 'store' })).toEqual({});
    expect(validatePengaturanSearch({ tab: 'unknown' })).toEqual({});
    expect(validatePengaturanSearch({ tab: 'backup' })).toEqual({ tab: 'backup' });
    expect(validatePengaturanSearch({ tab: 'users' })).toEqual({ tab: 'users' });
    expect(validatePengaturanSearch({ tab: 'audit' })).toEqual({ tab: 'audit' });
  });

  it('melindungi parameter redirect pada /login dari open-redirect dan loop', () => {
    expect(sanitizeInternalRedirect('/laporan?date=2026-12-18')).toBe('/laporan?date=2026-12-18');
    expect(sanitizeInternalRedirect('/pengaturan?tab=users')).toBe('/pengaturan?tab=users');
    expect(sanitizeInternalRedirect('https://evil.example/phish')).toBeUndefined();
    expect(sanitizeInternalRedirect('//evil.example/phish')).toBeUndefined();
    expect(sanitizeInternalRedirect('/\\evil.example')).toBeUndefined();
    expect(sanitizeInternalRedirect('javascript:alert(1)')).toBeUndefined();
    expect(sanitizeInternalRedirect('/login')).toBeUndefined();
    expect(sanitizeInternalRedirect('/unknown-route')).toBeUndefined();

    expect(validateLoginSearch({ tab: 'online', redirect: 'https://evil.com' })).toEqual({});
    expect(validateLoginSearch({ tab: 'local', redirect: '/riwayat?status=refunded' })).toEqual({
      tab: 'local',
      redirect: '/riwayat?status=refunded',
    });
  });

  it('memasang validateSearch pada keenam file rute TanStack Router dan menggunakan replace: true serta resetScroll: false di tiap halaman', () => {
    const read = (rel: string) => readFileSync(resolve(process.cwd(), rel), 'utf8');

    expect(read('src/routes/_app/kasir.tsx')).toContain('validateSearch: validateKasirSearch');
    expect(read('src/routes/_app/produk.tsx')).toContain('validateSearch: validateProdukSearch');
    expect(read('src/routes/_app/riwayat.tsx')).toContain('validateSearch: validateRiwayatSearch');
    expect(read('src/routes/_app/laporan.tsx')).toContain('validateSearch: validateLaporanSearch');
    expect(read('src/routes/_app/pengaturan.tsx')).toContain(
      'validateSearch: validatePengaturanSearch',
    );
    expect(read('src/routes/_app/supplier.tsx')).toContain(
      'validateSearch: validateSupplierSearch',
    );
    expect(read('src/routes/login.tsx')).toContain('validateSearch: validateLoginSearch');

    for (const pageFile of [
      'src/features/pos/CashierPage.tsx',
      'src/features/products/ProductsPage.tsx',
      'src/features/transactions/TransactionsPage.tsx',
      'src/features/reports/ReportsPage.tsx',
      'src/features/settings/SettingsPage.tsx',
      'src/features/suppliers/SuppliersPage.tsx',
      'src/features/auth/LoginPage.tsx',
    ]) {
      const content = read(pageFile);
      expect(content).toContain('useSearch(');
      expect(content).toContain('replace: true');
      expect(content).toContain('resetScroll: false');
    }
  });

  it('route /utang dan /akuntansi: search tervalidasi, q dibuang, section salah dibersihkan', () => {
    expect(validateUtangSearch({})).toEqual({});
    expect(validateUtangSearch({ q: 'budi' })).toEqual({});
    expect(validateAkuntansiSearch({})).toEqual({});
    expect(validateAkuntansiSearch({ section: 'neraca', date: '2026-12-20' })).toEqual({
      section: 'neraca',
      date: '2026-12-20',
    });
    expect(validateAkuntansiSearch({ section: 'jurnal' })).toEqual({});
    expect(validateAkuntansiSearch({ section: 'jam' })).toEqual({});
    expect(validateAkuntansiSearch({ date: 'bukan-tanggal' })).toEqual({});
  });

  it('tautan lama tab Laporan di-redirect ke route tersendiri', () => {
    expect(legacyLaporanRedirect(validateLaporanSearch({ tab: 'utang' }))).toEqual({
      to: '/utang',
      search: {},
    });
    expect(
      legacyLaporanRedirect(
        validateLaporanSearch({ tab: 'akuntansi', section: 'neraca', date: '2026-12-20' }),
      ),
    ).toEqual({ to: '/akuntansi', search: { section: 'neraca', date: '2026-12-20' } });
    expect(legacyLaporanRedirect(validateLaporanSearch({ tab: 'akuntansi' }))).toEqual({
      to: '/akuntansi',
      search: {},
    });
    expect(legacyLaporanRedirect(validateLaporanSearch({ tab: 'lanjutan' }))).toBeNull();
    expect(legacyLaporanRedirect(validateLaporanSearch({}))).toBeNull();
  });

  it('route /supplier: search tervalidasi, default dibersihkan, dan tautan lama /pengaturan?tab=supplier di-redirect', () => {
    expect(validateSupplierSearch({})).toEqual({});
    expect(validateSupplierSearch({ section: 'suppliers' })).toEqual({});
    expect(validateSupplierSearch({ section: 'purchases' })).toEqual({ section: 'purchases' });
    expect(validateSupplierSearch({ section: 'debt' })).toEqual({ section: 'debt' });
    expect(validateSupplierSearch({ section: 'invalid', q: 'distributor' })).toEqual({});

    expect(legacyPengaturanRedirect(validatePengaturanSearch({ tab: 'supplier' }))).toEqual({
      to: '/supplier',
      search: {},
    });
    expect(legacyPengaturanRedirect(validatePengaturanSearch({ tab: 'members' }))).toEqual({
      to: '/member',
      search: {},
    });
    expect(legacyPengaturanRedirect(validatePengaturanSearch({ tab: 'users' }))).toBeNull();
    expect(legacyPengaturanRedirect(validatePengaturanSearch({}))).toBeNull();
  });

  it('redirect login mengizinkan /utang, /akuntansi, dan /supplier, tetap menolak path lain', () => {
    expect(sanitizeInternalRedirect('/utang')).toBe('/utang');
    expect(sanitizeInternalRedirect('/akuntansi?section=neraca')).toBe(
      '/akuntansi?section=neraca',
    );
    expect(sanitizeInternalRedirect('/supplier?section=debt')).toBe('/supplier?section=debt');
    expect(sanitizeInternalRedirect('/utang-pelanggan')).toBeUndefined();
  });
});

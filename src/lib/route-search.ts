import { z } from 'zod';
import { parseLocalDateKey } from '@/components/ui/Calendar';

export const ALLOWED_REDIRECT_PATHS = [
  '/kasir',
  '/produk',
  '/riwayat',
  '/laporan',
  '/utang',
  '/akuntansi',
  '/member',
  '/supplier',
  '/pengaturan',
] as const;

export const STOCK_FILTER_VALUES = ['low', 'out'] as const;
export type StockSearchFilter = (typeof STOCK_FILTER_VALUES)[number];

export const RIWAYAT_SCOPE_VALUES = ['all'] as const;
export type RiwayatSearchScope = (typeof RIWAYAT_SCOPE_VALUES)[number];

export const PAYMENT_SEARCH_VALUES = [
  'cash',
  'bank_transfer_manual',
  'qris_manual',
] as const;
export type PaymentSearchFilter = (typeof PAYMENT_SEARCH_VALUES)[number];

export const TRANSACTION_STATUS_SEARCH_VALUES = [
  'completed',
  'partially_refunded',
  'refunded',
] as const;
export type TransactionStatusSearchFilter =
  (typeof TRANSACTION_STATUS_SEARCH_VALUES)[number];

export const SETTINGS_TAB_SEARCH_VALUES = ['users', 'members', 'supplier', 'backup', 'audit', 'features'] as const;
export type SettingsTabSearch = (typeof SETTINGS_TAB_SEARCH_VALUES)[number];

// Tab Laporan kini hanya Laporan Lanjutan. Nilai lama 'utang'/'akuntansi'
// tetap diterima skema semata agar tautan lama dapat di-redirect ke route
// /utang dan /akuntansi (lihat legacyLaporanRedirect).
export const LAPORAN_TAB_SEARCH_VALUES = ['lanjutan'] as const;
export type LaporanTabSearch = (typeof LAPORAN_TAB_SEARCH_VALUES)[number];
export const LEGACY_LAPORAN_TAB_VALUES = ['utang', 'akuntansi'] as const;
export type LegacyLaporanTab = (typeof LEGACY_LAPORAN_TAB_VALUES)[number];

export const LAPORAN_LANJUTAN_SECTION_VALUES = ['jam', 'kasir', 'stok'] as const;
export type LaporanLanjutanSectionSearch = (typeof LAPORAN_LANJUTAN_SECTION_VALUES)[number];

export const AKUNTANSI_SECTION_VALUES = [
  'buku-besar',
  'neraca-saldo',
  'laba-rugi',
  'neraca',
  'analisa',
  'tutup-buku',
] as const;
export type AkuntansiSectionSearch = (typeof AKUNTANSI_SECTION_VALUES)[number];
/** Alias lama agar impor yang sudah ada tidak pecah. */
export const LAPORAN_AKUNTANSI_SECTION_VALUES = AKUNTANSI_SECTION_VALUES;
export type LaporanAkuntansiSectionSearch = AkuntansiSectionSearch;

export const SUPPLIER_SECTION_VALUES = ['purchases', 'debt'] as const;
export type SupplierSectionSearch = (typeof SUPPLIER_SECTION_VALUES)[number];

export const LAPORAN_SECTION_SEARCH_VALUES = [
  ...LAPORAN_LANJUTAN_SECTION_VALUES,
  ...AKUNTANSI_SECTION_VALUES,
] as const;
export type LaporanSectionSearch = (typeof LAPORAN_SECTION_SEARCH_VALUES)[number];

export const LOGIN_TAB_SEARCH_VALUES = ['local'] as const;
export type LoginTabSearch = (typeof LOGIN_TAB_SEARCH_VALUES)[number];

// Teks pencarian (`q`) sengaja TIDAK di URL: mengetik/Backspace yang memicu
// navigasi router adalah akar crash SearchInput di Chrome Android.
// Pencarian adalah state lokal halaman; URL hanya untuk filter.
export interface KasirSearch {
  category?: string;
}

export interface ProdukSearch {
  category?: string;
  stock?: StockSearchFilter;
}

export interface RiwayatSearch {
  scope?: RiwayatSearchScope;
  date?: string;
  payment?: PaymentSearchFilter;
  status?: TransactionStatusSearchFilter;
}

export interface LaporanSearch {
  date?: string;
  tab?: LaporanTabSearch | LegacyLaporanTab;
  section?: LaporanSectionSearch;
}

export interface UtangSearch {}

export interface MemberSearch {}

export interface SupplierSearch {
  section?: SupplierSectionSearch;
}

export interface AkuntansiSearch {
  date?: string;
  section?: AkuntansiSectionSearch;
}

export interface PengaturanSearch {
  tab?: SettingsTabSearch;
}

export interface LoginSearch {
  tab?: LoginTabSearch;
  redirect?: string;
}

/**
 * Validasi ID kategori: nilai `'all'` atau kosong dihapus agar URL bersih.
 */
function normalizeCategoryParam(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim().slice(0, 80);
  if (!trimmed || trimmed === 'all') return undefined;
  return trimmed;
}

/**
 * Validasi tanggal kalender nyata berformat `YYYY-MM-DD`.
 * Menolak tanggal mustahil seperti `2026-02-31` atau format tidak valid.
 */
export function normalizeDateParam(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  return parseLocalDateKey(trimmed) ? trimmed : undefined;
}

/**
 * Validasi ketat tujuan redirect pasca-login agar kebal dari open-redirect dan loop `/login`.
 * Hanya mengizinkan path internal yang terdaftar beserta query string opsionalnya.
 */
export function sanitizeInternalRedirect(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed || !trimmed.startsWith('/') || trimmed.startsWith('//') || trimmed.includes('\\')) {
    return undefined;
  }

  try {
    const parsed = new URL(trimmed, 'http://local.pos');
    if (parsed.origin !== 'http://local.pos') return undefined;
    const isAllowedPath = ALLOWED_REDIRECT_PATHS.some(
      (allowed) => parsed.pathname === allowed || parsed.pathname.startsWith(`${allowed}/`),
    );
    if (!isAllowedPath) return undefined;
    return `${parsed.pathname}${parsed.search}`;
  } catch {
    return undefined;
  }
}

/**
 * Membangun objek search tervalidasi sekaligus menimpa kunci mentah yang invalid/default
 * dengan `undefined` eksplisit.
 *
 * TanStack Router menggabungkan hasil `validateSearch` anak di atas `parentSearch`
 * (`{ ...parentSearch, ...strictSearch }`). Jika kunci invalid dihilangkan dari hasil,
 * nilai mentah (mis. `?stock=true` atau `?redirect=https://evil.com`) akan bocor
 * masuk ke `useSearch()`. Menyetel `[key]: undefined` saat kunci ada di input mentah
 * menutup kebocoran tersebut, sementara serializer URL tetap menghapus nilai `undefined`.
 */
function finalizeSearch<T extends object>(
  rawInput: Record<string, unknown>,
  validated: T,
): T {
  const raw = rawInput && typeof rawInput === 'object' ? rawInput : {};
  const result: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(validated as Record<string, unknown>)) {
    if (value !== undefined) {
      result[key] = value;
    } else if (Object.prototype.hasOwnProperty.call(raw, key)) {
      result[key] = undefined;
    }
  }
  return result as T;
}

// Parameter lama `?q=` dibuang eksplisit agar URL lama bersih.
const droppedQuerySchema = z.unknown().optional().transform(() => undefined);
const optionalCategorySchema = z.unknown().optional().transform(normalizeCategoryParam);
const optionalDateSchema = z.unknown().optional().transform(normalizeDateParam);
const optionalRedirectSchema = z.unknown().optional().transform(sanitizeInternalRedirect);

const optionalStockSchema = z.enum(STOCK_FILTER_VALUES).optional().catch(undefined);
const optionalRiwayatScopeSchema = z.enum(RIWAYAT_SCOPE_VALUES).optional().catch(undefined);
const optionalPaymentSchema = z.enum(PAYMENT_SEARCH_VALUES).optional().catch(undefined);
const optionalStatusSchema = z.enum(TRANSACTION_STATUS_SEARCH_VALUES).optional().catch(undefined);
const optionalSettingsTabSchema = z.enum(SETTINGS_TAB_SEARCH_VALUES).optional().catch(undefined);
const optionalLoginTabSchema = z.enum(LOGIN_TAB_SEARCH_VALUES).optional().catch(undefined);
const optionalLaporanTabSchema = z
  .enum([...LAPORAN_TAB_SEARCH_VALUES, ...LEGACY_LAPORAN_TAB_VALUES])
  .optional()
  .catch(undefined);
const optionalLaporanSectionSchema = z
  .enum(LAPORAN_SECTION_SEARCH_VALUES)
  .optional()
  .catch(undefined);

export const kasirSearchSchema = z.object({
  q: droppedQuerySchema,
  category: optionalCategorySchema,
});

export const produkSearchSchema = z.object({
  q: droppedQuerySchema,
  category: optionalCategorySchema,
  stock: optionalStockSchema,
});

export const riwayatSearchSchema = z
  .object({
    scope: optionalRiwayatScopeSchema,
    date: optionalDateSchema,
    q: droppedQuerySchema,
    payment: optionalPaymentSchema,
    status: optionalStatusSchema,
  })
  .transform(
    (val): RiwayatSearch => ({
      ...val,
      // Saat scope = 'all', param tanggal tidak dipakai sehingga dihapus agar URL tetap bersih
      date: val.scope === 'all' ? undefined : val.date,
    }),
  );

export const laporanSearchSchema = z
  .object({
    date: optionalDateSchema,
    tab: optionalLaporanTabSchema,
    section: optionalLaporanSectionSchema,
  })
  .transform((val): LaporanSearch => {
    let section = val.section;
    if (val.tab === 'lanjutan') {
      if (
        section &&
        !(LAPORAN_LANJUTAN_SECTION_VALUES as readonly string[]).includes(section)
      ) {
        section = undefined;
      }
    } else if (val.tab === 'akuntansi') {
      if (
        section &&
        !(AKUNTANSI_SECTION_VALUES as readonly string[]).includes(section)
      ) {
        section = undefined;
      }
    } else {
      section = undefined;
    }
    return {
      ...val,
      section,
    };
  });

export const utangSearchSchema = z.object({
  q: droppedQuerySchema,
});

export const memberSearchSchema = z.object({
  q: droppedQuerySchema,
});

export const supplierSearchSchema = z.object({
  section: z.enum(SUPPLIER_SECTION_VALUES).optional().catch(undefined),
  q: droppedQuerySchema,
});

export const akuntansiSearchSchema = z.object({
  date: optionalDateSchema,
  section: z.enum(AKUNTANSI_SECTION_VALUES).optional().catch(undefined),
});

export const pengaturanSearchSchema = z.object({
  tab: optionalSettingsTabSchema,
});

export const loginSearchSchema = z.object({
  tab: optionalLoginTabSchema,
  redirect: optionalRedirectSchema,
});

export function validateKasirSearch(search: Record<string, unknown>): KasirSearch {
  return finalizeSearch(search, kasirSearchSchema.parse(search));
}

export function validateProdukSearch(search: Record<string, unknown>): ProdukSearch {
  return finalizeSearch(search, produkSearchSchema.parse(search));
}

export function validateRiwayatSearch(search: Record<string, unknown>): RiwayatSearch {
  return finalizeSearch(search, riwayatSearchSchema.parse(search));
}

export function validateLaporanSearch(search: Record<string, unknown>): LaporanSearch {
  return finalizeSearch(search, laporanSearchSchema.parse(search));
}

export function validateUtangSearch(search: Record<string, unknown>): UtangSearch {
  return finalizeSearch(search, utangSearchSchema.parse(search)) as UtangSearch;
}

export function validateMemberSearch(search: Record<string, unknown>): MemberSearch {
  return finalizeSearch(search, memberSearchSchema.parse(search)) as MemberSearch;
}

export function validateSupplierSearch(search: Record<string, unknown>): SupplierSearch {
  return finalizeSearch(search, supplierSearchSchema.parse(search)) as SupplierSearch;
}

export function validateAkuntansiSearch(search: Record<string, unknown>): AkuntansiSearch {
  return finalizeSearch(search, akuntansiSearchSchema.parse(search));
}

/**
 * Tautan lama tab Laporan diarahkan ke route tersendiri, section dan
 * tanggal akuntansi dipertahankan. Mengembalikan null bila bukan tautan lama.
 */
export function legacyLaporanRedirect(
  search: LaporanSearch,
): { to: '/utang'; search: UtangSearch } | { to: '/akuntansi'; search: AkuntansiSearch } | null {
  if (search.tab === 'utang') return { to: '/utang', search: {} };
  if (search.tab === 'akuntansi') {
    return {
      to: '/akuntansi',
      search: {
        ...(search.date ? { date: search.date } : {}),
        ...(search.section &&
        (AKUNTANSI_SECTION_VALUES as readonly string[]).includes(search.section)
          ? { section: search.section as AkuntansiSectionSearch }
          : {}),
      },
    };
  }
  return null;
}

export function validatePengaturanSearch(search: Record<string, unknown>): PengaturanSearch {
  return finalizeSearch(search, pengaturanSearchSchema.parse(search));
}

export function validateLoginSearch(search: Record<string, unknown>): LoginSearch {
  return finalizeSearch(search, loginSearchSchema.parse(search));
}

/** Tautan lama tab Member & Poin atau Supplier & Pembelian di Pengaturan diarahkan ke route tersendiri. */
export function legacyPengaturanRedirect(
  search: PengaturanSearch,
): { to: '/member'; search: MemberSearch } | { to: '/supplier'; search: SupplierSearch } | null {
  if (search.tab === 'members') return { to: '/member', search: {} };
  if (search.tab === 'supplier') return { to: '/supplier', search: {} };
  return null;
}

import { z } from 'zod';
import { parseLocalDateKey } from '@/components/ui/Calendar';

export const ALLOWED_REDIRECT_PATHS = [
  '/kasir',
  '/produk',
  '/riwayat',
  '/laporan',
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

export const SETTINGS_TAB_SEARCH_VALUES = ['users', 'backup', 'audit'] as const;
export type SettingsTabSearch = (typeof SETTINGS_TAB_SEARCH_VALUES)[number];

export const LOGIN_TAB_SEARCH_VALUES = ['local'] as const;
export type LoginTabSearch = (typeof LOGIN_TAB_SEARCH_VALUES)[number];

export interface KasirSearch {
  q?: string;
  category?: string;
}

export interface ProdukSearch {
  q?: string;
  category?: string;
  stock?: StockSearchFilter;
}

export interface RiwayatSearch {
  scope?: RiwayatSearchScope;
  date?: string;
  q?: string;
  payment?: PaymentSearchFilter;
  status?: TransactionStatusSearchFilter;
}

export interface LaporanSearch {
  date?: string;
}

export interface PengaturanSearch {
  tab?: SettingsTabSearch;
}

export interface LoginSearch {
  tab?: LoginTabSearch;
  redirect?: string;
}

/**
 * Validasi query pencarian teks:
 * - Mengonversi angka berhingga (mis. hasil JSON-parse barcode/SKU `?q=8991`) menjadi string aman.
 * - Mengembalikan `undefined` bila kosong, hanya spasi, atau bertipe tidak valid (boolean/objek/array/null).
 * - Mempertahankan spasi di tengah/akhir teks yang bermakna agar pengetikan di SearchInput tidak terpotong.
 */
function normalizeQueryParam(raw: unknown): string | undefined {
  if (typeof raw === 'number') {
    if (!Number.isFinite(raw)) return undefined;
    return String(raw).slice(0, 120);
  }
  if (typeof raw !== 'string') return undefined;
  const bounded = raw.slice(0, 120);
  return bounded.trim().length > 0 ? bounded : undefined;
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
 * nilai mentah (mis. `?q=true`, `?q=null`, atau `?redirect=https://evil.com`) akan bocor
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

const optionalQuerySchema = z.unknown().optional().transform(normalizeQueryParam);
const optionalCategorySchema = z.unknown().optional().transform(normalizeCategoryParam);
const optionalDateSchema = z.unknown().optional().transform(normalizeDateParam);
const optionalRedirectSchema = z.unknown().optional().transform(sanitizeInternalRedirect);

const optionalStockSchema = z.enum(STOCK_FILTER_VALUES).optional().catch(undefined);
const optionalRiwayatScopeSchema = z.enum(RIWAYAT_SCOPE_VALUES).optional().catch(undefined);
const optionalPaymentSchema = z.enum(PAYMENT_SEARCH_VALUES).optional().catch(undefined);
const optionalStatusSchema = z.enum(TRANSACTION_STATUS_SEARCH_VALUES).optional().catch(undefined);
const optionalSettingsTabSchema = z.enum(SETTINGS_TAB_SEARCH_VALUES).optional().catch(undefined);
const optionalLoginTabSchema = z.enum(LOGIN_TAB_SEARCH_VALUES).optional().catch(undefined);

export const kasirSearchSchema = z.object({
  q: optionalQuerySchema,
  category: optionalCategorySchema,
});

export const produkSearchSchema = z.object({
  q: optionalQuerySchema,
  category: optionalCategorySchema,
  stock: optionalStockSchema,
});

export const riwayatSearchSchema = z
  .object({
    scope: optionalRiwayatScopeSchema,
    date: optionalDateSchema,
    q: optionalQuerySchema,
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

export const laporanSearchSchema = z.object({
  date: optionalDateSchema,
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

export function validatePengaturanSearch(search: Record<string, unknown>): PengaturanSearch {
  return finalizeSearch(search, pengaturanSearchSchema.parse(search));
}

export function validateLoginSearch(search: Record<string, unknown>): LoginSearch {
  return finalizeSearch(search, loginSearchSchema.parse(search));
}

import type {
  BundleRecord,
  CategoryRecord,
  CreditCustomerRecord,
  CustomerCreditRecord,
  JournalEntryRecord,
  MemberRecord,
  ProductRecord,
  SupplierPurchaseRecord,
  SupplierRecord,
  TransactionItemRecord,
  TransactionRecord,
} from './db/schema';

const MAX_TOKEN_LENGTH = 64;
const MAX_TRIGRAM_SOURCE_LENGTH = 96;
const MAX_SEARCH_TERMS_PER_RECORD = 240;

/**
 * Menormalkan teks untuk pencarian lokal case-insensitive & bebas diakritik.
 */
export function normalizeSearchText(value: string | null | undefined): string {
  if (!value) return '';
  return value
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

/**
 * Mengekstrak segmen alfanumerik (a-z, 0-9) dari teks pencarian.
 */
export function extractSearchSegments(value: string | null | undefined): string[] {
  const norm = normalizeSearchText(value);
  if (!norm) return [];
  return norm.split(/[^a-z0-9]+/).filter(Boolean);
}

function addSegmentTerms(target: Set<string>, rawSegment: string): void {
  if (!rawSegment) return;
  const bounded = rawSegment.slice(0, MAX_TOKEN_LENGTH);
  target.add(bounded);

  const trigramSource = rawSegment.slice(0, MAX_TRIGRAM_SOURCE_LENGTH);
  if (trigramSource.length >= 3) {
    for (let i = 0; i <= trigramSource.length - 3; i += 1) {
      if (target.size >= MAX_SEARCH_TERMS_PER_RECORD) return;
      target.add(trigramSource.slice(i, i + 3));
    }
    if (target.size < MAX_SEARCH_TERMS_PER_RECORD) {
      target.add(trigramSource.slice(-2));
    }
  }
}

/**
 * Membangun array kata kunci + trigram + ekor 2-huruf untuk indeks multi-entry
 * IndexedDB (`*search_terms`). Menjamin pencarian substring panjang >= 2 di mana
 * pun dalam kata, SKU, barcode, nomor struk, maupun nomor telepon dapat dicari
 * lewat indeks B-tree tanpa full-table scan.
 */
export function buildSearchTerms(values: ReadonlyArray<string | null | undefined>): string[] {
  const terms = new Set<string>();

  for (const value of values) {
    const norm = normalizeSearchText(value);
    if (!norm) continue;

    // Simpan bentuk alfanumerik rapat untuk pencocokan telepon/SKU tanpa pemisah (mis. 0812-3456 -> 08123456)
    const compacted = norm.replace(/[^a-z0-9]+/g, '');
    if (compacted.length >= 2) {
      addSegmentTerms(terms, compacted);
    }

    const segments = norm.split(/[^a-z0-9]+/).filter(Boolean);
    for (const seg of segments) {
      if (terms.size >= MAX_SEARCH_TERMS_PER_RECORD) break;
      addSegmentTerms(terms, seg);
    }

    if (terms.size >= MAX_SEARCH_TERMS_PER_RECORD) break;
  }

  return Array.from(terms);
}

export interface SearchIndexLookupPlan {
  /** 'exact' = where('search_terms').equals(k), 'prefix' = where('search_terms').startsWith(k), 'scan' = fallback (<2 char/simbol saja) */
  mode: 'exact' | 'prefix' | 'scan';
  keys: string[];
}

/**
 * Menyusun rencana lookup indeks `*search_terms` dari kueri pengguna.
 * - Jika ada segmen >= 3 karakter: pilih hingga 4 trigram selektif (awal, tengah, akhir)
 *   untuk intersection primary key berbasis `.equals(...)`.
 * - Jika semua segmen panjangnya 2 karakter: gunakan `.startsWith(...)` pada segmen tersebut.
 * - Jika hanya 1 karakter atau tanda baca saja: gunakan fallback scan agar hasil identik `.includes(q)`.
 */
export function buildSearchLookupPlan(query: string): SearchIndexLookupPlan {
  const segments = extractSearchSegments(query);
  if (segments.length === 0) {
    return { mode: 'scan', keys: [] };
  }

  const longSegments = segments.filter((seg) => seg.length >= 3);
  if (longSegments.length > 0) {
    // Urutkan segmen terpanjang lebih dulu karena lebih selektif
    const sorted = [...longSegments].sort((a, b) => b.length - a.length);
    const keySet = new Set<string>();
    for (const seg of sorted) {
      keySet.add(seg.slice(0, 3));
      if (seg.length > 3) {
        keySet.add(seg.slice(-3));
      }
      if (seg.length >= 6) {
        const mid = Math.floor((seg.length - 3) / 2);
        keySet.add(seg.slice(mid, mid + 3));
      }
      if (keySet.size >= 4) break;
    }
    return { mode: 'exact', keys: Array.from(keySet).slice(0, 4) };
  }

  const twoCharSegments = segments.filter((seg) => seg.length === 2);
  if (twoCharSegments.length > 0) {
    return { mode: 'prefix', keys: Array.from(new Set(twoCharSegments)).slice(0, 3) };
  }

  return { mode: 'scan', keys: [] };
}

/**
 * Menghapus properti indeks lokal `search_terms` sebelum data disimpan ke
 * cadangan JSON atau dikirim melalui outbox sinkronisasi ke server.
 */
export function stripSearchTerms<T extends object>(record: T): Omit<T, 'search_terms'> {
  if (!('search_terms' in record)) {
    return record as Omit<T, 'search_terms'>;
  }
  const clone = { ...record } as Record<string, unknown>;
  delete clone.search_terms;
  return clone as Omit<T, 'search_terms'>;
}

export function stripSearchTermsList<T extends object>(
  records: ReadonlyArray<T>,
): Array<Omit<T, 'search_terms'>> {
  return records.map((record) => stripSearchTerms(record));
}

/**
 * Menghapus kunci `search_terms` secara rekursif pada objek payload outbox
 * (termasuk nested object/array seperti transaction, items, purchase, credit)
 * agar tidak pernah dikirim ke server sinkronisasi.
 */
export function stripSearchTermsDeep<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((entry) => stripSearchTermsDeep(entry)) as unknown as T;
  }
  if (value !== null && typeof value === 'object') {
    const clean: Record<string, unknown> = {};
    for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
      if (key === 'search_terms') continue;
      clean[key] = stripSearchTermsDeep(entry);
    }
    return clean as T;
  }
  return value;
}

// Pembentuk `search_terms` per tabel (sumber tunggal untuk hook & migrasi Dexie v16)

export function buildProductSearchTerms(
  rec: Pick<ProductRecord, 'name' | 'sku' | 'barcode'>,
): string[] {
  return buildSearchTerms([rec.name, rec.sku, rec.barcode]);
}

export function buildCategorySearchTerms(rec: Pick<CategoryRecord, 'name'>): string[] {
  return buildSearchTerms([rec.name]);
}

export function buildBundleSearchTerms(rec: Pick<BundleRecord, 'name'>): string[] {
  return buildSearchTerms([rec.name]);
}

export function buildTransactionSearchTerms(
  rec: Pick<
    TransactionRecord,
    'receipt_number' | 'payment_reference' | 'member_name_snapshot' | 'credit_customer_name_snapshot'
  >,
): string[] {
  return buildSearchTerms([
    rec.receipt_number,
    rec.payment_reference,
    rec.member_name_snapshot,
    rec.credit_customer_name_snapshot,
  ]);
}

export function buildTransactionItemSearchTerms(
  rec: Pick<TransactionItemRecord, 'product_name_snapshot' | 'sku_snapshot'>,
): string[] {
  return buildSearchTerms([rec.product_name_snapshot, rec.sku_snapshot]);
}

export function buildMemberSearchTerms(rec: Pick<MemberRecord, 'name' | 'phone'>): string[] {
  return buildSearchTerms([rec.name, rec.phone]);
}

export function buildCreditCustomerSearchTerms(
  rec: Pick<CreditCustomerRecord, 'name' | 'phone'>,
): string[] {
  return buildSearchTerms([rec.name, rec.phone]);
}

export function buildCustomerCreditSearchTerms(
  rec: Pick<CustomerCreditRecord, 'customer_name_snapshot' | 'note'>,
): string[] {
  return buildSearchTerms([rec.customer_name_snapshot, rec.note]);
}

export function buildSupplierSearchTerms(
  rec: Pick<SupplierRecord, 'name' | 'phone' | 'address'>,
): string[] {
  return buildSearchTerms([rec.name, rec.phone, rec.address]);
}

export function buildSupplierPurchaseSearchTerms(
  rec: Pick<SupplierPurchaseRecord, 'supplier_name_snapshot' | 'note'>,
): string[] {
  return buildSearchTerms([rec.supplier_name_snapshot, rec.note]);
}

export function buildJournalEntrySearchTerms(
  rec: Pick<JournalEntryRecord, 'description' | 'debit_account' | 'credit_account'>,
): string[] {
  return buildSearchTerms([rec.description, rec.debit_account, rec.credit_account]);
}

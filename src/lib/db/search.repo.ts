import type { EntityTable } from 'dexie';
import { normalizePhoneDigits } from '@/lib/phone';
import { buildSearchLookupPlan, normalizeSearchText } from '@/lib/search-index';
import { getPosDatabase, type PosDatabase } from './database';
import type {
  CustomerCreditRecord,
  JournalEntryRecord,
  MemberRecord,
  ProductRecord,
  SupplierRecord,
  TransactionItemRecord,
  TransactionRecord,
} from './schema';

function intersectIdLists<K>(lists: ReadonlyArray<ReadonlyArray<K>>): K[] {
  if (lists.length === 0) return [];
  const sorted = [...lists].sort((a, b) => a.length - b.length);
  const first = sorted[0];
  if (!first) return [];
  let current = new Set<K>(first);
  for (let i = 1; i < sorted.length && current.size > 0; i += 1) {
    const list = sorted[i];
    if (!list) continue;
    const next = new Set<K>();
    for (const id of list) {
      if (current.has(id)) next.add(id);
    }
    current = next;
  }
  return Array.from(current);
}

/**
 * Menjalankan kueri pencarian terindeks pada tabel Dexie yang memiliki indeks
 * multi-entry `*search_terms`, kemudian memverifikasi kecocokan penuh agar
 * hasil 100% akurat (termasuk tanda baca, spasi, dan kueri 1 karakter).
 */
export async function queryTableBySearchIndex<T extends { id: string }>(
  table: EntityTable<T, 'id'>,
  query: string,
  verifyMatch: (record: T, normalizedQuery: string) => boolean,
): Promise<T[]> {
  const normalizedQuery = normalizeSearchText(query);
  if (!normalizedQuery) {
    return table.toArray();
  }

  const plan = buildSearchLookupPlan(normalizedQuery);
  let candidates: T[];

  if (plan.mode === 'exact' && plan.keys.length > 0) {
    const keySets = await Promise.all(
      plan.keys.map((key) => table.where('search_terms').equals(key).primaryKeys()),
    );
    const matchedIds = intersectIdLists(keySets);
    if (matchedIds.length === 0) return [];
    const fetched = await table.bulkGet(matchedIds);
    candidates = fetched.filter((row): row is T => row !== undefined);
  } else if (plan.mode === 'prefix' && plan.keys.length > 0) {
    const keySets = await Promise.all(
      plan.keys.map((key) => table.where('search_terms').startsWith(key).primaryKeys()),
    );
    const matchedIds = intersectIdLists(keySets);
    if (matchedIds.length === 0) return [];
    const fetched = await table.bulkGet(matchedIds);
    candidates = fetched.filter((row): row is T => row !== undefined);
  } else {
    candidates = await table.toArray();
  }

  return candidates.filter((row) => verifyMatch(row, normalizedQuery));
}

export function matchesProductSearch(product: ProductRecord, rawQuery: string): boolean {
  const q = normalizeSearchText(rawQuery);
  if (!q) return true;
  return (
    normalizeSearchText(product.name).includes(q) ||
    normalizeSearchText(product.sku).includes(q) ||
    (product.barcode !== null && normalizeSearchText(product.barcode).includes(q))
  );
}

/**
 * Pencarian produk offline berbasis indeks `*search_terms` IndexedDB.
 */
export async function searchProductsIndexed(
  query: string,
  options: { includeInactive?: boolean } = {},
  database: PosDatabase = getPosDatabase(),
): Promise<ProductRecord[]> {
  const rows = await queryTableBySearchIndex(database.products, query, (product, normQ) => {
    if (product.deleted_at !== null) return false;
    if (!options.includeInactive && !product.is_active) return false;
    return matchesProductSearch(product, normQ);
  });
  return rows.sort((a, b) => a.name.localeCompare(b.name, 'id'));
}

export function matchesTransactionHeaderSearch(tx: TransactionRecord, rawQuery: string): boolean {
  const q = normalizeSearchText(rawQuery);
  if (!q) return true;
  return (
    normalizeSearchText(tx.receipt_number).includes(q) ||
    normalizeSearchText(tx.payment_reference).includes(q) ||
    normalizeSearchText(tx.member_name_snapshot).includes(q) ||
    normalizeSearchText(tx.credit_customer_name_snapshot).includes(q)
  );
}

export function matchesTransactionItemSearch(item: TransactionItemRecord, rawQuery: string): boolean {
  const q = normalizeSearchText(rawQuery);
  if (!q) return true;
  return (
    normalizeSearchText(item.product_name_snapshot).includes(q) ||
    normalizeSearchText(item.sku_snapshot).includes(q)
  );
}

/**
 * Pencarian riwayat transaksi offline berbasis indeks `*search_terms` pada tabel
 * `transactions` (nomor struk, referensi bayar, member/pelanggan) dan
 * `transaction_items` (nama produk & SKU snapshot). Mengembalikan himpunan ID transaksi.
 */
export async function searchTransactionIdsIndexed(
  query: string,
  database: PosDatabase = getPosDatabase(),
): Promise<Set<string>> {
  const q = normalizeSearchText(query);
  if (!q) return new Set<string>();

  const [matchedTxs, matchedItems] = await Promise.all([
    queryTableBySearchIndex(database.transactions, q, matchesTransactionHeaderSearch),
    queryTableBySearchIndex(database.transaction_items, q, matchesTransactionItemSearch),
  ]);

  const ids = new Set<string>();
  for (const tx of matchedTxs) ids.add(tx.id);
  for (const item of matchedItems) ids.add(item.transaction_id);
  return ids;
}

export function matchesMemberSearch(member: MemberRecord, rawQuery: string): boolean {
  const q = normalizeSearchText(rawQuery);
  if (!q) return true;
  if (normalizeSearchText(member.name).includes(q)) return true;
  if (member.phone) {
    if (normalizeSearchText(member.phone).includes(q)) return true;
    const queryDigits = normalizePhoneDigits(rawQuery);
    if (queryDigits && normalizePhoneDigits(member.phone).includes(queryDigits)) return true;
  }
  return false;
}

/**
 * Pencarian member loyalitas offline berbasis indeks `*search_terms`.
 */
export async function searchMembersIndexed(
  query: string,
  options: { includeInactive?: boolean } = {},
  database: PosDatabase = getPosDatabase(),
): Promise<MemberRecord[]> {
  const rows = await queryTableBySearchIndex(database.members, query, (member, normQ) => {
    if (member.deleted_at !== null) return false;
    if (!options.includeInactive && !member.is_active) return false;
    return matchesMemberSearch(member, normQ);
  });
  return rows.sort((a, b) => a.name.localeCompare(b.name, 'id'));
}

export function matchesCustomerCreditSearch(credit: CustomerCreditRecord, rawQuery: string): boolean {
  const q = normalizeSearchText(rawQuery);
  if (!q) return true;
  return (
    normalizeSearchText(credit.customer_name_snapshot).includes(q) ||
    normalizeSearchText(credit.note).includes(q)
  );
}

/**
 * Pencarian catatan utang pelanggan offline berbasis indeks `*search_terms`.
 */
export async function searchCustomerCreditsIndexed(
  query: string,
  database: PosDatabase = getPosDatabase(),
): Promise<CustomerCreditRecord[]> {
  const rows = await queryTableBySearchIndex(
    database.customer_credits,
    query,
    (credit, normQ) => credit.deleted_at === null && matchesCustomerCreditSearch(credit, normQ),
  );
  return rows.sort((a, b) => b.created_at.localeCompare(a.created_at));
}

export function matchesSupplierSearch(supplier: SupplierRecord, rawQuery: string): boolean {
  const q = normalizeSearchText(rawQuery);
  if (!q) return true;
  if (normalizeSearchText(supplier.name).includes(q)) return true;
  if (normalizeSearchText(supplier.address).includes(q)) return true;
  if (supplier.phone) {
    if (normalizeSearchText(supplier.phone).includes(q)) return true;
    const queryDigits = normalizePhoneDigits(rawQuery);
    if (queryDigits && normalizePhoneDigits(supplier.phone).includes(queryDigits)) return true;
  }
  return false;
}

/**
 * Pencarian supplier offline berbasis indeks `*search_terms`.
 */
export async function searchSuppliersIndexed(
  query: string,
  options: { includeInactive?: boolean } = {},
  database: PosDatabase = getPosDatabase(),
): Promise<SupplierRecord[]> {
  const rows = await queryTableBySearchIndex(database.suppliers, query, (supplier, normQ) => {
    if (supplier.deleted_at !== null) return false;
    if (!options.includeInactive && !supplier.is_active) return false;
    return matchesSupplierSearch(supplier, normQ);
  });
  return rows.sort((a, b) => a.name.localeCompare(b.name, 'id'));
}

/**
 * Pencarian jurnal manual akuntansi offline berbasis indeks `*search_terms`.
 */
export async function searchJournalEntriesIndexed(
  query: string,
  database: PosDatabase = getPosDatabase(),
): Promise<JournalEntryRecord[]> {
  const rows = await queryTableBySearchIndex(
    database.journal_entries,
    query,
    (entry, normQ) =>
      normalizeSearchText(entry.description).includes(normQ) ||
      normalizeSearchText(entry.debit_account).includes(normQ) ||
      normalizeSearchText(entry.credit_account).includes(normQ),
  );
  return rows.sort((a, b) => b.entry_date.localeCompare(a.entry_date));
}

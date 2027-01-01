import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  buildProductSearchTerms,
  buildSearchLookupPlan,
  buildSearchTerms,
  normalizeSearchText,
  stripSearchTerms,
  stripSearchTermsDeep,
} from '@/lib/search-index';

const ROOT_DIR = path.resolve(import.meta.dirname, '../..');

function readProjectFile(relativePath: string): string {
  return fs.readFileSync(path.join(ROOT_DIR, relativePath), 'utf-8');
}

describe('Utilitas indeks pencarian (search-index) & migrasi SQL 0021', () => {
  it('menormalkan teks, membangun trigram + ekor 2-huruf, dan mendukung angka telepon tanpa pemisah', () => {
    expect(normalizeSearchText('  Beras Rámos 5 KG  ')).toBe('beras ramos 5 kg');

    const productTerms = buildProductSearchTerms({
      name: 'Minyak Goreng 1 L',
      sku: 'SMB-002',
      barcode: '8991001000028',
    });

    // Substring tengah kata ("reng"), ekor 2-huruf ("ng"), akhir SKU ("002"), akhir barcode ("028")
    expect(productTerms).toContain('goreng');
    expect(productTerms).toContain('gor');
    expect(productTerms).toContain('ren');
    expect(productTerms).toContain('eng');
    expect(productTerms).toContain('ng');
    expect(productTerms).toContain('smb');
    expect(productTerms).toContain('002');
    expect(productTerms).toContain('028');

    const phoneTerms = buildSearchTerms(['Ibu Sari', '0812-3456-7890']);
    expect(phoneTerms).toContain('081234567890');
    expect(phoneTerms).toContain('456');
    expect(phoneTerms).toContain('890');
  });

  it('menyusun rencana lookup exact untuk >= 3 karakter, prefix untuk 2 karakter, dan scan untuk < 2 karakter', () => {
    const planLong = buildSearchLookupPlan('Minyak Goreng');
    expect(planLong.mode).toBe('exact');
    expect(planLong.keys.length).toBeGreaterThan(0);
    expect(planLong.keys.every((k) => k.length === 3)).toBe(true);

    const planTwo = buildSearchLookupPlan('kg');
    expect(planTwo.mode).toBe('prefix');
    expect(planTwo.keys).toEqual(['kg']);

    const planOne = buildSearchLookupPlan('5');
    expect(planOne.mode).toBe('scan');
    expect(planOne.keys).toEqual([]);

    const planPunct = buildSearchLookupPlan('---');
    expect(planPunct.mode).toBe('scan');
  });

  it('membersihkan field turunan lokal search_terms secara dangkal maupun rekursif tanpa memutasi sumber', () => {
    const original = {
      id: 'tx-1',
      receipt_number: 'TRX-001',
      search_terms: ['trx', '001'],
      items: [{ id: 'it-1', sku_snapshot: 'SMB-001', search_terms: ['smb', '001'] }],
    };

    const shallow = stripSearchTerms(original);
    expect('search_terms' in shallow).toBe(false);
    expect(original.search_terms).toEqual(['trx', '001']);

    const deep = stripSearchTermsDeep(original);
    expect('search_terms' in deep).toBe(false);
    const firstDeepItem = deep.items[0];
    const firstOriginalItem = original.items[0];
    expect(firstDeepItem).toBeDefined();
    expect(firstOriginalItem).toBeDefined();
    expect(firstDeepItem && 'search_terms' in firstDeepItem).toBe(false);
    expect(firstOriginalItem?.search_terms).toEqual(['smb', '001']);
  });

  it('migrasi Supabase 0021 memasang pg_trgm GIN dan B-tree exact per store_id untuk seluruh tabel pencarian', () => {
    const sql = readProjectFile('supabase/migrations/0021_search_column_indexes.sql');

    expect(sql).toContain('create extension if not exists pg_trgm;');
    expect(sql).toContain('idx_products_name_trgm');
    expect(sql).toContain('idx_products_sku_trgm');
    expect(sql).toContain('idx_products_barcode_trgm');
    expect(sql).toContain('idx_products_store_barcode');
    expect(sql).toContain('idx_categories_name_trgm');
    expect(sql).toContain('idx_bundles_name_trgm');
    expect(sql).toContain('idx_transactions_receipt_trgm');
    expect(sql).toContain('idx_transactions_payment_ref_trgm');
    expect(sql).toContain('idx_transactions_store_receipt_lower');
    expect(sql).toContain('idx_tx_items_product_name_trgm');
    expect(sql).toContain('idx_tx_items_sku_trgm');
    expect(sql).toContain('idx_members_name_trgm');
    expect(sql).toContain('idx_members_phone_trgm');
    expect(sql).toContain('idx_credit_customers_name_trgm');
    expect(sql).toContain('idx_customer_credits_name_trgm');
    expect(sql).toContain('idx_suppliers_name_trgm');
    expect(sql).toContain('idx_supplier_purchases_name_trgm');
    expect(sql).toContain('idx_journal_entries_description_trgm');
    expect(sql).not.toMatch(/drop\s+table|truncate\s+/i);
  });

  it('halaman Riwayat Semua Hari memakai query lokal terindeks sementara katalog yang sudah dimuat disaring langsung di memori', () => {
    const cashierSrc = readProjectFile('src/features/pos/useCashierController.tsx');
    const productsSrc = readProjectFile('src/features/products/ProductsPage.tsx');
    const transactionsSrc = readProjectFile('src/features/transactions/TransactionsPage.tsx');
    const membersSrc = readProjectFile('src/features/members/MembersTab.tsx');
    const creditsSrc = readProjectFile('src/features/customer-credit/CustomerCreditTab.tsx');

    // Riwayat mode "Semua Hari" tidak memuat seluruh transaksi ke memori sehingga tetap memakai indeks lokal.
    expect(transactionsSrc).toContain('searchTransactionIdsIndexed(');

    // Katalog Kasir, Produk, Member, dan Utang sudah berada di memori sehingga tidak memicu query IndexedDB per ketikan.
    expect(cashierSrc).toContain('matchesProductSearch(');
    expect(cashierSrc).not.toContain('searchProductsIndexed(');
    expect(productsSrc).toContain('filterProducts(');
    expect(productsSrc).not.toContain('searchProductsIndexed(');
    expect(membersSrc).toContain('matchesMemberSearch(');
    expect(membersSrc).not.toContain('searchMembersIndexed(');
    expect(creditsSrc).toContain('filterCustomerCredits(');
    expect(creditsSrc).not.toContain('searchCustomerCreditsIndexed(');
  });
});

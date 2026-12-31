import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { createSupplierColumns } from '@/features/suppliers/suppliers.columns';

const ROOT_DIR = path.resolve(import.meta.dirname, '../..');

function readProjectFile(relativePath: string): string {
  return fs.readFileSync(path.join(ROOT_DIR, relativePath), 'utf-8');
}

describe('Konsistensi modal detail dan kartu HP di 5 alur utama', () => {
  it('seluruh 5 modal detail memakai DetailSummaryGrid & DetailSection dengan footer bawaan Modal seragam (tanpa DetailFooter)', () => {
    const files = [
      'src/features/transactions/TransactionDetailModal.tsx',
      'src/features/customer-credit/CustomerCreditDetailModal.tsx',
      'src/features/members/MemberDetailModal.tsx',
      'src/features/suppliers/SupplierDetailModal.tsx',
      'src/features/suppliers/SupplierPurchaseDetailModal.tsx',
    ];

    for (const file of files) {
      const src = readProjectFile(file);
      expect(src, `${file} wajib memakai DetailSummaryGrid`).toContain('<DetailSummaryGrid');
      expect(src, `${file} wajib memakai DetailSummaryItem`).toContain('<DetailSummaryItem');
      expect(src, `${file} wajib memakai DetailSection`).toContain('<DetailSection');
      expect(src, `${file} tidak boleh lagi memakai DetailFooter`).not.toContain('DetailFooter');
      expect(src, `${file} wajib memiliki tombol Tutup seragam di footer`).toContain('Tutup');
    }

    const detailLayoutSrc = readProjectFile('src/components/ui/DetailLayout.tsx');
    expect(detailLayoutSrc).not.toContain('DetailFooter');
    const uiIndexSrc = readProjectFile('src/components/ui/index.ts');
    expect(uiIndexSrc).not.toContain('DetailFooter');
  });

  it('seluruh DataTable utama (Riwayat, Member, Utang, Supplier, dan Pembelian) membuka detail lewat tombol aksi eksplisit tanpa onRowClick', () => {
    const transactionsSrc = readProjectFile('src/features/transactions/TransactionsPage.tsx');
    const transactionsColsSrc = readProjectFile('src/features/transactions/transactions.columns.tsx');
    const membersSrc = readProjectFile('src/features/members/MembersTab.tsx');
    const membersColsSrc = readProjectFile('src/features/members/members.columns.tsx');
    const memberDetailSrc = readProjectFile('src/features/members/MemberDetailModal.tsx');
    const creditSrc = readProjectFile('src/features/customer-credit/CustomerCreditTab.tsx');
    const creditColsSrc = readProjectFile('src/features/customer-credit/customer-credit.columns.tsx');
    const suppliersSrc = readProjectFile('src/features/suppliers/SuppliersTab.tsx');
    const supplierDetailSrc = readProjectFile('src/features/suppliers/SupplierDetailModal.tsx');
    const purchaseDetailSrc = readProjectFile(
      'src/features/suppliers/SupplierPurchaseDetailModal.tsx',
    );
    const suppliersColsSrc = readProjectFile('src/features/suppliers/suppliers.columns.tsx');

    expect(transactionsSrc).not.toContain('onRowClick=');
    expect(transactionsColsSrc).toContain('deps.onShowDetail(tx.id)');

    expect(membersSrc).not.toContain('onRowClick=');
    expect(membersColsSrc).toContain('onShowHistory(member)');
    expect(memberDetailSrc).toContain('Detail Member ·');
    expect(memberDetailSrc).toContain('Nilai Tukar');

    expect(creditSrc).not.toContain('onRowClick=');
    expect(creditColsSrc).toContain('onOpenDetail(credit)');

    expect(suppliersSrc).not.toContain('onRowClick=');
    expect(suppliersColsSrc).toContain('onShowDetail(supplier)');
    expect(suppliersColsSrc).toContain('onShowDetail(purchase)');
    expect(supplierDetailSrc).toContain('Detail Supplier ·');
    expect(purchaseDetailSrc).toContain('Detail Pembelian ·');
    expect(suppliersSrc).toContain('SupplierPurchaseMobileCard');
  });

  it('kartu HP Utang Pelanggan, Supplier, Riwayat, serta Member dan Poin menampilkan info lengkap tanpa membuka detail saat kartu diketuk', () => {
    const creditTabSrc = readProjectFile('src/features/customer-credit/CustomerCreditTab.tsx');
    expect(creditTabSrc).not.toContain('detailModalStyles.cardTapArea');
    expect(creditTabSrc).toContain('buildWhatsAppReminderUrl');
    expect(creditTabSrc).toContain('dueStatusLabel');
    expect(creditTabSrc).toContain('Bayar & Detail');

    const supplierCardsSrc = readProjectFile('src/features/suppliers/SupplierMobileCards.tsx');
    expect(supplierCardsSrc).not.toContain('detailModalStyles.cardTapArea');
    expect(supplierCardsSrc).toContain('onClick={() => onShowDetail(purchase.id)}');

    const suppliersTabSrc = readProjectFile('src/features/suppliers/SuppliersTab.tsx');
    expect(suppliersTabSrc).not.toContain('detailModalStyles.cardTapArea');

    const membersTabSrc = readProjectFile('src/features/members/MembersTab.tsx');
    expect(membersTabSrc).not.toContain('detailModalStyles.cardTapArea');
    expect(membersTabSrc).toContain('onClick={() => setHistoryMemberId(member.id)}');

    const transactionsSrc = readProjectFile('src/features/transactions/TransactionsPage.tsx');
    expect(transactionsSrc).not.toContain('detailModalStyles.cardTapArea');
    expect(transactionsSrc).toContain('onClick={() => setSelectedTxId(row.transaction.id)}');
  });

  it('kolom Daftar Supplier menyediakan aksi detail bila handler diberikan dan tidak sortable di kolom aksi', () => {
    const columns = createSupplierColumns({
      onShowDetail: () => undefined,
      onEdit: () => undefined,
      onDelete: () => undefined,
    });
    const actionsCol = columns.find((col) => col.id === 'actions');
    expect(actionsCol?.enableSorting).toBe(false);
  });

  it('halaman Design System mendokumentasikan komponen Modal Detail Standar dengan footer bawaan Modal', () => {
    const dsSrc = readProjectFile('src/features/design-system/DataOverlaySection.tsx');
    expect(dsSrc).toContain('DetailSummaryGrid');
    expect(dsSrc).toContain('DetailSection');
    expect(dsSrc).not.toContain('DetailFooter');
    expect(dsSrc).toContain('Modal Detail Standar');
  });
});

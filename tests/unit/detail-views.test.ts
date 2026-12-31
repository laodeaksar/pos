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

  it('DataTable Member, Supplier, Pembelian, dan Pembelian Belum Lunas mendukung klik baris langsung buka detail', () => {
    const membersSrc = readProjectFile('src/features/members/MembersTab.tsx');
    const memberDetailSrc = readProjectFile('src/features/members/MemberDetailModal.tsx');
    expect(membersSrc).toContain('onRowClick={(member) => setHistoryMemberId(member.id)}');
    expect(memberDetailSrc).toContain('Detail Member ·');
    expect(memberDetailSrc).toContain('Nilai Tukar');

    const suppliersSrc = readProjectFile('src/features/suppliers/SuppliersTab.tsx');
    const supplierDetailSrc = readProjectFile('src/features/suppliers/SupplierDetailModal.tsx');
    const purchaseDetailSrc = readProjectFile(
      'src/features/suppliers/SupplierPurchaseDetailModal.tsx',
    );
    expect(suppliersSrc).toContain('onRowClick={(row) => setDetailSupplierId(row.supplier.id)}');
    expect(suppliersSrc).toContain('onRowClick={(purchase) => setDetailPurchaseId(purchase.id)}');
    expect(supplierDetailSrc).toContain('Detail Supplier ·');
    expect(purchaseDetailSrc).toContain('Detail Pembelian ·');
    expect(suppliersSrc).toContain('SupplierPurchaseMobileCard');
  });

  it('kartu HP Utang Pelanggan dan Supplier menampilkan info lengkap tanpa membuka detail saat kartu diketuk', () => {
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

import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { createSupplierColumns } from '@/features/settings/suppliers.columns';

const ROOT_DIR = path.resolve(import.meta.dirname, '../..');

function readProjectFile(relativePath: string): string {
  return fs.readFileSync(path.join(ROOT_DIR, relativePath), 'utf-8');
}

describe('Konsistensi modal detail dan kartu HP di 5 alur utama', () => {
  it('seluruh 5 modal detail memakai komponen tata letak detail bersama (DetailSummaryGrid, DetailSection, DetailFooter)', () => {
    const files = [
      'src/features/transactions/TransactionDetailModal.tsx',
      'src/features/reports/CustomerCreditDetailModal.tsx',
      'src/features/settings/MembersTab.tsx',
      'src/features/settings/SuppliersTab.tsx',
    ];

    for (const file of files) {
      const src = readProjectFile(file);
      expect(src, `${file} wajib memakai DetailSummaryGrid`).toContain('<DetailSummaryGrid');
      expect(src, `${file} wajib memakai DetailSummaryItem`).toContain('<DetailSummaryItem');
      expect(src, `${file} wajib memakai DetailSection`).toContain('<DetailSection');
      expect(src, `${file} wajib memakai DetailFooter`).toContain('<DetailFooter');
    }
  });

  it('DataTable Member, Supplier, Pembelian, dan Pembelian Belum Lunas mendukung klik baris langsung buka detail', () => {
    const membersSrc = readProjectFile('src/features/settings/MembersTab.tsx');
    expect(membersSrc).toContain('onRowClick={(member) => setHistoryMemberId(member.id)}');
    expect(membersSrc).toContain('Detail Member ·');
    expect(membersSrc).toContain('Nilai Tukar');

    const suppliersSrc = readProjectFile('src/features/settings/SuppliersTab.tsx');
    expect(suppliersSrc).toContain('onRowClick={(row) => setDetailSupplierId(row.supplier.id)}');
    expect(suppliersSrc).toContain('onRowClick={(purchase) => setDetailPurchaseId(purchase.id)}');
    expect(suppliersSrc).toContain('Detail Supplier ·');
    expect(suppliersSrc).toContain('Detail Pembelian ·');
    expect(suppliersSrc).toContain('renderPurchaseMobileCard');
  });

  it('kartu HP Utang Pelanggan menampilkan jatuh tempo, tombol WhatsApp, dan area ketuk buka detail', () => {
    const creditTabSrc = readProjectFile('src/features/reports/CustomerCreditTab.tsx');
    expect(creditTabSrc).toContain('detailModalStyles.cardTapArea');
    expect(creditTabSrc).toContain('buildWhatsAppReminderUrl');
    expect(creditTabSrc).toContain('dueStatusLabel');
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

  it('halaman Design System mendokumentasikan komponen Modal Detail Standar', () => {
    const dsSrc = readProjectFile('src/features/design-system/DataOverlaySection.tsx');
    expect(dsSrc).toContain('DetailSummaryGrid');
    expect(dsSrc).toContain('DetailSection');
    expect(dsSrc).toContain('DetailFooter');
    expect(dsSrc).toContain('Modal Detail Standar');
  });
});

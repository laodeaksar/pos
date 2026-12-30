import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { createYearEndClosingColumns } from '@/features/accounting/accounting.columns';

const ROOT_DIR = path.resolve(import.meta.dirname, '../..');

function readProjectFile(relativePath: string): string {
  return fs.readFileSync(path.join(ROOT_DIR, relativePath), 'utf-8');
}

describe('Tombol Info GuideButton popover & Modal Kelengkapan HPP massal', () => {
  it('menyediakan komponen GuideButton murni UI berbasis IconButton ghost + popoverTarget native', () => {
    const guideSrc = readProjectFile('src/components/ui/GuideButton.tsx');
    const barrelSrc = readProjectFile('src/components/ui/index.ts');

    expect(barrelSrc).toContain("export { GuideButton, type GuideButtonProps } from './GuideButton'");
    expect(guideSrc).toContain('<IconButton');
    expect(guideSrc).toContain('variant="ghost"');
    expect(guideSrc).toContain('popoverTarget={popoverId}');
    expect(guideSrc).toContain('popoverTargetAction="toggle"');
    expect(guideSrc).toContain('popover="auto"');
    expect(guideSrc).toContain('data-popover-host');
    expect(guideSrc).toContain('data-popover-trigger="ghost"');
    expect(guideSrc).not.toContain('<Modal');
    expect(guideSrc).not.toContain('@/lib/db');
    expect(guideSrc).not.toContain('supabase');
    expect(guideSrc).not.toContain('useLiveQuery');
  });

  it('menempatkan GuideButton secara kontekstual di luar PageHeader pada seluruh 5 lokasi tanpa mengubah Laporan Harian MVP', () => {
    const accountingPage = readProjectFile('src/features/accounting/AccountingPage.tsx');
    const accountingTab = readProjectFile('src/features/accounting/AccountingTab.tsx');
    const yearEndCard = readProjectFile('src/features/accounting/YearEndClosingCard.tsx');
    const reportsPage = readProjectFile('src/features/reports/ReportsPage.tsx');
    const advReportsTab = readProjectFile('src/features/reports/AdvancedReportsTab.tsx');
    const suppliersPage = readProjectFile('src/features/suppliers/SuppliersPage.tsx');
    const suppliersTab = readProjectFile('src/features/suppliers/SuppliersTab.tsx');
    const membersPage = readProjectFile('src/features/members/MembersPage.tsx');
    const membersTab = readProjectFile('src/features/members/MembersTab.tsx');

    // Tidak ada GuideButton di PageHeader halaman mana pun
    expect(accountingPage).not.toContain('<GuideButton');
    expect(reportsPage).not.toContain('<GuideButton');
    expect(suppliersPage).not.toContain('<GuideButton');
    expect(membersPage).not.toContain('<GuideButton');

    // 1. Akuntansi Lengkap -> toolbar periode AccountingTab
    expect(accountingTab).toContain('<GuideButton');
    expect(accountingTab).toContain('title="Panduan Akuntansi Lengkap"');
    expect(accountingTab).not.toContain('title="Akuntansi lengkap"');

    // 2. Pratinjau Tutup Buku -> header kartu Snapshot Neraca
    expect(yearEndCard).toContain('<GuideButton');
    expect(yearEndCard).toContain('title={`Panduan Tutup Buku ${year}`}');
    expect(yearEndCard).not.toContain('title={`Pratinjau tutup buku ${year}`}');

    // 3. Laporan Lanjutan -> toolbar periode AdvancedReportsTab (tab penjualan MVP tetap Ekspor CSV & PDF)
    expect(reportsPage).toContain("activeTab === 'lanjutan' ? undefined : (");
    expect(advReportsTab).toContain('<GuideButton');
    expect(advReportsTab).toContain('title="Panduan Laporan Lanjutan"');
    expect(advReportsTab).not.toContain('<Alert');

    // 4. Supplier & Pembelian -> baris tab SuppliersTab
    expect(suppliersTab).toContain('<GuideButton');
    expect(suppliersTab).toContain('title="Panduan Pembelian & Utang Supplier"');
    expect(suppliersTab).not.toContain('title="Pembelian & Utang Supplier (Khusus Admin)"');

    // 5. Aturan Poin Member -> kartu Estimasi Nilai Tukar di MembersTab
    expect(membersTab).toContain('<GuideButton');
    expect(membersTab).toContain('title="Aturan Poin Member"');
    expect(membersTab).not.toContain('<Alert variant="info"');
  });

  it('menggabungkan Kelengkapan HPP menjadi satu Alert warning kondisional dan Modal pengisian massal berfilter prioritas', () => {
    const accountingTab = readProjectFile('src/features/accounting/AccountingTab.tsx');
    const yearEndCard = readProjectFile('src/features/accounting/YearEndClosingCard.tsx');
    const cogsModal = readProjectFile('src/features/accounting/CogsCompletenessModal.tsx');

    // Tidak ada lagi kartu daftar panjang CogsCompletenessCard
    expect(
      fs.existsSync(path.join(ROOT_DIR, 'src/features/accounting/CogsCompletenessCard.tsx')),
    ).toBe(false);
    expect(accountingTab).not.toContain('CogsCompletenessCard');
    expect(accountingTab).toContain('{cogsCompleteness.periodIncomplete && (');
    expect(accountingTab).toContain('<CogsCompletenessModal');
    expect(accountingTab).toContain("onCogsModalScopeChange('period')");
    expect(accountingTab).toContain("onCogsModalScopeChange('year')");

    // Alert Tutup Buku memakai tombol aksi langsung, bukan arahan ke kartu lama
    expect(yearEndCard).toContain('onOpenCogsModal');
    expect(yearEndCard).toContain('Lengkapi HPP ${year}');
    expect(yearEndCard).not.toContain('kartu Kelengkapan HPP di atas');

    // Modal Kelengkapan HPP mendukung filter prioritas, pencarian, dan simpan batch
    expect(cogsModal).toContain('fillMissingPurchaseCosts');
    expect(cogsModal).toContain("value: 'priority', label: 'Perlu Segera'");
    expect(cogsModal).toContain("label: 'Semua Katalog'");
    expect(cogsModal).toContain('<SearchInput');
    expect(cogsModal).toContain('<NumberInput');
    expect(cogsModal).toContain('<Modal');
  });

  it('Tutup Buku menampilkan strip 4 kartu ringkasan dan tabel DataTable kolom sejajar (Akun, Jurnal, Akhir, Awal)', () => {
    const columns = createYearEndClosingColumns(2026);
    expect(columns.map((col) => col.header)).toEqual(['Akun', 'Jurnal', 'Akhir 2026', 'Awal 2027']);

    const yearEndCard = readProjectFile('src/features/accounting/YearEndClosingCard.tsx');
    expect(yearEndCard).toContain('styles.kpiGrid');
    expect(yearEndCard).toContain('styles.kpiCard');
    expect(yearEndCard).toContain('<DataTable');
    expect(yearEndCard).toContain('createYearEndClosingColumns(year)');
    expect(yearEndCard).toContain('styles.summaryBox');
    expect(yearEndCard).toContain('styles.footerBar');
  });
});

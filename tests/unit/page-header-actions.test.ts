import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { computeActionMenuPosition } from '@/components/ui/ActionMenu';

const ROOT_DIR = path.resolve(import.meta.dirname, '../..');

function readProjectFile(relativePath: string): string {
  return fs.readFileSync(path.join(ROOT_DIR, relativePath), 'utf-8');
}

describe('Aksi PageHeader: Utang Pelanggan, Akuntansi (popoverTarget CSV) & Supplier (Modal)', () => {
  it('Utang Pelanggan hanya menampilkan tombol Catat Utang Manual di PageHeader', () => {
    const pageSrc = readProjectFile('src/features/reports/CustomerCreditPage.tsx');
    const tabSrc = readProjectFile('src/features/reports/CustomerCreditTab.tsx');

    expect(pageSrc).toContain('<PageHeader');
    expect(pageSrc).toContain('Catat Utang Manual');
    expect(tabSrc).not.toContain('setManualModalOpen(true)');
    expect(tabSrc).toContain('Reset Filter');
  });

  it('Akuntansi memindahkan Tambah Jurnal dan menu Ekspor CSV popoverTarget ke PageHeader', () => {
    const pageSrc = readProjectFile('src/features/reports/AccountingPage.tsx');
    const menuSrc = readProjectFile('src/features/reports/AccountingExportMenu.tsx');
    const tabSrc = readProjectFile('src/features/reports/AccountingTab.tsx');
    const analysisSrc = readProjectFile('src/features/reports/AccountingAnalysisPanel.tsx');

    expect(pageSrc).toContain('<PageHeader');
    expect(pageSrc).toContain('<AccountingExportMenu');
    expect(pageSrc).toContain('Tambah Jurnal');
    expect(pageSrc).toContain('generateJournalCsv');
    expect(pageSrc).toContain('generateProfitLossCsv');
    expect(pageSrc).toContain('generateBalanceSheetCsv');
    expect(pageSrc).toContain('generateAccountingAnalysisCsv');

    expect(menuSrc).toContain('popoverTarget={');
    expect(menuSrc).toContain('popover="auto"');
    expect(menuSrc).toContain('data-popover-menu=""');
    expect(menuSrc).toContain("data-anchor-menu={cssAnchor ? 'align-end' : undefined}");
    expect(menuSrc).toContain('useScrollLock(');
    expect(menuSrc).toContain('useFloatingAnchor(');
    expect(menuSrc).toContain('Jurnal Umum');
    expect(menuSrc).toContain('Laba Rugi');
    expect(menuSrc).toContain('Neraca Sederhana');
    expect(menuSrc).toContain('Analisa Keuangan');

    expect(tabSrc).not.toContain('Ekspor CSV');
    expect(tabSrc).not.toContain('Tambah Jurnal');
    expect(analysisSrc).not.toContain('Ekspor CSV');
  });

  it('Supplier & Pembelian berada di route /supplier, menu navigasi Admin, dan memakai Modal dengan tombol dinamis di PageHeader', () => {
    const pageSrc = readProjectFile('src/features/settings/SuppliersPage.tsx');
    const settingsSrc = readProjectFile('src/features/settings/SettingsPage.tsx');
    const shellSrc = readProjectFile('src/components/layout/WorkspaceShell.tsx');
    const suppliersSrc = readProjectFile('src/features/settings/SuppliersTab.tsx');

    expect(pageSrc).toContain('<FeatureRouteGuard');
    expect(pageSrc).toContain('featureKey="supplier_purchases"');
    expect(pageSrc).toContain('<PageHeader');
    expect(pageSrc).toContain('Tambah Supplier');
    expect(pageSrc).toContain('Catat Pembelian');
    expect(pageSrc).toContain('Bayar Utang');
    expect(pageSrc).toContain('onSectionChange={setActiveSection}');
    expect(pageSrc).toContain('actionRequest={actionRequest}');

    expect(shellSrc).toContain("to: '/supplier'");
    expect(shellSrc).toContain("label: 'Supplier & Pembelian'");
    expect(shellSrc).toContain('isAdmin && supplierEnabled');

    expect(settingsSrc).toContain('legacyPengaturanRedirect');
    expect(settingsSrc).not.toContain('SuppliersTab');

    const formModalMatches = suppliersSrc.match(/<FormModal/g) ?? [];
    expect(formModalMatches.length).toBe(3);
    expect(suppliersSrc).toContain('<Modal');
    expect(suppliersSrc).not.toContain('<form');
    expect(suppliersSrc).toContain("title={editingId ? 'Ubah Supplier' : 'Tambah Supplier'}");
    expect(suppliersSrc).toContain('title="Catat Pembelian Supplier"');
    expect(suppliersSrc).toContain('title="Bayar Utang Supplier"');
    expect(suppliersSrc).toContain('Detail Pembelian');
  });

  it('Produk & Stok menyatukan 4 aksi sekunder Admin ke ActionMenu popover (2 tombol total) dan menampilkan tombol langsung Daftar Restok untuk Kasir', () => {
    const pageSrc = readProjectFile('src/features/products/ProductsPage.tsx');
    const menuSrc = readProjectFile('src/components/ui/ActionMenu.tsx');

    expect(pageSrc).toContain('<PageHeader');
    expect(pageSrc).toContain('<ActionMenu');
    expect(pageSrc).toContain('Tambah Produk');
    expect(pageSrc).toContain("id: 'restock'");
    expect(pageSrc).toContain("label: 'Daftar Restok'");
    expect(pageSrc).toContain("id: 'categories'");
    expect(pageSrc).toContain("label: 'Kategori'");
    expect(pageSrc).toContain("id: 'bundles'");
    expect(pageSrc).toContain("label: 'Paket Promo'");
    expect(pageSrc).toContain("id: 'price-labels'");
    expect(pageSrc).toContain("label: 'Cetak Label'");
    expect(pageSrc).toContain('Daftar Restok ({formatNumberId(restockItems.length)})');

    const headerMatch = pageSrc.match(/<PageHeader[\s\S]*?actions=\{([\s\S]*?)\}\s*\/>/);
    expect(headerMatch).not.toBeNull();
    const actionsBlock = headerMatch?.[1] ?? '';
    const adminBranch = actionsBlock.split(') : (')[0] ?? '';
    const adminButtons = adminBranch.match(/<Button\b/g) ?? [];
    const adminMenus = adminBranch.match(/<ActionMenu\b/g) ?? [];
    expect(adminButtons).toHaveLength(1);
    expect(adminMenus).toHaveLength(1);

    expect(menuSrc).toContain('popoverTarget={');
    expect(menuSrc).toContain('popover="auto"');
    expect(menuSrc).toContain('data-popover-host=""');
    expect(menuSrc).toContain("data-popover-trigger={variant === 'ghost' ? 'ghost' : 'button'}");
    expect(menuSrc).toContain('data-popover-menu=""');
    expect(menuSrc).toContain("data-anchor-menu={cssAnchor ? 'align-end' : undefined}");
    expect(menuSrc).toContain('useScrollLock(');
    expect(menuSrc).toContain('useFloatingAnchor(');
    expect(menuSrc).toContain('MoreHorizontal');
  });

  it('computeActionMenuPosition meratakan kanan tombol pemicu, menjaga batas layar, dan membuka ke atas bila ruang bawah sempit', () => {
    const below = computeActionMenuPosition(
      { top: 100, bottom: 144, left: 320, width: 44 },
      { width: 400, height: 800, offsetTop: 0, offsetLeft: 0, layoutWidth: 400, layoutHeight: 800 },
      224,
      192,
    );
    expect(below.width).toBe(224);
    expect(below.left).toBe(140); // 320 + 44 - 224
    expect(below.top).toBe(150); // 144 + 6

    const above = computeActionMenuPosition(
      { top: 700, bottom: 744, left: 320, width: 44 },
      { width: 400, height: 800, offsetTop: 0, offsetLeft: 0, layoutWidth: 400, layoutHeight: 800 },
      224,
      192,
    );
    expect(above.top).toBe(502); // 700 - 192 - 6

    const clamped = computeActionMenuPosition(
      { top: 100, bottom: 144, left: 16, width: 44 },
      { width: 320, height: 640, offsetTop: 0, offsetLeft: 0, layoutWidth: 320, layoutHeight: 640 },
      224,
      192,
    );
    expect(clamped.left).toBe(12); // tidak pernah keluar tepi kiri
  });
});


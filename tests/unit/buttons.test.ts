import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { u } from '@/styles/utilities';

const ROOT_DIR = path.resolve(import.meta.dirname, '../..');

function readProjectFile(relativePath: string): string {
  return fs.readFileSync(path.join(ROOT_DIR, relativePath), 'utf-8');
}

describe('IconButton shape (square/circle) & standardisasi tombol aplikasi', () => {
  it('mendukung prop shape square (bawaan) dan circle pada IconButton serta mengekspor IconButtonShape', () => {
    const iconBtnSrc = readProjectFile('src/components/ui/IconButton.tsx');
    expect(iconBtnSrc).toContain("export type IconButtonShape = 'square' | 'circle'");
    expect(iconBtnSrc).toContain("shape = 'square'");
    expect(iconBtnSrc).toContain('u.btn_square');
    expect(iconBtnSrc).toContain('u.btn_circle');

    const barrelSrc = readProjectFile('src/components/ui/index.ts');
    expect(barrelSrc).toContain('IconButtonShape');

    const controlsSrc = readProjectFile('src/styles/controls/button.ts');
    expect(controlsSrc).toContain('borderStartStartRadius: "9999px"');
    expect(controlsSrc).toContain('borderEndEndRadius: "9999px"');
    expect(u.btn_circle).toBeDefined();
    expect(u.btn_square).toBeDefined();
  });

  it('menerapkan IconButton shape="circle" pada tombol tutup dan tombol di dalam kolom input', () => {
    for (const file of [
      'src/components/ui/Modal.tsx',
      'src/components/ui/Toast.tsx',
      'src/components/ui/SearchInput.tsx',
      'src/components/ui/PasswordInput.tsx',
    ]) {
      const src = readProjectFile(file);
      expect(src, `${file} harus memakai IconButton`).toContain('<IconButton');
      expect(src, `${file} harus menerapkan shape="circle"`).toContain('shape="circle"');
    }

    // Toast, SearchInput, PasswordInput tidak lagi memakai elemen <button manual
    for (const file of [
      'src/components/ui/Toast.tsx',
      'src/components/ui/SearchInput.tsx',
      'src/components/ui/PasswordInput.tsx',
    ]) {
      expect(readProjectFile(file), `${file} tidak boleh memakai <button manual`).not.toContain('<button');
    }
  });

  it('mengganti seluruh tombol aksi standar dengan IconButton atau Button tanpa menyisakan tombol manual', () => {
    const standardMigratedFiles = [
      'src/features/transactions/RefundModal.tsx',
      'src/features/pos/CartItemRow.tsx',
      'src/features/pos/CashierPage.tsx',
      'src/features/pos/CashierCatalogSection.tsx',
      'src/features/pos/CashierCartPanel.tsx',
      'src/features/pos/CashierCartSidebar.tsx',
      'src/features/pos/CashierMobileCart.tsx',
      'src/features/pos/CashierModals.tsx',
      'src/features/products/StockAdjustmentModal.tsx',
      'src/components/layout/AppShell.tsx',
      'src/components/layout/WorkspaceShell.tsx',
    ];

    for (const file of standardMigratedFiles) {
      const src = readProjectFile(file);
      expect(src, `${file} tidak boleh memiliki <button manual`).not.toContain('<button');
    }

    // PaymentModal mempertahankan kartu metode bayar ber-role="radio", sementara tombol nominal cepat memakai Button
    const paymentSrc = readProjectFile('src/features/pos/PaymentModal.tsx');
    expect(paymentSrc).toContain('<Button');
    expect(paymentSrc.match(/<button\b/g)?.length ?? 0).toBe(1);
    expect(paymentSrc).toContain('role="radio"');
  });

  it('menyelaraskan baris item dan ringkasan total RefundModal dengan desain Keranjang', () => {
    const refundSrc = readProjectFile('src/features/transactions/RefundModal.tsx');
    expect(refundSrc).toContain('u.list_item_py_3_tight');
    expect(refundSrc).toContain('divide-y divide-base-300/80');
    expect(refundSrc).toContain('size="sm"');
    expect(refundSrc).toContain('variant="outline"');
    expect(refundSrc).toContain('Trash2');
    expect(refundSrc).toContain('Nolkan refund ');
    expect(refundSrc).toContain('Total Refund');
    expect(refundSrc).toContain('u.text_2xl');
    expect(refundSrc).toContain('<Alert variant="warning">');
  });

  it('menjaga Button ikon-saja di mobile berbentuk persegi simetris tanpa celah spasi tersisa', () => {
    const buttonSrc = readProjectFile('src/components/ui/Button.tsx');
    const buttonStylesSrc = readProjectFile('src/styles/controls/button.ts');
    expect(buttonSrc).toContain('iconOnlyOnMobile?: boolean');
    expect(buttonSrc).not.toContain('<span>{children}</span>');
    expect(buttonSrc).toContain('buttonResponsiveStyles');
    expect(buttonStylesSrc).toContain('gap: {\n      default: "0"');
    expect(buttonStylesSrc).toContain('paddingLeft: {\n      default: "0"');
    expect(buttonSrc).toContain('u.combo_hidden_sm_inline');

    const dataTableSrc = readProjectFile('src/components/ui/DataTable.tsx');
    expect(dataTableSrc).toContain('iconOnlyOnMobile');
  });
});



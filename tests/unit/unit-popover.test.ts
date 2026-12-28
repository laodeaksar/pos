import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { computeGhostPopoverPosition } from '@/components/ui/GhostPopoverSelect';
import { formatQuantityAsContainer } from '@/lib/pack';
import {
  baseUnitButtonLabel,
  packContainerLabel,
  packSizeExamplePlaceholder,
} from '@/lib/unit';

const ROOT_DIR = path.resolve(import.meta.dirname, '../..');

function readFile(relativePath: string): string {
  return fs.readFileSync(path.join(ROOT_DIR, relativePath), 'utf-8');
}

describe('GhostPopoverSelect & label kemasan dinamis Produk & Stok', () => {
  it('memetakan satuan dasar ke nama kemasan, label tombol kapital awal, dan contoh isi', () => {
    expect(packContainerLabel('pcs')).toBe('Pack');
    expect(packContainerLabel('kg')).toBe('Karung');
    expect(packContainerLabel('butir')).toBe('Rak');
    expect(packContainerLabel('liter')).toBe('Jerigen');
    expect(packContainerLabel(undefined)).toBe('Pack');
    expect(packContainerLabel(null)).toBe('Pack');

    expect(baseUnitButtonLabel('pcs')).toBe('Pcs');
    expect(baseUnitButtonLabel('kg')).toBe('Kg');
    expect(baseUnitButtonLabel('butir')).toBe('Butir');
    expect(baseUnitButtonLabel('liter')).toBe('Liter');
    expect(baseUnitButtonLabel(undefined)).toBe('Pcs');

    expect(packSizeExamplePlaceholder('pcs')).toBe('Contoh: 12');
    expect(packSizeExamplePlaceholder('kg')).toBe('Contoh: 25');
    expect(packSizeExamplePlaceholder('butir')).toBe('Contoh: 30');
    expect(packSizeExamplePlaceholder('liter')).toBe('Contoh: 5');

    expect(formatQuantityAsContainer(25, 25, 'kg')).toBe('1 karung');
    expect(formatQuantityAsContainer(30, 25, 'kg')).toBe('1 karung + 5 kg');
    expect(formatQuantityAsContainer(60, 30, 'butir')).toBe('2 rak');
    expect(formatQuantityAsContainer(7, 5, 'liter')).toBe('1 jerigen + 2 liter');
    expect(formatQuantityAsContainer(24, 12, 'pcs')).toBe('2 pack');
    expect(formatQuantityAsContainer(5, null, 'butir')).toBe('5 butir');
  });

  it('menghitung posisi popover rata kanan terhadap pemicu dan membalik ke atas bila ruang bawah sempit', () => {
    const below = computeGhostPopoverPosition({
      triggerRect: { top: 200, bottom: 232, left: 300, width: 48 },
      viewportHeight: 700,
      viewportWidth: 400,
      optionCount: 4,
    });
    expect(below.placement).toBe('bottom');
    expect(below.top).toBe(238);
    expect(below.width).toBe(96);
    expect(below.left).toBe(252);

    const above = computeGhostPopoverPosition({
      triggerRect: { top: 620, bottom: 652, left: 300, width: 48 },
      viewportHeight: 700,
      viewportWidth: 400,
      optionCount: 4,
    });
    expect(above.placement).toBe('top');
    expect(above.bottom).toBeGreaterThan(0);
  });

  it('GhostPopoverSelect memakai button ghost popoverTarget tanpa ikon chevron maupun centang', () => {
    const code = readFile('src/components/ui/GhostPopoverSelect.tsx');

    expect(code).toContain('popoverTarget={canInvokePopover ? popoverId : undefined}');
    expect(code).toContain("popoverTargetAction={canInvokePopover ? 'toggle' : undefined}");
    expect(code).toContain("popover={popoverMode ? 'auto' : undefined}");
    expect(code).toContain("data-anchor-menu={cssAnchor ? 'align-end' : undefined}");
    expect(code).toContain('u.btn_ghost');
    expect(code).toContain('useScrollLock(open, menuRef)');
    expect(code).toContain('useFloatingAnchor');

    // Sesuai keputusan PO: tombol hanya teks satuan aktif tanpa ikon panah, daftar tanpa centang
    expect(code).not.toContain('ChevronDown');
    expect(code).not.toContain('Check');
    expect(code).not.toMatch(/\bborder\s*:/);
    expect(code).not.toContain('@/lib/db');
  });

  it('ProductFormModal mengganti Select satuan dengan GhostPopoverSelect dan melabeli kemasan secara dinamis', () => {
    const formCode = readFile('src/features/products/ProductFormModal.tsx');

    expect(formCode).toContain('<GhostPopoverSelect');
    expect(formCode).toContain('packContainerLabel(currentBaseUnit)');
    expect(formCode).toContain('label={`Isi per ${containerLabel}`}');
    expect(formCode).toContain('label={`Harga per ${containerLabel}`}');
    expect(formCode).toContain('label={`Diskon ${containerLabel} %`}');
    expect(formCode).toContain('placeholder={packSizeExamplePlaceholder(currentBaseUnit)}');
    expect(formCode).not.toContain('label="Isi per Pack"');
    expect(formCode).not.toContain('label="Harga per Pack"');
    expect(formCode).not.toContain('label="Diskon Pack %"');

    const discountCode = readFile('src/features/products/ProductDiscountModal.tsx');
    expect(discountCode).toContain('packContainerLabel(baseUnit)');
    expect(discountCode).toContain('title={`Atur Diskon ${containerLabel}`}');

    const columnsCode = readFile('src/features/products/products.columns.tsx');
    expect(columnsCode).toContain('packContainerLabel(productBaseUnit(p))');
  });

  it('CartItemRow memakai satu tombol pengalih satuan tunggal dan label kemasan dinamis pada baris keranjang', () => {
    const cartRowCode = readFile('src/features/pos/CartItemRow.tsx');

    expect(cartRowCode).toContain('baseUnitButtonLabel(baseUnit)');
    expect(cartRowCode).toContain('packContainerLabel(baseUnit)');
    expect(cartRowCode).toContain('formatQuantityAsContainer(item.quantity, packSize, baseUnit)');
    expect(cartRowCode).toContain("variant={packPricing.isPackSale ? 'primary' : 'outline'}");
    expect(cartRowCode).toContain(
      "onClick={() => onToggleSaleUnit(packPricing.isPackSale ? 'pcs' : 'pack')}",
    );
    expect(cartRowCode).toContain('{packPricing.isPackSale ? containerLabel : baseUnitLabel}');
    expect(cartRowCode).toContain('`${packPricing.packCount} ${containerLabelLower}`');
    expect(cartRowCode).toContain('(Harga ${containerLabel})');
    expect(cartRowCode).not.toContain('role="group"');
    expect(cartRowCode).not.toContain('<button');
  });
});

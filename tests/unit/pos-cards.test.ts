import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT_DIR = process.cwd();

function readProjectFile(relPath: string): string {
  return fs.readFileSync(path.join(ROOT_DIR, relPath), 'utf-8');
}

describe('Kartu katalog & pemecahan modular layar Kasir', () => {
  it('mengunci tinggi baris atas ProductCard (h-6 + items-center) agar product.name tidak bergeser saat quantityInCart muncul', () => {
    const src = readProjectFile('src/features/pos/ProductCard.tsx');

    expect(src).toContain('u.flex_between, u.gap_2, u.h_6');
    expect(src).toContain('u.min_w_0, u.flex_1, u.text_xs, u.text_base_content_50');
    expect(src).toContain('quantityInCart > 0 && (');
  });

  it('menyelaraskan gaya, status terpilih, tombol tambah, dan badge jumlah BundleCard dengan ProductCard', () => {
    const src = readProjectFile('src/features/pos/BundleCard.tsx');
    const cardStylesSrc = readProjectFile('src/styles/controls/card.ts');

    expect(src).toContain('quantityInCart?: number');
    expect(src).toContain('catalogCardStyles');
    expect(cardStylesSrc).toContain('cardSelected:');
    expect(cardStylesSrc).toContain('cardIdle:');
    expect(src).not.toContain('u.min_h_126px');
    expect(src).toContain('u.transition_colors');
    expect(src).toContain('u.cursor_pointer');
    expect(src).toContain('u.active_scale_0_99');
    expect(src).toContain('u.focus_ring');
    expect(src).toContain('u.flex_between, u.gap_2, u.h_6');
    expect(src).toContain('quantityInCart > 0 ? [styles.cardSelected, u.shadow_xs] : styles.cardIdle');
    expect(src).toContain('quantityInCart > 0 && (');
    expect(src).toContain('<Plus');
  });

  it('memecah CashierPage menjadi hook logika dan komponen katalog, keranjang, mobile bar, serta modal', () => {
    const cashierPage = readProjectFile('src/features/pos/CashierPage.tsx');
    const catalogSection = readProjectFile('src/features/pos/CashierCatalogSection.tsx');

    expect(cashierPage).toContain('useCashierController');
    expect(cashierPage).toContain('<CashierCatalogSection');
    expect(cashierPage).toContain('<CashierCartPanel');
    expect(cashierPage).toContain('<CashierCartSidebar');
    expect(cashierPage).toContain('<CashierMobileCart');
    expect(cashierPage).toContain('<CashierModals');

    expect(catalogSection).toContain('<BundleCard');
    expect(catalogSection).toContain('quantityInCart={quantityByBundleId.get(bundle.id) ?? 0}');
    expect(catalogSection).toContain('<ProductCard');
  });
});

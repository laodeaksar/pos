import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  DESIGN_SYSTEM_GROUPS,
  DESIGN_SYSTEM_SECTIONS,
  SAMPLE_BUNDLES,
  SAMPLE_PRODUCTS,
  SAMPLE_PRODUCT_MAP,
  SAMPLE_RECEIPT_DETAIL,
} from '@/features/design-system/fixtures';

const ROOT_DIR = process.cwd();

function readProjectFile(relPath: string): string {
  return fs.readFileSync(path.join(ROOT_DIR, relPath), 'utf-8');
}

describe('Halaman Design System publik (/design-system)', () => {
  it('terdaftar di rute publik di luar /_app sehingga dapat diakses tanpa login dan tanpa kunci PIN', () => {
    const routeSrc = readProjectFile('src/routes/design-system.tsx');
    expect(routeSrc).toContain("createFileRoute('/design-system')");
    expect(routeSrc).toContain('<DesignSystemPage');
    expect(routeSrc).not.toContain('WorkspaceShell');
    expect(routeSrc).not.toContain('PinLockScreen');

    // Polish unslop: tautan Design System dihapus dari login, rute tetap publik.
    const loginSrc = readProjectFile('src/features/auth/LoginPage.tsx');
    expect(loginSrc).not.toContain('to="/design-system"');
  });

  it('mencakup seluruh kategori fondasi, aksi/status, formulir, data/overlay, dan komponen POS', () => {
    const groupIds = new Set(DESIGN_SYSTEM_GROUPS.map((g) => g.id));
    expect(groupIds).toEqual(
      new Set([
        'fondasi',
        'aksi-status',
        'formulir',
        'navigasi-data',
        'overlay-umpan-balik',
        'komponen-pos',
      ]),
    );

    const uniqueIds = new Set(DESIGN_SYSTEM_SECTIONS.map((s) => s.id));
    expect(uniqueIds.size).toBe(DESIGN_SYSTEM_SECTIONS.length);
    for (const section of DESIGN_SYSTEM_SECTIONS) {
      expect(groupIds.has(section.group)).toBe(true);
      expect(section.keywords.length).toBeGreaterThan(0);
    }

    // Pastikan fixture POS valid dan konsisten untuk sandbox tanpa IndexedDB
    expect(SAMPLE_PRODUCTS.length).toBeGreaterThanOrEqual(3);
    for (const bundle of SAMPLE_BUNDLES) {
      for (const component of bundle.items) {
        expect(SAMPLE_PRODUCT_MAP.has(component.product_id)).toBe(true);
      }
    }
    expect(SAMPLE_RECEIPT_DETAIL.items.length).toBeGreaterThan(0);
  });

  it('tidak menyisakan tombol <button manual di seluruh modul Design System', () => {
    const files = [
      'src/features/design-system/DesignSystemPage.tsx',
      'src/features/design-system/FoundationsSection.tsx',
      'src/features/design-system/PrimitivesSection.tsx',
      'src/features/design-system/FormsSection.tsx',
      'src/features/design-system/DataOverlaySection.tsx',
      'src/features/design-system/PosShowcaseSection.tsx',
    ];
    for (const file of files) {
      const src = readProjectFile(file);
      expect(src, `${file} harus memakai Button/IconButton standar`).not.toContain('<button');
    }
  });
});

import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { u } from '@/styles/utilities';

const rootDir = process.cwd();

function readSrc(relPath: string): string {
  return fs.readFileSync(path.join(rootDir, relPath), 'utf8');
}

function listTsFiles(dirPath: string, out: string[] = []): string[] {
  for (const entry of fs.readdirSync(dirPath, { withFileTypes: true })) {
    const full = path.join(dirPath, entry.name);
    if (entry.isDirectory()) listTsFiles(full, out);
    else if (/\.(ts|tsx)$/.test(entry.name)) out.push(full);
  }
  return out;
}

describe('Konvensi penulisan properti StyleX (global longhand vs lokal ringkas)', () => {
  it('utilitas warna bingkai global di surfaces.ts dan blok misc global seragam memakai longhand 4 sisi', () => {
    const miscSrc = readSrc('src/styles/controls/misc.ts');
    const globalMiscBlock = miscSrc.split('export const designSystemStyles')[0] ?? miscSrc;
    const surfacesSrc = readSrc('src/styles/surfaces.ts');

    expect(globalMiscBlock).not.toMatch(/\bborderColor\s*:/);
    expect(surfacesSrc).not.toMatch(/\bborderColor\s*:/);
    expect(globalMiscBlock).toContain('borderTopColor: `${colors.error}`');
    expect(globalMiscBlock).toContain('borderLeftColor: `${colors.error}`');
  });

  it('override lokal di atas kontrol ber-longhand (Button/Alert) tetap menjaga longhand agar menang spesifisitas', () => {
    const menuStylesSrc = readSrc('src/styles/controls/menu.ts');
    const selectStylesSrc = readSrc('src/styles/controls/select.ts');
    const cardStylesSrc = readSrc('src/styles/controls/card.ts');

    // ActionMenu triggerOpen menimpa u.btn yang memakai borderTopColor..borderLeftColor
    expect(menuStylesSrc).toMatch(/triggerOpen:\s*\{\s*borderTopColor:\s*colors\.primary/);
    // GhostPopoverSelect trigger menimpa u.btn yang memakai paddingLeft/paddingRight
    expect(selectStylesSrc).toMatch(/trigger:\s*\{\s*paddingLeft:\s*"0\.5rem",\s*paddingRight:\s*"0\.5rem"/);
    // SuppliersTab compactAlert menimpa u.alert yang memakai paddingTop..paddingLeft
    expect(cardStylesSrc).toMatch(/compactAlert:\s*\{\s*paddingTop:\s*"0\.5rem"/);
    // AppShell desktopMenuBtnOpen & mobileNavBtnActive menimpa Button (border*Color, bg soft primary, warna teks primary)
    expect(menuStylesSrc).toMatch(
      /desktopMenuBtnOpen:\s*\{\s*borderTopColor:\s*`color-mix\(in oklab, \$\{colors\.primary\}/,
    );
    expect(menuStylesSrc).toMatch(
      /mobileNavBtnActive:\s*\{\s*borderTopColor:\s*`color-mix\(in oklab, \$\{colors\.primary\}/,
    );
    expect(menuStylesSrc).not.toMatch(/desktopMenuBtnOpen:[\s\S]*?backgroundColor:\s*colors\.primary\b/);
    expect(menuStylesSrc).not.toMatch(/mobileNavBtnActive:[\s\S]*?backgroundColor:\s*colors\.primary\b/);
  });

  it('gaya komponen/fitur berdiri sendiri di src/styles/controls memakai bentuk ringkas borderColor dan paddingBlock/paddingInline/marginInline', () => {
    const cardStylesSrc = readSrc('src/styles/controls/card.ts');
    const tableStylesSrc = readSrc('src/styles/controls/table.ts');
    const miscStylesSrc = readSrc('src/styles/controls/misc.ts');
    const designSystemBlock = miscStylesSrc.split('export const designSystemStyles')[1] ?? '';

    for (const exportName of [
      'catalogCardStyles',
      'loginPageStyles',
      'paymentMethodStyles',
      'bundleManagerStyles',
    ]) {
      const start = cardStylesSrc.indexOf(`export const ${exportName}`);
      expect(start, `${exportName} harus berada di src/styles/controls/card.ts`).toBeGreaterThan(-1);
      const nextExport = cardStylesSrc.indexOf('export const ', start + 1);
      const block = nextExport === -1 ? cardStylesSrc.slice(start) : cardStylesSrc.slice(start, nextExport);
      expect(block, `${exportName} memakai shorthand borderColor`).toContain('borderColor:');
      expect(block, `${exportName} tidak memakai longhand borderTopColor`).not.toContain('borderTopColor:');
    }

    expect(tableStylesSrc).toContain('paddingBlock:');
    expect(tableStylesSrc).toContain('paddingInline:');
    expect(designSystemBlock).toContain('marginInline: "auto"');
    expect(designSystemBlock).toContain('paddingInline: "1rem"');
  });

  it('tidak ada definisi stylex.create() atau stylex.keyframes() di luar src/styles/ dan utilitas gabungan tersedia di u', () => {
    const offenders: string[] = [];
    for (const folder of ['src/components', 'src/features', 'src/routes']) {
      for (const file of listTsFiles(path.join(rootDir, folder))) {
        const src = fs.readFileSync(file, 'utf8');
        if (/stylex\.(create|keyframes)\(/.test(src)) {
          offenders.push(path.relative(rootDir, file));
        }
      }
    }
    expect(offenders).toEqual([]);

    for (const key of [
      'center',
      'flex_center',
      'inline_flex_center',
      'flex_between',
      'flex_center_y',
      'inline_flex_center_y',
      'flex_col_box',
      'size_3',
      'size_3_5',
      'size_4',
      'size_5',
      'size_6',
      'size_7',
      'size_8',
      'size_9',
      'size_10',
      'size_11',
      'size_12',
      'focus_ring',
      'border_default',
      'border_t_default',
      'border_b_default',
      'line_through',
    ] as const) {
      expect(u[key], `u.${key} harus tersedia`).toBeDefined();
    }
  });
});

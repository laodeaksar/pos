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

/**
 * Ekstrak seluruh isi argumen dari fungsi selektor `:where(...)` atau `:is(...)`
 * dengan perhitungan kurung berimbang untuk memastikan tidak ada pseudo-element
 * ilegal (`::before`, `::after`, `::file-selector-button`, dll.) di dalamnya.
 */
function extractFunctionalSelectorArgs(css: string, fnName: 'where' | 'is'): string[] {
  const results: string[] = [];
  const token = `:${fnName}(`;
  let idx = css.indexOf(token);
  while (idx !== -1) {
    let depth = 1;
    let cursor = idx + token.length;
    while (cursor < css.length && depth > 0) {
      if (css[cursor] === '(') depth += 1;
      else if (css[cursor] === ')') depth -= 1;
      cursor += 1;
    }
    if (depth === 0) {
      results.push(css.slice(idx + token.length, cursor - 1));
    }
    idx = css.indexOf(token, cursor);
  }
  return results;
}

describe('Pola CSS modern: clamp(), :where(), dan :is()', () => {
  const stylesCss = readSrc('src/styles.css');

  it('memakai :where() berspesifisitas 0 untuk reset @layer base, default DataTable, dan utilitas relasi saudara', () => {
    expect(stylesCss).toContain(':where(h1, h2, h3, h4, h5, h6)');
    expect(stylesCss).toContain(':where(button, input, select, optgroup, textarea),');
    expect(stylesCss).toContain('[data-sx~="data-table"] :where(th, td)');
    expect(stylesCss).toContain('[data-sx~="data-table"] :where(thead, tfoot)');
    expect(stylesCss).toContain(
      '[data-sx~="data-table"] :where(thead tr, tbody tr:not(:last-child)) > :where(td, th)',
    );
    expect(stylesCss).toContain(':where(input, select, textarea):disabled');
    expect(stylesCss).toContain('[data-sx~="space-y-4"] > :where(:not([hidden]) ~ :not([hidden]))');
    expect(stylesCss).toContain('[data-sx~="divide-y"] > :where(:not([hidden]) ~ :not([hidden]))');
  });

  it('memakai :is() untuk meringkas selektor berulang di validator, kunci scroll, dialog, popover, @starting-style, dan cetak', () => {
    expect(stylesCss).toContain('[data-sx~="validator"]:is(');
    expect(stylesCss).toContain(
      '[data-sx~="validator"]:is(:user-invalid, :has(:user-invalid)) ~ [data-sx~="validator-hint"]',
    );
    expect(stylesCss).toContain(':is(html, body)[data-scroll-locked="true"]');
    expect(stylesCss).toContain('dialog:is(:focus, :focus-visible)');
    expect(stylesCss).toContain(
      'body:not(:is([data-print-mode="report"], [data-print-mode="labels"]))',
    );
    expect(stylesCss).toContain(
      '[data-popover-host]:has([popover]:popover-open) :is([data-popover-trigger="field"], [data-popover-trigger="button"])',
    );
    expect(stylesCss).toContain(':is([data-toast-item="true"], [data-floating-panel="down"])');
  });

  it('tidak pernah meletakkan pseudo-element (::*) di dalam :where() atau :is() (CSS Selectors Level 4)', () => {
    const whereArgs = extractFunctionalSelectorArgs(stylesCss, 'where');
    const isArgs = extractFunctionalSelectorArgs(stylesCss, 'is');

    expect(whereArgs.length).toBeGreaterThanOrEqual(10);
    expect(isArgs.length).toBeGreaterThanOrEqual(8);

    for (const arg of [...whereArgs, ...isArgs]) {
      expect(arg, `Pseudo-element terlarang di dalam :where()/:is(): ${arg}`).not.toMatch(/::[a-z-]+/i);
    }
  });

  it('tidak memakai :where() atau :is() di dalam modul StyleX (hanya di styles.css)', () => {
    const styleFiles = listTsFiles(path.join(rootDir, 'src/styles'));
    const offenders: string[] = [];
    for (const file of styleFiles) {
      const src = fs.readFileSync(file, 'utf8');
      if (/:(where|is)\(/.test(src)) {
        offenders.push(path.relative(rootDir, file));
      }
    }
    expect(offenders).toEqual([]);
  });

  it('menerapkan clamp() skala fluida tipis yang aman zoom (rem + vw) pada judul, padding wadah, dan batas ukuran overlay', () => {
    const responsiveSrc = readSrc('src/styles/responsive.ts');
    const spacingSrc = readSrc('src/styles/spacing.ts');
    const modalStylesSrc = readSrc('src/styles/controls/modal.ts');
    const menuStylesSrc = readSrc('src/styles/controls/menu.ts');
    const calendarStylesSrc = readSrc('src/styles/controls/calendar.ts');
    const toastStylesSrc = readSrc('src/styles/controls/toast.ts');
    const modalComponentSrc = readSrc('src/components/ui/Modal.tsx');

    // Tipografi judul halaman & modal memakai clamp(min, rem + vw, max) agar patuh zoom 200%
    expect(responsiveSrc).toMatch(/combo_text_xl_sm_text_2xl:[\s\S]*?fontSize:\s*"clamp\([^)]*rem\b[^)]*\+[^)]*vw\b[^)]*\)"/);
    expect(responsiveSrc).toMatch(
      /combo_text_base_sm_text_lg_leading_snug:[\s\S]*?fontSize:\s*"clamp\([^)]*rem\b[^)]*\+[^)]*vw\b[^)]*\)"/,
    );

    // Pastikan tidak ada fontSize clamp() yang hanya memakai vw murni tanpa rem/em
    const fontClampMatches = [...responsiveSrc.matchAll(/fontSize:\s*"clamp\(([^)]+)\)"/g)];
    expect(fontClampMatches.length).toBeGreaterThanOrEqual(2);
    for (const match of fontClampMatches) {
      const preferred = match[1]?.split(',')[1] ?? '';
      expect(preferred, `clamp() fontSize wajib menggabungkan rem + vw: ${match[0]}`).toContain('rem');
    }

    // Padding fluida untuk Card, Modal, dan AppShell main content
    expect(responsiveSrc).toMatch(/combo_card_body_p_4_sm_p_5:[\s\S]*?paddingTop:\s*"clamp\(/);
    expect(spacingSrc).toContain('modal_px_fluid:');
    expect(spacingSrc).toContain('modal_py_fluid:');
    expect(u.modal_px_fluid).toBeDefined();
    expect(u.modal_py_fluid).toBeDefined();
    expect(modalComponentSrc).toContain('u.modal_px_fluid');
    expect(modalComponentSrc).toContain('u.modal_py_fluid');
    expect(menuStylesSrc).toMatch(/mainContent:[\s\S]*?paddingInline:\s*"clamp\(/);
    expect(menuStylesSrc).toMatch(/mainContent:[\s\S]*?paddingTop:\s*"clamp\(/);

    // Wadah overlay (Modal desktop, GuideButton, Calendar, Toast, AccountingExportMenu, Anchor menu)
    expect(modalStylesSrc).toContain('maxHeight: "clamp(20rem, 88dvh, 47.5rem)"');
    expect(modalStylesSrc).toContain('width: "clamp(16rem, calc(100vw - 1.5rem), 22rem)"');
    expect(modalStylesSrc).toContain('maxHeight: "clamp(12rem, calc(100dvh - 2rem), 24rem)"');
    expect(calendarStylesSrc).toContain('width: "clamp(16.5rem, calc(100vw - 1.5rem), 18rem)"');
    expect(toastStylesSrc).toContain('width: "clamp(16rem, calc(100vw - 2rem), 22rem)"');
    expect(menuStylesSrc).toContain('width: "clamp(13.5rem, calc(100vw - 1.5rem), 15.5rem)"');
    expect(stylesCss).toContain('width: clamp(5.5rem, anchor-size(width), calc(100vw - 1.5rem));');
    expect(stylesCss).toContain('max-height: clamp(10rem, calc(100dvh - 1.5rem), 16rem);');
  });
});

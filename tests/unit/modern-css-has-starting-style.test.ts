import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const readSource = (relativePath: string) =>
  readFileSync(resolve(process.cwd(), relativePath), 'utf8');

describe('Optimasi CSS modern :has() dan @starting-style untuk meminimalkan JS', () => {
  const stylesCss = readSource('src/styles.css');

  it('menyediakan aturan :has() untuk input error, label error, dan validator-hint bersarang', () => {
    expect(stylesCss).toContain(
      '[data-field-control]:has(:user-invalid, [aria-invalid="true"]) [data-field-input]',
    );
    expect(stylesCss).toContain(
      '[data-field-control]:has(:user-invalid, [aria-invalid="true"]) [data-field-label]',
    );
    expect(stylesCss).toContain(
      '[data-field-control]:has([data-sx~="validator"]:user-invalid, [data-sx~="validator"] :user-invalid) [data-sx~="validator-hint"]',
    );
  });

  it('menyediakan aturan :has() untuk tombol hapus SearchInput, kunci scroll, dan status popover', () => {
    expect(stylesCss).toContain('[data-search-box]:has(input:placeholder-shown) [data-search-clear]');
    expect(stylesCss).toContain(
      'html:has(dialog[open], [popover][data-popover-menu]:popover-open, [data-overlay-lock="true"])',
    );
    expect(stylesCss).toContain(
      'body:has(dialog[open], [popover][data-popover-menu]:popover-open, [data-overlay-lock="true"])',
    );
    expect(stylesCss).toContain('[data-popover-host]:has([popover]:popover-open) [data-popover-trigger="field"]');
    expect(stylesCss).toContain('[data-popover-host]:has([popover]:popover-open) [data-popover-trigger="ghost"]');
    expect(stylesCss).toContain('[data-popover-host]:has([popover]:popover-open) [data-popover-trigger="button"]');
    expect(stylesCss).toContain('[data-popover-host]:has([popover]:popover-open) [data-popover-chevron]');
  });

  it('menggunakan @starting-style + allow-discrete 150ms di bawah prefers-reduced-motion: no-preference', () => {
    expect(stylesCss).toContain('@media (prefers-reduced-motion: no-preference)');
    expect(stylesCss).toContain('@starting-style');
    expect(stylesCss).toContain('overlay 150ms ease-out allow-discrete');
    expect(stylesCss).toContain('display 150ms ease-out allow-discrete');
    expect(stylesCss).toContain('dialog[open] > [data-modal-box]');
    expect(stylesCss).toContain('[popover][data-popover-menu]:popover-open');
    expect(stylesCss).toContain('[data-toast-item="true"]');
    expect(stylesCss).toContain('[data-field-error]');
    expect(stylesCss).toContain('[data-floating-panel="down"]');
    expect(stylesCss).toContain('[data-floating-panel="up"]');
    expect(stylesCss).toContain('[data-floating-backdrop]');
  });

  it('komponen input formulir menandai data-field-* dan membuang toggle kelas error JS ganda', () => {
    for (const file of [
      'src/components/ui/TextInput.tsx',
      'src/components/ui/NumberInput.tsx',
      'src/components/ui/PasswordInput.tsx',
    ]) {
      const src = readSource(file);
      expect(src).toContain('data-field-control');
      expect(src).toContain('data-field-label');
      expect(src).toContain('data-field-input');
      expect(src).toContain('data-field-error');
      expect(src).not.toContain('u.input_error');
    }

    const selectSrc = readSource('src/components/ui/Select.tsx');
    expect(selectSrc).toContain('data-field-control');
    expect(selectSrc).toContain('data-field-label');
    expect(selectSrc).toContain('data-field-input');
    expect(selectSrc).toContain('data-field-error');
    expect(selectSrc).not.toContain('u.select_trigger_error');
  });

  it('SearchInput menghapus state JS hasValue dan mengandalkan :has(input:placeholder-shown)', () => {
    const src = readSource('src/components/ui/SearchInput.tsx');
    expect(src).toContain('data-search-box');
    expect(src).toContain('data-search-clear');
    expect(src).toContain('data-floating-panel="down"');
    expect(src).not.toContain('hasValue');
    expect(src).not.toContain('setHasValue');
  });

  it('pemicu popover memakai data-popover-host dan membatasi kelas open JS untuk fallback saja', () => {
    const selectSrc = readSource('src/components/ui/Select.tsx');
    expect(selectSrc).toContain('data-popover-host');
    expect(selectSrc).toContain('data-popover-trigger="field"');
    expect(selectSrc).toContain('data-popover-chevron');
    expect(selectSrc).toContain('!popoverMode && open && u.select_trigger_open');

    const calendarSrc = readSource('src/components/ui/Calendar.tsx');
    expect(calendarSrc).toContain('data-popover-host');
    expect(calendarSrc).toContain('data-popover-trigger="field"');
    expect(calendarSrc).toContain('!popoverMode && open && u.calendar_trigger_open');

    const productFormSrc = readSource('src/features/products/ProductFormModal.tsx');
    expect(productFormSrc).toContain('data-popover-host');
    expect(productFormSrc).toContain('data-popover-trigger="ghost"');

    const guideBtnSrc = readSource('src/components/ui/GuideButton.tsx');
    expect(guideBtnSrc).toContain('data-popover-host');
    expect(guideBtnSrc).toContain('data-popover-trigger="ghost"');

    const exportMenuSrc = readSource('src/features/accounting/AccountingExportMenu.tsx');
    expect(exportMenuSrc).toContain('data-popover-host');
    expect(exportMenuSrc).toContain('data-popover-trigger="button"');
    expect(exportMenuSrc).toContain('data-popover-chevron');
    expect(exportMenuSrc).toContain('!popoverMode && open && styles.chevronOpen');

    const actionMenuSrc = readSource('src/components/ui/ActionMenu.tsx');
    expect(actionMenuSrc).toContain('data-popover-host');
    expect(actionMenuSrc).toContain(
      "data-popover-trigger={variant === 'ghost' ? 'ghost' : 'button'}",
    );
    expect(actionMenuSrc).toContain('!popoverMode && open && styles.triggerOpen');
  });

  it('overlay Modal, AppShell, PinLockScreen, dan Toast memasang penanda CSS deklaratif', () => {
    const modalSrc = readSource('src/components/ui/Modal.tsx');
    expect(modalSrc).toContain("data-modal-box={isCentered ? 'center' : 'responsive'}");

    const appShellSrc = readSource('src/components/layout/AppShell.tsx');
    expect(appShellSrc).toContain('data-floating-backdrop');
    expect(appShellSrc).toContain('data-overlay-lock="true"');
    expect(appShellSrc).toContain('data-floating-panel="down"');
    expect(appShellSrc).toContain('data-floating-panel="up"');

    const pinSrc = readSource('src/features/auth/PinLockScreen.tsx');
    expect(pinSrc).toContain('data-overlay-lock="true"');
    expect(pinSrc).toContain('data-floating-backdrop');

    const toastSrc = readSource('src/components/ui/Toast.tsx');
    expect(toastSrc).toContain('data-toast-item="true"');
  });
});

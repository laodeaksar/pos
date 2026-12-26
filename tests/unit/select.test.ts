import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { computeSelectMenuPosition } from '@/components/ui/Select';
import { hasAnchorGeometryChanged } from '@/lib/floating-anchor';

const ROOT_DIR = path.resolve(import.meta.dirname, '../..');

function readProjectFile(relativePath: string): string {
  return fs.readFileSync(path.join(ROOT_DIR, relativePath), 'utf-8');
}

describe('Custom Select dropdown & footer ringkas OfflineQueueModal', () => {
  it('membuka menu Select ke bawah bila ruang di bawah mencukupi', () => {
    const pos = computeSelectMenuPosition({
      triggerRect: { top: 120, bottom: 164, left: 40, width: 280 },
      viewportHeight: 800,
      viewportWidth: 1280,
      optionCount: 4,
    });

    expect(pos.placement).toBe('bottom');
    expect(pos.top).toBe(170);
    expect(pos.bottom).toBeUndefined();
    expect(pos.left).toBe(40);
    expect(pos.width).toBe(280);
    expect(pos.maxHeight).toBe(256);
  });

  it('membalik arah menu Select otomatis ke atas saat mendekati tepi bawah viewport atau modal', () => {
    const pos = computeSelectMenuPosition({
      triggerRect: { top: 680, bottom: 724, left: 24, width: 320 },
      viewportHeight: 760,
      viewportWidth: 390,
      optionCount: 5,
    });

    expect(pos.placement).toBe('top');
    expect(pos.bottom).toBe(86);
    expect(pos.top).toBeUndefined();
    expect(pos.left).toBe(24);
    expect(pos.width).toBe(320);
    expect(pos.maxHeight).toBe(256);
  });

  it('menjaga posisi horizontal menu tetap berada di dalam viewport sempit', () => {
    const pos = computeSelectMenuPosition({
      triggerRect: { top: 200, bottom: 244, left: 260, width: 200 },
      viewportHeight: 700,
      viewportWidth: 360,
      optionCount: 3,
    });

    expect(pos.left).toBe(148);
    expect(pos.width).toBe(200);
  });

  it('menjangkarkan menu Select tepat di atas pemicu saat keyboard menyusutkan visualViewport', () => {
    // Layout viewport 800px, tetapi keyboard menutup 340px bawah -> visualViewport 460px.
    // Pemicu di y=[360..404]: ruang bawah tinggal 38px -> flip ke atas, bottom diukur dari layoutViewportHeight (800 - 360 + 6 = 446).
    const pos = computeSelectMenuPosition({
      triggerRect: { top: 360, bottom: 404, left: 24, width: 320 },
      viewportHeight: 460,
      viewportWidth: 390,
      viewportOffsetTop: 0,
      viewportOffsetLeft: 0,
      layoutViewportHeight: 800,
      optionCount: 5,
    });

    expect(pos.placement).toBe('top');
    expect(pos.bottom).toBe(446);
    expect(pos.left).toBe(24);
    expect(pos.width).toBe(320);
    expect(pos.maxHeight).toBe(256);
  });

  it('mendeteksi perubahan geometri pemicu/viewport >= 0.5px dan mengabaikan noise sub-piksel', () => {
    const base = {
      top: 200,
      bottom: 244,
      left: 24,
      width: 300,
      viewportWidth: 390,
      viewportHeight: 760,
      viewportOffsetTop: 0,
      viewportOffsetLeft: 0,
      layoutHeight: 760,
      layoutWidth: 390,
    };

    expect(hasAnchorGeometryChanged(null, base)).toBe(true);
    expect(hasAnchorGeometryChanged(base, { ...base, top: 200.2, bottom: 244.2 })).toBe(false);
    expect(hasAnchorGeometryChanged(base, { ...base, top: 201, bottom: 245 })).toBe(true);
    expect(hasAnchorGeometryChanged(base, { ...base, viewportHeight: 500 })).toBe(true);
  });

  it('menggunakan native popoverTarget + popover="auto" dengan CSS Anchor Positioning, fallback portal/posisi, dan navigasi keyboard combobox', () => {
    const src = readProjectFile('src/components/ui/Select.tsx');
    expect(src).not.toContain('<select');
    expect(src).toContain('role="combobox"');
    expect(src).toContain('role="listbox"');
    expect(src).toContain('role="option"');
    expect(src).toContain('aria-selected={isSelected}');
    expect(src).toContain('<Check');
    expect(src).toContain('<ChevronDown');
    expect(src).toContain('popoverTarget=');
    expect(src).toContain('popoverTargetAction=');
    expect(src).toContain("popover={popoverMode ? 'auto' : undefined}");
    expect(src).toContain('onToggle={popoverMode ? handlePopoverToggle : undefined}');
    expect(src).toContain('supportsPopoverApi()');
    expect(src).toContain('open: open && !cssAnchor');
    expect(src).toContain("trigger.closest('dialog')");
    expect(src).toContain('createPortal(');
    expect(src).toContain('useFloatingAnchor(');

    const calSrc = readProjectFile('src/components/ui/Calendar.tsx');
    expect(calSrc).toContain('popoverTarget=');
    expect(calSrc).toContain('popoverTargetAction=');
    expect(calSrc).toContain("popover={popoverMode ? 'auto' : undefined}");
    expect(calSrc).toContain('onToggle={popoverMode ? handlePopoverToggle : undefined}');
    expect(calSrc).toContain('supportsPopoverApi()');
    expect(calSrc).toContain('open: open && !cssAnchor');
    expect(calSrc).toContain('useFloatingAnchor(');
  });

  it('menjaga lebar minimal menu dropdown tetap terbaca untuk Select ringkas (size="xs")', () => {
    const pos = computeSelectMenuPosition({
      triggerRect: { top: 200, bottom: 232, left: 24, width: 56 },
      viewportHeight: 700,
      viewportWidth: 360,
      optionCount: 3,
    });

    expect(pos.width).toBe(88);
    expect(pos.left).toBe(24);
  });

  it('menyediakan prop size dan fullWidth pada Select untuk kontrol ringkas', () => {
    const src = readProjectFile('src/components/ui/Select.tsx');
    expect(src).toContain("export type SelectSize = 'xs' | 'sm' | 'md'");
    expect(src).toContain('size?: SelectSize');
    expect(src).toContain('fullWidth?: boolean');
    expect(src).toContain('u.select_trigger_xs');

    const styleSrc = readProjectFile('src/styles/controls/select.ts');
    expect(styleSrc).toContain('select_trigger_xs');
    expect(styleSrc).toContain('minHeight: "2rem"');
  });

  it('menyusun footer modal Status Offline, Sinkronisasi & PWA seperti modal lain, tanpa grid', () => {
    const modalSrc = readProjectFile('src/features/pos/OfflineQueueModal.tsx');
    const footerSrc = modalSrc.slice(modalSrc.indexOf('footer={'), modalSrc.indexOf('>\n      <div data-sx="space-y-4">'));
    expect(footerSrc).not.toContain('u.grid');
    expect(footerSrc).not.toContain('fullWidth');
    expect(footerSrc).toContain('Cache Offline');
    expect(footerSrc).toContain("failedCount > 0 ? 'Coba Lagi' : 'Sinkronkan'");
  });
});

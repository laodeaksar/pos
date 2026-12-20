import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { computeSelectMenuPosition } from '@/components/ui/Select';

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

  it('mengganti native <select> menjadi custom combobox/listbox dengan ikon centang dan portal dialog top-layer', () => {
    const src = readProjectFile('src/components/ui/Select.tsx');
    expect(src).not.toContain('<select');
    expect(src).toContain('role="combobox"');
    expect(src).toContain('role="listbox"');
    expect(src).toContain('role="option"');
    expect(src).toContain('aria-selected={isSelected}');
    expect(src).toContain('<Check');
    expect(src).toContain('<ChevronDown');
    expect(src).toContain("trigger.closest('dialog')");
    expect(src).toContain('createPortal(');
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

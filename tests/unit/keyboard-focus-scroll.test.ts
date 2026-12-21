import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { computeCenteredScrollDelta } from '@/lib/keyboard-focus-scroll';

const ROOT_DIR = path.resolve(import.meta.dirname, '../..');

function readProjectFile(relativePath: string): string {
  return fs.readFileSync(path.join(ROOT_DIR, relativePath), 'utf-8');
}

describe('Penyesuaian posisi input nyaman di tengah area layar di atas keyboard', () => {
  it('memusatkan input yang berada di bawah ke tengah ruang tersisa antara header dan keyboard', () => {
    // Header sticky di 56px, tepi atas keyboard di 480px -> titik tengah = 268px
    // Input di [420..464] -> titik tengah = 442px -> delta = +174px
    const delta = computeCenteredScrollDelta({
      visibleTop: 56,
      visibleBottom: 480,
      targetTop: 420,
      targetBottom: 464,
      centerAlways: true,
    });

    expect(delta).toBe(174);
  });

  it('memusatkan input yang terlalu tinggi ke bawah menuju tengah area tersisa', () => {
    // Badan modal di [120..440] -> titik tengah = 280px
    // Input di [126..170] -> titik tengah = 148px -> delta = -132px
    const delta = computeCenteredScrollDelta({
      visibleTop: 120,
      visibleBottom: 440,
      targetTop: 126,
      targetBottom: 170,
      centerAlways: true,
    });

    expect(delta).toBe(-132);
  });

  it('mengabaikan pergeseran kecil dalam zona toleransi (deadzone) jika input sudah di tengah', () => {
    // Titik tengah ruang = 300px, titik tengah input = 304px (selisih 4px < 8px)
    const delta = computeCenteredScrollDelta({
      visibleTop: 100,
      visibleBottom: 500,
      targetTop: 282,
      targetBottom: 326,
      centerAlways: true,
    });

    expect(delta).toBe(0);
  });

  it('tidak menggulir halaman desktop bila input sudah terlihat nyaman dan tidak terpotong', () => {
    const delta = computeCenteredScrollDelta({
      visibleTop: 56,
      visibleBottom: 800,
      targetTop: 120,
      targetBottom: 164,
      centerAlways: false,
    });

    expect(delta).toBe(0);
  });

  it('tetap menggulir pada desktop jika input benar-benar terpotong tepi bawah atau atas', () => {
    const delta = computeCenteredScrollDelta({
      visibleTop: 56,
      visibleBottom: 600,
      targetTop: 575,
      targetBottom: 619,
      centerAlways: false,
    });

    // Titik tengah ruang = 328px, titik tengah input = 597px -> +269px
    expect(delta).toBe(269);
  });

  it('menyejajarkan tepi atas textarea yang lebih tinggi dari ruang tersisa agar tidak terpotong di atas', () => {
    const delta = computeCenteredScrollDelta({
      visibleTop: 100,
      visibleBottom: 260,
      targetTop: 160,
      targetBottom: 360,
      centerAlways: true,
    });

    // safeTop = 112 -> targetTop (160) - 112 = +48
    expect(delta).toBe(48);
  });

  it('terpasang di root aplikasi, Modal, dan styles.css tanpa menggunakan scrollIntoView', () => {
    const rootSrc = readProjectFile('src/routes/__root.tsx');
    const modalSrc = readProjectFile('src/components/ui/Modal.tsx');
    const stylesCss = readProjectFile('src/styles.css');
    const helperSrc = readProjectFile('src/lib/keyboard-focus-scroll.ts');

    expect(rootSrc).toContain('useKeyboardFocusScroll()');
    expect(modalSrc).toContain('centerInputInModalBody(');
    expect(modalSrc).not.toContain('scrollIntoView');
    expect(helperSrc).not.toContain('scrollIntoView');
    expect(stylesCss).toContain('--keyboard-scroll-pad');
  });
});

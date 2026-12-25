import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  THEME_STORAGE_KEY,
  THEME_SWITCHING_ATTR,
  applyThemePreference,
  getThemeAttributeValue,
} from '@/lib/theme';

const ROOT_DIR = path.resolve(import.meta.dirname, '../..');

function createMockRoot() {
  const attrs = new Map<string, string>();
  const ops: string[] = [];

  const root = {
    getAttribute(name: string) {
      return attrs.get(name) ?? null;
    },
    setAttribute(name: string, value: string) {
      attrs.set(name, value);
      ops.push(`set:${name}=${value}`);
    },
    removeAttribute(name: string) {
      attrs.delete(name);
      ops.push(`remove:${name}`);
    },
    get offsetHeight() {
      ops.push('reflow');
      return 100;
    },
  };

  return { root, attrs, ops };
}

describe('Perpindahan tema serentak tanpa blink (theme switching)', () => {
  const originalDocument = globalThis.document;
  const originalWindow = globalThis.window;

  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    Object.defineProperty(globalThis, 'document', {
      value: originalDocument,
      configurable: true,
      writable: true,
    });
    Object.defineProperty(globalThis, 'window', {
      value: originalWindow,
      configurable: true,
      writable: true,
    });
  });

  it('memetakan preferensi tema ke atribut data-theme yang tepat', () => {
    expect(getThemeAttributeValue('light')).toBe('pos');
    expect(getThemeAttributeValue('dark')).toBe('pos-dark');
    expect(getThemeAttributeValue('system')).toBeNull();
  });

  it('membekukan transisi sebelum mengubah data-theme dan melepasnya setelah repaint 2 frame', () => {
    const { root, attrs, ops } = createMockRoot();
    const metaAttrs = new Map<string, string>();
    const storage = new Map<string, string>();
    const rafQueue: Array<{ id: number; cb: FrameRequestCallback }> = [];
    let nextRafId = 1;

    Object.defineProperty(globalThis, 'document', {
      value: {
        documentElement: root,
        querySelector: (selector: string) =>
          selector === 'meta[name="theme-color"]'
            ? {
                setAttribute: (k: string, v: string) => metaAttrs.set(k, v),
              }
            : null,
      },
      configurable: true,
      writable: true,
    });

    Object.defineProperty(globalThis, 'window', {
      value: {
        localStorage: {
          getItem: (k: string) => storage.get(k) ?? null,
          setItem: (k: string, v: string) => storage.set(k, v),
        },
        requestAnimationFrame: (cb: FrameRequestCallback) => {
          const id = nextRafId++;
          rafQueue.push({ id, cb });
          return id;
        },
        cancelAnimationFrame: (id: number) => {
          const idx = rafQueue.findIndex((item) => item.id === id);
          if (idx >= 0) rafQueue.splice(idx, 1);
        },
        matchMedia: () => ({ matches: false }),
      },
      configurable: true,
      writable: true,
    });

    applyThemePreference('dark');

    // Urutan wajib: set data-theme-switching -> reflow -> set data-theme -> reflow
    expect(ops).toEqual([
      `set:${THEME_SWITCHING_ATTR}=true`,
      'reflow',
      'set:data-theme=pos-dark',
      'reflow',
    ]);
    expect(attrs.get(THEME_SWITCHING_ATTR)).toBe('true');
    expect(attrs.get('data-theme')).toBe('pos-dark');
    expect(storage.get(THEME_STORAGE_KEY)).toBe('dark');
    // theme-color kini deklaratif lewat meta media prefers-color-scheme.
    expect(metaAttrs.get('content')).toBeUndefined();

    // Frame 1: masih terkunci selama paint frame pertama
    const f1 = rafQueue.shift();
    expect(f1).toBeDefined();
    f1!.cb(16);
    expect(attrs.get(THEME_SWITCHING_ATTR)).toBe('true');

    // Frame 2: transisi dilepas kembali dengan aman
    const f2 = rafQueue.shift();
    expect(f2).toBeDefined();
    f2!.cb(32);
    expect(attrs.has(THEME_SWITCHING_ATTR)).toBe(false);
  });

  it('membatalkan frame pelepasan lama saat pengguna mengklik ganti tema beruntun dengan cepat', () => {
    const { root, attrs } = createMockRoot();
    const rafQueue: Array<{ id: number; cb: FrameRequestCallback }> = [];
    let nextRafId = 1;

    Object.defineProperty(globalThis, 'document', {
      value: {
        documentElement: root,
        querySelector: () => null,
      },
      configurable: true,
      writable: true,
    });

    Object.defineProperty(globalThis, 'window', {
      value: {
        localStorage: {
          getItem: () => null,
          setItem: () => {},
        },
        requestAnimationFrame: (cb: FrameRequestCallback) => {
          const id = nextRafId++;
          rafQueue.push({ id, cb });
          return id;
        },
        cancelAnimationFrame: (id: number) => {
          const idx = rafQueue.findIndex((item) => item.id === id);
          if (idx >= 0) rafQueue.splice(idx, 1);
        },
        matchMedia: () => ({ matches: false }),
      },
      configurable: true,
      writable: true,
    });

    applyThemePreference('dark');
    applyThemePreference('light');

    // Hanya 1 antrean rAF aktif (rAF sebelumnya sudah dibatalkan)
    expect(rafQueue).toHaveLength(1);
    expect(attrs.get('data-theme')).toBe('pos');
    expect(attrs.get(THEME_SWITCHING_ATTR)).toBe('true');

    rafQueue.shift()!.cb(16);
    rafQueue.shift()!.cb(32);
    expect(attrs.has(THEME_SWITCHING_ATTR)).toBe(false);
  });

  it('memiliki aturan CSS global tanpa layer untuk pembekuan transisi serta latar kanvas akar html', () => {
    const css = fs.readFileSync(path.join(ROOT_DIR, 'src/styles.css'), 'utf-8');
    expect(css).toContain('html[data-theme-switching="true"]');
    expect(css).toContain('transition: none !important;');
    expect(css).toContain('animation: none !important;');
    expect(css).toMatch(/html,\s*\n\s*body\s*\{[\s\S]*background-color:\s*light-dark\(/);
  });
});

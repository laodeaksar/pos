import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import {
  createSafeSwUpdateTrigger,
  formatStorageBytes,
  isCacheableFontOrigin,
  isStorageNearlyFull,
  shouldBypassServiceWorkerCache,
} from '@/lib/pwa';
import { APP_VERSION, SW_CACHE_VERSION } from '@/lib/version';

const PUBLIC_DIR = path.resolve(import.meta.dirname, '../../public');

describe('PWA manifest, icons, service worker policy, and storage guards', () => {
  it('menyediakan manifest.webmanifest lengkap sesuai standar instalasi PWA', () => {
    const manifestPath = path.join(PUBLIC_DIR, 'manifest.webmanifest');
    expect(fs.existsSync(manifestPath)).toBe(true);

    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf-8')) as {
      id: string;
      name: string;
      short_name: string;
      start_url: string;
      scope: string;
      display: string;
      icons: Array<{ src: string; sizes: string; type: string; purpose: string }>;
    };

    expect(manifest.id).toBe('/');
    expect(manifest.name).toBe('POS Kasir Offline');
    expect(manifest.short_name.length).toBeLessThanOrEqual(12);
    expect(manifest.start_url).toBe('/kasir');
    expect(manifest.scope).toBe('/');
    expect(manifest.display).toBe('standalone');

    // Harus memiliki ikon 192 & 512 dengan purpose terpisah (any vs maskable)
    expect(manifest.icons.some((i) => i.sizes === '192x192' && i.purpose === 'any')).toBe(true);
    expect(manifest.icons.some((i) => i.sizes === '512x512' && i.purpose === 'any')).toBe(true);
    expect(manifest.icons.some((i) => i.sizes === '512x512' && i.purpose === 'maskable')).toBe(
      true,
    );
    expect(manifest.icons.every((i) => i.purpose !== 'any maskable')).toBe(true);

    // Seluruh file ikon & apple-touch-icon benar-benar ada di public/
    for (const icon of manifest.icons) {
      const iconFile = path.join(PUBLIC_DIR, icon.src.replace(/^\//, ''));
      expect(fs.existsSync(iconFile)).toBe(true);
    }
    expect(fs.existsSync(path.join(PUBLIC_DIR, 'apple-touch-icon.png'))).toBe(true);
    expect(fs.existsSync(path.join(PUBLIC_DIR, 'icon.svg'))).toBe(true);
  });

  it('menjaga sinkronisasi versi cache service worker di public/sw.js dan tidak memaksa reload otomatis', () => {
    const swPath = path.join(PUBLIC_DIR, 'sw.js');
    expect(fs.existsSync(swPath)).toBe(true);

    const swCode = fs.readFileSync(swPath, 'utf-8');
    expect(swCode).toContain(`const CACHE_VERSION = '${SW_CACHE_VERSION}'`);
    expect(swCode).toContain("const FONT_CACHE = `${CACHE_VERSION}-fonts`");
    expect(swCode).toContain('!response.redirected');
    expect(swCode).toContain("data.type === 'SKIP_WAITING'");
    expect(swCode).toContain("data.type === 'PRECACHE_ASSETS'");
    expect(APP_VERSION).toBe('1.1.0');
    expect(SW_CACHE_VERSION).toBe('pos-kasir-v10');
    // Pastikan skipWaiting hanya dipanggil saat ada pesan eksplisit, bukan otomatis di install
    const installBlock = swCode.slice(
      swCode.indexOf("addEventListener('install'"),
      swCode.indexOf("addEventListener('activate'"),
    );
    expect(installBlock).not.toContain('skipWaiting()');
  });

  it('tidak pernah meng-cache endpoint login, sinkronisasi, API, atau server function tetapi mengizinkan font Google', () => {
    expect(shouldBypassServiceWorkerCache('/_serverFn/syncPush', true)).toBe(true);
    expect(shouldBypassServiceWorkerCache('/api/sync', true)).toBe(true);
    expect(shouldBypassServiceWorkerCache('/auth/login', true)).toBe(true);
    expect(shouldBypassServiceWorkerCache('/sync/pull', true)).toBe(true);
    expect(shouldBypassServiceWorkerCache('/kasir', false)).toBe(true);
    expect(shouldBypassServiceWorkerCache('/api/data', false, 'https://example.com')).toBe(true);

    // Font Google diperbolehkan untuk cache offline
    expect(isCacheableFontOrigin('https://fonts.googleapis.com')).toBe(true);
    expect(isCacheableFontOrigin('https://fonts.gstatic.com')).toBe(true);
    expect(isCacheableFontOrigin('https://evil.example')).toBe(false);
    expect(
      shouldBypassServiceWorkerCache('/css2?family=Inter', false, 'https://fonts.googleapis.com'),
    ).toBe(false);
    expect(
      shouldBypassServiceWorkerCache('/s/inter/v18/font.woff2', false, 'https://fonts.gstatic.com'),
    ).toBe(false);

    // Rute app shell & aset statis diperbolehkan untuk di-cache offline
    expect(shouldBypassServiceWorkerCache('/kasir', true)).toBe(false);
    expect(shouldBypassServiceWorkerCache('/produk', true)).toBe(false);
    expect(shouldBypassServiceWorkerCache('/assets/main-abc123.js', true)).toBe(false);
    expect(shouldBypassServiceWorkerCache('/icons/icon-192.png', true)).toBe(false);
  });

  it('menunggu controllerchange sebelum reload saat menerapkan pembaruan Service Worker', () => {
    vi.useFakeTimers();
    try {
      const postMessage = vi.fn();
      const reload = vi.fn();
      const listeners = new Map<string, () => void>();
      const container = {
        addEventListener: vi.fn((type: string, cb: EventListenerOrEventListenerObject) => {
          if (typeof cb === 'function') listeners.set(type, cb as () => void);
        }),
        removeEventListener: vi.fn((type: string) => {
          listeners.delete(type);
        }),
      } as unknown as Pick<ServiceWorkerContainer, 'addEventListener' | 'removeEventListener'>;

      const trigger = createSafeSwUpdateTrigger({ postMessage }, container, reload);
      trigger();
      // Klik ganda tidak mengirim SKIP_WAITING dua kali
      trigger();

      expect(postMessage).toHaveBeenCalledTimes(1);
      expect(postMessage).toHaveBeenCalledWith({ type: 'SKIP_WAITING' });
      expect(reload).not.toHaveBeenCalled();

      // Saat controllerchange datang, langsung reload tepat satu kali
      listeners.get('controllerchange')?.();
      expect(reload).toHaveBeenCalledTimes(1);

      // Fallback timer tidak memicu reload kedua
      vi.advanceTimersByTime(5_000);
      expect(reload).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it('mendeteksi kapasitas penyimpanan hampir penuh dan memformat ukuran penyimpanan', () => {
    expect(isStorageNearlyFull(950, 1000)).toBe(true);
    expect(isStorageNearlyFull(900, 1000)).toBe(true);
    expect(isStorageNearlyFull(500, 1000)).toBe(false);
    expect(isStorageNearlyFull(0, 0)).toBe(false);

    expect(formatStorageBytes(512 * 1024)).toBe('512 KB');
    expect(formatStorageBytes(2.5 * 1024 * 1024)).toBe('2,5 MB');
  });
});

import { useEffect, useState } from 'react';
import { SW_CACHE_VERSION } from './version';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

export type ServiceWorkerReadiness = 'checking' | 'ready' | 'registering' | 'unsupported' | 'error';

export interface StorageStatusInfo {
  usageBytes: number;
  quotaBytes: number;
  usageRatio: number;
  isPersistent: boolean;
  isCritical: boolean;
}

/**
 * Pure helper matching public/sw.js bypass rules (testable in Vitest).
 * Login, sync, server functions, and API responses must NEVER be cached.
 */
export function shouldBypassServiceWorkerCache(pathname: string, sameOrigin = true): boolean {
  if (!sameOrigin) return true;
  return (
    pathname.startsWith('/_serverFn') ||
    pathname.startsWith('/api/') ||
    pathname.includes('/auth/') ||
    pathname.includes('/sync') ||
    pathname.startsWith('/@vite') ||
    pathname.startsWith('/@react-refresh')
  );
}

export function isStorageNearlyFull(usageBytes: number, quotaBytes: number): boolean {
  if (quotaBytes <= 0 || usageBytes < 0) return false;
  return usageBytes / quotaBytes >= 0.9;
}

export function formatStorageBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB';
  if (bytes < 1024 * 1024) {
    return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  }
  const mb = bytes / (1024 * 1024);
  if (mb < 1024) {
    return `${mb.toFixed(1).replace('.', ',')} MB`;
  }
  const gb = mb / 1024;
  return `${gb.toFixed(2).replace('.', ',')} GB`;
}

export function useOnlineStatus(): boolean {
  const [isOnline, setIsOnline] = useState<boolean>(true);

  useEffect(() => {
    setIsOnline(window.navigator.onLine);
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  return isOnline;
}

export function usePWAInstall() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState<boolean>(false);
  const [isIOS, setIsIOS] = useState<boolean>(false);

  useEffect(() => {
    const checkStandalone = () => {
      const standalone =
        window.matchMedia('(display-mode: standalone)').matches ||
        (window.navigator as unknown as { standalone?: boolean }).standalone === true;
      setIsInstalled(standalone);
    };

    checkStandalone();
    const media = window.matchMedia('(display-mode: standalone)');
    media.addEventListener?.('change', checkStandalone);

    const ua = window.navigator.userAgent.toLowerCase();
    setIsIOS(/iphone|ipad|ipod/.test(ua));

    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    const handleAppInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);
    return () => {
      media.removeEventListener?.('change', checkStandalone);
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('appinstalled', handleAppInstalled);
    };
  }, []);

  const install = async (): Promise<boolean> => {
    if (!deferredPrompt) return false;
    await deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === 'accepted') {
      setIsInstalled(true);
      setDeferredPrompt(null);
      return true;
    }
    return false;
  };

  return {
    isInstallable: deferredPrompt !== null,
    isInstalled,
    isIOS,
    install,
  };
}

export async function requestAndInspectStorage(): Promise<StorageStatusInfo> {
  if (typeof navigator === 'undefined' || !navigator.storage) {
    return {
      usageBytes: 0,
      quotaBytes: 0,
      usageRatio: 0,
      isPersistent: false,
      isCritical: false,
    };
  }

  let isPersistent = false;
  try {
    if (typeof navigator.storage.persisted === 'function') {
      isPersistent = await navigator.storage.persisted();
    }
    if (!isPersistent && typeof navigator.storage.persist === 'function') {
      isPersistent = await navigator.storage.persist();
    }
  } catch {
    isPersistent = false;
  }

  let usageBytes = 0;
  let quotaBytes = 0;
  try {
    if (typeof navigator.storage.estimate === 'function') {
      const estimate = await navigator.storage.estimate();
      usageBytes = estimate.usage ?? 0;
      quotaBytes = estimate.quota ?? 0;
    }
  } catch {
    usageBytes = 0;
    quotaBytes = 0;
  }

  const usageRatio = quotaBytes > 0 ? usageBytes / quotaBytes : 0;
  return {
    usageBytes,
    quotaBytes,
    usageRatio,
    isPersistent,
    isCritical: isStorageNearlyFull(usageBytes, quotaBytes),
  };
}

function collectCurrentPageAssetUrls(): string[] {
  if (typeof document === 'undefined') return [];
  const urls = new Set<string>();

  document.querySelectorAll<HTMLScriptElement>('script[src]').forEach((el) => {
    if (el.src) urls.add(el.src);
  });
  document
    .querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"][href], link[rel="modulepreload"][href]')
    .forEach((el) => {
      if (el.href) urls.add(el.href);
    });

  return Array.from(urls).filter((href) => {
    try {
      const parsed = new URL(href, window.location.origin);
      return !shouldBypassServiceWorkerCache(
        parsed.pathname,
        parsed.origin === window.location.origin,
      );
    } catch {
      return false;
    }
  });
}

export async function precacheActiveAppShell(): Promise<{
  ok: boolean;
  cacheVersion: string;
  cachedCount: number;
}> {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) {
    return { ok: false, cacheVersion: SW_CACHE_VERSION, cachedCount: 0 };
  }

  const registration = await navigator.serviceWorker.ready;
  const worker = registration.active ?? navigator.serviceWorker.controller;
  if (!worker) {
    return { ok: false, cacheVersion: SW_CACHE_VERSION, cachedCount: 0 };
  }

  const urls = collectCurrentPageAssetUrls();

  return new Promise((resolve) => {
    const channel = new MessageChannel();
    const timeout = window.setTimeout(() => {
      resolve({ ok: true, cacheVersion: SW_CACHE_VERSION, cachedCount: urls.length });
    }, 6000);

    channel.port1.onmessage = (event) => {
      window.clearTimeout(timeout);
      const data = event.data as
        | { ok?: boolean; cacheVersion?: string; cachedCount?: number }
        | undefined;
      resolve({
        ok: Boolean(data?.ok),
        cacheVersion: data?.cacheVersion ?? SW_CACHE_VERSION,
        cachedCount: data?.cachedCount ?? urls.length,
      });
    };

    worker.postMessage({ type: 'PRECACHE_ASSETS', urls }, [channel.port2]);
  });
}

export interface RegisterSwCallbacks {
  onStatusChange?: (status: ServiceWorkerReadiness) => void;
  onUpdateAvailable?: (applyUpdate: () => void) => void;
}

export function registerServiceWorker(callbacks: RegisterSwCallbacks = {}): void {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) {
    callbacks.onStatusChange?.('unsupported');
    return;
  }

  const runRegistration = () => {
    callbacks.onStatusChange?.('registering');

    navigator.serviceWorker
      .register('/sw.js', { scope: '/' })
      .then((registration) => {
        const markReady = () => {
          callbacks.onStatusChange?.('ready');
          // Pastikan aset JS/CSS halaman aktif langsung tersimpan di cache offline
          void precacheActiveAppShell();
        };

        if (registration.active) {
          markReady();
        } else {
          navigator.serviceWorker.ready.then(markReady).catch(() => {
            callbacks.onStatusChange?.('error');
          });
        }

        if (registration.waiting && navigator.serviceWorker.controller) {
          const waiting = registration.waiting;
          callbacks.onUpdateAvailable?.(() => {
            waiting.postMessage({ type: 'SKIP_WAITING' });
            window.location.reload();
          });
        }

        registration.addEventListener('updatefound', () => {
          const installing = registration.installing;
          if (!installing) return;
          installing.addEventListener('statechange', () => {
            if (installing.state === 'installed' && navigator.serviceWorker.controller) {
              callbacks.onUpdateAvailable?.(() => {
                installing.postMessage({ type: 'SKIP_WAITING' });
                window.location.reload();
              });
            }
          });
        });
      })
      .catch(() => {
        callbacks.onStatusChange?.('error');
      });
  };

  if (document.readyState === 'complete') {
    runRegistration();
  } else {
    window.addEventListener('load', runRegistration, { once: true });
  }
}

import * as stylex from '@stylexjs/stylex';
import { u } from '@/styles/utilities';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  HeadContent,
  Outlet,
  Scripts,
  createRootRouteWithContext,
  useRouterState,
} from '@tanstack/react-router';
import { AppRuntimeProvider, useAppRuntime } from '@/components/layout/AppRuntimeProvider';
import { RootError, RootNotFound } from '@/components/layout/RootFallbacks';
import { ConfirmProvider, LoadingState, ToastProvider } from '@/components/ui';
import { AuthProvider } from '@/features/auth/AuthProvider';
import { useKeyboardFocusScroll } from '@/lib/keyboard-focus-scroll';
import type { RouterContext } from '@/lib/router-context';
import { THEME_INIT_SCRIPT } from '@/lib/theme';
import '../styles.css';

export const Route = createRootRouteWithContext<RouterContext>()({
  head: () => ({
    meta: [
      { charSet: 'utf-8' },
      {
        name: 'viewport',
        content:
          'width=device-width, initial-scale=1.0, viewport-fit=cover, interactive-widget=resizes-content',
      },
      { title: 'POS Kasir Offline' },
      {
        name: 'description',
        content:
          'Aplikasi kasir PWA offline-first untuk toko retail kecil dan sembako dengan IndexedDB, stok otomatis, dan struk 58 mm.',
      },
      { property: 'og:title', content: 'POS Kasir Offline' },
      {
        property: 'og:description',
        content:
          'Aplikasi kasir PWA offline-first untuk toko retail kecil dan sembako dengan IndexedDB, stok otomatis, dan struk 58 mm.',
      },
      { property: 'og:type', content: 'website' },
      { name: 'theme-color', media: '(prefers-color-scheme: light)', content: '#f9fafb' },
      { name: 'theme-color', media: '(prefers-color-scheme: dark)', content: '#0f131a' },
      { name: 'mobile-web-app-capable', content: 'yes' },
      { name: 'apple-mobile-web-app-capable', content: 'yes' },
      { name: 'apple-mobile-web-app-status-bar-style', content: 'default' },
      { name: 'apple-mobile-web-app-title', content: 'POS Kasir' },
    ],
    links: [
      { rel: 'manifest', href: '/manifest.webmanifest' },
      { rel: 'icon', type: 'image/svg+xml', href: '/icon.svg' },
      { rel: 'apple-touch-icon', href: '/apple-touch-icon.png' },
      { rel: 'preconnect', href: 'https://fonts.googleapis.com' },
      { rel: 'preconnect', href: 'https://fonts.gstatic.com', crossOrigin: 'anonymous' },
      {
        rel: 'stylesheet',
        href: 'https://fonts.googleapis.com/css2?family=Geist:wght@400;500;600;700&family=Geist+Mono:wght@500;600;700&display=swap',
      },
    ],
  }),
  shellComponent: RootDocument,
  component: RootRouteComponent,
  errorComponent: ({ reset }) => <RootError reset={reset} />,
  notFoundComponent: () => <RootNotFound />,
});

function RootDocument({ children }: { children: ReactNode }) {
  return (
    <html lang="id" suppressHydrationWarning>
      <head>
        {import.meta.env.DEV ? (
          <style
            dangerouslySetInnerHTML={{
              __html:
                '@layer base, priority1, priority2, priority3, priority4, priority5, priority6, priority7, priority8, priority9;',
            }}
          />
        ) : null}
        <HeadContent />
        {import.meta.env.DEV ? (
          <>
            <link rel="stylesheet" href="/virtual:stylex.css" />
            <script type="module" src="/@id/virtual:stylex:runtime" />
          </>
        ) : null}
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  );
}

function RuntimeAuthOutlet() {
  const { dbReady } = useAppRuntime();

  return (
    <AuthProvider dbReady={dbReady}>
      <Outlet />
    </AuthProvider>
  );
}

function RootRouteComponent() {
  const [mounted, setMounted] = useState(false);
  useKeyboardFocusScroll();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const isNotFound = useRouterState({
    select: (s) => s.matches.length <= 1 || s.matches.some((m) => m.status === 'notFound'),
  });

  useEffect(() => {
    setMounted(true);
  }, []);

  const lastDevPathnameRef = useRef(pathname);

  useEffect(() => {
    if (!import.meta.env.DEV) return;
    if (lastDevPathnameRef.current === pathname) return;
    lastDevPathnameRef.current = pathname;
    let cancelled = false;
    const syncDevStylex = async () => {
      try {
        const res = await fetch(`/virtual:stylex.css?t=${Date.now()}`, { cache: 'no-store' });
        if (!res.ok || cancelled) return;
        const css = await res.text();
        if (cancelled || !css) return;
        let el = document.getElementById('__stylex_virtual__');
        if (!el) {
          el = document.createElement('style');
          el.id = '__stylex_virtual__';
          document.head.appendChild(el);
        }
        if (el.textContent !== css) {
          el.textContent = css;
        }
      } catch {
        // ignore dev stylesheet refresh errors
      }
    };
    const timer = window.setTimeout(() => {
      void syncDevStylex();
    }, 120);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [pathname]);

  if (isNotFound) {
    return <Outlet />;
  }

  return (
    <ToastProvider>
      <ConfirmProvider>
        {mounted ? (
          <AppRuntimeProvider>
            <RuntimeAuthOutlet />
          </AppRuntimeProvider>
        ) : (
          <div {...stylex.props(u.min_h_100dvh, u.flex, u.items_center, u.justify_center, u.bg_base_200, u.text_base_content)}>
            <LoadingState label="Memuat POS Kasir Offline..." />
          </div>
        )}
      </ConfirmProvider>
    </ToastProvider>
  );
}

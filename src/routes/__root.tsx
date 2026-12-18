import * as stylex from '@stylexjs/stylex';
import type { StyleXStyles } from '@stylexjs/stylex';
import { u } from '@/styles/utilities';
import { useEffect, useState, type ReactNode } from 'react';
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
import type { RouterContext } from '@/lib/router-context';
import { THEME_INIT_SCRIPT } from '@/lib/theme';
import appCss from '../styles.css?url';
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
      { name: 'theme-color', content: '#3b5bdb' },
      { name: 'mobile-web-app-capable', content: 'yes' },
      { name: 'apple-mobile-web-app-capable', content: 'yes' },
      { name: 'apple-mobile-web-app-status-bar-style', content: 'default' },
      { name: 'apple-mobile-web-app-title', content: 'POS Kasir' },
    ],
    links: [
      { rel: 'stylesheet', href: appCss },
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
        <HeadContent />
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
  const isNotFound = useRouterState({
    select: (s) => s.matches.length <= 1 || s.matches.some((m) => m.status === 'notFound'),
  });

  useEffect(() => {
    setMounted(true);
  }, []);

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

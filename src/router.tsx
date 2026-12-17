import { createRouter } from '@tanstack/react-router';
import { setupRouterSsrQueryIntegration } from '@tanstack/react-router-ssr-query';
import { createAppQueryClient } from './lib/router-context';
import { routeTree } from './routeTree.gen';

export function getRouter() {
  // QueryClient dibuat per router/per request SSR, tidak pernah singleton
  // modul, agar cache satu pengguna tidak bocor ke HTML pengguna lain.
  const queryClient = createAppQueryClient();

  const router = createRouter({
    routeTree,
    context: {
      queryClient,
    },
    scrollRestoration: true,
    defaultPreload: 'intent',
    // Cache preload Router dimatikan; kesegaran data online diputuskan
    // staleTime TanStack Query.
    defaultPreloadStaleTime: 0,
  });

  // Integrasi resmi: dehidrasi/hidrasi + streaming cache Query saat SSR,
  // sekaligus membungkus QueryClientProvider.
  setupRouterSsrQueryIntegration({ router, queryClient });

  return router;
}

declare module '@tanstack/react-router' {
  interface Register {
    router: ReturnType<typeof getRouter>;
  }
}

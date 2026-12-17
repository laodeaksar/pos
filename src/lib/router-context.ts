import { QueryClient } from '@tanstack/react-query';

export interface RouterContext {
  queryClient: QueryClient;
}

/**
 * TanStack Query adalah jembatan data ONLINE saja (status server, sesi
 * online, mutasi sinkronisasi). Data kasir/produk/stok/transaksi tetap
 * dibaca dari Dexie/IndexedDB sebagai sumber kebenaran offline.
 */
export function createAppQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 30_000,
        retry: false,
        refetchOnWindowFocus: false,
      },
    },
  });
}

/** Query key terpusat agar invalidasi konsisten antar-fitur. */
export const queryKeys = {
  syncStatus: ['sync', 'status'] as const,
  authMe: ['auth', 'me'] as const,
};

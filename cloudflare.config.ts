import { defineConfig } from 'cf/config';

/**
 * Konfigurasi Cloudflare Workers (format `@cloudflare/vite-plugin` v2 / CLI `cf`).
 * Environment variable server (SUPABASE_URL, SUPABASE_ANON_KEY,
 * SUPABASE_SERVICE_ROLE_KEY) diatur lewat secret Cloudflare,
 * jangan menulis nilai rahasia di file ini.
 */
export default defineConfig({
  worker: {
    name: 'pos-kasir-offline',
    entrypoint: './src/server.ts',
    compatibilityDate: '2025-09-01',
    compatibilityFlags: ['nodejs_compat'],
    observability: {
      enabled: true,
    },
  },
});

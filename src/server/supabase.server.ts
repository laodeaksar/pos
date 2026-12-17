/**
 * Pembaca konfigurasi Supabase khusus sisi server (`src/server/`).
 * Nilai kredensial TIDAK PERNAH dikirim ke browser dan TIDAK memakai prefix `VITE_`.
 */

export interface SupabaseServerConfig {
  url: string;
  anonKey: string;
  serviceRoleKey: string | null;
}

function readEnv(key: string): string {
  if (typeof process === 'undefined' || !process.env) return '';
  return (process.env[key] ?? '').trim();
}

export function getSupabaseServerConfig(): SupabaseServerConfig | null {
  const url = readEnv('SUPABASE_URL').replace(/\/+$/, '');
  const anonKey = readEnv('SUPABASE_ANON_KEY');
  const serviceRoleKey = readEnv('SUPABASE_SERVICE_ROLE_KEY') || null;

  if (!url || !anonKey) {
    return null;
  }

  return { url, anonKey, serviceRoleKey };
}

export function isSupabaseAuthConfigured(): boolean {
  return getSupabaseServerConfig() !== null;
}

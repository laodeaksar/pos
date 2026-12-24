import { queryOptions } from '@tanstack/react-query';
import { queryKeys } from '@/lib/router-context';

export interface AuthMeUser {
  id: string;
  email: string;
  name: string;
  role: 'admin' | 'cashier';
  storeId: string;
}

/**
 * Probe sesi online cookie ke server. Hasilnya hanya identitas sesi;
 * PIN/token tidak pernah masuk cache Query.
 */
export async function fetchAuthMe(signal?: AbortSignal): Promise<AuthMeUser | null> {
  try {
    const res = await fetch('/api/auth/me', {
      credentials: 'same-origin',
      cache: 'no-store',
      signal,
    });
    if (!res.ok) return null;
    const body = (await res.json().catch(() => null)) as {
      user?: AuthMeUser;
    } | null;
    return body?.user?.id ? body.user : null;
  } catch {
    return null;
  }
}

export function authMeQueryOptions(enabled: boolean) {
  return queryOptions({
    queryKey: queryKeys.authMe,
    queryFn: ({ signal }) => fetchAuthMe(signal),
    enabled,
    staleTime: 30_000,
    retry: false,
  });
}

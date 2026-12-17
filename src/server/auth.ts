import { z } from 'zod';
import type { UserRole } from '@/lib/db/schema';
import { getSupabaseServerConfig, isSupabaseAuthConfigured } from './supabase.server';

export const loginCredentialsSchema = z.object({
  email: z.string().trim().email('Masukkan alamat email yang valid.'),
  password: z.string().min(6, 'Kata sandi minimal 6 karakter.'),
});

export type LoginCredentialsInput = z.infer<typeof loginCredentialsSchema>;

export interface VerifiedServerUser {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  storeId: string;
}

export interface AuthConfigStatusResponse {
  supabaseConfigured: boolean;
}

export interface OnlineLoginResponse {
  ok: boolean;
  message?: string;
  user?: VerifiedServerUser;
  /** Disimpan hanya di memori React browser untuk header Authorization: Bearer /api/sync/* (tidak disimpan ke localStorage/IndexedDB) */
  accessToken?: string;
}

interface SupabaseAuthUserResponse {
  id?: string;
  email?: string;
  user_metadata?: {
    full_name?: string;
    name?: string;
  };
}

interface SupabaseProfileRow {
  id: string;
  store_id?: string | null;
  name?: string | null;
  role?: string | null;
  is_active?: boolean | null;
}

const DEFAULT_SINGLE_STORE_ID = 'default-store';

export function normalizeServerRole(raw: unknown): UserRole {
  return raw === 'admin' ? 'admin' : 'cashier';
}

export function extractBearerToken(request: Request): string | null {
  const header = request.headers.get('authorization') ?? request.headers.get('Authorization');
  if (!header) return null;
  const match = /^Bearer\s+(.+)$/i.exec(header.trim());
  return match?.[1]?.trim() || null;
}

export function getAuthConfigStatus(): AuthConfigStatusResponse {
  return {
    supabaseConfigured: isSupabaseAuthConfigured(),
  };
}

/**
 * Autentikasi email & kata sandi ke Supabase Auth di sisi server, lalu mengambil
 * peran otoritatif dari tabel `profiles` (tidak pernah membocorkan service_role key).
 */
export async function authenticateWithSupabasePassword(
  input: LoginCredentialsInput,
): Promise<OnlineLoginResponse> {
  const config = getSupabaseServerConfig();
  if (!config) {
    return {
      ok: false,
      message:
        'Server login online belum dikonfigurasi pada lingkungan ini. Gunakan mode masuk lokal dengan PIN atau lengkapi konfigurasi Supabase terlebih dahulu.',
    };
  }

  try {
    const resp = await fetch(`${config.url}/auth/v1/token?grant_type=password`, {
      method: 'POST',
      headers: {
        apikey: config.anonKey,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        email: input.email,
        password: input.password,
      }),
    });

    if (!resp.ok) {
      return {
        ok: false,
        message: 'Email atau kata sandi tidak sesuai. Periksa kembali lalu coba lagi.',
      };
    }

    const payload = (await resp.json()) as {
      access_token?: string;
      user?: SupabaseAuthUserResponse;
    };

    const userId = payload.user?.id;
    const email = payload.user?.email ?? input.email;
    const accessToken = payload.access_token;

    if (!userId || !accessToken) {
      return {
        ok: false,
        message: 'Respons server autentikasi tidak lengkap. Silakan coba lagi.',
      };
    }

    const profile = await fetchAuthoritativeProfile(userId, accessToken);
    if (profile && profile.is_active === false) {
      return {
        ok: false,
        message: 'Akun Anda sedang dinonaktifkan oleh Admin toko.',
      };
    }

    const displayName =
      profile?.name?.trim() ||
      payload.user?.user_metadata?.full_name ||
      payload.user?.user_metadata?.name ||
      email.split('@')[0] ||
      'Pengguna';

    return {
      ok: true,
      accessToken,
      user: {
        id: userId,
        email,
        name: displayName,
        role: normalizeServerRole(profile?.role),
        storeId: profile?.store_id?.trim() || DEFAULT_SINGLE_STORE_ID,
      },
    };
  } catch {
    return {
      ok: false,
      message: 'Gagal menghubungi server autentikasi. Periksa koneksi internet Anda.',
    };
  }
}

/**
 * Memverifikasi access token Supabase langsung di server dan mengambil peran otoritatif
 * dari tabel `profiles` (tidak pernah mempercayai role yang dikirim dari browser).
 */
export async function verifySupabaseAccessToken(
  accessToken: string,
): Promise<VerifiedServerUser | null> {
  const config = getSupabaseServerConfig();
  if (!config || !accessToken.trim()) {
    return null;
  }

  const userResp = await fetch(`${config.url}/auth/v1/user`, {
    method: 'GET',
    headers: {
      apikey: config.anonKey,
      Authorization: `Bearer ${accessToken}`,
    },
  });

  if (!userResp.ok) {
    return null;
  }

  const authUser = (await userResp.json()) as SupabaseAuthUserResponse;
  if (!authUser.id || !authUser.email) {
    return null;
  }

  const profile = await fetchAuthoritativeProfile(authUser.id, accessToken);
  if (profile && profile.is_active === false) {
    return null;
  }

  const fallbackName =
    authUser.user_metadata?.full_name ||
    authUser.user_metadata?.name ||
    authUser.email.split('@')[0] ||
    'Pengguna';

  return {
    id: authUser.id,
    email: authUser.email,
    name: profile?.name?.trim() || fallbackName,
    role: normalizeServerRole(profile?.role),
    storeId: profile?.store_id?.trim() || DEFAULT_SINGLE_STORE_ID,
  };
}

export async function fetchAuthoritativeProfile(
  userId: string,
  accessToken?: string,
): Promise<SupabaseProfileRow | null> {
  const config = getSupabaseServerConfig();
  if (!config) return null;

  const authKey = config.serviceRoleKey ?? accessToken ?? config.anonKey;
  const apiKey = config.serviceRoleKey ?? config.anonKey;
  const encodedId = encodeURIComponent(userId);

  try {
    const resp = await fetch(
      `${config.url}/rest/v1/profiles?id=eq.${encodedId}&select=id,store_id,name,role,is_active&limit=1`,
      {
        method: 'GET',
        headers: {
          apikey: apiKey,
          Authorization: `Bearer ${authKey}`,
          Accept: 'application/json',
        },
      },
    );

    if (!resp.ok) return null;
    const rows = (await resp.json()) as SupabaseProfileRow[];
    return rows[0] ?? null;
  } catch {
    return null;
  }
}

export async function requireServerSession(request: Request): Promise<VerifiedServerUser> {
  const token = extractBearerToken(request);
  if (!token) {
    throw new Error('Sesi server tidak ditemukan. Silakan masuk kembali.');
  }

  const verified = await verifySupabaseAccessToken(token);
  if (!verified) {
    throw new Error('Sesi login tidak valid atau telah kedaluwarsa.');
  }

  return verified;
}

export async function requireServerAdmin(request: Request): Promise<VerifiedServerUser> {
  const user = await requireServerSession(request);
  if (user.role !== 'admin') {
    throw new Error('Akses ditolak: tindakan ini hanya diizinkan untuk akun Admin.');
  }
  return user;
}

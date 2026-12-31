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


/** Hasil autentikasi internal server. Token tidak pernah dikirim ke browser sebagai JSON. */
export interface AuthenticatedServerSession {
  user: VerifiedServerUser;
  accessToken: string;
  refreshToken: string;
}

export type AuthenticateResult =
  | { ok: true; session: AuthenticatedServerSession }
  | { ok: false; message: string };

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

export const SESSION_COOKIE_NAME = 'pos_session';
const SESSION_COOKIE_MAX_AGE_SECONDS = 7 * 24 * 60 * 60;
export const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function normalizeServerRole(raw: unknown): UserRole | null {
  return raw === 'admin' || raw === 'cashier' ? raw : null;
}

/**
 * Profil wajib lengkap: ada, aktif, peran dikenal, dan store_id UUID valid.
 * Tidak ada fallback peran Kasir atau toko bawaan.
 */
export function profileToVerifiedUser(
  profile: SupabaseProfileRow | null,
  fallback: { id: string; email: string; name: string },
): VerifiedServerUser | null {
  if (!profile || profile.is_active === false) return null;
  const role = normalizeServerRole(profile.role);
  const storeId = profile.store_id?.trim() ?? '';
  if (!role || !UUID_PATTERN.test(storeId)) return null;
  return {
    id: fallback.id,
    email: fallback.email,
    name: profile.name?.trim() || fallback.name,
    role,
    storeId,
  };
}

export function extractBearerToken(request: Request): string | null {
  const header = request.headers.get('authorization') ?? request.headers.get('Authorization');
  if (!header) return null;
  const match = /^Bearer\s+(.+)$/i.exec(header.trim());
  return match?.[1]?.trim() || null;
}

function isSecureRequest(request: Request): boolean {
  const proto = request.headers.get('x-forwarded-proto');
  if (proto) return proto.split(',')[0]?.trim() === 'https';
  try {
    return new URL(request.url).protocol === 'https:';
  } catch {
    return false;
  }
}

/** Cookie sesi HttpOnly berisi refresh token Supabase; JavaScript browser tidak dapat membacanya. */
export function serializeSessionCookie(refreshToken: string, request: Request): string {
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(refreshToken)}`,
    'Path=/api',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${SESSION_COOKIE_MAX_AGE_SECONDS}`,
  ];
  if (isSecureRequest(request)) parts.push('Secure');
  return parts.join('; ');
}

export function serializeClearSessionCookie(request: Request): string {
  const parts = [
    `${SESSION_COOKIE_NAME}=`,
    'Path=/api',
    'HttpOnly',
    'SameSite=Lax',
    'Max-Age=0',
  ];
  if (isSecureRequest(request)) parts.push('Secure');
  return parts.join('; ');
}

export function extractSessionCookie(request: Request): string | null {
  const header = request.headers.get('cookie');
  if (!header) return null;
  for (const part of header.split(';')) {
    const [name, ...rest] = part.trim().split('=');
    if (name === SESSION_COOKIE_NAME) {
      const value = rest.join('=').trim();
      if (!value) return null;
      try {
        return decodeURIComponent(value);
      } catch {
        return value;
      }
    }
  }
  return null;
}

// Pembatasan percobaan login sederhana per isolate server (best-effort di Cloudflare Workers).
const loginFailures = new Map<string, { count: number; resetAt: number }>();
const LOGIN_MAX_FAILURES = 5;
const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const LOGIN_MAX_TRACKED_KEYS = 2_000;

export function pruneExpiredLoginFailures(now = Date.now()): void {
  for (const [key, entry] of loginFailures) {
    if (entry.resetAt <= now) {
      loginFailures.delete(key);
    }
  }
  if (loginFailures.size > LOGIN_MAX_TRACKED_KEYS) {
    const overflow = loginFailures.size - LOGIN_MAX_TRACKED_KEYS;
    let removed = 0;
    for (const key of loginFailures.keys()) {
      loginFailures.delete(key);
      removed += 1;
      if (removed >= overflow) break;
    }
  }
}

export function loginRateLimitKey(request: Request, email: string): string {
  const ip =
    request.headers.get('cf-connecting-ip') ??
    request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ??
    'unknown';
  return `${ip}:${email.trim().toLowerCase()}`;
}

export function isLoginRateLimited(key: string, now = Date.now()): boolean {
  const entry = loginFailures.get(key);
  if (!entry) return false;
  if (entry.resetAt <= now) {
    loginFailures.delete(key);
    return false;
  }
  return entry.count >= LOGIN_MAX_FAILURES;
}

export function recordLoginFailure(key: string, now = Date.now()): void {
  pruneExpiredLoginFailures(now);
  const entry = loginFailures.get(key);
  if (!entry || entry.resetAt <= now) {
    loginFailures.set(key, { count: 1, resetAt: now + LOGIN_WINDOW_MS });
  } else {
    entry.count += 1;
  }
}

export function recordLoginSuccess(key: string): void {
  loginFailures.delete(key);
}

// Rate limit bersama lewat tabel Supabase (migrasi 0014) agar batas berlaku
// antar-instance Worker. Bila Supabase/service role tidak tersedia atau RPC
// gagal, jatuh kembali ke penghitung memori per-instance di atas.
async function callRateLimitRpc(
  fn: string,
  key: string,
): Promise<unknown> {
  const config = getSupabaseServerConfig();
  if (!config?.serviceRoleKey) return undefined;
  const resp = await fetch(`${config.url}/rest/v1/rpc/${fn}`, {
    method: 'POST',
    headers: {
      apikey: config.serviceRoleKey,
      Authorization: `Bearer ${config.serviceRoleKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ p_key: key }),
  });
  if (!resp.ok) return undefined;
  return resp.json().catch(() => undefined);
}

export async function isLoginRateLimitedShared(key: string): Promise<boolean> {
  if (isLoginRateLimited(key)) return true;
  try {
    return (await callRateLimitRpc('login_rate_limit_check', key)) === true;
  } catch {
    return false;
  }
}

export async function recordLoginFailureShared(key: string): Promise<void> {
  recordLoginFailure(key);
  try {
    await callRateLimitRpc('login_rate_limit_record_failure', key);
  } catch {
    // fallback memori sudah tercatat
  }
}

export async function recordLoginSuccessShared(key: string): Promise<void> {
  recordLoginSuccess(key);
  try {
    await callRateLimitRpc('login_rate_limit_record_success', key);
  } catch {
    // abaikan
  }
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
): Promise<AuthenticateResult> {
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
      refresh_token?: string;
      user?: SupabaseAuthUserResponse;
    };

    const userId = payload.user?.id;
    const email = payload.user?.email ?? input.email;
    const accessToken = payload.access_token;
    const refreshToken = payload.refresh_token;

    if (!userId || !accessToken || !refreshToken) {
      return {
        ok: false,
        message: 'Respons server autentikasi tidak lengkap. Silakan coba lagi.',
      };
    }

    const profile = await fetchAuthoritativeProfile(userId, accessToken);
    const displayName =
      payload.user?.user_metadata?.full_name ||
      payload.user?.user_metadata?.name ||
      email.split('@')[0] ||
      'Pengguna';
    const user = profileToVerifiedUser(profile, { id: userId, email, name: displayName });
    if (!user) {
      return {
        ok: false,
        message:
          'Akun ini belum terhubung ke toko atau sedang dinonaktifkan. Hubungi Admin toko.',
      };
    }

    return { ok: true, session: { user, accessToken, refreshToken } };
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
  const fallbackName =
    authUser.user_metadata?.full_name ||
    authUser.user_metadata?.name ||
    authUser.email.split('@')[0] ||
    'Pengguna';

  return profileToVerifiedUser(profile, {
    id: authUser.id,
    email: authUser.email,
    name: fallbackName,
  });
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

/** Menukar refresh token cookie menjadi access token baru (rotasi refresh token Supabase). */
export async function refreshSupabaseSession(
  refreshToken: string,
): Promise<AuthenticatedServerSession | null> {
  const config = getSupabaseServerConfig();
  if (!config || !refreshToken.trim()) return null;
  try {
    const resp = await fetch(`${config.url}/auth/v1/token?grant_type=refresh_token`, {
      method: 'POST',
      headers: {
        apikey: config.anonKey,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ refresh_token: refreshToken }),
    });
    if (!resp.ok) return null;
    const payload = (await resp.json()) as {
      access_token?: string;
      refresh_token?: string;
      user?: SupabaseAuthUserResponse;
    };
    if (!payload.access_token || !payload.refresh_token || !payload.user?.id) return null;
    const user = await verifySupabaseAccessToken(payload.access_token);
    if (!user) return null;
    return { user, accessToken: payload.access_token, refreshToken: payload.refresh_token };
  } catch {
    return null;
  }
}

export interface ResolvedRequestSession {
  user: VerifiedServerUser;
  accessToken: string;
  /** Refresh token hasil rotasi yang wajib ditulis ulang ke cookie, bila ada. */
  rotatedRefreshToken: string | null;
}

/** Sesi dari cookie HttpOnly (utama) atau header Bearer (klien non-browser/pengujian). */
export async function resolveRequestSession(
  request: Request,
): Promise<ResolvedRequestSession | null> {
  const bearer = extractBearerToken(request);
  if (bearer) {
    const user = await verifySupabaseAccessToken(bearer);
    return user ? { user, accessToken: bearer, rotatedRefreshToken: null } : null;
  }
  const refreshToken = extractSessionCookie(request);
  if (!refreshToken) return null;
  const session = await refreshSupabaseSession(refreshToken);
  if (!session) return null;
  return {
    user: session.user,
    accessToken: session.accessToken,
    rotatedRefreshToken: session.refreshToken,
  };
}

export async function requireServerSession(request: Request): Promise<VerifiedServerUser> {
  const resolved = await resolveRequestSession(request);
  if (!resolved) {
    throw new Error('Sesi server tidak ditemukan. Silakan masuk kembali.');
  }
  return resolved.user;
}

export async function requireServerAdmin(request: Request): Promise<VerifiedServerUser> {
  const user = await requireServerSession(request);
  if (user.role !== 'admin') {
    throw new Error('Akses ditolak: tindakan ini hanya diizinkan untuk akun Admin.');
  }
  return user;
}
/**
 * Mencabut sesi online pengguna saat ini di server autentikasi
 * (refresh token tidak dapat dipakai lagi), bukan hanya menghapus
 * cookie di browser. Access token yang sudah terbit tetap berlaku
 * sampai kedaluwarsa alaminya yang singkat.
 */
export async function revokeOwnServerSession(accessToken: string): Promise<boolean> {
  const config = getSupabaseServerConfig();
  if (!config || !accessToken.trim()) return false;
  try {
    const resp = await fetch(`${config.url}/auth/v1/logout?scope=local`, {
      method: 'POST',
      headers: {
        apikey: config.anonKey,
        Authorization: `Bearer ${accessToken}`,
      },
    });
    return resp.ok;
  } catch {
    return false;
  }
}

export type RevokeUserAccessResult =
  | { ok: true }
  | { ok: false; message: string; status: 400 | 403 | 404 | 502 };

/**
 * Admin memutus akses online pengguna lain di toko yang sama
 * (mis. HP kasir hilang): profil dinonaktifkan sehingga verifikasi
 * sesi berikutnya ditolak server, dan akun autentikasi diban agar
 * login/refresh baru ditolak. Mengaktifkan kembali membalik keduanya;
 * pengguna wajib masuk ulang dengan kata sandi.
 */
export async function setUserServerAccess(input: {
  admin: VerifiedServerUser;
  userId: string;
  active: boolean;
}): Promise<RevokeUserAccessResult> {
  const config = getSupabaseServerConfig();
  if (!config?.serviceRoleKey) {
    return { ok: false, message: 'Konfigurasi server autentikasi belum lengkap.', status: 502 };
  }
  if (input.userId === input.admin.id) {
    return {
      ok: false,
      message: 'Akun Admin yang sedang masuk tidak dapat memutus aksesnya sendiri dari sini.',
      status: 400,
    };
  }
  const profile = await fetchAuthoritativeProfile(input.userId);
  if (!profile) {
    return { ok: false, message: 'Pengguna tidak ditemukan di server.', status: 404 };
  }
  if (profile.store_id !== input.admin.storeId) {
    return { ok: false, message: 'Pengguna berada di toko lain.', status: 403 };
  }
  const headers = {
    apikey: config.serviceRoleKey,
    Authorization: `Bearer ${config.serviceRoleKey}`,
    'Content-Type': 'application/json',
  };
  try {
    const profileResp = await fetch(
      `${config.url}/rest/v1/profiles?id=eq.${encodeURIComponent(input.userId)}`,
      {
        method: 'PATCH',
        headers: { ...headers, Prefer: 'return=minimal' },
        body: JSON.stringify({ is_active: input.active }),
      },
    );
    if (!profileResp.ok) {
      return { ok: false, message: 'Gagal memperbarui status pengguna di server.', status: 502 };
    }
    const banResp = await fetch(
      `${config.url}/auth/v1/admin/users/${encodeURIComponent(input.userId)}`,
      {
        method: 'PUT',
        headers,
        body: JSON.stringify({ ban_duration: input.active ? 'none' : '876000h' }),
      },
    );
    if (!banResp.ok) {
      return {
        ok: false,
        message:
          'Profil sudah diperbarui, tetapi status ban akun autentikasi gagal diubah. Periksa lagi sebelum mengandalkan pemutusan ini.',
        status: 502,
      };
    }
    return { ok: true };
  } catch {
    return { ok: false, message: 'Gagal menghubungi server autentikasi.', status: 502 };
  }
}

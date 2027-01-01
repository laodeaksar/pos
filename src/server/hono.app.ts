import { Hono, type MiddlewareHandler } from 'hono';
import { syncPullQuerySchema, syncPushRequestSchema } from '@/features/sync/sync.types';
import {
  authenticateWithSupabasePassword,
  getAuthConfigStatus,
  isLoginRateLimitedShared,
  loginCredentialsSchema,
  loginRateLimitKey,
  recordLoginFailureShared,
  recordLoginSuccessShared,
  resolveRequestSession,
  revokeOwnServerSession,
  setUserServerAccess,
  serializeClearSessionCookie,
  serializeSessionCookie,
  UUID_PATTERN,
  type VerifiedServerUser,
} from './auth';
import { isSupabaseAuthConfigured } from './supabase.server';
import { processSyncPull, processSyncPushBatch } from './sync.service';
import { createSupabaseSyncStore, type SyncPersistenceStore } from './sync.store';
import {
  createSyncRateLimiter,
  evaluateWorkerWaf,
  type SyncRateLimiter,
} from './waf';

export interface ApiEnv {
  Variables: {
    authUser: VerifiedServerUser;
    accessToken: string;
  };
}

export interface CreateApiAppOptions {
  /** Override opsional store sinkronisasi untuk pengujian unit/integrasi tanpa jaringan eksternal */
  syncStore?: SyncPersistenceStore;
  /** Override opsional pembatas laju sinkronisasi untuk pengujian unit */
  syncRateLimiter?: SyncRateLimiter;
}

/**
 * Middleware autentikasi berbasis Bearer token Supabase untuk endpoint Hono privat.
 */
export const requireAuthMiddleware: MiddlewareHandler<ApiEnv> = async (c, next) => {
  const resolved = await resolveRequestSession(c.req.raw);
  if (!resolved) {
    return c.json(
      { ok: false, message: 'Sesi server tidak ditemukan. Silakan masuk kembali.' },
      401,
    );
  }
  c.set('authUser', resolved.user);
  c.set('accessToken', resolved.accessToken);
  await next();
  if (resolved.rotatedRefreshToken) {
    c.header('Set-Cookie', serializeSessionCookie(resolved.rotatedRefreshToken, c.req.raw), {
      append: true,
    });
  }
};

/**
 * Middleware otorisasi khusus Admin (menolak peran Kasir di server).
 */
export const requireAdminMiddleware: MiddlewareHandler<ApiEnv> = async (c, next) => {
  const resolved = await resolveRequestSession(c.req.raw);
  if (!resolved) {
    return c.json(
      { ok: false, message: 'Sesi server tidak ditemukan. Silakan masuk kembali.' },
      401,
    );
  }
  if (resolved.user.role !== 'admin') {
    return c.json(
      { ok: false, message: 'Akses ditolak: tindakan ini hanya diizinkan untuk akun Admin.' },
      403,
    );
  }
  c.set('authUser', resolved.user);
  c.set('accessToken', resolved.accessToken);
  await next();
  if (resolved.rotatedRefreshToken) {
    c.header('Set-Cookie', serializeSessionCookie(resolved.rotatedRefreshToken, c.req.raw), {
      append: true,
    });
  }
};

/** Tolak permintaan ubah-data lintas origin (perlindungan CSRF untuk sesi cookie). */
export const requireSameOriginMiddleware: MiddlewareHandler<ApiEnv> = async (c, next) => {
  const origin = c.req.header('origin');
  if (origin) {
    let originHost = '';
    try {
      originHost = new URL(origin).host.toLowerCase();
    } catch {
      return c.json({ ok: false, message: 'Origin permintaan tidak valid.' }, 403);
    }
    const forwardedHost = c.req.header('x-forwarded-host')?.split(',')[0]?.trim().toLowerCase();
    const requestHost = (
      forwardedHost ||
      c.req.header('host')?.trim().toLowerCase() ||
      new URL(c.req.url).host.toLowerCase()
    );
    if (originHost !== requestHost) {
      return c.json({ ok: false, message: 'Permintaan lintas situs ditolak.' }, 403);
    }
  } else {
    const fetchSite = c.req.header('sec-fetch-site')?.trim().toLowerCase();
    if (fetchSite === 'cross-site') {
      return c.json({ ok: false, message: 'Permintaan lintas situs ditolak.' }, 403);
    }
  }
  await next();
};

/**
 * Factory aplikasi API Hono untuk seluruh endpoint `/api/*` di dalam TanStack Start.
 * Memakai Web Standard Request/Response sehingga kompatibel penuh dengan Cloudflare Workers.
 */
export function createApiApp(options?: CreateApiAppOptions): Hono<ApiEnv> {
  const app = new Hono<ApiEnv>().basePath('/api');
  const syncRateLimiter = options?.syncRateLimiter ?? createSyncRateLimiter();

  // Header keamanan + anti-cache untuk seluruh respons API.
  app.use('*', async (c, next) => {
    await next();
    c.header('Cache-Control', 'no-store, max-age=0');
    c.header('X-Content-Type-Options', 'nosniff');
    c.header('X-Frame-Options', 'DENY');
    c.header('Referrer-Policy', 'same-origin');
    c.header('Permissions-Policy', 'camera=(self), microphone=(), geolocation=()');
    c.header('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'");
    if (new URL(c.req.url).protocol === 'https:') {
      c.header('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    }
  });

  // Lapisan WAF ringan untuk seluruh endpoint API (tolak scanner UA, jalur probe, metode ilegal).
  app.use('*', async (c, next) => {
    const blocked = evaluateWorkerWaf(c.req.raw);
    if (blocked) {
      return blocked;
    }
    await next();
  });

  // Batas ukuran body sebelum parse JSON (batch sinkronisasi maks 50 item),
  // termasuk pemeriksaan streaming untuk permintaan chunked tanpa Content-Length.
  const MAX_BODY_BYTES = 1_000_000;
  app.use('*', async (c, next) => {
    if (c.req.method === 'POST' || c.req.method === 'PUT' || c.req.method === 'PATCH') {
      const lengthHeader = c.req.header('content-length');
      if (lengthHeader !== undefined) {
        const length = Number(lengthHeader);
        if (Number.isFinite(length) && length > MAX_BODY_BYTES) {
          return c.json({ ok: false, message: 'Data permintaan terlalu besar.' }, 413);
        }
      }
      if (c.req.raw.body) {
        const reader = c.req.raw.clone().body?.getReader();
        if (reader) {
          let totalBytes = 0;
          try {
            while (true) {
              const { done, value } = await reader.read();
              if (done) break;
              totalBytes += value?.byteLength ?? 0;
              if (totalBytes > MAX_BODY_BYTES) {
                await reader.cancel().catch(() => undefined);
                return c.json({ ok: false, message: 'Data permintaan terlalu besar.' }, 413);
              }
            }
          } catch {
            return c.json({ ok: false, message: 'Data permintaan tidak dapat dibaca.' }, 400);
          } finally {
            reader.releaseLock();
          }
        }
      }
    }
    await next();
  });

  app.get('/health', (c) => {
    return c.json({ ok: true });
  });

  app.get('/auth/status', (c) => {
    return c.json({
      ok: true,
      ...getAuthConfigStatus(),
    });
  });

  app.post('/auth/login', requireSameOriginMiddleware, async (c) => {
    let rawBody: unknown;
    try {
      rawBody = await c.req.json();
    } catch {
      return c.json(
        {
          ok: false,
          message: 'Format data login tidak valid. Pastikan mengirim JSON yang benar.',
        },
        400,
      );
    }

    const parsed = loginCredentialsSchema.safeParse(rawBody);
    if (!parsed.success) {
      return c.json(
        {
          ok: false,
          message: parsed.error.issues[0]?.message ?? 'Email atau kata sandi tidak valid.',
        },
        400,
      );
    }

    const rateKey = loginRateLimitKey(c.req.raw, parsed.data.email);
    if (await isLoginRateLimitedShared(rateKey)) {
      return c.json(
        {
          ok: false,
          message: 'Terlalu banyak percobaan masuk. Tunggu beberapa menit lalu coba lagi.',
        },
        429,
      );
    }

    const result = await authenticateWithSupabasePassword(parsed.data);
    if (!result.ok) {
      await recordLoginFailureShared(rateKey);
      return c.json({ ok: false, message: result.message }, 401);
    }

    await recordLoginSuccessShared(rateKey);
    c.header(
      'Set-Cookie',
      serializeSessionCookie(result.session.refreshToken, c.req.raw),
      { append: true },
    );
    return c.json({ ok: true, user: result.session.user }, 200);
  });

  app.post('/auth/logout', requireSameOriginMiddleware, async (c) => {
    const resolved = await resolveRequestSession(c.req.raw);
    if (resolved) {
      await revokeOwnServerSession(resolved.accessToken);
    }
    c.header('Set-Cookie', serializeClearSessionCookie(c.req.raw), { append: true });
    return c.json({ ok: true, message: 'Sesi online telah diakhiri.' });
  });

  app.post(
    '/auth/user-access',
    requireSameOriginMiddleware,
    requireAdminMiddleware,
    async (c) => {
      const body = (await c.req.json().catch(() => null)) as {
        userId?: unknown;
        active?: unknown;
      } | null;
      if (!body || typeof body.userId !== 'string' || typeof body.active !== 'boolean') {
        return c.json({ ok: false, message: 'Permintaan tidak valid.' }, 400);
      }
      const normalizedUserId = body.userId.trim();
      if (!UUID_PATTERN.test(normalizedUserId)) {
        return c.json({ ok: false, message: 'Format identitas pengguna tidak valid.' }, 400);
      }
      const result = await setUserServerAccess({
        admin: c.get('authUser'),
        userId: normalizedUserId,
        active: body.active,
      });
      if (!result.ok) {
        return c.json({ ok: false, message: result.message }, result.status);
      }
      return c.json({
        ok: true,
        message: body.active
          ? 'Akses pengguna diaktifkan kembali. Pengguna wajib masuk ulang.'
          : 'Sesi dan akses online pengguna telah diputus.',
      });
    },
  );

  app.get('/auth/me', requireAuthMiddleware, (c) => {
    const authUser = c.get('authUser');
    return c.json({
      ok: true,
      user: authUser,
    });
  });

  // --- Endpoint Sinkronisasi Online (Tahap 6) ---

  app.get('/sync/status', (c) => {
    const configured = Boolean(options?.syncStore) || isSupabaseAuthConfigured();
    return c.json({ ok: true, configured });
  });

  const requireSyncRateLimit: MiddlewareHandler<ApiEnv> = async (c, next) => {
    const limit = syncRateLimiter.check(c.req.raw);
    if (!limit.allowed) {
      c.header('Retry-After', String(limit.retryAfterSeconds));
      return c.json(
        {
          ok: false,
          message: 'Terlalu banyak permintaan sinkronisasi. Tunggu sebentar lalu coba lagi.',
        },
        429,
      );
    }
    await next();
  };

  app.post('/sync/push', requireSyncRateLimit, requireSameOriginMiddleware, requireAuthMiddleware, async (c) => {
    let rawBody: unknown;
    try {
      rawBody = await c.req.json();
    } catch {
      return c.json(
        {
          ok: false,
          message: 'Format data sinkronisasi tidak valid.',
        },
        400,
      );
    }

    const parsed = syncPushRequestSchema.safeParse(rawBody);
    if (!parsed.success) {
      return c.json(
        {
          ok: false,
          message: parsed.error.issues[0]?.message ?? 'Data antrean sinkronisasi tidak valid.',
        },
        400,
      );
    }

    const store = options?.syncStore ?? createSupabaseSyncStore(c.get('accessToken'));
    if (!store) {
      return c.json(
        {
          ok: false,
          message: 'Server sinkronisasi Supabase belum dikonfigurasi pada lingkungan ini.',
        },
        503,
      );
    }

    const authUser = c.get('authUser');
    const result = await processSyncPushBatch(store, authUser, parsed.data);
    return c.json(result, 200);
  });

  app.get('/sync/pull', requireSyncRateLimit, requireAuthMiddleware, async (c) => {
    const rawCursor = c.req.query('cursor');
    const rawHistoryOnly = c.req.query('history_only');
    const parsedQuery = syncPullQuerySchema.safeParse({
      cursor: rawCursor ? rawCursor : undefined,
      history_only: rawHistoryOnly ? rawHistoryOnly : undefined,
    });

    if (!parsedQuery.success) {
      return c.json(
        {
          ok: false,
          message: 'Parameter kursor sinkronisasi tidak valid.',
        },
        400,
      );
    }

    const store = options?.syncStore ?? createSupabaseSyncStore(c.get('accessToken'));
    if (!store) {
      return c.json(
        {
          ok: false,
          message: 'Server sinkronisasi Supabase belum dikonfigurasi pada lingkungan ini.',
        },
        503,
      );
    }

    const authUser = c.get('authUser');
    const historyOnly =
      parsedQuery.data.history_only === '1' || parsedQuery.data.history_only === 'true';
    const result = await processSyncPull(
      store,
      authUser,
      parsedQuery.data.cursor ?? null,
      historyOnly ? { historyOnly: true } : undefined,
    );
    return c.json(result, 200);
  });

  app.notFound((c) => {
    return c.json(
      {
        ok: false,
        message: 'Endpoint API tidak ditemukan.',
      },
      404,
    );
  });

  app.onError((_err, c) => {
    return c.json(
      {
        ok: false,
        message: 'Terjadi kesalahan internal pada server API. Silakan coba lagi.',
      },
      500,
    );
  });

  return app;
}

export const apiApp = createApiApp();

import { Hono, type MiddlewareHandler } from 'hono';
import { APP_VERSION } from '@/lib/version';
import { syncPullQuerySchema, syncPushRequestSchema } from '@/features/sync/sync.types';
import {
  authenticateWithSupabasePassword,
  extractBearerToken,
  getAuthConfigStatus,
  loginCredentialsSchema,
  requireServerAdmin,
  requireServerSession,
  type VerifiedServerUser,
} from './auth';
import { isSupabaseAuthConfigured } from './supabase.server';
import { processSyncPull, processSyncPushBatch } from './sync.service';
import { createSupabaseSyncStore, type SyncPersistenceStore } from './sync.store';

export interface ApiEnv {
  Variables: {
    authUser: VerifiedServerUser;
    accessToken: string;
  };
}

export interface CreateApiAppOptions {
  /** Override opsional store sinkronisasi untuk pengujian unit/integrasi tanpa jaringan eksternal */
  syncStore?: SyncPersistenceStore;
}

/**
 * Middleware autentikasi berbasis Bearer token Supabase untuk endpoint Hono privat.
 */
export const requireAuthMiddleware: MiddlewareHandler<ApiEnv> = async (c, next) => {
  try {
    const token = extractBearerToken(c.req.raw) ?? '';
    const user = await requireServerSession(c.req.raw);
    c.set('authUser', user);
    c.set('accessToken', token);
    await next();
  } catch (err) {
    return c.json(
      {
        ok: false,
        message: err instanceof Error ? err.message : 'Sesi server tidak valid.',
      },
      401,
    );
  }
};

/**
 * Middleware otorisasi khusus Admin (menolak peran Kasir di server).
 */
export const requireAdminMiddleware: MiddlewareHandler<ApiEnv> = async (c, next) => {
  try {
    const token = extractBearerToken(c.req.raw) ?? '';
    const user = await requireServerAdmin(c.req.raw);
    c.set('authUser', user);
    c.set('accessToken', token);
    await next();
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Akses ditolak.';
    const status = message.toLowerCase().includes('akses ditolak') ? 403 : 401;
    return c.json({ ok: false, message }, status);
  }
};

/**
 * Factory aplikasi API Hono untuk seluruh endpoint `/api/*` di dalam TanStack Start.
 * Memakai Web Standard Request/Response sehingga kompatibel penuh dengan Cloudflare Workers.
 */
export function createApiApp(options?: CreateApiAppOptions): Hono<ApiEnv> {
  const app = new Hono<ApiEnv>().basePath('/api');

  // Pastikan seluruh respons API tidak pernah di-cache oleh browser, proxy, maupun Service Worker
  app.use('*', async (c, next) => {
    await next();
    c.header('Cache-Control', 'no-store, max-age=0');
  });

  app.get('/health', (c) => {
    return c.json({
      ok: true,
      service: 'pos-kasir-offline',
      runtime: 'hono',
      version: APP_VERSION,
      timestamp: new Date().toISOString(),
    });
  });

  app.get('/auth/status', (c) => {
    return c.json({
      ok: true,
      ...getAuthConfigStatus(),
    });
  });

  app.post('/auth/login', async (c) => {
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

    const result = await authenticateWithSupabasePassword(parsed.data);
    return c.json(result, result.ok ? 200 : 401);
  });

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
    return c.json({
      ok: true,
      configured,
      mode: configured ? 'supabase' : 'local_only',
      message: configured
        ? 'Sinkronisasi online Supabase siap digunakan.'
        : 'Server sinkronisasi online belum dikonfigurasi. Data tetap tersimpan aman di perangkat.',
    });
  });

  app.post('/sync/push', requireAuthMiddleware, async (c) => {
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

  app.get('/sync/pull', requireAuthMiddleware, async (c) => {
    const rawCursor = c.req.query('cursor');
    const parsedQuery = syncPullQuerySchema.safeParse({
      cursor: rawCursor ? rawCursor : undefined,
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
    const result = await processSyncPull(store, authUser, parsedQuery.data.cursor ?? null);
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

import { describe, expect, it } from 'vitest';
import { createApiApp } from '@/server/hono.app';

describe('Hono API (/api/*)', () => {
  const app = createApiApp();

  it('mengembalikan status sehat pada GET /api/health dengan Cache-Control no-store', async () => {
    const res = await app.request('/api/health');
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toContain('no-store');

    const body = (await res.json()) as Record<string, unknown>;
    expect(body).toEqual({ ok: true });
  });

  it('memasang header keamanan pada respons API', async () => {
    const res = await app.request('https://pos.example/api/health');
    expect(res.headers.get('x-content-type-options')).toBe('nosniff');
    expect(res.headers.get('x-frame-options')).toBe('DENY');
    expect(res.headers.get('referrer-policy')).toBe('same-origin');
    expect(res.headers.get('content-security-policy')).toContain("frame-ancestors 'none'");
    expect(res.headers.get('strict-transport-security')).toContain('max-age=31536000');
  });

  it('menolak body permintaan yang terlalu besar dengan 413', async () => {
    const res = await app.request('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Content-Length': '2000000' },
      body: '{}',
    });
    expect(res.status).toBe(413);
  });

  it('mengembalikan status konfigurasi Supabase pada GET /api/auth/status', async () => {
    const res = await app.request('/api/auth/status');
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toContain('no-store');

    const body = (await res.json()) as { ok: boolean; supabaseConfigured: boolean };
    expect(body.ok).toBe(true);
    expect(typeof body.supabaseConfigured).toBe('boolean');
  });

  it('memvalidasi payload JSON dan kredensial pada POST /api/auth/login', async () => {
    const badJsonRes = await app.request('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{invalid-json',
    });
    expect(badJsonRes.status).toBe(400);

    const invalidEmailRes = await app.request('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'bukan-email', password: '123' }),
    });
    expect(invalidEmailRes.status).toBe(400);
    const body = (await invalidEmailRes.json()) as { ok: boolean; message: string };
    expect(body.ok).toBe(false);
    expect(body.message).toBeTruthy();
  });

  it('menolak GET /api/auth/me tanpa Bearer token yang valid dengan status 401', async () => {
    const res = await app.request('/api/auth/me');
    expect(res.status).toBe(401);
    const body = (await res.json()) as { ok: boolean; message: string };
    expect(body.ok).toBe(false);
    expect(body.message).toContain('Sesi server');
  });

  it('mengembalikan JSON 404 yang rapi untuk endpoint tidak dikenal', async () => {
    const res = await app.request('/api/tidak-ada');
    expect(res.status).toBe(404);
    const body = (await res.json()) as { ok: boolean; message: string };
    expect(body.ok).toBe(false);
    expect(body.message).toContain('tidak ditemukan');
  });
});

describe('Fase 2: sesi cookie HttpOnly', () => {
  const storeId = '123e4567-e89b-42d3-a456-426614174000';
  const userId = '123e4567-e89b-42d3-a456-426614174001';

  function mockSupabase(profile: unknown) {
    process.env.SUPABASE_URL = 'https://supabase.test';
    process.env.SUPABASE_ANON_KEY = 'anon-test';
    const originalFetch = globalThis.fetch;
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/auth/v1/token')) {
        return Response.json({
          access_token: 'access-test',
          refresh_token: 'refresh-test',
          user: { id: userId, email: 'admin@toko.id' },
        });
      }
      if (url.includes('/auth/v1/user')) {
        return Response.json({ id: userId, email: 'admin@toko.id' });
      }
      if (url.includes('/rest/v1/profiles')) {
        return Response.json(profile === null ? [] : [profile]);
      }
      return new Response('not found', { status: 404 });
    }) as typeof fetch;
    return () => {
      globalThis.fetch = originalFetch;
      delete process.env.SUPABASE_URL;
      delete process.env.SUPABASE_ANON_KEY;
    };
  }

  it('login online memasang cookie HttpOnly dan tidak mengembalikan token di JSON', async () => {
    const restore = mockSupabase({
      id: userId,
      store_id: storeId,
      name: 'Admin',
      role: 'admin',
      is_active: true,
    });
    try {
      const app = createApiApp();
      const res = await app.request('https://pos.test/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: 'https://pos.test' },
        body: JSON.stringify({ email: 'admin@toko.id', password: 'rahasia123' }),
      });
      expect(res.status).toBe(200);
      const cookie = res.headers.get('set-cookie') ?? '';
      expect(cookie).toContain('pos_session=refresh-test');
      expect(cookie).toContain('HttpOnly');
      expect(cookie).toContain('SameSite=Lax');
      expect(cookie).toContain('Secure');
      const body = await res.text();
      expect(body).not.toContain('access-test');
      expect(body).not.toContain('refresh-test');

      // Reload: cookie saja cukup untuk /auth/me (refresh di server).
      const me = await app.request('https://pos.test/api/auth/me', {
        headers: { Cookie: 'pos_session=refresh-test' },
      });
      expect(me.status).toBe(200);

      // Logout menghapus cookie; tanpa cookie endpoint privat menolak.
      const logout = await app.request('https://pos.test/api/auth/logout', {
        method: 'POST',
        headers: { Origin: 'https://pos.test', Cookie: 'pos_session=refresh-test' },
      });
      expect(logout.headers.get('set-cookie')).toContain('Max-Age=0');
      const meAfter = await app.request('https://pos.test/api/auth/me');
      expect(meAfter.status).toBe(401);
    } finally {
      restore();
    }
  });

  it('menolak pengguna Supabase tanpa profil toko (tanpa fallback default-store)', async () => {
    const restore = mockSupabase(null);
    try {
      const app = createApiApp();
      const res = await app.request('https://pos.test/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: 'https://pos.test' },
        body: JSON.stringify({ email: 'baru@toko.id', password: 'rahasia123' }),
      });
      expect(res.status).toBe(401);
      expect(res.headers.get('set-cookie')).toBeNull();
      const body = (await res.json()) as { message: string };
      expect(body.message).toContain('belum terhubung ke toko');
    } finally {
      restore();
    }
  });

  it('menolak permintaan ubah-data lintas origin', async () => {
    const app = createApiApp();
    const res = await app.request('https://pos.test/api/sync/push', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'https://jahat.test' },
      body: JSON.stringify({ items: [] }),
    });
    expect(res.status).toBe(403);
  });
});

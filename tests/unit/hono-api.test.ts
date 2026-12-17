import { describe, expect, it } from 'vitest';
import { createApiApp } from '@/server/hono.app';

describe('Hono API (/api/*)', () => {
  const app = createApiApp();

  it('mengembalikan status sehat pada GET /api/health dengan Cache-Control no-store', async () => {
    const res = await app.request('/api/health');
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toContain('no-store');

    const body = (await res.json()) as {
      ok: boolean;
      runtime: string;
      service: string;
      version: string;
    };
    expect(body.ok).toBe(true);
    expect(body.runtime).toBe('hono');
    expect(body.service).toBe('pos-kasir-offline');
    expect(body.version).toBeTruthy();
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

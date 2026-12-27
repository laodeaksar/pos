import { describe, expect, it } from 'vitest';
import { createApiApp } from '@/server/hono.app';
import {
  createSyncRateLimiter,
  evaluateWorkerWaf,
  isAllowedHttpMethod,
  isBlockedProbePath,
  isBlockedUserAgent,
} from '@/server/waf';

describe('Perlindungan WAF ringan Worker & Hono', () => {
  it('memblokir jalur pemindaian berbahaya namun meloloskan rute aplikasi dan PWA yang sah', () => {
    const blockedPaths = [
      '/.env',
      '/.env.production',
      '/.git/config',
      '/.htaccess',
      '/wp-admin',
      '/wp-admin/install.php',
      '/wp-login.php',
      '/xmlrpc.php',
      '/phpmyadmin/index.php',
      '/backup.sql',
      '/db.bak',
      '/cgi-bin/test',
      '/vendor/autoload.php',
      '/../etc/passwd',
      '/%2e%2e/secret',
    ];
    for (const p of blockedPaths) {
      expect(isBlockedProbePath(p), `${p} harus diblokir`).toBe(true);
    }

    const allowedPaths = [
      '/',
      '/kasir',
      '/produk',
      '/riwayat',
      '/laporan',
      '/pengaturan',
      '/login',
      '/sw.js',
      '/manifest.webmanifest',
      '/.well-known/security.txt',
      '/api/health',
      '/api/auth/login',
      '/api/sync/push',
      '/api/sync/pull',
    ];
    for (const p of allowedPaths) {
      expect(isBlockedProbePath(p), `${p} harus lolos`).toBe(false);
    }
  });

  it('memblokir User-Agent scanner berbahaya dan UA kosong di trafik edge Cloudflare', () => {
    expect(isBlockedUserAgent('sqlmap/1.7.2', false)).toBe(true);
    expect(isBlockedUserAgent('Mozilla/5.0 Nikto/2.1.6', false)).toBe(true);
    expect(isBlockedUserAgent('Nuclei - Open-source project', true)).toBe(true);
    expect(isBlockedUserAgent('', true)).toBe(true);
    expect(isBlockedUserAgent('   ', true)).toBe(true);

    // Permintaan lokal/test tanpa header edge dan browser normal tetap lolos
    expect(isBlockedUserAgent('', false)).toBe(false);
    expect(
      isBlockedUserAgent(
        'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/131.0.0.0 Mobile Safari/537.36',
        true,
      ),
    ).toBe(false);
  });

  it('menolak metode HTTP yang tidak diizinkan dengan 405 dan header Allow', () => {
    expect(isAllowedHttpMethod('GET')).toBe(true);
    expect(isAllowedHttpMethod('POST')).toBe(true);
    expect(isAllowedHttpMethod('TRACE')).toBe(false);
    expect(isAllowedHttpMethod('PROPFIND')).toBe(false);

    const res = evaluateWorkerWaf(
      new Request('https://kasir.example/api/health', { method: 'PROPFIND' }),
    );
    expect(res).not.toBeNull();
    expect(res?.status).toBe(405);
    expect(res?.headers.get('allow')).toContain('GET');
    expect(res?.headers.get('cache-control')).toContain('no-store');
    expect(res?.headers.get('strict-transport-security')).toContain('max-age=31536000');
  });

  it('mengembalikan 403 JSON untuk serangan API dan 403 teks untuk jalur dokumen', async () => {
    const app = createApiApp();

    const scannerRes = await app.request('https://kasir.example/api/health', {
      headers: { 'User-Agent': 'sqlmap/1.8' },
    });
    expect(scannerRes.status).toBe(403);
    const scannerBody = (await scannerRes.json()) as { ok: boolean; message: string };
    expect(scannerBody.ok).toBe(false);

    const edgeEmptyUaRes = await app.request('https://kasir.example/api/health', {
      headers: { 'CF-Ray': '8a1b2c3d4e5f-CGK' },
    });
    expect(edgeEmptyUaRes.status).toBe(403);

    const probeDocRes = evaluateWorkerWaf(
      new Request('https://kasir.example/.env', {
        headers: { 'User-Agent': 'Mozilla/5.0' },
      }),
    );
    expect(probeDocRes?.status).toBe(403);
    expect(probeDocRes?.headers.get('content-type')).toContain('text/plain');
  });

  it('membatasi laju permintaan sinkronisasi per IP dengan 429 dan pulih setelah jendela waktu reset', async () => {
    let fakeNow = 1_700_000_000_000;
    const limiter = createSyncRateLimiter({
      maxRequests: 2,
      windowMs: 10_000,
      now: () => fakeNow,
    });
    const app = createApiApp({ syncRateLimiter: limiter });

    const reqInit: RequestInit = {
      headers: {
        'User-Agent': 'Mozilla/5.0',
        'CF-Connecting-IP': '203.0.113.10',
      },
    };

    // 2 permintaan pertama lolos rate limiter (lanjut ke cek auth -> 401)
    const r1 = await app.request('https://kasir.example/api/sync/pull', reqInit);
    const r2 = await app.request('https://kasir.example/api/sync/pull', reqInit);
    expect(r1.status).toBe(401);
    expect(r2.status).toBe(401);

    // Permintaan ke-3 dalam jendela yang sama ditolak 429 dengan Retry-After
    const r3 = await app.request('https://kasir.example/api/sync/pull', reqInit);
    expect(r3.status).toBe(429);
    expect(Number(r3.headers.get('retry-after'))).toBeGreaterThanOrEqual(1);
    const body3 = (await r3.json()) as { ok: boolean; message: string };
    expect(body3.ok).toBe(false);

    // IP berbeda tidak ikut terblokir
    const otherIp = await app.request('https://kasir.example/api/sync/pull', {
      headers: {
        'User-Agent': 'Mozilla/5.0',
        'CF-Connecting-IP': '203.0.113.22',
      },
    });
    expect(otherIp.status).toBe(401);

    // Setelah jendela waktu berlalu, IP pertama kembali lolos rate limiter
    fakeNow += 10_001;
    const r4 = await app.request('https://kasir.example/api/sync/pull', reqInit);
    expect(r4.status).toBe(401);
  });
});

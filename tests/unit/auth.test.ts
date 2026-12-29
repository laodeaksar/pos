import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  MS_PER_DAY,
  assertRolePermission,
  canPerformAction,
  evaluateOfflineSession,
  isSessionLocked,
  resolveBootLockState,
} from '@/features/auth/auth.logic';
import {
  extractBearerToken,
  normalizeServerRole,
  revokeOwnServerSession,
  setUserServerAccess,
} from '@/server/auth';

describe('evaluateOfflineSession (batas sesi offline 7 hari)', () => {
  const baseTime = new Date('2026-12-01T08:00:00.000Z').getTime();

  it('mengizinkan transaksi saat sesi offline masih dalam 7 hari', () => {
    const result = evaluateOfflineSession(
      {
        is_authenticated: true,
        last_online_login_at: new Date(baseTime).toISOString(),
        offline_session_max_days: 7,
      },
      baseTime + 2 * MS_PER_DAY,
    );

    expect(result.status).toBe('valid');
    expect(result.canCreateTransactions).toBe(true);
    expect(result.remainingDays).toBe(5);
  });

  it('memberi peringatan saat sisa sesi offline kurang dari 1 hari', () => {
    const result = evaluateOfflineSession(
      {
        is_authenticated: true,
        last_online_login_at: new Date(baseTime).toISOString(),
        offline_session_max_days: 7,
      },
      baseTime + 6.5 * MS_PER_DAY,
    );

    expect(result.status).toBe('expiring_soon');
    expect(result.canCreateTransactions).toBe(true);
    expect(result.remainingDays).toBe(1);
    expect(result.message).toBeTruthy();
  });

  it('memblokir transaksi baru saat melewati batas 7 hari offline', () => {
    const result = evaluateOfflineSession(
      {
        is_authenticated: true,
        last_online_login_at: new Date(baseTime).toISOString(),
        offline_session_max_days: 7,
      },
      baseTime + 7 * MS_PER_DAY + 60_000,
    );

    expect(result.status).toBe('expired');
    expect(result.canCreateTransactions).toBe(false);
    expect(result.remainingDays).toBe(0);
    expect(result.message).toContain('7 hari');
  });

  it('memblokir transaksi jika sesi belum login', () => {
    const result = evaluateOfflineSession(
      {
        is_authenticated: false,
        last_online_login_at: new Date(baseTime).toISOString(),
        offline_session_max_days: 7,
      },
      baseTime + 1000,
    );

    expect(result.status).toBe('unauthenticated');
    expect(result.canCreateTransactions).toBe(false);
  });
});

describe('RBAC Admin vs Kasir', () => {
  it('memberi Admin izin penuh pada fitur sensitif', () => {
    expect(canPerformAction('admin', 'products:manage')).toBe(true);
    expect(canPerformAction('admin', 'stock:adjust')).toBe(true);
    expect(canPerformAction('admin', 'transactions:refund')).toBe(true);
    expect(canPerformAction('admin', 'settings:manage')).toBe(true);
    expect(canPerformAction('admin', 'users:manage')).toBe(true);
    expect(canPerformAction('admin', 'audit:view')).toBe(true);
  });

  it('membatasi Kasir agar tidak bisa mengubah harga/produk, stok manual, refund, atau pengaturan', () => {
    expect(canPerformAction('cashier', 'pos:transact')).toBe(true);
    expect(canPerformAction('cashier', 'products:view')).toBe(true);
    expect(canPerformAction('cashier', 'transactions:view')).toBe(true);
    expect(canPerformAction('cashier', 'reports:view')).toBe(true);

    expect(canPerformAction('cashier', 'products:manage')).toBe(false);
    expect(canPerformAction('cashier', 'categories:manage')).toBe(false);
    expect(canPerformAction('cashier', 'stock:adjust')).toBe(false);
    expect(canPerformAction('cashier', 'transactions:refund')).toBe(false);
    expect(canPerformAction('cashier', 'settings:manage')).toBe(false);
    expect(canPerformAction('cashier', 'users:manage')).toBe(false);

    expect(() => assertRolePermission('cashier', 'products:manage')).toThrow(/Akses ditolak/i);
  });
});

describe('Helper autentikasi server (least privilege)', () => {
  it('mengekstrak Bearer token dengan benar dan menolak header tidak valid', () => {
    const validReq = new Request('https://example.com', {
      headers: { Authorization: 'Bearer abc.def.ghi' },
    });
    expect(extractBearerToken(validReq)).toBe('abc.def.ghi');

    const badReq = new Request('https://example.com', {
      headers: { Authorization: 'Basic dXNlcjpwYXNz' },
    });
    expect(extractBearerToken(badReq)).toBeNull();
  });

  it('menormalisasi peran tak dikenal ke cashier sebagai prinsip hak minimum', () => {
    expect(normalizeServerRole('admin')).toBe('admin');
    expect(normalizeServerRole('cashier')).toBe('cashier');
    expect(normalizeServerRole('superadmin')).toBeNull();
    expect(normalizeServerRole(undefined)).toBeNull();
  });
});

describe('Gerbang kunci PIN fail-closed saat muat ulang', () => {
  it('langsung menganggap sesi aktif terkunci sejak status pending (tanpa celah frame terbuka)', () => {
    expect(isSessionLocked(true, 'pending')).toBe(true);
    expect(isSessionLocked(true, 'locked')).toBe(true);
    expect(isSessionLocked(true, 'unlocked')).toBe(false);
    expect(isSessionLocked(false, 'pending')).toBe(false);
    expect(isSessionLocked(false, 'locked')).toBe(false);
    expect(isSessionLocked(false, 'unlocked')).toBe(false);
  });

  it('selalu mengunci sesi aktif pada awal boot/muat ulang dan membiarkan sesi kosong terbuka ke login', () => {
    expect(resolveBootLockState({ is_authenticated: true })).toBe('locked');
    expect(resolveBootLockState({ is_authenticated: false })).toBe('unlocked');
    expect(resolveBootLockState(null)).toBe('unlocked');
    expect(resolveBootLockState(undefined)).toBe('unlocked');
  });

  it('merender layar loading penuh dan PinLockScreen penuh di WorkspaceShell sebelum AppShell dimuat', () => {
    const shellSource = readFileSync(
      resolve(process.cwd(), 'src/components/layout/WorkspaceShell.tsx'),
      'utf8',
    );
    const loadingGateIdx = shellSource.indexOf('if (!dbReady || !authReady)');
    const unauthGateIdx = shellSource.indexOf('if (!isAuthenticated)');
    const lockGateIdx = shellSource.indexOf('if (isLocked)');
    const appShellIdx = shellSource.indexOf('<AppShell');

    expect(loadingGateIdx).toBeGreaterThan(-1);
    expect(unauthGateIdx).toBeGreaterThan(loadingGateIdx);
    expect(lockGateIdx).toBeGreaterThan(unauthGateIdx);
    expect(appShellIdx).toBeGreaterThan(lockGateIdx);
  });
});

describe('pencabutan sesi server', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    delete process.env.SUPABASE_URL;
    delete process.env.SUPABASE_ANON_KEY;
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;
  });

  function stubConfig() {
    process.env.SUPABASE_URL = 'https://contoh.supabase.co';
    process.env.SUPABASE_ANON_KEY = 'anon-uji';
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'service-uji';
  }

  it('logout mencabut refresh token di server autentikasi', async () => {
    stubConfig();
    const fetchMock = vi.fn(async () => new Response(null, { status: 204 }));
    vi.stubGlobal('fetch', fetchMock);
    expect(await revokeOwnServerSession('access-uji')).toBe(true);
    expect(fetchMock).toHaveBeenCalledWith(
      'https://contoh.supabase.co/auth/v1/logout?scope=local',
      expect.objectContaining({ method: 'POST' }),
    );
  });

  it('Admin memutus akses pengguna toko yang sama dan menolak toko lain', async () => {
    stubConfig();
    const admin = {
      id: 'admin-1',
      email: 'admin@uji.test',
      name: 'Admin',
      role: 'admin' as const,
      storeId: '11111111-1111-4111-8111-111111111111',
    };
    const calls: Array<{ url: string; method: string; body?: string }> = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init?: RequestInit) => {
        calls.push({ url, method: init?.method ?? 'GET', body: init?.body as string });
        if (url.includes('/rest/v1/profiles') && (init?.method ?? 'GET') === 'GET') {
          return Response.json([
            { id: 'kasir-1', store_id: admin.storeId, name: 'Kasir', role: 'cashier', is_active: true },
          ]);
        }
        return new Response(null, { status: 204 });
      }),
    );
    expect(await setUserServerAccess({ admin, userId: 'kasir-1', active: false })).toEqual({
      ok: true,
    });
    expect(calls.some((c) => c.method === 'PATCH' && c.body?.includes('"is_active":false'))).toBe(true);
    expect(calls.some((c) => c.method === 'PUT' && c.body?.includes('876000h'))).toBe(true);

    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        Response.json([
          { id: 'kasir-2', store_id: '22222222-2222-4222-8222-222222222222', role: 'cashier', is_active: true },
        ]),
      ),
    );
    const rejected = await setUserServerAccess({ admin, userId: 'kasir-2', active: false });
    expect(rejected.ok).toBe(false);
    if (!rejected.ok) expect(rejected.status).toBe(403);
  });
});

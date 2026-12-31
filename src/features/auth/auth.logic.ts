import type { SessionMetaRecord, UserRole } from '@/lib/db/schema';

export const OFFLINE_SESSION_DEFAULT_MAX_DAYS = 7;
export const MS_PER_DAY = 24 * 60 * 60 * 1000;

export type PosPermission =
  | 'pos:transact'
  | 'products:view'
  | 'products:manage'
  | 'categories:manage'
  | 'stock:adjust'
  | 'stock:override'
  | 'discount:apply'
  | 'transactions:view'
  | 'transactions:refund'
  | 'reports:view'
  | 'settings:manage'
  | 'users:manage'
  | 'audit:view'
  | 'conflicts:resolve'
  | 'backup:manage'
  | 'members:manage'
  | 'credits:manage'
  | 'credits:record'
  | 'suppliers:manage'
  | 'shifts:use'
  | 'accounting:manage'
  | 'opname:manage'
  | 'expenses:manage'
  | 'drawer:record';

const ROLE_PERMISSIONS: Record<UserRole, ReadonlySet<PosPermission>> = {
  admin: new Set<PosPermission>([
    'pos:transact',
    'products:view',
    'products:manage',
    'categories:manage',
    'stock:adjust',
    'stock:override',
    'discount:apply',
    'transactions:view',
    'transactions:refund',
    'reports:view',
    'settings:manage',
    'users:manage',
    'audit:view',
    'conflicts:resolve',
    'backup:manage',
    'members:manage',
    'credits:manage',
    'credits:record',
    'suppliers:manage',
    'shifts:use',
    'accounting:manage',
    'opname:manage',
    'expenses:manage',
    'drawer:record',
  ]),
  cashier: new Set<PosPermission>([
    'pos:transact',
    'products:view',
    'transactions:view',
    'reports:view',
    'credits:record',
    'shifts:use',
    'drawer:record',
  ]),
};

export function canPerformAction(role: UserRole | null | undefined, permission: PosPermission): boolean {
  if (!role) return false;
  return ROLE_PERMISSIONS[role]?.has(permission) ?? false;
}

export function assertRolePermission(
  role: UserRole | null | undefined,
  permission: PosPermission,
  customMessage?: string,
): void {
  if (!canPerformAction(role, permission)) {
    throw new Error(
      customMessage ?? 'Akses ditolak: tindakan ini hanya dapat dilakukan oleh akun Admin.',
    );
  }
}

export function formatUserRoleLabel(role: UserRole): string {
  return role === 'admin' ? 'Admin' : 'Kasir';
}

export type OfflineSessionStatusKind = 'valid' | 'expiring_soon' | 'expired' | 'unauthenticated';

export interface OfflineSessionEvaluation {
  status: OfflineSessionStatusKind;
  canCreateTransactions: boolean;
  maxDays: number;
  elapsedDays: number;
  remainingDays: number;
  expiresAt: string | null;
  message: string | null;
}

/**
 * Fungsi murni untuk mengevaluasi batas sesi offline 7 hari sejak login online terakhir.
 * Jika melewati batas (default 7 hari):
 * - Data lokal tetap aman & terbaca
 * - Transaksi baru diblokir sampai pengguna login ulang saat online
 */
export function evaluateOfflineSession(
  session: Pick<
    SessionMetaRecord,
    'last_online_login_at' | 'offline_session_max_days' | 'is_authenticated'
  > | null | undefined,
  nowMs: number = Date.now(),
): OfflineSessionEvaluation {
  const maxDays =
    session && Number.isFinite(session.offline_session_max_days) && session.offline_session_max_days > 0
      ? Math.trunc(session.offline_session_max_days)
      : OFFLINE_SESSION_DEFAULT_MAX_DAYS;

  if (!session || session.is_authenticated === false || !session.last_online_login_at) {
    return {
      status: 'unauthenticated',
      canCreateTransactions: false,
      maxDays,
      elapsedDays: maxDays,
      remainingDays: 0,
      expiresAt: null,
      message: 'Silakan masuk terlebih dahulu untuk mulai menggunakan layar kasir.',
    };
  }

  const lastLoginMs = new Date(session.last_online_login_at).getTime();
  if (!Number.isFinite(lastLoginMs)) {
    return {
      status: 'expired',
      canCreateTransactions: false,
      maxDays,
      elapsedDays: maxDays,
      remainingDays: 0,
      expiresAt: null,
      message: 'Sesi offline tidak valid. Silakan login ulang saat online untuk melanjutkan transaksi.',
    };
  }

  const maxMs = maxDays * MS_PER_DAY;
  const elapsedMs = Math.max(0, nowMs - lastLoginMs);
  const expiresAt = new Date(lastLoginMs + maxMs).toISOString();

  if (elapsedMs > maxMs) {
    return {
      status: 'expired',
      canCreateTransactions: false,
      maxDays,
      elapsedDays: Math.floor(elapsedMs / MS_PER_DAY),
      remainingDays: 0,
      expiresAt,
      message: `Masa sesi offline (${maxDays} hari) telah berakhir. Data transaksi lama tetap aman di perangkat, namun transaksi baru diblokir sampai Anda masuk kembali saat online.`,
    };
  }

  const remainingMs = Math.max(0, maxMs - elapsedMs);
  const remainingDays = Math.max(1, Math.ceil(remainingMs / MS_PER_DAY));
  const elapsedDays = Math.floor(elapsedMs / MS_PER_DAY);

  if (remainingDays <= 1) {
    return {
      status: 'expiring_soon',
      canCreateTransactions: true,
      maxDays,
      elapsedDays,
      remainingDays,
      expiresAt,
      message:
        'Sesi offline tersisa kurang dari 1 hari. Sambungkan internet dan masuk ulang agar kasir tidak terhenti.',
    };
  }

  return {
    status: 'valid',
    canCreateTransactions: true,
    maxDays,
    elapsedDays,
    remainingDays,
    expiresAt,
    message: null,
  };
}

export type SessionLockState = 'pending' | 'locked' | 'unlocked';

/**
 * Menentukan apakah sesi aktif harus berada dalam kondisi terkunci PIN.
 * Bersifat tertutup secara default (fail-closed): selama lockState masih 'pending'
 * atau 'locked', sesi yang sudah autentikasi langsung dianggap terkunci pada siklus
 * render pertama sehingga halaman utama tidak pernah tampil sebelum PIN diverifikasi.
 */
export function isSessionLocked(
  isAuthenticated: boolean,
  lockState: SessionLockState,
): boolean {
  return isAuthenticated && lockState !== 'unlocked';
}

/**
 * Menentukan status kunci awal begitu database lokal selesai membaca sesi.
 * Setiap kali aplikasi dibuka atau dimuat ulang, sesi aktif selalu wajib dibuka dengan PIN.
 */
export function resolveBootLockState(
  session: Pick<SessionMetaRecord, 'is_authenticated'> | null | undefined,
): 'locked' | 'unlocked' {
  if (!session || session.is_authenticated === false) {
    return 'unlocked';
  }
  return 'locked';
}


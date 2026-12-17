import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  completeAuthenticatedLogin,
  getActiveSessionMeta,
  listCachedUsers,
  logoutSession,
  verifyUserPinAndUnlock,
  type PinUnlockResult,
} from '@/lib/db/auth.repo';
import { getPosDatabase } from '@/lib/db/database';
import type { SessionMetaRecord, UserCacheRecord, UserRole } from '@/lib/db/schema';
import {
  canPerformAction,
  evaluateOfflineSession,
  type OfflineSessionEvaluation,
  type PosPermission,
} from './auth.logic';

const TAB_UNLOCK_KEY = 'pos_kasir_tab_unlocked';

export interface ActiveAuthUser {
  id: string;
  name: string;
  role: UserRole;
}

export interface AuthContextValue {
  ready: boolean;
  session: SessionMetaRecord | null;
  users: UserCacheRecord[];
  user: ActiveAuthUser | null;
  isAuthenticated: boolean;
  isLocked: boolean;
  isAdmin: boolean;
  /** Token akses online disimpan hanya di memori React untuk header Authorization: Bearer /api/sync/* */
  accessToken: string | null;
  offlineSession: OfflineSessionEvaluation;
  can: (permission: PosPermission) => boolean;
  lockScreen: () => void;
  unlockWithPin: (pin: string) => Promise<PinUnlockResult>;
  loginLocalWithPin: (userId: string, pin: string, isOnline: boolean) => Promise<PinUnlockResult>;
  completeOnlineLogin: (input: {
    userId: string;
    name: string;
    email?: string | null;
    role: UserRole;
    initialPin?: string;
    accessToken?: string;
  }) => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function readTabUnlockedFlag(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.sessionStorage.getItem(TAB_UNLOCK_KEY) === '1';
  } catch {
    return false;
  }
}

function writeTabUnlockedFlag(unlocked: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    if (unlocked) {
      window.sessionStorage.setItem(TAB_UNLOCK_KEY, '1');
    } else {
      window.sessionStorage.removeItem(TAB_UNLOCK_KEY);
    }
  } catch {
    // Abaikan jika sessionStorage dibatasi
  }
}

export function AuthProvider({ dbReady, children }: { dbReady: boolean; children: ReactNode }) {
  const db = getPosDatabase();
  const [nowTick, setNowTick] = useState(() => Date.now());
  const [lockState, setLockState] = useState<'pending' | 'locked' | 'unlocked'>('pending');
  const [accessToken, setAccessToken] = useState<string | null>(null);

  // Perbarui evaluasi sesi offline 7 hari secara berkala tiap 60 detik
  useEffect(() => {
    const id = window.setInterval(() => setNowTick(Date.now()), 60_000);
    return () => window.clearInterval(id);
  }, []);

  const authData = useLiveQuery(async () => {
    if (!dbReady) return null;
    const [session, users] = await Promise.all([
      getActiveSessionMeta(db),
      listCachedUsers(db),
    ]);
    return { session: session ?? null, users };
  }, [dbReady]);

  const session = authData?.session ?? null;
  const users = authData?.users ?? [];
  const ready = dbReady && authData !== null && authData !== undefined;

  // Saat aplikasi dibuka ulang di tab baru setelah pernah login/kunci, minta PIN buka cepat
  useEffect(() => {
    if (!ready || lockState !== 'pending') return;
    if (!session || session.is_authenticated === false) {
      setLockState('unlocked');
      return;
    }

    const tabAlreadyUnlocked = readTabUnlockedFlag();
    const shouldRequireQuickPin = Boolean(session.last_unlocked_at) && !tabAlreadyUnlocked;
    if (shouldRequireQuickPin) {
      setLockState('locked');
    } else {
      writeTabUnlockedFlag(true);
      setLockState('unlocked');
    }
  }, [ready, lockState, session]);

  const isAuthenticated = Boolean(session && session.is_authenticated !== false);
  const isLocked = isAuthenticated && lockState === 'locked';

  const user = useMemo<ActiveAuthUser | null>(() => {
    if (!session || !isAuthenticated) return null;
    return {
      id: session.last_user_id,
      name: session.last_user_name,
      role: session.last_user_role,
    };
  }, [session, isAuthenticated]);

  const offlineSession = useMemo(
    () => evaluateOfflineSession(session, nowTick),
    [session, nowTick],
  );

  const can = useCallback(
    (permission: PosPermission) => canPerformAction(user?.role, permission),
    [user?.role],
  );

  const lockScreen = useCallback(() => {
    writeTabUnlockedFlag(false);
    setLockState('locked');
    if (session?.is_authenticated !== false) {
      void db.session_meta.update('current', {
        last_unlocked_at: new Date().toISOString(),
      });
    }
  }, [db, session?.is_authenticated]);

  const unlockWithPin = useCallback(
    async (pin: string): Promise<PinUnlockResult> => {
      if (!session) {
        return { valid: false, message: 'Sesi pengguna tidak ditemukan.' };
      }
      const res = await verifyUserPinAndUnlock(
        session.last_user_id,
        pin,
        { switchActiveUser: false, refreshOnlineTimestamp: false },
        db,
      );
      if (res.valid) {
        writeTabUnlockedFlag(true);
        setLockState('unlocked');
      }
      return res;
    },
    [db, session],
  );

  const loginLocalWithPin = useCallback(
    async (userId: string, pin: string, isOnline: boolean): Promise<PinUnlockResult> => {
      const res = await verifyUserPinAndUnlock(
        userId,
        pin,
        { switchActiveUser: true, refreshOnlineTimestamp: isOnline },
        db,
      );
      if (res.valid) {
        writeTabUnlockedFlag(true);
        setLockState('unlocked');
        setNowTick(Date.now());
      }
      return res;
    },
    [db],
  );

  const completeOnlineLogin = useCallback(
    async (input: {
      userId: string;
      name: string;
      email?: string | null;
      role: UserRole;
      initialPin?: string;
      accessToken?: string;
    }) => {
      await completeAuthenticatedLogin(
        {
          userId: input.userId,
          name: input.name,
          email: input.email,
          role: input.role,
          initialPin: input.initialPin,
          authMode: 'supabase',
          refreshOnlineTimestamp: true,
        },
        db,
      );
      setAccessToken(input.accessToken ?? null);
      writeTabUnlockedFlag(true);
      setLockState('unlocked');
      setNowTick(Date.now());
    },
    [db],
  );

  const logout = useCallback(async () => {
    await logoutSession(db);
    setAccessToken(null);
    writeTabUnlockedFlag(false);
    setLockState('unlocked');
    setNowTick(Date.now());
  }, [db]);

  const value = useMemo<AuthContextValue>(
    () => ({
      ready,
      session,
      users,
      user,
      isAuthenticated,
      isLocked,
      isAdmin: user?.role === 'admin',
      accessToken,
      offlineSession,
      can,
      lockScreen,
      unlockWithPin,
      loginLocalWithPin,
      completeOnlineLogin,
      logout,
    }),
    [
      ready,
      session,
      users,
      user,
      isAuthenticated,
      isLocked,
      accessToken,
      offlineSession,
      can,
      lockScreen,
      unlockWithPin,
      loginLocalWithPin,
      completeOnlineLogin,
      logout,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth harus dipakai di dalam AuthProvider.');
  }
  return ctx;
}

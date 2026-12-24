import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { useQuery } from '@tanstack/react-query';
import { authMeQueryOptions } from './auth.queries';
import {
  completeAuthenticatedLogin,
  getActiveSessionMeta,
  listCachedUsers,
  logoutSession,
  touchOnlineLogin,
  verifyUserPinAndUnlock,
  type PinUnlockResult,
} from '@/lib/db/auth.repo';
import { getPosDatabase } from '@/lib/db/database';
import { usePosLiveQueryState } from '@/lib/db/usePosLiveQuery';
import type { SessionMetaRecord, UserCacheRecord, UserRole } from '@/lib/db/schema';
import {
  canPerformAction,
  evaluateOfflineSession,
  isSessionLocked,
  resolveBootLockState,
  type OfflineSessionEvaluation,
  type PosPermission,
  type SessionLockState,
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
  /** Sesi online cookie HttpOnly terverifikasi server (token tidak dipegang browser JS). */
  hasOnlineSession: boolean;
  offlineSession: OfflineSessionEvaluation;
  can: (permission: PosPermission) => boolean;
  lockScreen: () => void;
  unlockWithPin: (pin: string) => Promise<PinUnlockResult>;
  loginLocalWithPin: (userId: string, pin: string) => Promise<PinUnlockResult>;
  completeOnlineLogin: (input: {
    userId: string;
    name: string;
    email?: string | null;
    role: UserRole;
    initialPin?: string;
  }) => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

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
  const [lockState, setLockState] = useState<SessionLockState>('pending');
  const [hasOnlineSession, setHasOnlineSession] = useState(false);
  // Pengguna yang baru saja login, sebelum useLiveQuery sempat membaca sesi
  // baru dari Dexie. Tanpa ini, navigasi ke /kasir berlomba dengan pembacaan
  // sesi: WorkspaceShell melihat "belum masuk" dan mengembalikan ke /login,
  // sehingga pengguna harus login dua kali.
  const [justLoggedInUser, setJustLoggedInUser] = useState<ActiveAuthUser | null>(null);

  // Perbarui evaluasi sesi offline 7 hari secara berkala tiap 60 detik
  useEffect(() => {
    const id = window.setInterval(() => setNowTick(Date.now()), 60_000);
    return () => window.clearInterval(id);
  }, []);

  const { data: authData } = usePosLiveQueryState(async () => {
    if (!dbReady) return null;
    const [session, users] = await Promise.all([
      getActiveSessionMeta(db),
      listCachedUsers(db),
    ]);
    return { session: session ?? null, users };
  }, [dbReady]);

  const session = authData?.session ?? null;
  const users = useMemo(() => authData?.users ?? [], [authData?.users]);
  const ready = dbReady && authData !== null && authData !== undefined;

  // Saat aplikasi dibuka/dimuat ulang, sinkronkan lockState awal dari 'pending'
  // ke 'locked' (bila ada sesi aktif) atau 'unlocked' (bila belum ada sesi).
  // Karena isSessionLocked bersifat fail-closed, status 'pending' sudah dianggap
  // terkunci sejak render pertama sehingga halaman utama tidak pernah tampil sekilas.
  useEffect(() => {
    if (!ready || lockState !== 'pending') return;
    const nextLockState = resolveBootLockState(session);
    if (nextLockState === 'locked') {
      writeTabUnlockedFlag(false);
    }
    setLockState(nextLockState);
  }, [ready, lockState, session]);

  // Verifikasi sesi online cookie ke server lewat TanStack Query hanya saat
  // ada sesi Supabase aktif di perangkat (hindari 401/abort tak perlu di rute publik atau mode lokal).
  const shouldProbeOnlineSession = Boolean(
    ready && session && session.is_authenticated !== false && session.auth_mode === 'supabase',
  );
  const authMeQuery = useQuery(authMeQueryOptions(shouldProbeOnlineSession));
  const onlineProbeAppliedRef = useRef<string | null>(null);
  useEffect(() => {
    const user = authMeQuery.data;
    if (!user?.id || onlineProbeAppliedRef.current === user.id) return;
    onlineProbeAppliedRef.current = user.id;
    setHasOnlineSession(true);
    void touchOnlineLogin(user.id, db);
  }, [authMeQuery.data, db]);

  const isAuthenticated = Boolean((session && session.is_authenticated !== false) || justLoggedInUser);
  const isLocked = isSessionLocked(isAuthenticated, lockState);

  const user = useMemo<ActiveAuthUser | null>(() => {
    if (session && session.is_authenticated !== false) {
      return {
        id: session.last_user_id,
        name: session.last_user_name,
        role: session.last_user_role,
      };
    }
    return justLoggedInUser;
  }, [session, justLoggedInUser]);

  useEffect(() => {
    if (justLoggedInUser && session?.last_user_id === justLoggedInUser.id && session.is_authenticated !== false) {
      setJustLoggedInUser(null);
    }
  }, [justLoggedInUser, session]);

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
        { switchActiveUser: false },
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
    async (userId: string, pin: string): Promise<PinUnlockResult> => {
      const res = await verifyUserPinAndUnlock(userId, pin, { switchActiveUser: true }, db);
      if (res.valid && res.user) {
        setJustLoggedInUser({ id: res.user.id, name: res.user.name, role: res.user.role });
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
      setJustLoggedInUser({ id: input.userId, name: input.name, role: input.role });
      setHasOnlineSession(true);
      writeTabUnlockedFlag(true);
      setLockState('unlocked');
      setNowTick(Date.now());
    },
    [db],
  );

  const logout = useCallback(async () => {
    try {
      await fetch('/api/auth/logout', { method: 'POST', credentials: 'same-origin' });
    } catch {
      // Offline: sesi lokal tetap diakhiri; cookie kedaluwarsa sendiri di server.
    }
    await logoutSession(db);
    setJustLoggedInUser(null);
    setHasOnlineSession(false);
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
      hasOnlineSession,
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
      hasOnlineSession,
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

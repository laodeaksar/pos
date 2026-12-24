import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import {
  ensureInitialLocalData,
  subscribePosDatabaseLifecycle,
} from '@/lib/db/database';
import {
  registerServiceWorker,
  requestAndInspectStorage,
  type ServiceWorkerReadiness,
  type StorageStatusInfo,
} from '@/lib/pwa';
import {
  applyThemePreference,
  getStoredThemePreference,
  type ThemePreference,
} from '@/lib/theme';

export interface AppRuntimeContextValue {
  dbReady: boolean;
  dbError: string | null;
  dbVersionChanged: boolean;
  dbBlocked: boolean;
  theme: ThemePreference;
  setTheme: (next: ThemePreference) => void;
  swStatus: ServiceWorkerReadiness;
  storageStatus: StorageStatusInfo | null;
  setStorageStatus: (next: StorageStatusInfo) => void;
  applySwUpdate: (() => void) | null;
}

const AppRuntimeContext = createContext<AppRuntimeContextValue | null>(null);

export function AppRuntimeProvider({ children }: { children: ReactNode }) {
  const [dbReady, setDbReady] = useState(false);
  const [dbError, setDbError] = useState<string | null>(null);
  const [dbVersionChanged, setDbVersionChanged] = useState(false);
  const [dbBlocked, setDbBlocked] = useState(false);
  const [theme, setThemeState] = useState<ThemePreference>(() => getStoredThemePreference());
  const [swStatus, setSwStatus] = useState<ServiceWorkerReadiness>('checking');
  const [storageStatus, setStorageStatus] = useState<StorageStatusInfo | null>(null);
  const [applySwUpdate, setApplySwUpdate] = useState<(() => void) | null>(null);

  useEffect(() => {
    const stored = getStoredThemePreference();
    setThemeState(stored);
    applyThemePreference(stored, { suppressTransitions: false });

    const disposeDbLifecycle = subscribePosDatabaseLifecycle((event) => {
      if (event === 'versionchange') {
        setDbVersionChanged(true);
      } else if (event === 'blocked') {
        setDbBlocked(true);
      }
    });

    const disposeSw = registerServiceWorker({
      onStatusChange: (status) => setSwStatus(status),
      onUpdateAvailable: (triggerUpdate) => {
        setApplySwUpdate(() => triggerUpdate);
      },
    });

    void requestAndInspectStorage().then(setStorageStatus);

    ensureInitialLocalData()
      .then(() => {
        setDbBlocked(false);
        setDbReady(true);
      })
      .catch(() => {
        setDbError(
          'Penyimpanan lokal IndexedDB tidak dapat dibuka pada browser ini. Pastikan mode privasi tidak memblokir penyimpanan lokal.',
        );
      });

    return () => {
      disposeDbLifecycle();
      disposeSw();
    };
  }, []);

  const setTheme = useCallback((next: ThemePreference) => {
    applyThemePreference(next, { suppressTransitions: true });
    setThemeState(next);
  }, []);

  const value = useMemo<AppRuntimeContextValue>(
    () => ({
      dbReady,
      dbError,
      dbVersionChanged,
      dbBlocked,
      theme,
      setTheme,
      swStatus,
      storageStatus,
      setStorageStatus,
      applySwUpdate,
    }),
    [
      applySwUpdate,
      dbBlocked,
      dbError,
      dbReady,
      dbVersionChanged,
      setTheme,
      storageStatus,
      swStatus,
      theme,
    ],
  );

  return <AppRuntimeContext.Provider value={value}>{children}</AppRuntimeContext.Provider>;
}

export function useAppRuntime(): AppRuntimeContextValue {
  const ctx = useContext(AppRuntimeContext);
  if (!ctx) {
    throw new Error('useAppRuntime harus digunakan di dalam AppRuntimeProvider.');
  }
  return ctx;
}

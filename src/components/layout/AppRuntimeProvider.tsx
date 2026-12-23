import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { ensureInitialLocalData } from '@/lib/db/database';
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
  const [theme, setThemeState] = useState<ThemePreference>(() => getStoredThemePreference());
  const [swStatus, setSwStatus] = useState<ServiceWorkerReadiness>('checking');
  const [storageStatus, setStorageStatus] = useState<StorageStatusInfo | null>(null);
  const [applySwUpdate, setApplySwUpdate] = useState<(() => void) | null>(null);

  useEffect(() => {
    const stored = getStoredThemePreference();
    setThemeState(stored);
    applyThemePreference(stored, { suppressTransitions: false });

    const disposeSw = registerServiceWorker({
      onStatusChange: (status) => setSwStatus(status),
      onUpdateAvailable: (triggerUpdate) => {
        setApplySwUpdate(() => triggerUpdate);
      },
    });

    void requestAndInspectStorage().then(setStorageStatus);

    ensureInitialLocalData()
      .then(() => setDbReady(true))
      .catch(() => {
        setDbError(
          'Penyimpanan lokal IndexedDB tidak dapat dibuka pada browser ini. Pastikan mode privasi tidak memblokir penyimpanan lokal.',
        );
      });

    return () => {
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
      theme,
      setTheme,
      swStatus,
      storageStatus,
      setStorageStatus,
      applySwUpdate,
    }),
    [applySwUpdate, dbError, dbReady, setTheme, storageStatus, swStatus, theme],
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

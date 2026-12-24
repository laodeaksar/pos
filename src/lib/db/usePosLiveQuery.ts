import { useRef } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';

export interface PosLiveQueryState<T> {
  data: T | undefined;
  error: Error | null;
  isLoading: boolean;
}

type QueryOutcome<T> =
  | { status: 'ready'; data: T }
  | { status: 'error'; error: Error; isClosed: boolean };

/**
 * Mendeteksi galat koneksi IndexedDB tertutup (misalnya saat tab lain
 * memicu `versionchange` dan tab ini menutup koneksi secara aman).
 */
export function isDatabaseClosedError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const candidate = err as { name?: unknown; message?: unknown };
  const name = typeof candidate.name === 'string' ? candidate.name : '';
  const message = typeof candidate.message === 'string' ? candidate.message : '';
  return (
    name === 'DatabaseClosedError' ||
    name === 'InvalidStateError' ||
    /database has been closed|DatabaseClosedError/i.test(message)
  );
}

export function normalizeLiveQueryError(err: unknown): Error {
  if (err instanceof Error) return err;
  return new Error(
    typeof err === 'string' && err.trim()
      ? err
      : 'Gagal membaca data lokal dari penyimpanan perangkat.',
  );
}

/**
 * Pembungkus `useLiveQuery` Dexie v4 dengan penanganan galat terstruktur.
 * - Tidak pernah melempar galat ke boundary React saat IndexedDB gagal dibaca.
 * - Jika terjadi `DatabaseClosedError` (upgrade multi-tab), mempertahankan
 *   data terakhir yang berhasil dibaca agar layar tidak berkedip kosong di
 *   balik banner muat ulang.
 */
export function usePosLiveQueryState<T>(
  querier: () => Promise<T> | T,
  deps: unknown[] = [],
): PosLiveQueryState<T> {
  const lastGoodDataRef = useRef<T | undefined>(undefined);

  const outcome = useLiveQuery<QueryOutcome<T> | undefined>(async () => {
    try {
      const value = await querier();
      return { status: 'ready', data: value };
    } catch (err) {
      return {
        status: 'error',
        error: normalizeLiveQueryError(err),
        isClosed: isDatabaseClosedError(err),
      };
    }
  }, deps);

  if (!outcome) {
    return {
      data: lastGoodDataRef.current,
      error: null,
      isLoading: lastGoodDataRef.current === undefined,
    };
  }

  if (outcome.status === 'ready') {
    lastGoodDataRef.current = outcome.data;
    return {
      data: outcome.data,
      error: null,
      isLoading: false,
    };
  }

  if (outcome.isClosed && lastGoodDataRef.current !== undefined) {
    return {
      data: lastGoodDataRef.current,
      error: null,
      isLoading: false,
    };
  }

  return {
    data: lastGoodDataRef.current,
    error: outcome.error,
    isLoading: false,
  };
}

/**
 * Versi ringkas `usePosLiveQueryState` dengan nilai fallback bawaan saat
 * masih memuat atau terjadi kendala pembacaan.
 */
export function usePosLiveQuery<T>(
  querier: () => Promise<T> | T,
  deps: unknown[],
  fallback: T,
): T {
  const { data } = usePosLiveQueryState(querier, deps);
  return data === undefined ? fallback : data;
}

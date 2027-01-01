import { queryOptions } from '@tanstack/react-query';
import { queryKeys } from '@/lib/router-context';
import { fetchSyncServerStatus } from './sync.engine';

/** Status server sinkronisasi (online saja, aman di-cache Query). */
export function syncStatusQueryOptions(isOnline: boolean) {
  return queryOptions({
    queryKey: queryKeys.syncStatus,
    queryFn: ({ signal }) => fetchSyncServerStatus(signal),
    enabled: isOnline,
    staleTime: 5 * 60_000,
    retry: false,
  });
}

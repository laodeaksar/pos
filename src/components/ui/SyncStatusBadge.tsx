import { CloudOff, RefreshCw, Wifi } from 'lucide-react';
import { formatDateTimeId } from '@/lib/format';

export interface SyncStatusBadgeProps {
  isOnline: boolean;
  pendingCount: number;
  lastSyncedAt: string | null;
  onClick?: () => void;
}

export function SyncStatusBadge({
  isOnline,
  pendingCount,
  lastSyncedAt,
  onClick,
}: SyncStatusBadgeProps) {
  const statusLabel = isOnline ? 'Online' : 'Offline';
  const pendingLabel =
    pendingCount > 0 ? `${pendingCount} Menunggu Sinkronisasi` : 'Semua Tersimpan Lokal';
  const ariaLabel = `${statusLabel}, ${pendingLabel}`;
  const compactCount = pendingCount > 99 ? '99+' : String(pendingCount);

  const content = (
    <>
      {/* Status Online/Offline: ikon saja di HP, ikon + teks di tablet/PC */}
      <span
        className={`inline-flex items-center gap-1.5 text-xs font-semibold whitespace-nowrap ${
          isOnline ? 'text-success' : 'text-warning'
        }`}
      >
        {isOnline ? (
          <Wifi className="w-4 h-4 sm:w-3.5 sm:h-3.5 shrink-0" aria-hidden="true" />
        ) : (
          <CloudOff className="w-4 h-4 sm:w-3.5 sm:h-3.5 shrink-0" aria-hidden="true" />
        )}
        <span className="hidden sm:inline">{statusLabel}</span>
      </span>

      <span className="text-base-content/30 hidden sm:inline" aria-hidden="true">
        ·
      </span>

      {/* Status Sinkronisasi: ikon + angka kecil di HP, ikon + label lengkap di tablet/PC */}
      <span
        className={`relative inline-flex items-center gap-1 text-xs font-medium whitespace-nowrap tabular-nums ${
          pendingCount > 0 ? 'text-warning' : 'text-base-content/70'
        }`}
      >
        <span className="relative inline-flex items-center justify-center">
          <RefreshCw className="w-4 h-4 sm:w-3 sm:h-3 shrink-0" aria-hidden="true" />
          {pendingCount > 0 && (
            <span
              aria-hidden="true"
              className="sm:hidden absolute -top-2 -right-2.5 min-w-4 h-4 px-1 rounded-full bg-warning text-warning-content text-[10px] leading-none font-bold font-money tabular-nums inline-flex items-center justify-center shadow-xs"
            >
              {compactCount}
            </span>
          )}
        </span>
        <span className="hidden sm:inline">{pendingLabel}</span>
      </span>

      <span className="text-base-content/30 hidden lg:inline" aria-hidden="true">
        ·
      </span>

      <span className="hidden lg:inline text-xs text-base-content/60 whitespace-nowrap">
        Sinkron terakhir: {lastSyncedAt ? formatDateTimeId(lastSyncedAt) : 'Belum pernah'}
      </span>
    </>
  );

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        aria-label={ariaLabel}
        title={`${ariaLabel}. Ketuk untuk melihat detail.`}
        className={`flex items-center gap-2.5 sm:gap-2 rounded-lg border border-base-300 bg-base-200/70 hover:bg-base-200 px-2.5 py-1.5 min-h-10 sm:min-h-9 transition-colors text-left ${
          pendingCount > 0 ? 'pr-3.5 sm:pr-2.5' : ''
        }`.trim()}
      >
        {content}
      </button>
    );
  }

  return (
    <div
      aria-label={ariaLabel}
      className={`flex items-center gap-2.5 sm:gap-2 rounded-lg border border-base-300 bg-base-200/70 px-2.5 py-1.5 min-h-10 sm:min-h-9 ${
        pendingCount > 0 ? 'pr-3.5 sm:pr-2.5' : ''
      }`.trim()}
    >
      {content}
    </div>
  );
}

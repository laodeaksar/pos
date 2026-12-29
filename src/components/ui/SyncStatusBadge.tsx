import * as stylex from '@stylexjs/stylex';
import { syncStatusBadgeStyles as styles } from '@/styles/controls/badge';
import { u } from '@/styles/utilities';
import { formatDateTimeId } from '@/lib/format';

export interface SyncStatusBadgeProps {
  isOnline: boolean;
  pendingCount: number;
  lastSyncedAt: string | null;
  onClick?: () => void;
}

/**
 * Status header ringkas: titik + Online/Offline + jumlah menunggu.
 * Detail (waktu sinkron terakhir, antrean) ada di modal status saat diketuk.
 */
export function SyncStatusBadge({
  isOnline,
  pendingCount,
  lastSyncedAt,
  onClick,
}: SyncStatusBadgeProps) {
  const statusLabel = isOnline ? 'Online' : 'Offline';
  const pendingLabel = pendingCount > 0 ? `${pendingCount} menunggu` : null;
  const ariaLabel = [
    statusLabel,
    pendingCount > 0 ? `${pendingCount} menunggu sinkronisasi` : 'semua tersimpan lokal',
    `sinkron terakhir ${lastSyncedAt ? formatDateTimeId(lastSyncedAt) : 'belum pernah'}`,
  ].join(', ');

  const content = (
    <>
      <span
        aria-hidden="true"
        {...stylex.props(styles.dot, isOnline ? styles.dotOnline : styles.dotOffline)}
      />
      <span
        {...stylex.props(
          u.text_xs,
          u.font_semibold,
          u.whitespace_nowrap,
          isOnline ? u.text_success : u.text_warning,
        )}
      >
        {statusLabel}
      </span>
      {pendingLabel && (
        <span
          {...stylex.props(
            u.text_xs,
            u.font_medium,
            u.whitespace_nowrap,
            u.tabular_nums,
            u.text_warning,
          )}
        >
          · {pendingLabel}
        </span>
      )}
    </>
  );

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        aria-label={ariaLabel}
        title={`${ariaLabel}. Ketuk untuk melihat detail.`}
        {...stylex.props(
          u.flex_center_y,
          u.rounded_lg,
          u.border_default,
          u.transition_colors,
          u.text_left,
          u.cursor_pointer,
          u.focus_ring,
          styles.pill,
          styles.pillInteractiveBg,
        )}
      >
        {content}
      </button>
    );
  }

  return (
    <div
      aria-label={ariaLabel}
      {...stylex.props(
        u.flex_center_y,
        u.rounded_lg,
        u.border_default,
        styles.pill,
        styles.pillStaticBg,
      )}
    >
      {content}
    </div>
  );
}

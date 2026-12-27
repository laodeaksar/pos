import * as stylex from '@stylexjs/stylex';
import { colors } from '../../styles/tokens.stylex';
import { u } from '@/styles/utilities';
import { formatDateTimeId } from '@/lib/format';

const styles = stylex.create({
  pill: {
    minHeight: '2.25rem',
    paddingTop: '0.375rem',
    paddingBottom: '0.375rem',
    paddingLeft: '0.625rem',
    paddingRight: '0.625rem',
    gap: '0.375rem',
  },
  pillInteractiveBg: {
    backgroundColor: {
      default: `color-mix(in oklab, ${colors.base200} 70%, transparent)`,
      ':hover': colors.base200,
    },
  },
  pillStaticBg: {
    backgroundColor: `color-mix(in oklab, ${colors.base200} 70%, transparent)`,
  },
  dot: {
    width: '0.5rem',
    height: '0.5rem',
    borderRadius: '9999px',
    flexShrink: 0,
  },
  dotOnline: { backgroundColor: colors.success },
  dotOffline: { backgroundColor: colors.warning },
});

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
          u.flex,
          u.items_center,
          u.rounded_lg,
          u.border,
          u.border_base_300,
          u.transition_colors,
          u.text_left,
          u.cursor_pointer,
          u.focus_visible_outline_2,
          u.focus_visible_outline_offset_2,
          u.focus_visible_outline_primary,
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
        u.flex,
        u.items_center,
        u.rounded_lg,
        u.border,
        u.border_base_300,
        styles.pill,
        styles.pillStaticBg,
      )}
    >
      {content}
    </div>
  );
}

import * as stylex from '@stylexjs/stylex';
import { colors } from '../../styles/tokens.stylex';
import { u } from '@/styles/utilities';
import { CloudOff, RefreshCw, Wifi } from 'lucide-react';
import { formatDateTimeId } from '@/lib/format';

const styles = stylex.create({
  pillBase: {
    gap: {
      default: '0.625rem',
      '@media (min-width: 40rem)': '0.5rem',
    },
    minHeight: {
      default: '2.5rem',
      '@media (min-width: 40rem)': '2.25rem',
    },
    paddingTop: '0.375rem',
    paddingBottom: '0.375rem',
    paddingLeft: '0.625rem',
    paddingRight: '0.625rem',
  },
  pillPendingRight: {
    paddingRight: {
      default: '0.875rem',
      '@media (min-width: 40rem)': '0.625rem',
    },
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
});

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
        {...stylex.props(
          u.inline_flex,
          u.items_center,
          u.gap_1_5,
          u.text_xs,
          u.font_semibold,
          u.whitespace_nowrap,
          isOnline ? u.text_success : u.text_warning,
        )}
      >
        {isOnline ? (
          <Wifi {...stylex.props(u.combo_w_4_sm_w_3_5_h_4_sm_h_3_5, u.shrink_0)} aria-hidden="true" />
        ) : (
          <CloudOff {...stylex.props(u.combo_w_4_sm_w_3_5_h_4_sm_h_3_5, u.shrink_0)} aria-hidden="true" />
        )}
        <span {...stylex.props(u.combo_hidden_sm_inline)}>{statusLabel}</span>
      </span>

      <span {...stylex.props(u.text_base_content_30, u.combo_hidden_sm_inline)} aria-hidden="true">
        ·
      </span>

      {/* Status Sinkronisasi: ikon + angka kecil di HP, ikon + label lengkap di tablet/PC */}
      <span
        {...stylex.props(
          u.relative,
          u.inline_flex,
          u.items_center,
          u.gap_1,
          u.text_xs,
          u.font_medium,
          u.whitespace_nowrap,
          u.tabular_nums,
          pendingCount > 0 ? u.text_warning : u.text_base_content_70,
        )}
      >
        <span {...stylex.props(u.relative, u.inline_flex, u.items_center, u.justify_center)}>
          <RefreshCw {...stylex.props(u.combo_w_4_sm_w_3_h_4_sm_h_3, u.shrink_0)} aria-hidden="true" />
          {pendingCount > 0 && (
            <span
              aria-hidden="true"
              {...stylex.props(
                u.combo_sm_hidden_inline_flex,
                u.absolute,
                u.neg_top_2,
                u.neg_right_2_5,
                u.min_w_4,
                u.h_4,
                u.px_1,
                u.rounded_full,
                u.bg_warning,
                u.text_warning_content,
                u.text_10px,
                u.leading_none,
                u.font_bold,
                u.font_money,
                u.tabular_nums,
                u.items_center,
                u.justify_center,
                u.shadow_xs,
              )}
            >
              {compactCount}
            </span>
          )}
        </span>
        <span {...stylex.props(u.combo_hidden_sm_inline)}>{pendingLabel}</span>
      </span>

      <span {...stylex.props(u.text_base_content_30, u.combo_hidden_lg_inline)} aria-hidden="true">
        ·
      </span>

      <span {...stylex.props(u.combo_hidden_lg_inline, u.text_xs, u.text_base_content_60, u.whitespace_nowrap)}>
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
          styles.pillBase,
          styles.pillInteractiveBg,
          pendingCount > 0 && styles.pillPendingRight,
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
        styles.pillBase,
        styles.pillStaticBg,
        pendingCount > 0 && styles.pillPendingRight,
      )}
    >
      {content}
    </div>
  );
}

import * as stylex from '@stylexjs/stylex';
import type { StyleXStyles } from '@stylexjs/stylex';
import { u } from '@/styles/utilities';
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
        {...stylex.props(u.inline_flex, u.items_center, u.gap_1_5, u.text_xs, u.font_semibold, u.whitespace_nowrap, (isOnline) && u.text_success, !(isOnline) && u.text_warning)}
      >
        {isOnline ? (
          <Wifi {...stylex.props(u.w_4, u.h_4, u.sm_w_3_5, u.sm_h_3_5, u.shrink_0, u.combo_w_4_sm_w_3_5_h_4_sm_h_3_5)} aria-hidden="true" />
        ) : (
          <CloudOff {...stylex.props(u.w_4, u.h_4, u.sm_w_3_5, u.sm_h_3_5, u.shrink_0, u.combo_w_4_sm_w_3_5_h_4_sm_h_3_5)} aria-hidden="true" />
        )}
        <span {...stylex.props(u.hidden, u.sm_inline, u.combo_hidden_sm_inline)}>{statusLabel}</span>
      </span>

      <span {...stylex.props(u.text_base_content_30, u.hidden, u.sm_inline, u.combo_hidden_sm_inline)} aria-hidden="true">
        ·
      </span>

      {/* Status Sinkronisasi: ikon + angka kecil di HP, ikon + label lengkap di tablet/PC */}
      <span
        {...stylex.props(u.relative, u.inline_flex, u.items_center, u.gap_1, u.text_xs, u.font_medium, u.whitespace_nowrap, u.tabular_nums, (pendingCount > 0) && u.text_warning, !(pendingCount > 0) && u.text_base_content_70)}
      >
        <span {...stylex.props(u.relative, u.inline_flex, u.items_center, u.justify_center)}>
          <RefreshCw {...stylex.props(u.w_4, u.h_4, u.sm_w_3, u.sm_h_3, u.shrink_0, u.combo_w_4_sm_w_3_h_4_sm_h_3)} aria-hidden="true" />
          {pendingCount > 0 && (
            <span
              aria-hidden="true"
              {...stylex.props(u.sm_hidden, u.absolute, u.neg_top_2, u.neg_right_2_5, u.min_w_4, u.h_4, u.px_1, u.rounded_full, u.bg_warning, u.text_warning_content, u.text_10px, u.leading_none, u.font_bold, u.font_money, u.tabular_nums, u.inline_flex, u.items_center, u.justify_center, u.shadow_xs, u.combo_sm_hidden_inline_flex)}
            >
              {compactCount}
            </span>
          )}
        </span>
        <span {...stylex.props(u.hidden, u.sm_inline, u.combo_hidden_sm_inline)}>{pendingLabel}</span>
      </span>

      <span {...stylex.props(u.text_base_content_30, u.hidden, u.lg_inline, u.combo_hidden_lg_inline)} aria-hidden="true">
        ·
      </span>

      <span {...stylex.props(u.hidden, u.lg_inline, u.text_xs, u.text_base_content_60, u.whitespace_nowrap, u.combo_hidden_lg_inline)}>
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
        {...stylex.props(u.flex, u.items_center, u.gap_2_5, u.sm_gap_2, u.rounded_lg, u.border, u.border_base_300, u.bg_base_200_70, u.hover_bg_base_200, u.px_2_5, u.py_1_5, u.min_h_10, u.sm_min_h_9, u.transition_colors, u.text_left, (pendingCount > 0) && u.pr_3_5, (pendingCount > 0) && u.sm_pr_2_5, (pendingCount > 0) && u.combo_gap_2_5_sm_gap_2_bg_base_200_70_hover_bg_base_200_min_h_10_sm_min_h_9_)}
      >
        {content}
      </button>
    );
  }

  return (
    <div
      aria-label={ariaLabel}
      {...stylex.props(u.flex, u.items_center, u.gap_2_5, u.sm_gap_2, u.rounded_lg, u.border, u.border_base_300, u.bg_base_200_70, u.px_2_5, u.py_1_5, u.min_h_10, u.sm_min_h_9, (pendingCount > 0) && u.pr_3_5, (pendingCount > 0) && u.sm_pr_2_5, (pendingCount > 0) && u.combo_gap_2_5_sm_gap_2_min_h_10_sm_min_h_9_pr_3_5_sm_pr_2_5)}
    >
      {content}
    </div>
  );
}

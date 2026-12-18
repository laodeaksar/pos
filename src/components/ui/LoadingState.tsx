import * as stylex from '@stylexjs/stylex';
import type { StyleXStyles } from '@stylexjs/stylex';
import { u, type SxStyles } from '@/styles/utilities';
export interface LoadingStateProps {
  label?: string;
  className?: SxStyles;
}

export function LoadingState({
  label = 'Memuat data lokal...',
  className,
}: LoadingStateProps) {
  return (
    <div
      role="status"
      aria-live="polite"
      {...stylex.props(u.flex, u.flex_col, u.items_center, u.justify_center, u.gap_3, u.py_12, u.text_base_content_70, className as StyleXStyles)}
    >
      <span {...stylex.props(u.loading, u.loading_spinner, u.loading_md, u.text_primary)} aria-hidden="true" />
      <p {...stylex.props(u.text_sm, u.font_medium)}>{label}</p>
    </div>
  );
}

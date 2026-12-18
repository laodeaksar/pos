import * as stylex from '@stylexjs/stylex';
import type { StyleXStyles } from '@stylexjs/stylex';
import { u, type SxStyles } from '@/styles/utilities';
import type { ReactNode } from 'react';

export interface EmptyStateProps {
  icon?: ReactNode;
  title: string;
  description?: string;
  action?: ReactNode;
  className?: SxStyles;
}

export function EmptyState({
  icon,
  title,
  description,
  action,
  className,
}: EmptyStateProps) {
  return (
    <div
      {...stylex.props(u.flex, u.flex_col, u.items_center, u.justify_center, u.text_center, u.rounded_box, u.border, u.border_dashed, u.border_base_300, u.bg_base_100, u.px_6, u.py_10, className as StyleXStyles)}
    >
      {icon && (
        <div {...stylex.props(u.mb_3, u.flex, u.h_12, u.w_12, u.items_center, u.justify_center, u.rounded_xl, u.bg_base_200, u.text_base_content_60)}>
          {icon}
        </div>
      )}
      <h3 {...stylex.props(u.text_base, u.font_semibold, u.text_base_content)}>{title}</h3>
      {description && (
        <p {...stylex.props(u.mt_1, u.max_w_sm, u.text_sm, u.text_base_content_65, u.leading_relaxed)}>{description}</p>
      )}
      {action && <div {...stylex.props(u.mt_4)}>{action}</div>}
    </div>
  );
}

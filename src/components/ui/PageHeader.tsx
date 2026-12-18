import * as stylex from '@stylexjs/stylex';
import type { StyleXStyles } from '@stylexjs/stylex';
import { u, type SxStyles } from '@/styles/utilities';
import type { ReactNode } from 'react';

export interface PageHeaderProps {
  title: string;
  description?: string;
  actions?: ReactNode;
  className?: SxStyles;
}

export function PageHeader({
  title,
  description,
  actions,
  className,
}: PageHeaderProps) {
  return (
    <div
      {...stylex.props(u.flex, u.flex_col, u.gap_3, u.sm_flex_row, u.sm_items_center, u.sm_justify_between, u.combo_flex_col_sm_flex_row, className as StyleXStyles)}
    >
      <div {...stylex.props(u.min_w_0)}>
        <h1 {...stylex.props(u.text_xl, u.sm_text_2xl, u.font_bold, u.tracking_tight, u.text_base_content, u.text_balance, u.combo_text_xl_sm_text_2xl)}>
          {title}
        </h1>
        {description && (
          <p {...stylex.props(u.mt_0_5, u.text_sm, u.text_base_content_70, u.leading_relaxed)}>{description}</p>
        )}
      </div>
      {actions && (
        <div {...stylex.props(u.flex, u.flex_wrap, u.items_center, u.gap_2, u.shrink_0)}>{actions}</div>
      )}
    </div>
  );
}

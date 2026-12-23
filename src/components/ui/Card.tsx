import * as stylex from '@stylexjs/stylex';
import type { StyleXStyles } from '@stylexjs/stylex';
import { u, type SxStyles } from '@/styles/utilities';
import type { ReactNode } from 'react';

export interface CardProps {
  title?: string;
  subtitle?: string;
  actions?: ReactNode;
  children: ReactNode;
  className?: SxStyles;
  bodyClassName?: SxStyles;
}

export function Card({
  title,
  subtitle,
  actions,
  children,
  className,
  bodyClassName,
}: CardProps) {
  return (
    <section
      {...stylex.props(u.card, u.bg_base_100, u.text_base_content, u.border, u.border_base_300, u.shadow_xs, className as StyleXStyles)}
    >
      {(title || actions) && (
        <div {...stylex.props(u.flex, u.flex_wrap, u.items_center, u.justify_between, u.gap_3, u.border_b, u.border_base_300, u.px_4, u.py_3_5, u.sm_px_5, u.combo_px_4_sm_px_5)}>
          <div {...stylex.props(u.min_w_0)}>
            {title && <h2 {...stylex.props(u.text_base, u.font_semibold, u.text_base_content, u.truncate)}>{title}</h2>}
            {subtitle && <p {...stylex.props(u.text_xs, u.text_base_content_65, u.mt_0_5)}>{subtitle}</p>}
          </div>
          {actions && <div {...stylex.props(u.flex, u.flex_wrap, u.items_center, u.gap_2, u.min_w_0, u.max_w_full)}>{actions}</div>}
        </div>
      )}
      <div {...stylex.props(u.card_body, u.p_4, u.sm_p_5, u.combo_card_body_p_4_sm_p_5, bodyClassName as StyleXStyles)}>{children}</div>
    </section>
  );
}

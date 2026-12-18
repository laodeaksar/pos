import * as stylex from '@stylexjs/stylex';
import type { StyleXStyles } from '@stylexjs/stylex';
import { u, type SxStyles } from '@/styles/utilities';
import { formatNumberId } from '@/lib/format';

export interface TabItem<T extends string = string> {
  value: T;
  label: string;
  count?: number;
  disabled?: boolean;
}

export interface TabsProps<T extends string = string> {
  items: TabItem<T>[];
  value: T;
  onChange: (value: T) => void;
  ariaLabel: string;
  size?: 'xs' | 'sm' | 'md';
  className?: SxStyles;
}

const daisySizeClass = {
  xs: [u.tabs_xs],
  sm: [u.tabs_sm],
  md: [u.tabs_md],
};

export function Tabs<T extends string = string>({
  items,
  value,
  onChange,
  ariaLabel,
  size = 'sm',
  className,
}: TabsProps<T>) {
  return (
    <div {...stylex.props(u.w_fit, u.max_w_full, u.overflow_x_auto, u.touch_pan_x, u.pb_0_5, className as StyleXStyles)}>
      <div
        role="tablist"
        aria-label={ariaLabel}
        {...stylex.props(u.tabs, u.tabs_box, daisySizeClass[size], u.w_max, u.flex_nowrap, u.items_center, u.gap_1, u.bg_base_200, u.border, u.border_base_300)}
      >
        {items.map((item) => {
          const active = item.value === value;
          return (
            <button
              key={item.value}
              type="button"
              role="tab"
              disabled={item.disabled}
              aria-selected={active}
              onClick={() => onChange(item.value)}
              {...stylex.props(u.tab, u.flex_nowrap, u.items_center, u.gap_1_5, u.whitespace_nowrap, u.shrink_0, u.px_3, u.font_medium, u.leading_none, u.transition_colors, (active) && u.tab_active, (active) && u.bg_base_100, (active) && u.text_primary, (active) && u.font_semibold, !(active) && u.text_base_content_75, !(active) && u.hover_text_base_content, !(active) && u.combo_text_base_content_75_hover)}
            >
              <span {...stylex.props(u.whitespace_nowrap)}>{item.label}</span>
              {item.count !== undefined && (
                <span {...stylex.props(u.text_11px, u.font_money, u.tabular_nums, u.opacity_70, u.whitespace_nowrap)}>
                  {formatNumberId(item.count)}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}

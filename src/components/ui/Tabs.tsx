import * as stylex from '@stylexjs/stylex';
import type { StyleXStyles } from '@stylexjs/stylex';
import { colors } from '../../styles/tokens.stylex';
import { u, type SxStyles } from '@/styles/utilities';
import { formatNumberId } from '@/lib/format';
import { useEffect, useRef } from 'react';

const styles = stylex.create({
  tabActive: {
    backgroundColor: colors.base100,
    color: {
      default: colors.primary,
      ':hover': colors.primary,
    },
    fontWeight: '600',
  },
  tabInactive: {
    color: {
      default: `color-mix(in oklab, ${colors.baseContent} 75%, transparent)`,
      ':hover': colors.baseContent,
    },
  },
});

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
  const listRef = useRef<HTMLDivElement | null>(null);

  // Tab aktif digulir terlihat di dalam bilah tab (HP: tab terakhir
  // bisa berada di luar layar kanan). Hanya menggulir wadah tab,
  // bukan halaman.
  useEffect(() => {
    const list = listRef.current;
    if (!list) return;
    const activeTab = list.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]');
    if (!activeTab) return;
    const container = list.parentElement;
    if (!container) return;
    const tabLeft = activeTab.offsetLeft;
    const tabRight = tabLeft + activeTab.offsetWidth;
    const viewLeft = container.scrollLeft;
    const viewRight = viewLeft + container.clientWidth;
    if (tabLeft < viewLeft) {
      container.scrollTo({ left: tabLeft, behavior: 'smooth' });
    } else if (tabRight > viewRight) {
      container.scrollTo({ left: tabRight - container.clientWidth, behavior: 'smooth' });
    }
  }, [value, items]);

  return (
    <div {...stylex.props(u.w_fit, u.max_w_full, u.overflow_x_auto, u.touch_pan_x, u.pb_0_5, className as StyleXStyles)}>
      <div
        ref={listRef}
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
              {...stylex.props(u.tab, u.flex_nowrap, u.items_center, u.gap_1_5, u.whitespace_nowrap, u.shrink_0, u.px_3, u.font_medium, u.leading_none, u.transition_colors, active ? [u.tab_active, styles.tabActive] : styles.tabInactive)}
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

import * as stylex from '@stylexjs/stylex';
import type { StyleXStyles } from '@stylexjs/stylex';
import { u } from '@/styles/utilities';
import { Monitor, Moon, Sun } from 'lucide-react';
import type { ThemePreference } from '@/lib/theme';

export interface ThemeToggleProps {
  value: ThemePreference;
  onChange: (value: ThemePreference) => void;
  size?: 'xs' | 'sm';
  compact?: boolean;
  showLabels?: boolean;
  fullWidth?: boolean;
}

const options: Array<{ value: ThemePreference; label: string; icon: typeof Sun }> = [
  { value: 'system', label: 'Sistem', icon: Monitor },
  { value: 'light', label: 'Terang', icon: Sun },
  { value: 'dark', label: 'Gelap', icon: Moon },
];

export function ThemeToggle({
  value,
  onChange,
  size = 'xs',
  compact = false,
  showLabels = false,
  fullWidth = false,
}: ThemeToggleProps) {
  const sizeClass = size === 'sm' ? [u.btn_sm] : [u.btn_xs];
  const iconClass = size === 'sm' ? [u.w_4, u.h_4, u.shrink_0] : [u.w_3_5, u.h_3_5, u.shrink_0];

  return (
    <div
      role="group"
      aria-label="Pilihan tema tampilan"
      {...stylex.props(u.join, u.border, u.border_base_300, u.bg_base_200, u.p_0_5, u.rounded_lg, u.shrink_0, (fullWidth) && u.w_full, (fullWidth) && u.grid, (fullWidth) && u.grid_cols_3)}
    >
      {options.map((opt) => {
        const Icon = opt.icon;
        const active = value === opt.value;
        return (
          <button
            key={opt.value}
            type="button"
            aria-pressed={active}
            title={`Tema ${opt.label}`}
            onClick={() => onChange(opt.value)}
            {...stylex.props(u.btn, sizeClass, u.join_item, u.border_0, u.gap_1_5, u.whitespace_nowrap, (fullWidth) && u.min_h_10, (!fullWidth && size === 'sm') && u.min_h_9, (!fullWidth && size !== 'sm') && u.min_h_8, (active) && u.bg_base_100, (active) && u.text_primary, (active) && u.shadow_xs, (active) && u.font_semibold, !(active) && u.bg_transparent, !(active) && u.text_base_content_70, !(active) && u.hover_text_base_content, !(active) && u.combo_text_base_content_70_hover)}
          >
            <Icon {...stylex.props(iconClass)} aria-hidden="true" />
            {!compact && (
              <span {...stylex.props((showLabels) && u.inline, !(showLabels) && u.hidden, !(showLabels) && u.md_inline, (!(showLabels)) && u.combo_inline_hidden_md_inline)}>{opt.label}</span>
            )}
          </button>
        );
      })}
    </div>
  );
}

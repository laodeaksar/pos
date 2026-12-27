import * as stylex from '@stylexjs/stylex';
import { colors } from '../../styles/tokens.stylex';
import { u } from '@/styles/utilities';
import { Monitor, Moon, Sun } from 'lucide-react';
import type { ThemePreference } from '@/lib/theme';

const styles = stylex.create({
  optionActive: {
    backgroundColor: {
      default: colors.base100,
      ':hover': colors.base100,
    },
    color: {
      default: colors.primary,
      ':hover': colors.primary,
    },
    fontWeight: '600',
  },
  optionInactive: {
    backgroundColor: {
      default: 'transparent',
      ':hover': `color-mix(in oklab, ${colors.baseContent} 6%, transparent)`,
    },
    color: {
      default: `color-mix(in oklab, ${colors.baseContent} 70%, transparent)`,
      ':hover': colors.baseContent,
    },
  },
  labelResponsive: {
    display: {
      default: 'none',
      '@media (min-width: 48rem)': 'inline',
    },
  },
});

export interface ThemeToggleProps {
  value: ThemePreference;
  onChange: (next: ThemePreference) => void;
  compact?: boolean;
  /** Paksa label teks tampil di semua ukuran layar (termasuk menu mobile) */
  showLabels?: boolean;
  /** Bentangkan grup tombol selebar kontainer induk */
  fullWidth?: boolean;
  /** Ukuran tombol pengalih tema (default: xs, opsi sm menggunakan gaya btn-sm) */
  size?: 'xs' | 'sm';
  /** Satu tombol ikon yang berputar Terang -> Gelap -> Sistem (halaman login). */
  singleButton?: boolean;
}

const OPTIONS: { value: ThemePreference; label: string; icon: typeof Sun }[] = [
  { value: 'light', label: 'Terang', icon: Sun },
  { value: 'dark', label: 'Gelap', icon: Moon },
  { value: 'system', label: 'Sistem', icon: Monitor },
];

export function ThemeToggle({
  value,
  onChange,
  compact = false,
  showLabels = false,
  fullWidth = false,
  size = 'xs',
  singleButton = false,
}: ThemeToggleProps) {
  if (singleButton) {
    const current = OPTIONS.find((opt) => opt.value === value) ?? OPTIONS[2]!;
    const next = OPTIONS[(OPTIONS.indexOf(current) + 1) % OPTIONS.length]!;
    const Icon = current.icon;
    return (
      <button
        type="button"
        aria-label={`Tema ${current.label}. Ketuk untuk tema ${next.label}.`}
        title={`Tema ${current.label}`}
        onClick={() => onChange(next.value)}
        {...stylex.props(
          u.btn,
          u.btn_sm,
          u.btn_circle,
          u.border,
          u.border_base_300,
          u.bg_base_100,
          u.text_base_content_70,
          u.shadow_xs,
        )}
      >
        <Icon {...stylex.props(u.w_4, u.h_4)} aria-hidden="true" />
      </button>
    );
  }
  const sizeClass = size === 'sm' ? u.btn_sm : u.btn_xs;
  const iconClass = size === 'sm' ? [u.w_4, u.h_4] : [u.w_3_5, u.h_3_5];

  return (
    <div
      role="group"
      aria-label="Pilih tema tampilan"
      data-sx="join-group"
      {...stylex.props(
        u.join,
        u.bg_base_200,
        u.p_0_5,
        u.rounded_lg,
        u.border,
        u.border_base_300,
        fullWidth && [u.grid, u.grid_cols_3, u.w_full],
      )}
    >
      {OPTIONS.map((opt) => {
        const Icon = opt.icon;
        const active = value === opt.value;
        return (
          <button
            key={opt.value}
            type="button"
            aria-pressed={active}
            title={`Tema ${opt.label}`}
            onClick={() => onChange(opt.value)}
            {...stylex.props(
              u.btn,
              sizeClass,
              u.join_item,
              u.border_0,
              u.gap_1_5,
              u.whitespace_nowrap,
              fullWidth ? u.min_h_10 : size === 'sm' ? u.min_h_9 : u.min_h_8,
              active ? [styles.optionActive, u.shadow_xs] : styles.optionInactive,
            )}
          >
            <Icon {...stylex.props(iconClass)} aria-hidden="true" />
            {!compact && (
              <span {...stylex.props(showLabels ? u.inline : styles.labelResponsive)}>
                {opt.label}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

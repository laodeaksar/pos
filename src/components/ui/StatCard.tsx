import * as stylex from '@stylexjs/stylex';
import type { StyleXStyles } from '@stylexjs/stylex';
import type { ReactNode } from 'react';
import { u, type SxStyles } from '@/styles/utilities';

export type StatCardTone = 'default' | 'primary' | 'success' | 'warning' | 'error';
export type StatCardSize = 'default' | 'compact' | 'hero';

export interface StatCardProps {
  /** Label singkat metrik di bagian atas kartu. */
  label: string;
  /** Nilai utama (angka terformat, `<MoneyText>`, atau elemen ringkas seperti `<Badge>`). */
  value: ReactNode;
  /** Catatan pendukung opsional di bawah nilai utama. */
  sublabel?: ReactNode;
  /** Aksen warna semantik untuk nilai utama. */
  tone?: StatCardTone;
  /** Skala ukuran teks nilai utama. */
  size?: StatCardSize;
  /** Terapkan font angka tabular (bawaan `true`; matikan untuk teks/badge non-angka). */
  numeric?: boolean;
  /** Slot aksi opsional di sudut kanan atas (mis. `GuideButton`). */
  action?: ReactNode;
  className?: SxStyles;
}

const toneStyleMap: Record<StatCardTone, StyleXStyles> = {
  default: u.text_base_content,
  primary: u.text_primary,
  success: u.text_success,
  warning: u.text_warning,
  error: u.text_error,
};

export function StatCard({
  label,
  value,
  sublabel,
  tone = 'default',
  size = 'default',
  numeric = true,
  action,
  className,
}: StatCardProps) {
  return (
    <div
      {...stylex.props(
        u.rounded_box,
        u.border_default,
        u.bg_base_100,
        u.p_4,
        className as StyleXStyles,
      )}
    >
      {action ? (
        <div {...stylex.props(u.flex_between, u.gap_2)}>
          <p {...stylex.props(u.text_xs, u.font_medium, u.text_base_content_65, u.min_w_0, u.truncate)}>
            {label}
          </p>
          <div {...stylex.props(u.shrink_0)}>{action}</div>
        </div>
      ) : (
        <p {...stylex.props(u.text_xs, u.font_medium, u.text_base_content_65)}>{label}</p>
      )}

      <div
        {...stylex.props(
          u.mt_1,
          u.font_bold,
          u.truncate,
          size === 'hero' && [u.text_2xl, u.sm_text_3xl, u.combo_text_2xl_sm_text_3xl],
          size === 'default' && [u.text_xl, u.sm_text_2xl, u.combo_text_xl_sm_text_2xl],
          size === 'compact' && u.text_base,
          numeric && [u.font_money, u.tabular_nums],
          toneStyleMap[tone],
        )}
      >
        {value}
      </div>

      {sublabel != null && (
        <p {...stylex.props(u.mt_0_5, u.text_xs, u.text_base_content_60)}>{sublabel}</p>
      )}
    </div>
  );
}

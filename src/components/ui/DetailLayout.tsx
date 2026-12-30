import * as stylex from '@stylexjs/stylex';
import type { StyleXStyles } from '@stylexjs/stylex';
import type { ReactNode } from 'react';
import { formatNumberId } from '@/lib/format';
import { detailModalStyles as styles } from '@/styles/controls/modal';
import { u, type SxStyles } from '@/styles/utilities';

export type DetailMetricTone = 'default' | 'primary' | 'success' | 'warning' | 'error';

const toneStyleMap: Record<DetailMetricTone, StyleXStyles> = {
  default: u.text_base_content,
  primary: u.text_primary,
  success: u.text_success,
  warning: u.text_warning,
  error: u.text_error,
};

export interface DetailSummaryGridProps {
  /** Jumlah kolom pada layar tablet/desktop (2 atau 3; bawaan 3 dengan pola 2+1 di HP). */
  columns?: 2 | 3;
  children: ReactNode;
  className?: SxStyles;
}

/**
 * Pita ringkasan angka kompak di bagian atas modal detail.
 */
export function DetailSummaryGrid({
  columns = 3,
  children,
  className,
}: DetailSummaryGridProps) {
  return (
    <div
      {...stylex.props(
        columns === 2 ? styles.summaryGridTwoCol : styles.summaryGrid,
        className as StyleXStyles,
      )}
    >
      {children}
    </div>
  );
}

export interface DetailSummaryItemProps {
  label: string;
  value: ReactNode;
  sublabel?: ReactNode;
  /** Badge ringkas opsional yang tampil sejajar di kanan label. */
  badge?: ReactNode;
  tone?: DetailMetricTone;
  /** Gunakan font angka tabular (bawaan `true`; matikan untuk teks/badge non-angka). */
  numeric?: boolean;
  /** Lebar penuh di layar HP agar item ke-3 tidak menyisakan ruang kosong. */
  fullSpanOnMobile?: boolean;
  className?: SxStyles;
}

export function DetailSummaryItem({
  label,
  value,
  sublabel,
  badge,
  tone = 'default',
  numeric = true,
  fullSpanOnMobile = false,
  className,
}: DetailSummaryItemProps) {
  return (
    <div
      {...stylex.props(
        u.rounded_box,
        u.border_default,
        u.bg_base_200_40,
        u.p_3,
        u.min_w_0,
        fullSpanOnMobile && styles.fullSpanOnMobile,
        className as StyleXStyles,
      )}
    >
      <div {...stylex.props(u.flex_between, u.gap_2)}>
        <p {...stylex.props(u.text_xs, u.text_base_content_65, u.truncate)}>{label}</p>
        {badge ? <div {...stylex.props(u.shrink_0)}>{badge}</div> : null}
      </div>
      <div
        {...stylex.props(
          u.mt_1,
          u.text_base,
          u.font_bold,
          u.truncate,
          numeric && [u.font_money, u.tabular_nums],
          toneStyleMap[tone],
        )}
      >
        {value}
      </div>
      {sublabel != null && (
        <p {...stylex.props(u.mt_0_5, u.text_xs, u.text_base_content_60, u.truncate)}>
          {sublabel}
        </p>
      )}
    </div>
  );
}

export interface DetailSectionProps {
  title: string;
  /** Jumlah entri yang diformat otomatis dalam tanda kurung di samping judul. */
  count?: number;
  /** Satuan opsional untuk `count` (mis. `'jenis'`, `'item'`). */
  countUnit?: string;
  /** Slot aksi opsional di kanan judul seksi. */
  action?: ReactNode;
  /** Bungkus isi dalam kartu berbingkai dengan garis pemisah antar-baris (bawaan `true`). */
  divided?: boolean;
  /** Tampilkan blok `empty` alih-alih daftar bila kosong. */
  isEmpty?: boolean;
  empty?: ReactNode;
  children: ReactNode;
}

/**
 * Seksi konten standar di dalam modal detail dengan judul dan wadah daftar bersekat rapi.
 */
export function DetailSection({
  title,
  count,
  countUnit,
  action,
  divided = true,
  isEmpty = false,
  empty,
  children,
}: DetailSectionProps) {
  const formattedCount =
    count !== undefined
      ? countUnit
        ? `(${formatNumberId(count)} ${countUnit})`
        : `(${formatNumberId(count)})`
      : null;

  return (
    <div data-sx="space-y-2">
      <div {...stylex.props(u.flex_between, u.flex_wrap, u.gap_2)}>
        <h3 {...stylex.props(u.text_sm, u.font_semibold, u.text_base_content)}>
          {title}
          {formattedCount ? ` ${formattedCount}` : ''}
        </h3>
        {action ? <div {...stylex.props(u.shrink_0)}>{action}</div> : null}
      </div>
      {isEmpty && empty ? (
        <div {...stylex.props(u.rounded_box, u.border_default, u.bg_base_100, u.p_2_5)}>
          {empty}
        </div>
      ) : divided ? (
        <div
          {...stylex.props(u.rounded_box, u.border_default, u.bg_base_100, u.overflow_hidden)}
          data-sx="divide-y divide-base-300"
        >
          {children}
        </div>
      ) : (
        children
      )}
    </div>
  );
}

export interface DetailFooterProps {
  /** Aksi sekunder/destruktif di sisi kiri (mis. Ubah, Hapus, Koreksi). */
  left?: ReactNode;
  /** Aksi utama dan tombol Tutup di sisi kanan. */
  right: ReactNode;
}

/**
 * Baris aksi bawah standar untuk seluruh modal detail.
 */
export function DetailFooter({ left, right }: DetailFooterProps) {
  return (
    <div {...stylex.props(styles.footerRow)}>
      {left ? <div {...stylex.props(styles.footerGroup)}>{left}</div> : null}
      <div {...stylex.props(styles.footerRight)}>{right}</div>
    </div>
  );
}

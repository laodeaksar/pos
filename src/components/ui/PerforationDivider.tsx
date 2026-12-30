import * as stylex from '@stylexjs/stylex';
import type { StyleXStyles } from '@stylexjs/stylex';
import { u, type SxStyles } from '@/styles/utilities';

export interface PerforationDividerProps {
  className?: SxStyles;
}

/**
 * Garis perforasi struk: garis putus-putus dengan lubang sobekan di kedua
 * ujung, motif identitas yang sama di total keranjang dan struk layar.
 * Murni dekoratif, disembunyikan dari pembaca layar.
 */
export function PerforationDivider({ className }: PerforationDividerProps) {
  return (
    <div
      aria-hidden="true"
      {...stylex.props(u.flex_center_y, u.gap_2, className as StyleXStyles)}
    >
      <span
        {...stylex.props(
          u.size_2_5,
          u.shrink_0,
          u.rounded_full,
          u.border_default,
          u.bg_base_300,
        )}
      />
      <span {...stylex.props(u.flex_1, u.border_t_dashed, u.border_neutral_400)} />
      <span
        {...stylex.props(
          u.size_2_5,
          u.shrink_0,
          u.rounded_full,
          u.border_default,
          u.bg_base_300,
        )}
      />
    </div>
  );
}

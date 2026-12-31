import * as stylex from '@stylexjs/stylex';
import { u } from '@/styles/utilities';
import type { ReactNode } from 'react';

export interface KeycapProps {
  children: ReactNode;
}

/** Tutup tombol keyboard kecil untuk legenda pintasan, mis. F2. */
export function Keycap({ children }: KeycapProps) {
  return (
    <kbd
      {...stylex.props(
        u.inline_flex_center,
        u.rounded,
        u.border_default,
        u.bg_base_200,
        u.px_1_5,
        u.text_xs,
        u.font_medium,
        u.font_mono,
        u.text_base_content_75,
        u.whitespace_nowrap,
      )}
    >
      {children}
    </kbd>
  );
}

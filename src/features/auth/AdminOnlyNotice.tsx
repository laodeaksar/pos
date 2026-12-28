import * as stylex from '@stylexjs/stylex';
import { Link } from '@tanstack/react-router';
import { ShieldAlert } from 'lucide-react';
import { u } from '@/styles/utilities';

export interface AdminOnlyNoticeProps {
  title: string;
  description: string;
}

/**
 * Layar pemberitahuan seragam ketika akun Kasir membuka halaman khusus Admin.
 */
export function AdminOnlyNotice({ title, description }: AdminOnlyNoticeProps) {
  return (
    <div {...stylex.props(u.max_w_lg, u.mx_auto, u.py_10)}>
      <div
        {...stylex.props(
          u.rounded_2xl,
          u.border,
          u.border_base_300,
          u.bg_base_100,
          u.p_6,
          u.text_center,
        )}
        data-sx="space-y-4"
      >
        <div
          {...stylex.props(
            u.mx_auto,
            u.h_12,
            u.w_12,
            u.rounded_xl,
            u.bg_error_10,
            u.text_error,
            u.flex,
            u.items_center,
            u.justify_center,
          )}
        >
          <ShieldAlert {...stylex.props(u.w_6, u.h_6)} aria-hidden="true" />
        </div>
        <div data-sx="space-y-1">
          <h1 {...stylex.props(u.text_lg, u.font_bold, u.text_base_content)}>{title}</h1>
          <p {...stylex.props(u.text_sm, u.text_base_content_70)}>{description}</p>
        </div>
        <Link to="/kasir" {...stylex.props(u.btn, u.btn_primary, u.min_h_11)}>
          Kembali ke Layar Kasir
        </Link>
      </div>
    </div>
  );
}

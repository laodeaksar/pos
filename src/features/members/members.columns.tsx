import * as stylex from '@stylexjs/stylex';
import { History, Pencil, Trash2 } from 'lucide-react';
import { Badge, IconButton, MoneyText, columnHelperFor } from '@/components/ui';
import type { MemberRecord } from '@/lib/db/schema';
import { formatNumberId } from '@/lib/format';
import { POINT_VALUE_RUPIAH } from '@/lib/loyalty';
import { formatPhoneDisplay } from '@/lib/phone';
import { u } from '@/styles/utilities';

export interface MemberColumnsActions {
  onShowHistory: (member: MemberRecord) => void;
  onEdit: (member: MemberRecord) => void;
  onDelete: (member: MemberRecord) => void;
}

const memberHelper = columnHelperFor<MemberRecord>();

export function createMemberColumns({
  onShowHistory,
  onEdit,
  onDelete,
}: MemberColumnsActions) {
  return memberHelper.columns([
    memberHelper.accessor('name', {
      header: 'Member',
      sortFn: 'text',
      meta: { maxWidth: 260 },
      cell: ({ row }) => {
        const member = row.original;
        const phoneText = formatPhoneDisplay(member.phone, 'Tanpa telepon');
        return (
          <div {...stylex.props(u.min_w_0)}>
            <p
              title={member.name}
              {...stylex.props(u.text_sm, u.font_semibold, u.text_base_content, u.truncate)}
            >
              {member.name}
            </p>
            <p
              title={phoneText}
              {...stylex.props(u.text_xs, u.text_base_content_60, u.truncate)}
            >
              {phoneText}
            </p>
          </div>
        );
      },
    }),
    memberHelper.accessor('points', {
      header: 'Saldo Poin',
      sortFn: 'basic',
      meta: { align: 'right' },
      cell: ({ row }) => {
        const points = row.original.points;
        return (
          <div {...stylex.props(u.text_right, u.whitespace_nowrap)}>
            <p {...stylex.props(u.text_sm, u.font_semibold, u.font_money, u.tabular_nums, u.text_base_content)}>
              {formatNumberId(points)} poin
            </p>
            <p {...stylex.props(u.text_xs, u.text_base_content_60)}>
              <MoneyText amount={points * POINT_VALUE_RUPIAH} />
            </p>
          </div>
        );
      },
    }),
    memberHelper.accessor((member) => (member.is_active ? 'Aktif' : 'Nonaktif'), {
      id: 'status',
      header: 'Status',
      sortFn: 'text',
      cell: ({ row }) => (
        <Badge variant={row.original.is_active ? 'success' : 'warning'} size="xs">
          {row.original.is_active ? 'Aktif' : 'Nonaktif'}
        </Badge>
      ),
    }),
    memberHelper.display({
      id: 'actions',
      header: 'Aksi',
      enableSorting: false,
      meta: { align: 'right' },
      cell: ({ row }) => {
        const member = row.original;
        return (
          <div {...stylex.props(u.inline_flex_center_y, u.justify_end, u.gap_1)}>
            <IconButton
              size="sm"
              variant="ghost"
              label={`Detail & riwayat poin ${member.name}`}
              onClick={(e) => {
                e.stopPropagation();
                onShowHistory(member);
              }}
              icon={<History {...stylex.props(u.size_4)} aria-hidden="true" />}
            />
            <IconButton
              size="sm"
              variant="ghost"
              label={`Ubah member ${member.name}`}
              onClick={(e) => {
                e.stopPropagation();
                onEdit(member);
              }}
              icon={<Pencil {...stylex.props(u.size_4)} aria-hidden="true" />}
            />
            <IconButton
              size="sm"
              variant="ghost"
              className={[u.text_base_content_60, u.hover_text_error, u.hover_bg_error_10]}
              label={`Hapus member ${member.name}`}
              onClick={(e) => {
                e.stopPropagation();
                onDelete(member);
              }}
              icon={<Trash2 {...stylex.props(u.size_4)} aria-hidden="true" />}
            />
          </div>
        );
      },
    }),
  ]);
}

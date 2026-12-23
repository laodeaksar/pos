import * as stylex from '@stylexjs/stylex';
import { History, Pencil, Trash2 } from 'lucide-react';
import { Badge, IconButton, MoneyText, columnHelperFor } from '@/components/ui';
import type { CustomerCreditRecord } from '@/lib/db/schema';
import { formatDateTimeId } from '@/lib/format';
import { u } from '@/styles/utilities';
import {
  CREDIT_STATUS_BADGE_VARIANT,
  CREDIT_STATUS_LABELS,
} from './customer-credit.schemas';

export interface CustomerCreditColumnsActions {
  isAdmin: boolean;
  onOpenDetail: (credit: CustomerCreditRecord) => void;
  onOpenCorrect: (credit: CustomerCreditRecord) => void;
  onOpenDelete: (credit: CustomerCreditRecord) => void;
}

const creditHelper = columnHelperFor<CustomerCreditRecord>();

export function createCustomerCreditColumns({
  isAdmin,
  onOpenDetail,
  onOpenCorrect,
  onOpenDelete,
}: CustomerCreditColumnsActions) {
  return creditHelper.columns([
    creditHelper.accessor('customer_name_snapshot', {
      header: 'Pelanggan',
      sortFn: 'text',
      meta: { maxWidth: 240 },
      cell: ({ row }) => {
        const credit = row.original;
        const subline = credit.note?.trim()
          ? credit.note.trim()
          : credit.source === 'transaction'
            ? 'Dari transaksi kasir'
            : 'Utang manual Admin';
        return (
          <div {...stylex.props(u.min_w_0)}>
            <p
              title={credit.customer_name_snapshot}
              {...stylex.props(u.font_semibold, u.text_base_content, u.truncate)}
            >
              {credit.customer_name_snapshot}
            </p>
            <p
              title={subline}
              {...stylex.props(u.text_xs, u.text_base_content_60, u.truncate)}
            >
              {subline}
            </p>
          </div>
        );
      },
    }),
    creditHelper.accessor('created_at', {
      header: 'Tanggal',
      sortFn: 'datetime',
      cell: ({ row }) => {
        const credit = row.original;
        return (
          <div {...stylex.props(u.whitespace_nowrap)}>
            <p {...stylex.props(u.text_sm, u.text_base_content)}>
              {formatDateTimeId(credit.created_at)}
            </p>
            <p {...stylex.props(u.text_xs, u.text_base_content_60)}>
              {credit.source === 'transaction' ? 'Transaksi' : 'Manual Admin'}
            </p>
          </div>
        );
      },
    }),
    creditHelper.accessor('principal_amount', {
      header: 'Pokok',
      sortFn: 'basic',
      meta: { align: 'right' },
      cell: ({ row }) => (
        <div {...stylex.props(u.text_right, u.whitespace_nowrap)}>
          <MoneyText amount={row.original.principal_amount} className={[u.text_sm]} />
        </div>
      ),
    }),
    creditHelper.accessor('outstanding_amount', {
      header: 'Sisa Utang',
      sortFn: 'basic',
      meta: { align: 'right' },
      cell: ({ row }) => {
        const amount = row.original.outstanding_amount;
        return (
          <div {...stylex.props(u.text_right, u.whitespace_nowrap)}>
            <MoneyText
              amount={amount}
              className={[
                u.text_sm,
                u.font_bold,
                amount > 0 ? u.text_warning : u.text_success,
              ]}
            />
          </div>
        );
      },
    }),
    creditHelper.accessor('status', {
      header: 'Status',
      sortFn: 'text',
      cell: ({ row }) => {
        const status = row.original.status;
        return (
          <Badge variant={CREDIT_STATUS_BADGE_VARIANT[status]} size="sm">
            {CREDIT_STATUS_LABELS[status]}
          </Badge>
        );
      },
    }),
    creditHelper.display({
      id: 'actions',
      header: 'Aksi',
      enableSorting: false,
      meta: { align: 'right' },
      cell: ({ row }) => {
        const credit = row.original;
        return (
          <div
            onClick={(event) => event.stopPropagation()}
            {...stylex.props(u.inline_flex, u.items_center, u.justify_end, u.gap_1)}
          >
            <IconButton
              size="xs"
              variant="ghost"
              label={`Detail dan cicilan ${credit.customer_name_snapshot}`}
              icon={<History {...stylex.props(u.w_4, u.h_4)} aria-hidden="true" />}
              onClick={() => onOpenDetail(credit)}
            />
            {isAdmin && (
              <>
                <IconButton
                  size="xs"
                  variant="ghost"
                  label={`Koreksi utang ${credit.customer_name_snapshot}`}
                  icon={<Pencil {...stylex.props(u.w_4, u.h_4)} aria-hidden="true" />}
                  onClick={() => onOpenCorrect(credit)}
                />
                <IconButton
                  size="xs"
                  variant="ghost"
                  label={`Hapus utang ${credit.customer_name_snapshot}`}
                  icon={<Trash2 {...stylex.props(u.w_4, u.h_4, u.text_error)} aria-hidden="true" />}
                  onClick={() => onOpenDelete(credit)}
                />
              </>
            )}
          </div>
        );
      },
    }),
  ]);
}

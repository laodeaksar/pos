import * as stylex from '@stylexjs/stylex';
import { History, Pencil, Trash2 } from 'lucide-react';
import { Badge, Button, IconButton, MoneyText } from '@/components/ui';
import type { SupplierPurchaseRecord, SupplierRecord } from '@/lib/db/schema';
import { dueStatusLabel, evaluateDueStatus, formatDueDateId } from '@/lib/due-date';
import { formatDateOnlyId, formatNumberId } from '@/lib/format';
import { formatPhoneDisplay } from '@/lib/phone';
import { formatSupplierPurchaseStatusLabel } from '@/lib/supplier-purchases';
import { detailModalStyles } from '@/styles/controls/modal';
import { u } from '@/styles/utilities';
import type { SupplierRow } from './suppliers.columns';

function statusBadgeVariant(status: SupplierPurchaseRecord['status']) {
  return status === 'settled' ? 'success' : status === 'partially_paid' ? 'warning' : 'error';
}

export interface SupplierMobileCardProps {
  row: SupplierRow;
  onShowDetail: (supplierId: string) => void;
  onEdit: (supplier: SupplierRecord) => void;
  onDelete: (supplier: SupplierRecord) => void;
}

export function SupplierMobileCard({
  row,
  onShowDetail,
  onEdit,
  onDelete,
}: SupplierMobileCardProps) {
  const { supplier, outstandingTotal, purchaseCount, totalPurchased } = row;
  return (
    <div
      {...stylex.props(u.rounded_box, u.border_default, u.bg_base_100, u.p_3_5)}
      data-sx="space-y-2.5"
    >
      <button
        type="button"
        onClick={() => onShowDetail(supplier.id)}
        {...stylex.props(detailModalStyles.cardTapArea)}
        data-sx="space-y-2.5"
      >
        <div {...stylex.props(u.flex, u.items_start, u.justify_between, u.gap_2)}>
          <div {...stylex.props(u.min_w_0, u.flex_1)}>
            <p
              {...stylex.props(
                u.font_semibold,
                u.text_sm,
                u.text_base_content,
                u.truncate,
              )}
            >
              {supplier.name}
            </p>
            <p {...stylex.props(u.text_xs, u.text_base_content_60, u.mt_0_5, u.truncate)}>
              {formatPhoneDisplay(supplier.phone, 'Tanpa telepon')}
              {supplier.address ? ` · ${supplier.address}` : ''}
            </p>
          </div>
          <Badge variant={supplier.is_active ? 'success' : 'warning'} size="xs">
            {supplier.is_active ? 'Aktif' : 'Nonaktif'}
          </Badge>
        </div>

        <div
          {...stylex.props(
            u.grid,
            u.grid_cols_2,
            u.gap_2,
            u.rounded_box,
            u.bg_base_200_40,
            u.p_2_5,
          )}
        >
          <div {...stylex.props(u.min_w_0)}>
            <p {...stylex.props(u.text_xs, u.text_base_content_60)}>
              Pembelian ({formatNumberId(purchaseCount)})
            </p>
            <MoneyText
              amount={totalPurchased}
              className={[u.text_sm, u.font_semibold, u.text_base_content]}
            />
          </div>
          <div {...stylex.props(u.min_w_0, u.text_right)}>
            <p {...stylex.props(u.text_xs, u.text_base_content_60)}>Utang Aktif</p>
            <MoneyText
              amount={outstandingTotal}
              className={[
                u.text_sm,
                u.font_bold,
                outstandingTotal > 0 ? u.text_warning : u.text_success,
              ]}
            />
          </div>
        </div>
      </button>

      <div {...stylex.props(u.border_t_default, u.pt_2_5, u.flex_between, u.gap_2)}>
        <Button
          size="xs"
          variant="outline"
          leftIcon={<History {...stylex.props(u.size_3_5)} aria-hidden="true" />}
          onClick={() => onShowDetail(supplier.id)}
        >
          Detail
        </Button>
        <div {...stylex.props(u.flex_center_y, u.gap_1)}>
          <IconButton
            size="xs"
            variant="ghost"
            label={`Ubah supplier ${supplier.name}`}
            onClick={() => onEdit(supplier)}
            icon={<Pencil {...stylex.props(u.size_4)} aria-hidden="true" />}
          />
          <IconButton
            size="xs"
            variant="ghost"
            className={[u.text_error]}
            label={`Hapus supplier ${supplier.name}`}
            onClick={() => onDelete(supplier)}
            icon={<Trash2 {...stylex.props(u.size_4)} aria-hidden="true" />}
          />
        </div>
      </div>
    </div>
  );
}

export interface SupplierPurchaseMobileCardProps {
  purchase: SupplierPurchaseRecord;
  onShowDetail: (purchaseId: string) => void;
  onStartPayment: (purchase: SupplierPurchaseRecord) => void;
}

export function SupplierPurchaseMobileCard({
  purchase,
  onShowDetail,
  onStartPayment,
}: SupplierPurchaseMobileCardProps) {
  const due = evaluateDueStatus({
    dueDate: purchase.due_date,
    outstandingAmount: purchase.outstanding_amount,
  });

  return (
    <div
      {...stylex.props(u.rounded_box, u.border_default, u.bg_base_100, u.p_3_5)}
      data-sx="space-y-2.5"
    >
      <button
        type="button"
        onClick={() => onShowDetail(purchase.id)}
        {...stylex.props(detailModalStyles.cardTapArea)}
        data-sx="space-y-2.5"
      >
        <div {...stylex.props(u.flex, u.items_start, u.justify_between, u.gap_2)}>
          <div {...stylex.props(u.min_w_0, u.flex_1)}>
            <p {...stylex.props(u.font_semibold, u.text_sm, u.text_base_content, u.truncate)}>
              {purchase.supplier_name_snapshot}
            </p>
            <p {...stylex.props(u.text_xs, u.text_base_content_60, u.mt_0_5, u.truncate)}>
              {formatDateOnlyId(purchase.purchase_date)}
              {purchase.note ? ` · ${purchase.note}` : ''}
            </p>
          </div>
          <Badge variant={statusBadgeVariant(purchase.status)} size="xs">
            {formatSupplierPurchaseStatusLabel(purchase.status)}
          </Badge>
        </div>

        <div
          {...stylex.props(
            u.grid,
            u.grid_cols_3,
            u.gap_2,
            u.rounded_box,
            u.bg_base_200_40,
            u.p_2_5,
          )}
        >
          <div {...stylex.props(u.min_w_0)}>
            <p {...stylex.props(u.text_xs, u.text_base_content_60)}>Total</p>
            <MoneyText
              amount={purchase.total_amount}
              className={[u.text_xs, u.font_semibold, u.text_base_content]}
            />
          </div>
          <div {...stylex.props(u.min_w_0)}>
            <p {...stylex.props(u.text_xs, u.text_base_content_60)}>Dibayar</p>
            <MoneyText
              amount={purchase.paid_amount}
              className={[u.text_xs, u.font_semibold, u.text_success]}
            />
          </div>
          <div {...stylex.props(u.min_w_0, u.text_right)}>
            <p {...stylex.props(u.text_xs, u.text_base_content_60)}>Sisa</p>
            <MoneyText
              amount={purchase.outstanding_amount}
              className={[
                u.text_xs,
                u.font_bold,
                purchase.outstanding_amount > 0 ? u.text_warning : u.text_success,
              ]}
            />
          </div>
        </div>

        {(due.status === 'overdue' ||
          due.status === 'due_soon' ||
          purchase.sync_status !== 'synced') && (
          <div {...stylex.props(u.flex_center_y, u.flex_wrap, u.gap_1_5)}>
            {(due.status === 'overdue' || due.status === 'due_soon') && (
              <Badge variant={due.status === 'overdue' ? 'error' : 'warning'} size="xs">
                {dueStatusLabel(due.status, due.days)}
                {purchase.due_date ? ` · ${formatDueDateId(purchase.due_date)}` : ''}
              </Badge>
            )}
            {purchase.sync_status !== 'synced' && (
              <Badge variant="info" size="xs">
                Menunggu Sinkronisasi
              </Badge>
            )}
          </div>
        )}
      </button>

      <div {...stylex.props(u.border_t_default, u.pt_2_5, u.flex_between, u.gap_2)}>
        <Button
          size="xs"
          variant="outline"
          leftIcon={<History {...stylex.props(u.size_3_5)} aria-hidden="true" />}
          onClick={() => onShowDetail(purchase.id)}
        >
          Detail
        </Button>
        {purchase.outstanding_amount > 0 && (
          <Button size="xs" variant="primary" onClick={() => onStartPayment(purchase)}>
            Bayar
          </Button>
        )}
      </div>
    </div>
  );
}

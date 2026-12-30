import * as stylex from '@stylexjs/stylex';
import { Pencil, Plus, ShoppingBag, Trash2 } from 'lucide-react';
import {
  Badge,
  Button,
  DetailFooter,
  DetailSection,
  DetailSummaryGrid,
  DetailSummaryItem,
  EmptyState,
  Modal,
  MoneyText,
} from '@/components/ui';
import type { SupplierPurchaseRecord, SupplierRecord } from '@/lib/db/schema';
import { formatDateOnlyId, formatDateTimeId, formatNumberId } from '@/lib/format';
import { formatPhoneDisplay } from '@/lib/phone';
import { formatSupplierPurchaseStatusLabel } from '@/lib/supplier-purchases';
import { detailModalStyles } from '@/styles/controls/modal';
import { u } from '@/styles/utilities';
import type { SupplierRow } from './suppliers.columns';

function statusBadgeVariant(status: SupplierPurchaseRecord['status']) {
  return status === 'settled' ? 'success' : status === 'partially_paid' ? 'warning' : 'error';
}

export interface SupplierDetailModalProps {
  supplierRow: SupplierRow | null;
  purchases: SupplierPurchaseRecord[];
  onClose: () => void;
  onEdit: (supplier: SupplierRecord) => void;
  onDelete: (supplier: SupplierRecord) => void;
  onCreatePurchase: (supplierId: string) => void;
  onSelectPurchase: (purchaseId: string) => void;
}

export function SupplierDetailModal({
  supplierRow,
  purchases,
  onClose,
  onEdit,
  onDelete,
  onCreatePurchase,
  onSelectPurchase,
}: SupplierDetailModalProps) {
  return (
    <Modal
      open={supplierRow !== null}
      onClose={onClose}
      title={supplierRow ? `Detail Supplier · ${supplierRow.supplier.name}` : 'Detail Supplier'}
      description={
        supplierRow
          ? `${formatPhoneDisplay(supplierRow.supplier.phone, 'Tanpa telepon')} · Ditambahkan ${formatDateTimeId(supplierRow.supplier.created_at)}`
          : undefined
      }
      size="lg"
      footer={
        <DetailFooter
          left={
            supplierRow ? (
              <>
                <Button
                  variant="outline"
                  size="sm"
                  leftIcon={<Pencil {...stylex.props(u.size_3_5)} aria-hidden="true" />}
                  onClick={() => {
                    const target = supplierRow.supplier;
                    onClose();
                    onEdit(target);
                  }}
                >
                  Ubah
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  leftIcon={
                    <Trash2 {...stylex.props(u.size_3_5, u.text_error)} aria-hidden="true" />
                  }
                  onClick={() => {
                    const target = supplierRow.supplier;
                    onClose();
                    onDelete(target);
                  }}
                >
                  Hapus
                </Button>
              </>
            ) : undefined
          }
          right={
            <>
              {supplierRow?.supplier.is_active && (
                <Button
                  variant="primary"
                  size="sm"
                  leftIcon={<Plus {...stylex.props(u.size_3_5)} aria-hidden="true" />}
                  onClick={() => {
                    const supplierId = supplierRow.supplier.id;
                    onClose();
                    onCreatePurchase(supplierId);
                  }}
                >
                  Catat Pembelian
                </Button>
              )}
              <Button variant="ghost" size="sm" onClick={onClose}>
                Tutup
              </Button>
            </>
          }
        />
      }
    >
      {supplierRow && (
        <div data-sx="space-y-4">
          <DetailSummaryGrid columns={3}>
            <DetailSummaryItem
              label="Total Pembelian"
              value={<MoneyText amount={supplierRow.totalPurchased} />}
              sublabel={`${formatNumberId(supplierRow.purchaseCount)} transaksi`}
            />
            <DetailSummaryItem
              label="Utang Aktif"
              tone={supplierRow.outstandingTotal > 0 ? 'warning' : 'success'}
              value={<MoneyText amount={supplierRow.outstandingTotal} />}
              sublabel={
                supplierRow.outstandingTotal > 0 ? 'Menunggu pelunasan' : 'Semua lunas'
              }
            />
            <DetailSummaryItem
              label="Status Supplier"
              numeric={false}
              fullSpanOnMobile
              value={
                <Badge
                  variant={supplierRow.supplier.is_active ? 'success' : 'warning'}
                  size="sm"
                >
                  {supplierRow.supplier.is_active ? 'Aktif' : 'Nonaktif'}
                </Badge>
              }
            />
          </DetailSummaryGrid>

          {supplierRow.supplier.address && (
            <div {...stylex.props(u.rounded_box, u.border_default, u.bg_base_200_40, u.p_3)}>
              <p {...stylex.props(u.text_xs, u.text_base_content_65)}>Alamat Supplier</p>
              <p {...stylex.props(u.text_sm, u.text_base_content, u.mt_0_5)}>
                {supplierRow.supplier.address}
              </p>
            </div>
          )}

          <DetailSection
            title="Riwayat Pembelian"
            count={purchases.length}
            isEmpty={purchases.length === 0}
            empty={
              <EmptyState
                icon={<ShoppingBag {...stylex.props(u.size_6)} aria-hidden="true" />}
                title="Belum ada pembelian"
                description="Pembelian dari supplier ini akan tercatat di sini."
              />
            }
          >
            {purchases.map((purchase) => (
              <button
                key={purchase.id}
                type="button"
                onClick={() => {
                  onClose();
                  onSelectPurchase(purchase.id);
                }}
                {...stylex.props(detailModalStyles.interactiveRowBtn)}
              >
                <div {...stylex.props(u.min_w_0)}>
                  <div {...stylex.props(u.flex_center_y, u.flex_wrap, u.gap_1_5)}>
                    <span {...stylex.props(u.text_sm, u.font_medium, u.text_base_content)}>
                      {formatDateOnlyId(purchase.purchase_date)}
                    </span>
                    <Badge variant={statusBadgeVariant(purchase.status)} size="xs">
                      {formatSupplierPurchaseStatusLabel(purchase.status)}
                    </Badge>
                  </div>
                  {purchase.note && (
                    <p {...stylex.props(u.text_xs, u.text_base_content_65, u.truncate, u.mt_0_5)}>
                      {purchase.note}
                    </p>
                  )}
                </div>
                <div {...stylex.props(u.text_right, u.shrink_0)}>
                  <MoneyText
                    amount={purchase.total_amount}
                    className={[u.text_sm, u.font_semibold, u.text_base_content]}
                  />
                  <p
                    {...stylex.props(
                      u.text_xs,
                      purchase.outstanding_amount > 0 ? u.text_warning : u.text_base_content_60,
                    )}
                  >
                    {purchase.outstanding_amount > 0 ? (
                      <>
                        Sisa <MoneyText amount={purchase.outstanding_amount} />
                      </>
                    ) : (
                      'Lunas'
                    )}
                  </p>
                </div>
              </button>
            ))}
          </DetailSection>
        </div>
      )}
    </Modal>
  );
}

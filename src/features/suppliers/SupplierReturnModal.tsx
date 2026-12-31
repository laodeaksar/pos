import * as stylex from '@stylexjs/stylex';
import { useEffect, useMemo, useState } from 'react';
import {
  Alert,
  DetailSummaryGrid,
  DetailSummaryItem,
  FormModal,
  MoneyText,
  NumberInput,
  Select,
  TextInput,
  useToast,
} from '@/components/ui';
import { getPosDatabase } from '@/lib/db/database';
import type {
  PaymentMethod,
  ProductRecord,
  SupplierPurchaseItemRecord,
  SupplierPurchaseRecord,
  SupplierReturnItemRecord,
  UserRole,
} from '@/lib/db/schema';
import { recordSupplierReturn } from '@/lib/db/supplier-returns.repo';
import { getTodayLocalDateKey } from '@/lib/expiry';
import { formatNumberId } from '@/lib/format';
import { isValidQuantity, normalizeQuantity, quantityStep } from '@/lib/quantity';
import { computeSupplierReturnSplit } from '@/lib/supplier-returns';
import { productBaseUnit } from '@/lib/unit';
import { u } from '@/styles/utilities';

const REFUND_METHOD_OPTIONS = [
  { value: 'cash', label: 'Tunai' },
  { value: 'bank_transfer_manual', label: 'Transfer Bank (Manual)' },
  { value: 'qris_manual', label: 'QRIS (Manual)' },
];

export interface SupplierReturnModalProps {
  open: boolean;
  purchase: SupplierPurchaseRecord | null;
  items: SupplierPurchaseItemRecord[];
  existingReturnItems: SupplierReturnItemRecord[];
  products: ProductRecord[];
  onClose: () => void;
  actorRole?: UserRole;
  actorId?: string;
}

export function SupplierReturnModal({
  open,
  purchase,
  items,
  existingReturnItems,
  products,
  onClose,
  actorRole,
  actorId,
}: SupplierReturnModalProps) {
  const { showToast } = useToast();
  const db = getPosDatabase();

  const [returnDate, setReturnDate] = useState(getTodayLocalDateKey());
  const [quantities, setQuantities] = useState<Record<string, number | ''>>({});
  const [refundMethod, setRefundMethod] = useState<PaymentMethod>('cash');
  const [reason, setReason] = useState('');
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setReturnDate(getTodayLocalDateKey());
    setQuantities({});
    setRefundMethod('cash');
    setReason('');
    setNote('');
    setModalError(null);
  }, [open, purchase?.id]);

  const productById = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);

  const alreadyReturnedByItemId = useMemo(() => {
    const map = new Map<string, number>();
    for (const row of existingReturnItems) {
      map.set(row.purchase_item_id, (map.get(row.purchase_item_id) ?? 0) + row.quantity);
    }
    return map;
  }, [existingReturnItems]);

  const returnRows = useMemo(
    () =>
      items.map((item) => {
        const product = productById.get(item.product_id);
        const baseUnit = product ? productBaseUnit(product) : 'pcs';
        const alreadyReturned = alreadyReturnedByItemId.get(item.id) ?? 0;
        const maxReturnable = normalizeQuantity(
          Math.max(0, item.quantity - alreadyReturned),
          baseUnit,
        );
        const currentStock = product?.stock_on_hand ?? 0;
        const rawQty = quantities[item.id];
        const qty = typeof rawQty === 'number' && rawQty > 0 ? rawQty : 0;
        const lineTotal = Math.round(qty * item.unit_cost);
        return {
          item,
          baseUnit,
          alreadyReturned,
          maxReturnable,
          currentStock,
          rawQty: rawQty ?? '',
          qty,
          lineTotal,
        };
      }),
    [alreadyReturnedByItemId, items, productById, quantities],
  );

  const returnTotal = useMemo(
    () => returnRows.reduce((sum, row) => sum + row.lineTotal, 0),
    [returnRows],
  );

  const split = useMemo(
    () => computeSupplierReturnSplit(returnTotal, purchase?.outstanding_amount ?? 0),
    [purchase?.outstanding_amount, returnTotal],
  );

  const handleClose = () => {
    setModalError(null);
    onClose();
  };

  const handleSubmit = async () => {
    if (!purchase) return;
    setModalError(null);

    if (!/^\d{4}-\d{2}-\d{2}$/.test(returnDate)) {
      setModalError('Tanggal retur tidak valid.');
      return;
    }
    const trimmedReason = reason.trim();
    if (trimmedReason.length < 3) {
      setModalError('Alasan retur minimal 3 karakter.');
      return;
    }

    const activeItems: Array<{ purchaseItemId: string; quantity: number }> = [];
    for (const row of returnRows) {
      if (row.qty <= 0) continue;
      if (!isValidQuantity(row.qty, row.baseUnit)) {
        setModalError(`Jumlah retur untuk ${row.item.product_name_snapshot} tidak valid.`);
        return;
      }
      if (row.qty > row.maxReturnable) {
        setModalError(
          `Jumlah retur ${row.item.product_name_snapshot} melebihi sisa (${formatNumberId(row.maxReturnable)} ${row.baseUnit}).`,
        );
        return;
      }
      if (row.qty > row.currentStock) {
        setModalError(
          `Stok ${row.item.product_name_snapshot} saat ini (${formatNumberId(row.currentStock)} ${row.baseUnit}) tidak cukup.`,
        );
        return;
      }
      activeItems.push({ purchaseItemId: row.item.id, quantity: row.qty });
    }

    if (activeItems.length === 0) {
      setModalError('Isi jumlah retur minimal untuk 1 barang.');
      return;
    }

    setSubmitting(true);
    try {
      await recordSupplierReturn(
        {
          purchaseId: purchase.id,
          returnDate,
          items: activeItems,
          reason: trimmedReason,
          note: note.trim() || null,
          refundMethod: split.refundAmount > 0 ? refundMethod : null,
          actor_role: actorRole,
          actor_id: actorId,
        },
        db,
      );
      showToast('Retur barang ke supplier berhasil dicatat.', 'success');
      onClose();
    } catch (err) {
      setModalError(err instanceof Error ? err.message : 'Gagal mencatat retur ke supplier.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <FormModal
      open={open && purchase !== null}
      onClose={handleClose}
      onSubmit={() => {
        void handleSubmit();
      }}
      title={purchase ? `Retur ke ${purchase.supplier_name_snapshot}` : 'Retur Barang Supplier'}
      description="Stok berkurang otomatis dan nilai retur dipotongkan ke sisa utang supplier terlebih dahulu."
      size="lg"
      submitLabel="Simpan Retur"
      submitting={submitting}
    >
      <div data-sx="space-y-4">
        {modalError && <Alert variant="error">{modalError}</Alert>}

        <TextInput
          type="date"
          label="Tanggal Retur"
          required
          value={returnDate}
          onChange={(e) => setReturnDate(e.target.value)}
        />

        <div data-sx="space-y-2.5">
          <p {...stylex.props(u.text_xs, u.font_semibold, u.text_base_content_70)}>
            Pilih Jumlah Barang yang Diretur
          </p>
          {returnRows.map((row) => (
            <div
              key={row.item.id}
              {...stylex.props(
                u.rounded_box,
                u.border_default,
                u.bg_base_200_40,
                u.p_3,
                u.flex_col_box,
                u.gap_2,
              )}
            >
              <div {...stylex.props(u.flex_between, u.gap_2)}>
                <div {...stylex.props(u.min_w_0)}>
                  <p {...stylex.props(u.text_sm, u.font_medium, u.text_base_content)}>
                    {row.item.product_name_snapshot}
                  </p>
                  <p {...stylex.props(u.text_xs, u.text_base_content_65, u.font_money)}>
                    <MoneyText amount={row.item.unit_cost} />/{row.baseUnit} · Sisa retur:{' '}
                    {formatNumberId(row.maxReturnable)} {row.baseUnit} · Stok toko:{' '}
                    {formatNumberId(row.currentStock)} {row.baseUnit}
                  </p>
                </div>
                <MoneyText
                  amount={row.lineTotal}
                  className={[u.text_sm, u.font_semibold, u.shrink_0]}
                />
              </div>
              <NumberInput
                label={`Qty Retur (${row.baseUnit})`}
                value={row.rawQty}
                step={quantityStep(row.baseUnit)}
                min={0}
                max={Math.min(row.maxReturnable, row.currentStock)}
                disabled={row.maxReturnable <= 0 || row.currentStock <= 0}
                placeholder={row.maxReturnable <= 0 ? 'Sudah diretur semua' : '0'}
                suffixText={row.baseUnit}
                onValueChange={(next) =>
                  setQuantities((prev) => ({
                    ...prev,
                    [row.item.id]: next,
                  }))
                }
              />
            </div>
          ))}
        </div>

        <DetailSummaryGrid columns={3}>
          <DetailSummaryItem
            label="Total Nilai Retur"
            value={<MoneyText amount={returnTotal} />}
          />
          <DetailSummaryItem
            label="Potong Sisa Utang"
            tone={split.debtReductionAmount > 0 ? 'warning' : 'default'}
            value={<MoneyText amount={split.debtReductionAmount} />}
          />
          <DetailSummaryItem
            label="Pengembalian Dana"
            tone={split.refundAmount > 0 ? 'success' : 'default'}
            fullSpanOnMobile
            value={<MoneyText amount={split.refundAmount} />}
          />
        </DetailSummaryGrid>

        {split.refundAmount > 0 && (
          <Select
            label="Metode Pengembalian Dana dari Supplier"
            required
            value={refundMethod}
            onChange={(e) => setRefundMethod(e.target.value as PaymentMethod)}
            options={REFUND_METHOD_OPTIONS}
          />
        )}

        <TextInput
          label="Alasan Retur"
          required
          placeholder="Contoh: Kemasan rusak / mendekati kedaluwarsa"
          value={reason}
          onChange={(e) => setReason(e.target.value)}
        />

        <TextInput
          label="Catatan"
          placeholder="Nomor surat jalan atau keterangan tambahan"
          value={note}
          onChange={(e) => setNote(e.target.value)}
        />
      </div>
    </FormModal>
  );
}

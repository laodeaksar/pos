import * as stylex from '@stylexjs/stylex';
import { useState } from 'react';
import { Alert, Badge, Button, Card, FormModal, NumberInput, useToast } from '@/components/ui';
import { useAuth } from '@/features/auth/AuthProvider';
import type { CogsCompleteness, CogsCompletenessProduct } from '@/lib/accounting';
import { getPosDatabase } from '@/lib/db/database';
import { fillMissingPurchaseCost } from '@/lib/db/products.repo';
import { formatNumberId } from '@/lib/format';
import { normalizeBaseUnit } from '@/lib/unit';
import { u } from '@/styles/utilities';

/**
 * Daftar produk tanpa harga beli di Akuntansi Lengkap. Admin dapat
 * mengisi harga beli produk yang dipilih langsung dari daftar ini;
 * harga yang sudah tercatat tidak dapat diubah dari sini (tetap lewat
 * pembelian supplier tercatat).
 */
export function CogsCompletenessCard({ completeness }: { completeness: CogsCompleteness }) {
  const { user, isAdmin } = useAuth();
  const { showToast } = useToast();
  const db = getPosDatabase();
  const [selected, setSelected] = useState<CogsCompletenessProduct | null>(null);
  const [cost, setCost] = useState<number | ''>('');
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  if (completeness.productsWithoutCost.length === 0) return null;

  const openFillModal = (row: CogsCompletenessProduct) => {
    setSelected(row);
    setCost('');
    setFormError(null);
  };

  const closeFillModal = () => {
    setSelected(null);
    setCost('');
    setFormError(null);
  };

  const handleSubmit = async () => {
    if (!selected) return;
    if (cost === '' || !Number.isSafeInteger(cost) || cost <= 0) {
      setFormError('Harga beli wajib diisi bilangan bulat Rupiah lebih dari 0.');
      return;
    }
    setSubmitting(true);
    setFormError(null);
    try {
      await fillMissingPurchaseCost(
        {
          product_id: selected.product.id,
          purchase_cost: cost,
          actor_role: user?.role,
          actor_id: user?.id,
        },
        db,
      );
      showToast(`Harga beli ${selected.product.name} tercatat.`, 'success');
      closeFillModal();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Gagal mengisi harga beli produk.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <>
      <Card
        title="Kelengkapan HPP"
        subtitle="Produk berikut belum punya harga beli, jadi HPP penjualannya tidak terhitung dan laba kotor dapat terlihat lebih besar dari sebenarnya."
      >
        <div data-sx="divide-y divide-base-300">
          {completeness.productsWithoutCost.map((row) => {
            const unit = normalizeBaseUnit(row.product.base_unit);
            const soldInPeriod = row.soldQuantityInPeriod + row.refundedQuantityInPeriod;
            return (
              <div
                key={row.product.id}
                {...stylex.props(
                  u.list_item_py_2_5_flush,
                  u.flex,
                  u.flex_wrap,
                  u.items_center,
                  u.justify_between,
                  u.gap_3,
                )}
              >
                <div {...stylex.props(u.min_w_0)}>
                  <p {...stylex.props(u.text_sm, u.font_semibold, u.text_base_content)}>
                    {row.product.name}
                  </p>
                  <p {...stylex.props(u.mt_0_5, u.text_xs, u.text_base_content_65)}>
                    {row.product.sku} · Stok {formatNumberId(row.product.stock_on_hand)} {unit}
                    {!row.product.is_active ? ' · Nonaktif' : ''}
                  </p>
                  <p {...stylex.props(u.mt_1)}>
                    {soldInPeriod > 0 ? (
                      <Badge variant="warning" size="xs" wrap>
                        Terjual {formatNumberId(row.soldQuantityInPeriod)} {unit} di periode ini
                        tanpa HPP
                      </Badge>
                    ) : (
                      <Badge variant="neutral" size="xs" wrap>
                        Belum terjual di periode ini
                      </Badge>
                    )}
                  </p>
                </div>
                {isAdmin ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="primary"
                    onClick={() => openFillModal(row)}
                  >
                    Isi Harga Beli
                  </Button>
                ) : (
                  <span {...stylex.props(u.text_xs, u.text_base_content_65)}>Diisi oleh Admin</span>
                )}
              </div>
            );
          })}
        </div>
      </Card>

      <FormModal
        open={selected !== null}
        onClose={closeFillModal}
        onSubmit={() => void handleSubmit()}
        title="Isi Harga Beli"
        description={
          selected
            ? `${selected.product.name} (${selected.product.sku}) belum punya harga beli tercatat. Isi harga beli per ${normalizeBaseUnit(selected.product.base_unit)} agar HPP produk ini terhitung. Stok dan transaksi lama tidak diubah.`
            : undefined
        }
        submitLabel="Simpan Harga Beli"
        submitting={submitting}
      >
        <div data-sx="space-y-3">
          {formError && <Alert variant="error">{formError}</Alert>}
          <NumberInput
            label={
              selected
                ? `Harga Beli per ${normalizeBaseUnit(selected.product.base_unit)}`
                : 'Harga Beli'
            }
            required
            prefixText="Rp"
            min={1}
            value={cost}
            onValueChange={(next) => setCost(next)}
            helperText="Harga beli terakhir yang kamu ketahui. Pembelian supplier berikutnya memperbaruinya otomatis."
          />
        </div>
      </FormModal>
    </>
  );
}

import * as stylex from '@stylexjs/stylex';
import { useEffect, useMemo, useState } from 'react';
import { CheckCircle2, Search } from 'lucide-react';
import {
  Alert,
  Badge,
  Button,
  EmptyState,
  Modal,
  NumberInput,
  SearchInput,
  Tabs,
  useToast,
} from '@/components/ui';
import { useAuth } from '@/features/auth/AuthProvider';
import type { CogsCompleteness, CogsCompletenessProduct } from '@/lib/accounting';
import { getPosDatabase } from '@/lib/db/database';
import { fillMissingPurchaseCosts } from '@/lib/db/products.repo';
import { formatNumberId } from '@/lib/format';
import { normalizeBaseUnit } from '@/lib/unit';
import { cogsCompletenessModalStyles as styles } from '@/styles/controls/modal';
import { u } from '@/styles/utilities';

export type CogsFilterMode = 'priority' | 'all';

export interface CogsCompletenessModalProps {
  open: boolean;
  onClose: () => void;
  completeness: CogsCompleteness;
  /** Label periode/tahun untuk memberi konteks pada tab prioritas. */
  periodLabel: string;
}

function getPriorityQty(row: CogsCompletenessProduct): number {
  return row.soldQuantityInPeriod + row.refundedQuantityInPeriod;
}

/**
 * Modal Kelengkapan HPP dengan filter prioritas (Perlu Segera vs Semua),
 * pencarian produk/SKU, dan pengisian harga beli massal dalam satu transaksi
 * lokal oleh Admin. Kasir dapat melihat daftar secara read-only.
 */
export function CogsCompletenessModal({
  open,
  onClose,
  completeness,
  periodLabel,
}: CogsCompletenessModalProps) {
  const { user, isAdmin } = useAuth();
  const { showToast } = useToast();
  const db = getPosDatabase();

  const [filter, setFilter] = useState<CogsFilterMode>('priority');
  const [search, setSearch] = useState('');
  const [drafts, setDrafts] = useState<Record<string, number | ''>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const priorityRows = useMemo(
    () => completeness.productsWithoutCost.filter((row) => getPriorityQty(row) > 0),
    [completeness.productsWithoutCost],
  );

  // Setiap kali modal dibuka, reset pencarian/draf dan arahkan ke tab prioritas bila ada.
  useEffect(() => {
    if (!open) return;
    setFilter(completeness.periodIncomplete ? 'priority' : 'all');
    setSearch('');
    setDrafts({});
    setSubmitError(null);
  }, [open, completeness.periodIncomplete]);

  const activeProductIds = useMemo(
    () => new Set(completeness.productsWithoutCost.map((row) => row.product.id)),
    [completeness.productsWithoutCost],
  );

  const visibleRows = useMemo(() => {
    const base = filter === 'priority' ? priorityRows : completeness.productsWithoutCost;
    const query = search.trim().toLowerCase();
    if (!query) return base;
    return base.filter(
      (row) =>
        row.product.name.toLowerCase().includes(query) ||
        row.product.sku.toLowerCase().includes(query),
    );
  }, [completeness.productsWithoutCost, filter, priorityRows, search]);

  const { validItems, invalidIds } = useMemo(() => {
    const valid: Array<{ product_id: string; purchase_cost: number }> = [];
    const invalid = new Set<string>();
    for (const [productId, value] of Object.entries(drafts)) {
      if (!activeProductIds.has(productId)) continue;
      if (value === '') continue;
      if (Number.isSafeInteger(value) && value > 0) {
        valid.push({ product_id: productId, purchase_cost: value });
      } else {
        invalid.add(productId);
      }
    }
    return { validItems: valid, invalidIds: invalid };
  }, [activeProductIds, drafts]);

  const handleDraftChange = (productId: string, next: number | '') => {
    setSubmitError(null);
    setDrafts((prev) => {
      if (next === '') {
        if (!(productId in prev)) return prev;
        const copy = { ...prev };
        delete copy[productId];
        return copy;
      }
      return { ...prev, [productId]: next };
    });
  };

  const handleSave = async () => {
    if (!isAdmin || validItems.length === 0 || invalidIds.size > 0) return;
    setSubmitting(true);
    setSubmitError(null);
    try {
      const saved = await fillMissingPurchaseCosts(
        {
          items: validItems,
          actor_role: user?.role,
          actor_id: user?.id,
        },
        db,
      );
      const savedIds = new Set(saved.map((item) => item.id));
      setDrafts((prev) => {
        const next: Record<string, number | ''> = {};
        for (const [id, val] of Object.entries(prev)) {
          if (!savedIds.has(id)) next[id] = val;
        }
        return next;
      });
      const remainingTotal = completeness.productsWithoutCost.filter(
        (row) => !savedIds.has(row.product.id),
      ).length;
      const remainingPriority = priorityRows.filter((row) => !savedIds.has(row.product.id)).length;

      showToast(
        saved.length === 1 && saved[0]
          ? `Harga beli ${saved[0].name} berhasil disimpan.`
          : `${formatNumberId(saved.length)} harga beli produk berhasil disimpan.`,
        'success',
      );
      if (remainingTotal === 0 || (filter === 'priority' && remainingPriority === 0)) {
        onClose();
      }
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Gagal menyimpan harga beli produk.');
    } finally {
      setSubmitting(false);
    }
  };

  const footer = isAdmin ? (
    <div {...stylex.props(styles.footerRow)}>
      <span
        {...stylex.props(
          u.text_xs,
          invalidIds.size > 0 ? u.text_error : u.text_base_content_65,
        )}
      >
        {invalidIds.size > 0
          ? `${formatNumberId(invalidIds.size)} harga beli belum valid (harus bulat > 0)`
          : validItems.length > 0
            ? `${formatNumberId(validItems.length)} produk siap disimpan`
            : 'Isi harga beli pada satu atau beberapa produk'}
      </span>
      <div {...stylex.props(styles.footerActions)}>
        <Button type="button" variant="ghost" size="sm" onClick={onClose} disabled={submitting}>
          Tutup
        </Button>
        <Button
          type="button"
          variant="primary"
          size="sm"
          loading={submitting}
          disabled={validItems.length === 0 || invalidIds.size > 0 || submitting}
          onClick={() => void handleSave()}
        >
          {validItems.length > 0
            ? `Simpan ${formatNumberId(validItems.length)} Harga Beli`
            : 'Simpan Harga Beli'}
        </Button>
      </div>
    </div>
  ) : (
    <Button type="button" variant="primary" size="sm" onClick={onClose}>
      Tutup
    </Button>
  );

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="lg"
      title="Kelengkapan HPP"
      description={`Isi harga beli terakhir per satuan dasar untuk produk yang masih kosong (${periodLabel}). Stok dan transaksi lama tidak diubah; pembelian supplier berikutnya memperbaruinya otomatis.`}
      footer={footer}
    >
      <div data-sx="space-y-3">
        {submitError && <Alert variant="error">{submitError}</Alert>}

        {completeness.productsWithoutCost.length === 0 ? (
          <EmptyState
            icon={<CheckCircle2 {...stylex.props(u.size_6)} aria-hidden="true" />}
            title="Semua produk sudah punya harga beli"
            description="HPP untuk seluruh produk katalog sudah lengkap tercatat."
          />
        ) : (
          <>
            <div {...stylex.props(u.flex_between, u.flex_wrap, u.gap_2)}>
              <Tabs
                ariaLabel="Filter prioritas kelengkapan HPP"
                size="xs"
                value={filter}
                onChange={setFilter}
                items={[
                  { value: 'priority', label: 'Perlu Segera', count: priorityRows.length },
                  {
                    value: 'all',
                    label: 'Semua Katalog',
                    count: completeness.productsWithoutCost.length,
                  },
                ]}
              />
              {!isAdmin && (
                <Badge variant="neutral" size="xs">
                  Hanya Admin yang dapat mengisi
                </Badge>
              )}
            </div>

            <SearchInput
              value={search}
              onChange={setSearch}
              placeholder="Cari nama produk atau SKU..."
              aria-label="Cari produk tanpa harga beli"
            />

            {visibleRows.length === 0 ? (
              <EmptyState
                icon={<Search {...stylex.props(u.size_5)} aria-hidden="true" />}
                title={
                  search.trim()
                    ? 'Produk tidak ditemukan'
                    : 'Tidak ada produk terjual tanpa HPP pada periode ini'
                }
                description={
                  search.trim()
                    ? 'Coba kata kunci lain atau hapus pencarian.'
                    : 'Buka tab Semua Katalog jika ingin melengkapi harga beli produk yang belum terjual.'
                }
              />
            ) : (
              <div data-sx="divide-y divide-base-300">
                {visibleRows.map((row) => {
                  const unit = normalizeBaseUnit(row.product.base_unit);
                  const priorityQty = getPriorityQty(row);
                  const draftValue = drafts[row.product.id] ?? '';
                  const isInvalid = invalidIds.has(row.product.id);
                  return (
                    <div key={row.product.id} {...stylex.props(styles.row)}>
                      <div {...stylex.props(u.min_w_0, u.flex_1)}>
                        <p {...stylex.props(u.text_sm, u.font_semibold, u.text_base_content)}>
                          {row.product.name}
                        </p>
                        <p {...stylex.props(u.mt_0_5, u.text_xs, u.text_base_content_65)}>
                          {row.product.sku} · Stok {formatNumberId(row.product.stock_on_hand)}{' '}
                          {unit}
                          {!row.product.is_active ? ' · Nonaktif' : ''}
                        </p>
                        <p {...stylex.props(u.mt_1)}>
                          {priorityQty > 0 ? (
                            <Badge variant="warning" size="xs" wrap>
                              {row.soldQuantityInPeriod > 0
                                ? `Terjual ${formatNumberId(row.soldQuantityInPeriod)} ${unit}`
                                : `Direfund ${formatNumberId(row.refundedQuantityInPeriod)} ${unit}`}{' '}
                              tanpa HPP
                            </Badge>
                          ) : (
                            <Badge variant="neutral" size="xs" wrap>
                              Belum terjual pada periode ini
                            </Badge>
                          )}
                        </p>
                      </div>

                      {isAdmin ? (
                        <div {...stylex.props(styles.inputWrap)}>
                          <NumberInput
                            prefixText="Rp"
                            min={1}
                            placeholder={`Per ${unit}`}
                            aria-label={`Harga beli ${row.product.name} per ${unit}`}
                            value={draftValue}
                            onValueChange={(next) => handleDraftChange(row.product.id, next)}
                            error={isInvalid ? 'Harus bulat > 0' : undefined}
                          />
                        </div>
                      ) : (
                        <span {...stylex.props(u.text_xs, u.text_base_content_65, u.shrink_0)}>
                          Diisi oleh Admin
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </>
        )}
      </div>
    </Modal>
  );
}

import * as stylex from '@stylexjs/stylex';
import { u } from '@/styles/utilities';
import { ClipboardCheck, Copy, Download, SlidersHorizontal } from 'lucide-react';
import { Badge, Button, EmptyState, Modal, useToast } from '@/components/ui';
import type { ProductRecord } from '@/lib/db/schema';
import { formatNumberId } from '@/lib/format';
import {
  buildRestockCsv,
  formatRestockShareText,
  summarizeRestockList,
  type RestockItem,
} from './restock.logic';

export interface RestockListModalProps {
  open: boolean;
  onClose: () => void;
  items: readonly RestockItem[];
  storeName?: string;
  filterSummary?: string;
  canAdjustStock?: boolean;
  onAdjustStock?: (product: ProductRecord) => void;
}

const styles = stylex.create({
  listContainer: {
    display: 'flex',
    flexDirection: 'column',
    gap: '0.5rem',
  },
  footerRow: {
    display: 'flex',
    flexWrap: 'wrap',
    justifyContent: 'flex-end',
    gap: '0.5rem',
    width: '100%',
  },
});

async function copyTextSafely(text: string): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Lanjut ke fallback textarea bila izin clipboard ditolak
    }
  }
  if (typeof document === 'undefined') return false;
  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

function downloadCsvFile(filename: string, content: string): void {
  const blob = new Blob([content], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

function formatTodayDateId(): string {
  const now = new Date();
  return now.toLocaleDateString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

function formatCsvDateKey(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function RestockListModal({
  open,
  onClose,
  items,
  storeName,
  filterSummary,
  canAdjustStock = false,
  onAdjustStock,
}: RestockListModalProps) {
  const { showToast } = useToast();
  const summary = summarizeRestockList(items);

  const handleCopy = async () => {
    const text = formatRestockShareText(items, {
      storeName,
      filterSummary,
      dateLabel: formatTodayDateId(),
    });
    const ok = await copyTextSafely(text);
    if (ok) {
      showToast('Daftar restok berhasil disalin.', 'success');
    } else {
      showToast('Gagal menyalin daftar restok. Periksa izin clipboard browser.', 'error');
    }
  };

  const handleDownloadCsv = () => {
    try {
      const csv = buildRestockCsv(items);
      downloadCsvFile(`daftar-restok-${formatCsvDateKey()}.csv`, csv);
      showToast('File CSV daftar restok berhasil diunduh.', 'success');
    } catch {
      showToast('Gagal membuat file CSV daftar restok.', 'error');
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Daftar Restok Cepat"
      description={
        filterSummary
          ? `Mengikuti filter aktif: ${filterSummary}`
          : 'Daftar produk aktif dengan stok menipis atau habis.'
      }
      size="lg"
      footer={
        <div {...stylex.props(styles.footerRow)}>
          <Button
            variant="outline"
            disabled={items.length === 0}
            leftIcon={<Copy {...stylex.props(u.w_4, u.h_4)} aria-hidden="true" />}
            onClick={() => void handleCopy()}
          >
            Salin Daftar
          </Button>
          <Button
            variant="outline"
            disabled={items.length === 0}
            leftIcon={<Download {...stylex.props(u.w_4, u.h_4)} aria-hidden="true" />}
            onClick={handleDownloadCsv}
          >
            Unduh CSV
          </Button>
          <Button variant="primary" onClick={onClose}>
            Tutup
          </Button>
        </div>
      }
    >
      <div data-sx="space-y-4">
        {/* Ringkasan daftar restok */}
        <div {...stylex.props(u.grid, u.grid_cols_3, u.gap_2)}>
          <div {...stylex.props(u.rounded_box, u.border, u.border_base_300, u.bg_base_200_60, u.p_3, u.text_center)}>
            <p {...stylex.props(u.text_xs, u.font_medium, u.text_base_content_65)}>Stok Habis</p>
            <p {...stylex.props(u.mt_0_5, u.text_lg, u.font_bold, u.font_money, u.tabular_nums, u.text_error)}>
              {formatNumberId(summary.outCount)}
            </p>
          </div>
          <div {...stylex.props(u.rounded_box, u.border, u.border_base_300, u.bg_base_200_60, u.p_3, u.text_center)}>
            <p {...stylex.props(u.text_xs, u.font_medium, u.text_base_content_65)}>Stok Menipis</p>
            <p {...stylex.props(u.mt_0_5, u.text_lg, u.font_bold, u.font_money, u.tabular_nums, u.text_warning)}>
              {formatNumberId(summary.lowCount)}
            </p>
          </div>
          <div {...stylex.props(u.rounded_box, u.border, u.border_base_300, u.bg_base_200_60, u.p_3, u.text_center)}>
            <p {...stylex.props(u.text_xs, u.font_medium, u.text_base_content_65)}>Total Saran</p>
            <p {...stylex.props(u.mt_0_5, u.text_lg, u.font_bold, u.font_money, u.tabular_nums, u.text_base_content)}>
              {formatNumberId(summary.totalSuggestedUnits)} pcs
            </p>
          </div>
        </div>

        <p {...stylex.props(u.text_xs, u.text_base_content_65)}>
          Saran restok dihitung otomatis agar stok kembali aman (2× batas menipis). Semua proses
          bekerja langsung di perangkat tanpa perlu internet.
        </p>

        {items.length === 0 ? (
          <EmptyState
            icon={<ClipboardCheck {...stylex.props(u.w_6, u.h_6)} aria-hidden="true" />}
            title="Stok pada filter ini aman"
            description="Tidak ada produk aktif yang sedang habis atau di bawah batas stok menipis."
          />
        ) : (
          <div {...stylex.props(styles.listContainer)}>
            {items.map((item) => (
              <div
                key={item.product.id}
                {...stylex.props(
                  u.rounded_box,
                  u.border,
                  u.border_base_300,
                  u.bg_base_100,
                  u.p_3,
                  u.flex,
                  u.flex_col,
                  u.sm_flex_row,
                  u.sm_items_center,
                  u.sm_justify_between,
                  u.gap_2,
                  u.combo_flex_col_sm_flex_row,
                )}
              >
                <div {...stylex.props(u.min_w_0)}>
                  <div {...stylex.props(u.flex, u.items_center, u.gap_2)}>
                    <p {...stylex.props(u.font_semibold, u.text_sm, u.text_base_content, u.leading_snug)}>
                      {item.product.name}
                    </p>
                    <Badge
                      size="xs"
                      soft
                      variant={item.status === 'out' ? 'error' : 'warning'}
                    >
                      {item.status === 'out' ? 'Habis' : 'Menipis'}
                    </Badge>
                  </div>
                  <p {...stylex.props(u.text_xs, u.text_base_content_65, u.mt_0_5)}>
                    {item.product.sku} · {item.categoryName} · Stok{' '}
                    <strong {...stylex.props(u.tabular_nums, u.text_base_content)}>
                      {formatNumberId(item.product.stock_on_hand)}
                    </strong>{' '}
                    / batas {formatNumberId(item.product.low_stock_threshold)}
                  </p>
                </div>

                <div {...stylex.props(u.flex, u.items_center, u.justify_between, u.gap_2)}>
                  <div {...stylex.props(u.text_right)}>
                    <p {...stylex.props(u.text_xs, u.text_base_content_65)}>Saran Restok</p>
                    <p {...stylex.props(u.text_sm, u.font_bold, u.tabular_nums, u.text_primary)}>
                      +{formatNumberId(item.suggestedQty)} pcs
                    </p>
                  </div>
                  {canAdjustStock && onAdjustStock && (
                    <Button
                      size="xs"
                      variant="outline"
                      leftIcon={<SlidersHorizontal {...stylex.props(u.w_3_5, u.h_3_5)} aria-hidden="true" />}
                      onClick={() => onAdjustStock(item.product)}
                    >
                      Stok
                    </Button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </Modal>
  );
}

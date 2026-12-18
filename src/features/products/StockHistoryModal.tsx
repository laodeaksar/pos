import * as stylex from '@stylexjs/stylex';
import type { StyleXStyles } from '@stylexjs/stylex';
import { u } from '@/styles/utilities';
import { useEffect, useState } from 'react';
import { History } from 'lucide-react';
import { Badge, Button, DataTable, EmptyState, LoadingState, Modal } from '@/components/ui';
import { listStockMovementsByProduct } from '@/lib/db/products.repo';
import type { ProductRecord, StockMovementRecord } from '@/lib/db/schema';
import { formatDateTimeId, formatNumberId, formatStockReasonLabel } from '@/lib/format';

export interface StockHistoryModalProps {
  open: boolean;
  onClose: () => void;
  product: ProductRecord | null;
}

export function StockHistoryModal({ open, onClose, product }: StockHistoryModalProps) {
  const [movements, setMovements] = useState<StockMovementRecord[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!open || !product) return;
    let cancelled = false;
    setLoading(true);
    listStockMovementsByProduct(product.id)
      .then((rows) => {
        if (!cancelled) setMovements(rows);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, product]);

  if (!product) return null;

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`Riwayat Stok — ${product.name}`}
      description={`SKU: ${product.sku} · Stok saat ini: ${formatNumberId(product.stock_on_hand)}`}
      size="lg"
      footer={
        <Button variant="primary" onClick={onClose}>
          Tutup
        </Button>
      }
    >
      {loading ? (
        <LoadingState label="Memuat riwayat stok..." />
      ) : (
        <DataTable
          caption="Riwayat perubahan stok produk"
          rows={movements}
          rowKey={(row) => row.id}
          emptyState={
            <EmptyState
              icon={<History {...stylex.props(u.w_6, u.h_6)} aria-hidden="true" />}
              title="Belum ada riwayat stok"
              description="Setiap penjualan dan penyesuaian stok akan tercatat otomatis di sini."
            />
          }
          columns={[
            {
              key: 'created_at',
              header: 'Waktu',
              render: (row) => (
                <span {...stylex.props(u.text_xs, u.whitespace_nowrap)}>{formatDateTimeId(row.created_at)}</span>
              ),
            },
            {
              key: 'reason',
              header: 'Jenis',
              render: (row) => (
                <span {...stylex.props(u.text_xs, u.font_medium)}>{formatStockReasonLabel(row.reason)}</span>
              ),
            },
            {
              key: 'delta',
              header: 'Perubahan',
              align: 'right',
              render: (row) => (
                <span
                  {...stylex.props(u.font_money, u.tabular_nums, u.font_semibold, (row.delta >= 0) && u.text_success, !(row.delta >= 0) && u.text_error)}
                >
                  {row.delta > 0 ? `+${formatNumberId(row.delta)}` : formatNumberId(row.delta)}
                </span>
              ),
            },
            {
              key: 'balance_after',
              header: 'Stok Akhir',
              align: 'right',
              render: (row) => (
                <span {...stylex.props(u.font_money, u.tabular_nums, u.font_semibold)}>
                  {formatNumberId(row.balance_after)}
                </span>
              ),
            },
            {
              key: 'note',
              header: 'Catatan',
              render: (row) => (
                <span {...stylex.props(u.text_xs, u.text_base_content_75)}>{row.note ?? '-'}</span>
              ),
            },
            {
              key: 'sync_status',
              header: 'Sinkron',
              align: 'center',
              render: (row) => (
                <Badge variant={row.sync_status === 'synced' ? 'success' : 'warning'} size="xs">
                  {row.sync_status === 'synced' ? 'Tersinkron' : 'Menunggu'}
                </Badge>
              ),
            },
          ]}
        />
      )}
    </Modal>
  );
}

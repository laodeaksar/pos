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
              icon={<History className="w-6 h-6" aria-hidden="true" />}
              title="Belum ada riwayat stok"
              description="Setiap penjualan dan penyesuaian stok akan tercatat otomatis di sini."
            />
          }
          columns={[
            {
              key: 'created_at',
              header: 'Waktu',
              render: (row) => (
                <span className="text-xs whitespace-nowrap">{formatDateTimeId(row.created_at)}</span>
              ),
            },
            {
              key: 'reason',
              header: 'Jenis',
              render: (row) => (
                <span className="text-xs font-medium">{formatStockReasonLabel(row.reason)}</span>
              ),
            },
            {
              key: 'delta',
              header: 'Perubahan',
              align: 'right',
              render: (row) => (
                <span
                  className={`font-money tabular-nums font-semibold ${
                    row.delta >= 0 ? 'text-success' : 'text-error'
                  }`}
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
                <span className="font-money tabular-nums font-semibold">
                  {formatNumberId(row.balance_after)}
                </span>
              ),
            },
            {
              key: 'note',
              header: 'Catatan',
              render: (row) => (
                <span className="text-xs text-base-content/75">{row.note ?? '-'}</span>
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

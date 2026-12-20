import * as stylex from '@stylexjs/stylex';
import { u } from '@/styles/utilities';
import { useEffect, useState } from 'react';
import { History } from 'lucide-react';
import { Button, DataTable, EmptyState, LoadingState, Modal } from '@/components/ui';
import { listStockMovementsByProduct } from '@/lib/db/products.repo';
import type { ProductRecord, StockMovementRecord } from '@/lib/db/schema';
import { formatNumberId } from '@/lib/format';
import { stockHistoryColumns } from './stock-history.columns';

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
          columns={stockHistoryColumns}
        />
      )}
    </Modal>
  );
}

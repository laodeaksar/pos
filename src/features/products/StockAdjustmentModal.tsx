import { useEffect, useState } from 'react';
import { ArrowDownCircle, ArrowUpCircle } from 'lucide-react';
import { Alert, FormModal, NumberInput, TextInput } from '@/components/ui';
import { adjustProductStock } from '@/lib/db/products.repo';
import type { ProductRecord } from '@/lib/db/schema';
import { formatNumberId } from '@/lib/format';
import { stockAdjustmentSchema } from './schemas';

export interface StockAdjustmentModalProps {
  open: boolean;
  onClose: () => void;
  product: ProductRecord | null;
  onAdjusted: (product: ProductRecord, delta: number) => void;
}

export function StockAdjustmentModal({
  open,
  onClose,
  product,
  onAdjusted,
}: StockAdjustmentModalProps) {
  const [direction, setDirection] = useState<'in' | 'out'>('in');
  const [quantity, setQuantity] = useState<number | ''>('');
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    setDirection('in');
    setQuantity('');
    setNote('');
    setError(null);
  }, [open, product?.id]);

  if (!product) return null;

  const numericQty = quantity === '' ? 0 : quantity;
  const delta = direction === 'in' ? numericQty : -numericQty;
  const projectedStock = product.stock_on_hand + delta;

  const handleSubmit = async () => {
    setError(null);
    const parsed = stockAdjustmentSchema.safeParse({
      direction,
      quantity: quantity === '' ? undefined : quantity,
      note,
    });

    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Periksa kembali input penyesuaian stok.');
      return;
    }

    const signedDelta = parsed.data.direction === 'in' ? parsed.data.quantity : -parsed.data.quantity;

    setSubmitting(true);
    try {
      const result = await adjustProductStock({
        product_id: product.id,
        delta: signedDelta,
        note: parsed.data.note,
      });
      onAdjusted(result.product, signedDelta);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan penyesuaian stok.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <FormModal
      open={open}
      onClose={onClose}
      onSubmit={handleSubmit}
      title="Sesuaikan Stok"
      description={`${product.name} (${product.sku})`}
      size="sm"
      submitLabel="Simpan Penyesuaian"
      submitting={submitting}
      submitDisabled={projectedStock < 0}
    >
      <div className="space-y-4">
        {error && <Alert variant="error">{error}</Alert>}

        <div className="grid grid-cols-2 gap-3 rounded-box border border-base-300 bg-base-200/60 p-3 text-center">
          <div>
            <p className="text-xs text-base-content/65">Stok Saat Ini</p>
            <p className="mt-0.5 text-lg font-bold font-money tabular-nums">
              {formatNumberId(product.stock_on_hand)}
            </p>
          </div>
          <div>
            <p className="text-xs text-base-content/65">Stok Setelah Diubah</p>
            <p
              className={`mt-0.5 text-lg font-bold font-money tabular-nums ${
                projectedStock < 0 ? 'text-error' : 'text-primary'
              }`}
            >
              {formatNumberId(projectedStock)}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2" role="group" aria-label="Arah penyesuaian stok">
          <button
            type="button"
            onClick={() => setDirection('in')}
            className={`btn min-h-11 gap-2 ${
              direction === 'in' ? 'btn-success' : 'btn-outline border-base-300'
            }`}
          >
            <ArrowUpCircle className="w-4 h-4" aria-hidden="true" />
            <span>Tambah Stok</span>
          </button>
          <button
            type="button"
            onClick={() => setDirection('out')}
            className={`btn min-h-11 gap-2 ${
              direction === 'out' ? 'btn-error' : 'btn-outline border-base-300'
            }`}
          >
            <ArrowDownCircle className="w-4 h-4" aria-hidden="true" />
            <span>Kurangi Stok</span>
          </button>
        </div>

        <NumberInput
          label="Jumlah Satuan"
          requiredMark
          suffixText="pcs"
          placeholder="Contoh: 10"
          value={quantity}
          onValueChange={setQuantity}
          data-autofocus
          error={projectedStock < 0 ? 'Pengurangan melebihi stok yang tersedia.' : undefined}
        />

        <TextInput
          label="Alasan Penyesuaian"
          requiredMark
          placeholder={
            direction === 'in'
              ? 'Contoh: Barang datang dari belanja kulakan'
              : 'Contoh: Barang rusak / selisih stok opname'
          }
          value={note}
          onChange={(e) => setNote(e.target.value)}
        />
      </div>
    </FormModal>
  );
}

import { Minus, Plus, Tag, Trash2 } from 'lucide-react';
import { IconButton, MoneyText } from '@/components/ui';
import type { CartDraftItem, ProductRecord } from '@/lib/db/schema';
import { calculateLineTotal } from '@/lib/money';

export interface CartItemRowProps {
  item: CartDraftItem;
  product: ProductRecord;
  onIncrement: () => void;
  onDecrement: () => void;
  onRemove: () => void;
  onRequestItemDiscount: () => void;
}

export function CartItemRow({
  item,
  product,
  onIncrement,
  onDecrement,
  onRemove,
  onRequestItemDiscount,
}: CartItemRowProps) {
  const calc = calculateLineTotal({
    unitPrice: product.price,
    quantity: item.quantity,
    discountType: item.discount_type,
    discountValue: item.discount_value,
  });

  const isExceedingStock = item.quantity > product.stock_on_hand;

  return (
    <div className="py-3 first:pt-1 last:pb-1 space-y-2">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-sm font-semibold text-base-content leading-snug">{product.name}</p>
          <p className="text-xs text-base-content/65 mt-0.5">
            <MoneyText amount={product.price} /> × {item.quantity}
            {calc.discountAmount > 0 && (
              <span className="text-success font-medium ml-1.5">
                (Diskon -<MoneyText amount={calc.discountAmount} />)
              </span>
            )}
          </p>
          {isExceedingStock && (
            <p className="text-xs text-warning font-medium mt-0.5">
              Melebihi stok tercatat ({product.stock_on_hand}) — override Admin aktif
            </p>
          )}
        </div>

        <div className="text-right shrink-0">
          <MoneyText amount={calc.lineTotal} className="text-sm font-bold text-base-content" />
        </div>
      </div>

      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1">
          <IconButton
            size="sm"
            variant="outline"
            className="border-base-300"
            label={`Kurangi jumlah ${product.name}`}
            onClick={onDecrement}
            icon={<Minus className="w-3.5 h-3.5" aria-hidden="true" />}
          />
          <span className="min-w-9 text-center text-sm font-bold font-money tabular-nums">
            {item.quantity}
          </span>
          <IconButton
            size="sm"
            variant="outline"
            className="border-base-300"
            label={`Tambah jumlah ${product.name}`}
            onClick={onIncrement}
            icon={<Plus className="w-3.5 h-3.5" aria-hidden="true" />}
          />
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={onRequestItemDiscount}
            className="btn btn-ghost btn-xs min-h-9 gap-1 text-base-content/75 hover:text-primary"
            title="Berikan diskon item (memerlukan PIN Admin)"
          >
            <Tag className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Diskon</span>
          </button>
          <IconButton
            size="sm"
            variant="ghost"
            className="text-error hover:bg-error/10"
            label={`Hapus ${product.name} dari keranjang`}
            onClick={onRemove}
            icon={<Trash2 className="w-4 h-4" aria-hidden="true" />}
          />
        </div>
      </div>
    </div>
  );
}

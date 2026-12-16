import { Plus } from 'lucide-react';
import { MoneyText, StockBadge } from '@/components/ui';
import type { ProductRecord } from '@/lib/db/schema';

export interface ProductCardProps {
  product: ProductRecord;
  categoryName?: string;
  quantityInCart: number;
  onAdd: (product: ProductRecord) => void;
}

export function ProductCard({
  product,
  categoryName,
  quantityInCart,
  onAdd,
}: ProductCardProps) {
  const isOutOfStock = product.stock_on_hand <= 0;

  return (
    <button
      type="button"
      onClick={() => onAdd(product)}
      className={`group relative flex flex-col justify-between text-left rounded-box border p-3.5 min-h-[126px] transition-all active:scale-[0.99] focus-visible:outline-2 focus-visible:outline-primary ${
        quantityInCart > 0
          ? 'border-primary bg-primary/5 shadow-xs'
          : 'border-base-300 bg-base-100 hover:border-primary/50 hover:bg-base-100'
      } ${isOutOfStock ? 'opacity-80' : ''}`}
    >
      <div className="space-y-1.5">
        <div className="flex items-start justify-between gap-2">
          <span className="text-xs text-base-content/60 font-money truncate">
            {product.sku}
            {categoryName ? ` · ${categoryName}` : ''}
          </span>
          {quantityInCart > 0 && (
            <span className="inline-flex items-center justify-center min-w-6 h-6 px-1.5 rounded-md bg-primary text-primary-content text-xs font-bold font-money tabular-nums shrink-0">
              {quantityInCart}
            </span>
          )}
        </div>

        <h3 className="text-sm sm:text-[15px] font-semibold leading-snug text-base-content line-clamp-2">
          {product.name}
        </h3>
      </div>

      <div className="mt-3 pt-2.5 border-t border-base-300/70 flex items-end justify-between gap-2">
        <div className="space-y-1 min-w-0">
          <MoneyText
            amount={product.price}
            className="block text-sm sm:text-base font-bold text-base-content"
          />
          <StockBadge
            stock={product.stock_on_hand}
            lowStockThreshold={product.low_stock_threshold}
          />
        </div>

        <span
          aria-hidden="true"
          className="flex h-9 w-9 items-center justify-center rounded-lg bg-base-200 text-base-content/80 group-hover:bg-primary group-hover:text-primary-content transition-colors shrink-0"
        >
          <Plus className="w-4 h-4" />
        </span>
      </div>
    </button>
  );
}

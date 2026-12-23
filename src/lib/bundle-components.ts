import type { BundleItemRecord, ProductRecord } from './db/schema';
import { formatRupiah } from './format';

/**
 * Teks komponen paket beserta harga eceran tiap produk,
 * mis. "Kopi ×2 @ Rp5.000, Gula ×1 @ Rp12.000".
 */
export function formatBundleComponents(
  items: BundleItemRecord[],
  productMap: Map<string, ProductRecord>,
): string {
  return items
    .map((item) => {
      const product = productMap.get(item.product_id);
      const name = product?.name ?? '?';
      const price = product ? ` @ ${formatRupiah(product.price)}` : '';
      return `${name} ×${item.quantity}${price}`;
    })
    .join(', ');
}

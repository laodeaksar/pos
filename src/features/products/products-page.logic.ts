import { matchesProductSearch } from '@/lib/db/search.repo';
import type { CategoryRecord, ProductRecord } from '@/lib/db/schema';
import type { ProductStockFilter } from './ProductFilterBar';

export function buildCategoryTabItems(products: ProductRecord[], categories: CategoryRecord[]) {
  const countByCategory = new Map<string, number>();
  for (const p of products) {
    if (p.category_id) {
      countByCategory.set(p.category_id, (countByCategory.get(p.category_id) ?? 0) + 1);
    }
  }
  return [
    { value: 'all', label: 'Semua Kategori', count: products.length },
    ...categories.map((cat) => ({
      value: cat.id,
      label: cat.name,
      count: countByCategory.get(cat.id) ?? 0,
    })),
  ];
}

export function buildProductMetrics(products: ProductRecord[], categories: CategoryRecord[]) {
  const active = products.filter((p) => p.is_active);
  const lowStock = active.filter(
    (p) => p.stock_on_hand > 0 && p.stock_on_hand <= p.low_stock_threshold,
  );
  const outOfStock = active.filter((p) => p.stock_on_hand <= 0);
  return {
    totalActive: active.length,
    lowCount: lowStock.length,
    outCount: outOfStock.length,
    categoryCount: categories.length,
  };
}

export function filterProducts(
  products: ProductRecord[],
  search: string,
  selectedCategory: string,
  stockFilter: ProductStockFilter,
  indexedProductIds: Set<string> | null | undefined,
) {
  const q = search.trim();
  return products.filter((p) => {
    if (selectedCategory !== 'all' && p.category_id !== selectedCategory) return false;
    if (
      stockFilter === 'low' &&
      !(p.stock_on_hand > 0 && p.stock_on_hand <= p.low_stock_threshold)
    ) {
      return false;
    }
    if (stockFilter === 'out' && p.stock_on_hand > 0) {
      return false;
    }
    if (!q) return true;
    if (indexedProductIds) return indexedProductIds.has(p.id);
    return matchesProductSearch(p, q);
  });
}

export function buildRestockFilterSummary(
  selectedCategory: string,
  categoryNameById: Map<string, string>,
  stockFilter: ProductStockFilter,
  search: string,
) {
  const parts: string[] = [];
  if (selectedCategory !== 'all') {
    parts.push(`Kategori: ${categoryNameById.get(selectedCategory) ?? 'Dipilih'}`);
  } else {
    parts.push('Semua kategori');
  }
  if (stockFilter === 'low') parts.push('Status: Menipis');
  else if (stockFilter === 'out') parts.push('Status: Habis');
  else parts.push('Status: Semua stok');
  const q = search.trim();
  if (q) parts.push(`Pencarian: "${q}"`);
  return parts.join(' · ');
}

import { createFileRoute } from '@tanstack/react-router';
import { ProductsPage } from '@/features/products/ProductsPage';
import { validateProdukSearch } from '@/lib/route-search';

export const Route = createFileRoute('/_app/produk')({
  validateSearch: validateProdukSearch,
  component: ProductsPage,
});

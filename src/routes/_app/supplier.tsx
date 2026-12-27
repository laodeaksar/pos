import { createFileRoute } from '@tanstack/react-router';
import { SuppliersPage } from '@/features/settings/SuppliersPage';
import { validateSupplierSearch } from '@/lib/route-search';

export const Route = createFileRoute('/_app/supplier')({
  validateSearch: validateSupplierSearch,
  component: SuppliersPage,
});

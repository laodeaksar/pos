import { createFileRoute } from '@tanstack/react-router';
import { CashierPage } from '@/features/pos/CashierPage';
import { validateKasirSearch } from '@/lib/route-search';

export const Route = createFileRoute('/_app/kasir')({
  validateSearch: validateKasirSearch,
  component: CashierPage,
});

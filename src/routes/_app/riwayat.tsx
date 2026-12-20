import { createFileRoute } from '@tanstack/react-router';
import { TransactionsPage } from '@/features/transactions/TransactionsPage';
import { validateRiwayatSearch } from '@/lib/route-search';

export const Route = createFileRoute('/_app/riwayat')({
  validateSearch: validateRiwayatSearch,
  component: TransactionsPage,
});

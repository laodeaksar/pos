import { createFileRoute } from '@tanstack/react-router';
import { AccountingPage } from '@/features/accounting/AccountingPage';
import { validateAkuntansiSearch } from '@/lib/route-search';

export const Route = createFileRoute('/_app/akuntansi')({
  validateSearch: validateAkuntansiSearch,
  component: AccountingPage,
});

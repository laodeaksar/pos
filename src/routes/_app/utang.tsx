import { createFileRoute } from '@tanstack/react-router';
import { CustomerCreditPage } from '@/features/reports/CustomerCreditPage';
import { validateUtangSearch } from '@/lib/route-search';

export const Route = createFileRoute('/_app/utang')({
  validateSearch: validateUtangSearch,
  component: CustomerCreditPage,
});

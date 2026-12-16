import { createFileRoute } from '@tanstack/react-router';
import { CashierPage } from '@/features/pos/CashierPage';

export const Route = createFileRoute('/kasir')({
  component: CashierPage,
});

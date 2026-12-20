import { createFileRoute } from '@tanstack/react-router';
import { ReportsPage } from '@/features/reports/ReportsPage';
import { validateLaporanSearch } from '@/lib/route-search';

export const Route = createFileRoute('/_app/laporan')({
  validateSearch: validateLaporanSearch,
  component: ReportsPage,
});

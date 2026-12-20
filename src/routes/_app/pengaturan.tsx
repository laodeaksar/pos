import { createFileRoute } from '@tanstack/react-router';
import { SettingsPage } from '@/features/settings/SettingsPage';
import { validatePengaturanSearch } from '@/lib/route-search';

export const Route = createFileRoute('/_app/pengaturan')({
  validateSearch: validatePengaturanSearch,
  component: SettingsPage,
});

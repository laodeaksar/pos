import { createFileRoute } from '@tanstack/react-router';
import { MembersPage } from '@/features/settings/MembersPage';
import { validateMemberSearch } from '@/lib/route-search';

export const Route = createFileRoute('/_app/member')({
  validateSearch: validateMemberSearch,
  component: MembersPage,
});

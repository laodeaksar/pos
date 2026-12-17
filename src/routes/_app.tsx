import { Outlet, createFileRoute } from '@tanstack/react-router';
import { useAppRuntime } from '@/components/layout/AppRuntimeProvider';
import { WorkspaceShell } from '@/components/layout/WorkspaceShell';
import { SyncProvider } from '@/features/sync/SyncProvider';

export const Route = createFileRoute('/_app')({
  component: AppLayoutRoute,
});

function AppLayoutRoute() {
  const { dbReady } = useAppRuntime();

  return (
    <SyncProvider dbReady={dbReady}>
      <WorkspaceShell>
        <Outlet />
      </WorkspaceShell>
    </SyncProvider>
  );
}

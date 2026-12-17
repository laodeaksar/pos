import { createFileRoute } from '@tanstack/react-router';
import { useAppRuntime } from '@/components/layout/AppRuntimeProvider';
import { Alert, LoadingState, ThemeToggle } from '@/components/ui';
import { LoginPage } from '@/features/auth/LoginPage';

export const Route = createFileRoute('/login')({
  component: LoginRouteComponent,
});

function LoginRouteComponent() {
  const { dbReady, dbError, theme, setTheme } = useAppRuntime();

  return (
    <div className="min-h-[100dvh] bg-base-200 text-base-content">
      <div className="fixed top-3 right-3 z-20">
        <ThemeToggle value={theme} onChange={setTheme} />
      </div>
      {dbError ? (
        <div className="max-w-md mx-auto pt-12 px-4">
          <Alert variant="error" title="Penyimpanan Lokal Bermasalah">
            {dbError}
          </Alert>
        </div>
      ) : !dbReady ? (
        <div className="min-h-[100dvh] flex items-center justify-center">
          <LoadingState label="Membuka database lokal perangkat..." />
        </div>
      ) : (
        <LoginPage />
      )}
    </div>
  );
}

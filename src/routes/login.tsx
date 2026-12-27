import * as stylex from '@stylexjs/stylex';
import { u } from '@/styles/utilities';
import { createFileRoute } from '@tanstack/react-router';
import { useAppRuntime } from '@/components/layout/AppRuntimeProvider';
import { Alert, AppSplashScreen, ThemeToggle } from '@/components/ui';
import { LoginPage } from '@/features/auth/LoginPage';
import { validateLoginSearch } from '@/lib/route-search';

export const Route = createFileRoute('/login')({
  validateSearch: validateLoginSearch,
  component: LoginRouteComponent,
});

function LoginRouteComponent() {
  const { dbReady, dbError, theme, setTheme } = useAppRuntime();

  if (!dbError && !dbReady) {
    return <AppSplashScreen statusLabel="Membuka database lokal perangkat..." />;
  }

  return (
    <div {...stylex.props(u.min_h_100dvh, u.bg_base_200, u.text_base_content)}>
      <div {...stylex.props(u.fixed, u.top_3, u.right_3, u.z_20)}>
        <ThemeToggle value={theme} onChange={setTheme} singleButton />
      </div>
      {dbError ? (
        <div {...stylex.props(u.max_w_md, u.mx_auto, u.pt_12, u.px_4)}>
          <Alert variant="error" title="Penyimpanan Lokal Bermasalah">
            {dbError}
          </Alert>
        </div>
      ) : (
        <LoginPage />
      )}
    </div>
  );
}

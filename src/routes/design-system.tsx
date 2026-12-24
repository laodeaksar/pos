import { createFileRoute } from '@tanstack/react-router';
import { useAppRuntime } from '@/components/layout/AppRuntimeProvider';
import { DesignSystemPage } from '@/features/design-system/DesignSystemPage';

export const Route = createFileRoute('/design-system')({
  component: DesignSystemRouteComponent,
});

function DesignSystemRouteComponent() {
  const { theme, setTheme } = useAppRuntime();

  return <DesignSystemPage theme={theme} onThemeChange={setTheme} />;
}

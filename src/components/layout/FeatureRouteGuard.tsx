import { useEffect, useRef, type ReactNode } from 'react';
import { useNavigate } from '@tanstack/react-router';
import { LoadingState, useToast } from '@/components/ui';
import { getPosDatabase } from '@/lib/db/database';
import { usePosLiveQueryState } from '@/lib/db/usePosLiveQuery';
import { getStoreSettings } from '@/lib/db/transactions.repo';
import { isFeatureEnabled, type FeatureKey } from '@/lib/feature-flags';

/**
 * Penjaga route fitur masa depan: selama saklar mati halaman tidak
 * dirender, pengguna diarahkan ke Laporan dengan toast penjelasan.
 */
export function FeatureRouteGuard({
  featureKey,
  featureLabel,
  children,
}: {
  featureKey: FeatureKey;
  featureLabel: string;
  children: ReactNode;
}) {
  const navigate = useNavigate();
  const { showToast } = useToast();
  const notifiedRef = useRef(false);
  const { data: settings } = usePosLiveQueryState(
    () => getStoreSettings(getPosDatabase()),
    [],
  );
  const enabled = settings ? isFeatureEnabled(settings, featureKey) : undefined;

  useEffect(() => {
    if (enabled === false && !notifiedRef.current) {
      notifiedRef.current = true;
      showToast(
        `Fitur ${featureLabel} belum diaktifkan. Admin dapat menyalakannya di Pengaturan > Fitur.`,
        'info',
      );
      void navigate({ to: '/laporan', replace: true });
    }
  }, [enabled, featureLabel, navigate, showToast]);

  if (enabled === undefined) {
    return <LoadingState label="Memeriksa saklar fitur..." />;
  }
  if (!enabled) {
    return <LoadingState label="Mengarahkan ke Laporan..." />;
  }
  return <>{children}</>;
}

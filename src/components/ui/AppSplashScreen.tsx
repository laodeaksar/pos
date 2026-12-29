import * as stylex from '@stylexjs/stylex';
import { splashScreenStyles as styles } from '@/styles/controls/loading';
import { u } from '@/styles/utilities';

export interface AppSplashScreenProps {
  /** Nama aplikasi yang tampil di bawah logo. */
  appName?: string;
  /** Label status untuk pembaca layar (screen reader). */
  statusLabel?: string;
}

/**
 * Layar splash awal POS Kasir Offline yang otomatis mengikuti tema sistem
 * (Terang/Gelap) maupun preferensi tema aplikasi lewat token semantik StyleX.
 */
export function AppSplashScreen({
  appName = 'POS Kasir Offline',
  statusLabel = 'Memuat POS Kasir Offline...',
}: AppSplashScreenProps) {
  return (
    <div role="status" aria-live="polite" {...stylex.props(styles.root)}>
      <div {...stylex.props(styles.content)}>
        <div {...stylex.props(styles.logoFrame)} aria-hidden="true">
          <svg
            xmlns="http://www.w3.org/2000/svg"
            viewBox="0 0 512 512"
            {...stylex.props(styles.logoSvg)}
          >
            <rect x="96" y="108" width="320" height="296" rx="36" {...stylex.props(styles.svgSurface)} />
            <rect x="132" y="146" width="248" height="72" rx="14" {...stylex.props(styles.svgPrimaryTint)} />
            <rect x="154" y="170" width="136" height="24" rx="8" {...stylex.props(styles.svgPrimary)} />
            <circle cx="348" cy="182" r="14" {...stylex.props(styles.svgSuccess)} />
            <rect x="132" y="246" width="68" height="52" rx="12" {...stylex.props(styles.svgPrimaryKey)} />
            <rect x="222" y="246" width="68" height="52" rx="12" {...stylex.props(styles.svgPrimaryKey)} />
            <rect x="312" y="246" width="68" height="122" rx="12" {...stylex.props(styles.svgPrimary)} />
            <rect x="132" y="316" width="68" height="52" rx="12" {...stylex.props(styles.svgPrimaryKey)} />
            <rect x="222" y="316" width="68" height="52" rx="12" {...stylex.props(styles.svgPrimaryKey)} />
          </svg>
        </div>

        <p {...stylex.props(styles.title)}>{appName}</p>

        <div {...stylex.props(styles.progressTrack)} aria-hidden="true">
          <div {...stylex.props(styles.progressBar)} />
        </div>

        <span {...stylex.props(u.sr_only)}>{statusLabel}</span>
      </div>
    </div>
  );
}

import * as stylex from '@stylexjs/stylex';
import { colors } from '../../styles/tokens.stylex';
import { u } from '@/styles/utilities';

const splashProgressSlide = stylex.keyframes({
  '0%': { transform: 'translateX(-110%)' },
  '100%': { transform: 'translateX(260%)' },
});

const styles = stylex.create({
  root: {
    minHeight: '100dvh',
    width: '100%',
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.base200,
    color: colors.baseContent,
    paddingTop: 'max(1.5rem, env(safe-area-inset-top))',
    paddingBottom: 'max(1.5rem, env(safe-area-inset-bottom))',
    paddingLeft: '1.5rem',
    paddingRight: '1.5rem',
  },
  content: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    gap: '1rem',
  },
  logoFrame: {
    width: '4.5rem',
    height: '4.5rem',
    borderRadius: '1.125rem',
    overflow: 'hidden',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primary,
    borderWidth: '1px',
    borderStyle: 'solid',
    borderColor: `color-mix(in oklab, ${colors.primary} 35%, ${colors.base300})`,
    boxShadow: `0 10px 28px -12px color-mix(in oklab, ${colors.primary} 45%, transparent)`,
  },
  logoSvg: {
    width: '100%',
    height: '100%',
    display: 'block',
  },
  svgSurface: {
    fill: colors.primaryContent,
  },
  svgPrimary: {
    fill: colors.primary,
  },
  svgPrimaryTint: {
    fill: colors.primary,
    opacity: 0.16,
  },
  svgPrimaryKey: {
    fill: colors.primary,
    opacity: 0.12,
  },
  svgSuccess: {
    fill: colors.success,
  },
  title: {
    margin: 0,
    fontSize: '1.125rem',
    lineHeight: 1.3,
    fontWeight: 600,
    letterSpacing: '-0.015em',
    color: colors.baseContent,
    textAlign: 'center',
  },
  progressTrack: {
    position: 'relative',
    width: '6rem',
    height: '3px',
    marginTop: '0.125rem',
    borderRadius: '9999px',
    overflow: 'hidden',
    backgroundColor: colors.base300,
  },
  progressBar: {
    width: '42%',
    height: '100%',
    borderRadius: '9999px',
    backgroundColor: colors.primary,
    transform: {
      default: 'translateX(69%)',
      '@media (prefers-reduced-motion: no-preference)': 'translateX(-110%)',
    },
    animationName: {
      default: 'none',
      '@media (prefers-reduced-motion: no-preference)': splashProgressSlide,
    },
    animationDuration: '1.25s',
    animationTimingFunction: 'cubic-bezier(0.4, 0, 0.2, 1)',
    animationIterationCount: 'infinite',
  },
});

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

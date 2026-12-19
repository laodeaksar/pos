export type ThemePreference = 'system' | 'light' | 'dark';

export const THEME_STORAGE_KEY = 'pos_kasir_theme';
export const THEME_SWITCHING_ATTR = 'data-theme-switching';

const THEME_COLOR_LIGHT = '#f9fafb';
const THEME_COLOR_DARK = '#0f131a';

let pendingCleanupCancel: (() => void) | null = null;

export function getStoredThemePreference(): ThemePreference {
  if (typeof window === 'undefined') return 'system';
  try {
    const raw = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (raw === 'light' || raw === 'dark' || raw === 'system') {
      return raw;
    }
  } catch {
    // ignore storage errors
  }
  return 'system';
}

export function getThemeAttributeValue(preference: ThemePreference): 'pos' | 'pos-dark' | null {
  if (preference === 'light') return 'pos';
  if (preference === 'dark') return 'pos-dark';
  return null;
}

function resolveEffectiveColorScheme(preference: ThemePreference): 'light' | 'dark' {
  if (preference === 'light') return 'light';
  if (preference === 'dark') return 'dark';
  if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }
  return 'light';
}

function syncThemeColorMeta(preference: ThemePreference): void {
  if (typeof document === 'undefined') return;
  const meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
  if (!meta) return;
  const effective = resolveEffectiveColorScheme(preference);
  meta.setAttribute('content', effective === 'dark' ? THEME_COLOR_DARK : THEME_COLOR_LIGHT);
}

function scheduleTransitionUnlock(root: HTMLElement): void {
  if (pendingCleanupCancel) {
    pendingCleanupCancel();
    pendingCleanupCancel = null;
  }

  if (typeof window === 'undefined' || typeof window.requestAnimationFrame !== 'function') {
    const timer = setTimeout(() => {
      root.removeAttribute(THEME_SWITCHING_ATTR);
      pendingCleanupCancel = null;
    }, 0);
    pendingCleanupCancel = () => clearTimeout(timer);
    return;
  }

  let frame2: number | null = null;
  const frame1 = window.requestAnimationFrame(() => {
    frame2 = window.requestAnimationFrame(() => {
      root.removeAttribute(THEME_SWITCHING_ATTR);
      pendingCleanupCancel = null;
    });
  });

  pendingCleanupCancel = () => {
    window.cancelAnimationFrame(frame1);
    if (frame2 !== null) {
      window.cancelAnimationFrame(frame2);
    }
  };
}

export interface ApplyThemeOptions {
  /** Bekukan transisi CSS sementara selama 1 frame agar seluruh layar berubah serentak tanpa blink. */
  suppressTransitions?: boolean;
}

export function applyThemePreference(
  preference: ThemePreference,
  options: ApplyThemeOptions = {},
): void {
  if (typeof document === 'undefined') return;
  const { suppressTransitions = true } = options;
  const root = document.documentElement;
  const currentAttr = root.getAttribute('data-theme');
  const nextAttr = getThemeAttributeValue(preference);
  const attrChanged = currentAttr !== nextAttr;

  if (suppressTransitions && attrChanged) {
    if (pendingCleanupCancel) {
      pendingCleanupCancel();
      pendingCleanupCancel = null;
    }
    root.setAttribute(THEME_SWITCHING_ATTR, 'true');
    // Paksa browser menerapkan transition: none sebelum atribut tema & color-scheme berubah
    void root.offsetHeight;
  }

  if (nextAttr) {
    root.setAttribute('data-theme', nextAttr);
  } else {
    root.removeAttribute('data-theme');
  }

  syncThemeColorMeta(preference);

  if (suppressTransitions && attrChanged) {
    // Paksa evaluasi gaya atomik pada frame yang sama, lalu buka kembali transisi sesudah repaint selesai
    void root.offsetHeight;
    scheduleTransitionUnlock(root);
  }

  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, preference);
  } catch {
    // ignore storage errors
  }
}

/**
 * Inline script executed in <head> before first paint to avoid theme flicker.
 */
export const THEME_INIT_SCRIPT = `
(function() {
  try {
    var pref = localStorage.getItem('${THEME_STORAGE_KEY}');
    var isDark = false;
    if (pref === 'light') {
      document.documentElement.setAttribute('data-theme', 'pos');
    } else if (pref === 'dark') {
      document.documentElement.setAttribute('data-theme', 'pos-dark');
      isDark = true;
    } else {
      document.documentElement.removeAttribute('data-theme');
      isDark = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-color-scheme: dark)').matches;
    }
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) {
      meta.setAttribute('content', isDark ? '${THEME_COLOR_DARK}' : '${THEME_COLOR_LIGHT}');
    }
  } catch (e) {}
})();
`;

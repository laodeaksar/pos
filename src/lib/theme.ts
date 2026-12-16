export type ThemePreference = 'system' | 'light' | 'dark';

export const THEME_STORAGE_KEY = 'pos_kasir_theme';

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

export function applyThemePreference(preference: ThemePreference): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  if (preference === 'light') {
    root.setAttribute('data-theme', 'pos');
  } else if (preference === 'dark') {
    root.setAttribute('data-theme', 'pos-dark');
  } else {
    root.removeAttribute('data-theme');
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
    if (pref === 'light') {
      document.documentElement.setAttribute('data-theme', 'pos');
    } else if (pref === 'dark') {
      document.documentElement.setAttribute('data-theme', 'pos-dark');
    } else {
      document.documentElement.removeAttribute('data-theme');
    }
  } catch (e) {}
})();
`;

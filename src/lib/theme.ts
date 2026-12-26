/**
 * Theme handling for the Healthrytix five-gem token system.
 *
 * The brand tokens publish every semantic role (surfaces, text, hairlines,
 * accents, telemetry signals) as RGB channels on :root, and override them
 * under `.dark`. So switching themes is one class on <html> — no React
 * context has to reach the leaves, and server-rendered markup is identical
 * in both themes.
 */

export type Theme = 'light' | 'dark' | 'system';

export const THEME_STORAGE_KEY = 'pulse-theme';

export const THEME_ORDER: readonly Theme[] = ['light', 'dark', 'system'] as const;

export const THEME_LABELS: Record<Theme, string> = {
  light: 'Light',
  dark: 'Dark',
  system: 'Match system',
};

/** Resolves 'system' against the OS preference. */
export function resolveTheme(theme: Theme): 'light' | 'dark' {
  if (theme !== 'system') return theme;
  if (typeof window === 'undefined') return 'light';
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

export function applyTheme(theme: Theme): void {
  if (typeof document === 'undefined') return;
  document.documentElement.classList.toggle('dark', resolveTheme(theme) === 'dark');
}

export function readStoredTheme(): Theme {
  if (typeof window === 'undefined') return 'system';
  try {
    const stored = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (stored === 'light' || stored === 'dark' || stored === 'system') return stored;
  } catch {
    /* Private mode or blocked storage: fall back to following the OS. */
  }
  return 'system';
}

export function storeTheme(theme: Theme): void {
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, theme);
  } catch {
    /* Preference simply will not persist. The page still themes correctly. */
  }
}

/**
 * Runs before first paint, inlined in <head>, so a dark-theme visitor never
 * sees a white flash. Kept dependency-free and tiny on purpose; it is
 * duplicated logic rather than an import because it must not wait for the
 * bundle. Mirrors resolveTheme() above.
 */
export const THEME_INIT_SCRIPT = `(function(){try{var k=localStorage.getItem('${THEME_STORAGE_KEY}');var d=k==='dark'||((k===null||k==='system')&&window.matchMedia('(prefers-color-scheme: dark)').matches);document.documentElement.classList.toggle('dark',d);}catch(e){}})();`;

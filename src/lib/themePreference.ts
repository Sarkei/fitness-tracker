/**
 * Theme für Login (ohne Profil) und App (mit Profil) — Standard: Hell.
 * Dunkel ist eine bewusste Wahl in den Einstellungen und liegt im Profil.
 */

export type ThemeMode = 'light' | 'dark';

const STORAGE_KEY = 'vrtx_theme';

export function getStoredTheme(): ThemeMode {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw === 'light' || raw === 'dark') return raw;
  } catch {
    /* ignore */
  }
  return 'light';
}

export function setStoredTheme(mode: ThemeMode): void {
  try {
    localStorage.setItem(STORAGE_KEY, mode);
  } catch {
    /* ignore */
  }
}

export function applyTheme(mode: ThemeMode): void {
  if (typeof document === 'undefined') return;
  // farben.css kennt beide Wege (Klasse `.dark` und `data-theme`). Beide setzen,
  // sonst bleibt der Hellmodus an `:root:not([data-theme='light'])` hängen.
  if (mode === 'dark') document.documentElement.classList.add('dark');
  else document.documentElement.classList.remove('dark');
  document.documentElement.setAttribute('data-theme', mode);
  document.documentElement.removeAttribute('data-theme-variant');
}

/** Gespeichertes Theme setzen und sofort auf <html> anwenden */
export function persistTheme(mode: ThemeMode): void {
  setStoredTheme(mode);
  applyTheme(mode);
}

export function resolveTheme(profilePreference?: string | null): ThemeMode {
  if (profilePreference === 'light') return 'light';
  if (profilePreference === 'dark') return 'dark';
  return getStoredTheme();
}

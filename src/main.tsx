import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import AppRoot from './AppRoot.tsx';
import './index.css';
import './styles/puls.css';
/* Bestandsklassen (Onboarding, Sheets, Karten) — folgen den neuen Tokens. */
import './styles/shell.css';
import './styles/fasting.css';
import './styles/auth.css';
/* Gestaltungsschicht 4.0 (Solar) — muss nach den alten Schichten stehen, damit sie gewinnt. */
import './styles/solar.css';
/* Gestaltungsschicht 5.0 (VRTX „Cockpit elegant”, Design-Set v9) — letzte
   Token-Schicht: gewinnt die Kaskade und setzt die abgenommenen Maskenwerte
   für Hell (1:1 aus Maske 01) und Dunkel (hergeleitet). */
import './styles/vrtx-tokens.css';
import { applyTheme, getStoredTheme } from './lib/themePreference.ts';
import { AiCapabilitiesProvider } from './lib/AiCapabilitiesContext.tsx';
import { isDemoMode, markDemoMode } from './lib/demoMode.ts';
import { merkeApkVersion } from './lib/apkVersion.ts';

applyTheme(getStoredTheme());
/* Die APK haengt ihre Fassung als ?apk= an — vor dem ersten Rendern sichern,
   weil der Router die Adresse danach aufraeumt. */
merkeApkVersion();

/**
 * Service Worker registrieren: macht die App installierbar (echtes Vollbild, kein
 * Browser-Rahmen) und laedt gebaute Assets aus dem Cache. API-Aufrufe bleiben
 * ungecacht, damit Trainings- und Garmin-Daten frisch sind.
 */
if ('serviceWorker' in navigator && !location.hostname.startsWith('localhost')) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {
      /* Installation bleibt optional — die App laeuft auch ohne */
    });
  });
}

/**
 * Statusleiste der installierten App an die Kopfzeile anpassen.
 *
 * Ohne das faerbt der Browser die Leiste mit `theme_color` aus dem Manifest
 * (Gruen) — sichtbar als fremder Balken ueber der App.
 */
function syncStatusBarColor(): void {
  const dunkel = document.documentElement.classList.contains('dark');
  const farbe = dunkel ? '#0D1210' : '#F3F4F6';
  let meta = document.querySelector('meta[name="theme-color"]');
  if (!meta) {
    meta = document.createElement('meta');
    meta.setAttribute('name', 'theme-color');
    document.head.appendChild(meta);
  }
  meta.setAttribute('content', farbe);
}
syncStatusBarColor();

/**
 * Auf einer Demo-Domain meldet sich die App mit dem Beispielkonto an,
 * bevor gerendert wird — so öffnet der Demo-Link direkt die Anwendung.
 */
async function bootstrapDemo(): Promise<void> {
  if (!isDemoMode()) return;
  markDemoMode();
  if (localStorage.getItem('vrtx_jwt') || localStorage.getItem('vrtx_session')) return;
  try {
    const res = await fetch('/api/auth/demo', { method: 'POST', credentials: 'same-origin' });
    if (!res.ok) return;
    localStorage.setItem('vrtx_session', '1');
  } catch {
    /* Demo bleibt dann auf der Anmeldeseite */
  }
}

/**
 * Update-Hinweis.
 *
 * Das Bundle kennt seine eigene Version (__APP_VERSION__, beim Build gesetzt).
 * Der Server liefert in /api/version, welche Fassung laeuft. Weichen beide ab,
 * erscheint ein Streifen "Neue Version verfuegbar". Ein Tippen loescht den
 * Service-Worker-Cache und laedt neu — sonst zeigt die installierte App weiter
 * das alte Bundle, weil der Worker die Shell aus dem Cache beantwortet.
 */
const BUILD_VERSION = typeof __APP_VERSION__ === 'undefined' ? '' : __APP_VERSION__;

function startUpdateWatcher(): void {
  if (!BUILD_VERSION || BUILD_VERSION === '0.0.0') return;
  let hinweis: HTMLDivElement | null = null;

  const anzeigen = (): void => {
    if (hinweis) return;
    hinweis = document.createElement('div');
    hinweis.setAttribute('role', 'status');
    hinweis.textContent = 'Neue Version verfuegbar — hier tippen zum Neuladen';
    hinweis.style.cssText = [
      'position:fixed',
      'left:50%',
      'transform:translateX(-50%)',
      'bottom:calc(env(safe-area-inset-bottom, 0px) + 92px)',
      'z-index:9999',
      'padding:10px 16px',
      'border-radius:999px',
      'font:600 13px/1.3 Inter, system-ui, sans-serif',
      'color:#1d0800',
      'background:linear-gradient(135deg,#ff6a3d,#ffb03a)',
      'box-shadow:0 10px 30px -12px rgba(60,50,40,.45)',
      'cursor:pointer',
    ].join(';');
    hinweis.addEventListener('click', () => {
      void (async () => {
        try {
          if ('caches' in window) {
            const namen = await caches.keys();
            await Promise.all(namen.map((n) => caches.delete(n)));
          }
          const reg = await navigator.serviceWorker?.getRegistration();
          await reg?.unregister();
        } catch {
          /* ohne Cache-Zugriff bleibt der harte Reload */
        }
        location.reload();
      })();
    });
    document.body.appendChild(hinweis);
  };

  const pruefen = async (): Promise<void> => {
    try {
      const res = await fetch('/api/version', { cache: 'no-store' });
      if (!res.ok) return;
      const daten = (await res.json()) as { version?: string };
      if (daten.version && daten.version !== BUILD_VERSION) anzeigen();
    } catch {
      /* offline oder Server weg — beim naechsten Fokus erneut */
    }
  };

  void pruefen();
  window.addEventListener('focus', () => void pruefen());
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void pruefen();
  });
}

const root = createRoot(document.getElementById('root')!);

void bootstrapDemo().finally(() => {
  root.render(
    <StrictMode>
      <AiCapabilitiesProvider>
        <AppRoot />
      </AiCapabilitiesProvider>
    </StrictMode>
  );
  startUpdateWatcher();
});

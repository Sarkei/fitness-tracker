/**
 * Update-Hinweis — dezente Pille statt Overlay (P1-Befund des UX-Audits).
 *
 * Der Wächter hier prüft die laufende Serverfassung gegen die Bundle-Fassung
 * (__APP_VERSION__, beim Build gesetzt). Weichen beide ab, benachrichtigt er
 * seine Abonnenten — die Seite zeigt den Hinweis im Seitenfluss (aktuell die
 * Heute-Pille), nichts liegt mehr über Inhalten. Ein Tippen lädt hart neu:
 * Service-Worker-Cache leeren, Worker abmelden, Seite neu laden.
 */

const BUILD_VERSION = typeof __APP_VERSION__ === 'undefined' ? '' : __APP_VERSION__;

type Abonnent = (version: string | null) => void;

const abonnenten = new Set<Abonnent>();

export function abonniereUpdate(rueckruf: Abonnent): () => void {
  abonnenten.add(rueckruf);
  return () => {
    abonnenten.delete(rueckruf);
  };
}

function melde(version: string | null): void {
  for (const rueckruf of abonnenten) rueckruf(version);
}

async function pruefen(): Promise<void> {
  try {
    const res = await fetch('/api/version', { cache: 'no-store' });
    if (!res.ok) return;
    const daten = (await res.json()) as { version?: string };
    melde(daten.version && daten.version !== BUILD_VERSION ? daten.version : null);
  } catch {
    /* offline oder Server weg — beim nächsten Fokus erneut */
  }
}

/** Cache leeren und neu laden — sonst zeigt die installierte App weiter das alte Bundle. */
export async function hartesNeuladen(): Promise<void> {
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
}

export function starteUpdateWatcher(): void {
  if (!BUILD_VERSION || BUILD_VERSION === '0.0.0') return;

  void pruefen();
  window.addEventListener('focus', () => void pruefen());
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void pruefen();
  });
}

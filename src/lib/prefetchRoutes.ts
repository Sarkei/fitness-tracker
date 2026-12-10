/**
 * Lädt Route-Chunks im Hintergrund vor, damit Tab-Wechsel ohne Chunk-Wartezeit auskommt.
 *
 * Bis 4.2.0 standen hier die alten Seiten aus `simple/` — die sind seit 3.0
 * nicht mehr verdrahtet. Der Vorlauf lief also ins Leere und jeder Wechsel auf
 * Training, Essen oder Heute holte sein Paket erst beim Tippen. Deshalb jetzt
 * dieselben Module, die `App.tsx` tatsächlich lädt.
 */

type Laden = () => Promise<unknown>;

const ROUTE_IMPORTS: Record<string, Laden> = {
  '/': () => import('../v3/HeutePage'),
  '/training': () => import('../v3/TrainingPage'),
  '/foods': () => import('../v3/EssenPage'),
  '/progress': () => import('../v3/FortschrittPage'),
  '/verlauf': () => import('../v3/VerlaufPage'),
  '/plan': () => import('../simple/TrainingsplanPage'),
  '/health': () => import('../components/wellness/WellnessPage'),
  '/coach': () => import('../components/coach/CoachHubPage'),
  '/profile': () => import('../components/profile/ProfilePage'),
  '/stats': () => import('../components/stats/StatisticsPage'),
  '/social': () => import('../components/social/SocialPage'),
};

const geladen = new Set<string>();
let vorgeladen = false;

/** Ein einzelnes Ziel vorholen — beim Überfahren oder Fokussieren eines Nav-Ziels. */
export function prefetchRoute(pfad: string): void {
  if (typeof window === 'undefined') return;
  const laden = ROUTE_IMPORTS[pfad];
  if (!laden || geladen.has(pfad)) return;
  geladen.add(pfad);
  void laden().catch(() => {
    /* beim nächsten Versuch erneut */
    geladen.delete(pfad);
  });
}

export function prefetchMainRoutes(): void {
  if (vorgeladen || typeof window === 'undefined') return;
  vorgeladen = true;

  const run = () => {
    for (const pfad of Object.keys(ROUTE_IMPORTS)) prefetchRoute(pfad);
  };

  if (typeof window.requestIdleCallback === 'function') {
    window.requestIdleCallback(run, { timeout: 1200 });
  } else {
    setTimeout(run, 60);
  }
}

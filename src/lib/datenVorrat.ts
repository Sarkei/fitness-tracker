/**
 * Datenvorrat: lädt die Kern-Daten EINMAL beim App-Start und teilt sie allen Seiten.
 *
 * Warum:
 *   Tims Beobachtung — beim Wechsel auf „Essen" stand zuerst „2.000 kcal", kurz
 *   darauf „1.900 kcal". Ursache: FoodPage rechnete mit dem Fallback `2400`, bis
 *   der eigene `/api/integrations/garmin/heute`-Abruf zurückkam. Jede Seite lud
 *   `fetchMonth()`, `fetchActivePlan()`, Workouts und Garmin-Werte selbst neu —
 *   bei jedem ersten Tab-Wechsel sichtbar.
 *
 * Vorgehen:
 *   - `vorladenStarten()` läuft beim App-Start (siehe App.tsx) und holt alles
 *     parallel. Mehrfaches Aufrufen ist folgenlos.
 *   - Seiten fragen mit `vorratX()` und bekommen das laufende Promise — kein
 *     zweiter Request, keine Wartezeit, kein Zwischenwert.
 *   - Nach dem Schreiben (`onSaved`) oder einem Garmin-Sync wird gezielt
 *     verworfen und neu geladen (`vorratVerwerfen`).
 *
 * Die Funktionen mit `Sync` im Namen geben sofort zurück, was schon da ist
 * (`undefined` = noch nicht geladen). Damit kann eine Seite beim ersten Rendern
 * echte Werte zeigen statt eines Platzhalters.
 */

export const schluessel = {
  monat: 'ernaehrung:monat',
  plan: 'coach:plan',
  workouts: 'workouts',
  gerichte: 'mealplanner:gerichte',
  garminStats: 'garmin:stats',
  garminHeute: 'garmin:heute',
  wellness: 'intervals:wellness',
} as const;

export type Ladung<T> = {
  laeuft: Promise<T> | null;
  wert: T | null;
  fehler: unknown;
  /** Zeitpunkt der letzten erfolgreichen Ladung (ms). */
  stand: number;
};

const speicher = new Map<string, Ladung<unknown>>();
const horcher = new Map<string, Set<() => void>>();

function eintrag<T>(key: string): Ladung<T> {
  let e = speicher.get(key) as Ladung<T> | undefined;
  if (!e) {
    e = { laeuft: null, wert: null, fehler: null, stand: 0 };
    speicher.set(key, e as Ladung<unknown>);
  }
  return e;
}

function melde(key: string): void {
  const set = horcher.get(key);
  if (!set) return;
  for (const cb of set) {
    try {
      cb();
    } catch {
      /* ein fehlerhafter Abonnent darf die anderen nicht blockieren */
    }
  }
}

/**
 * Holt einen Wert über den Vorrat. Läuft bereits eine Ladung, wird sie geteilt.
 *
 * @param key Schlüssel aus `schluessel`
 * @param holer Funktion, die den Wert tatsächlich abruft
 * @param maxAlterMs Nach dieser Zeit wird neu geladen (Standard: 60 s)
 */
export function hole<T>(key: string, holer: () => Promise<T>, maxAlterMs = 60_000): Promise<T> {
  const e = eintrag<T>(key);
  const frisch = Date.now() - e.stand < maxAlterMs;
  if (e.wert !== null && frisch) return Promise.resolve(e.wert);
  if (e.laeuft) return e.laeuft;

  const lauf = holer()
    .then((wert) => {
      e.wert = wert;
      e.fehler = null;
      e.stand = Date.now();
      e.laeuft = null;
      melde(key);
      return wert;
    })
    .catch((err) => {
      e.fehler = err;
      e.laeuft = null;
      /* Alten Wert behalten — besser als ein leerer Bildschirm. */
      if (e.wert !== null) return e.wert;
      throw err;
    });

  e.laeuft = lauf;
  return lauf;
}

/** Sofort verfügbarer Wert, ohne zu laden (`undefined` = noch nichts da). */
export function vorratSync<T>(key: keyof typeof schluessel): T | undefined {
  const e = speicher.get(schluessel[key]) as Ladung<T> | undefined;
  return e?.wert ?? undefined;
}

/** Meldet sich bei jeder neuen Ladung dieses Schlüssels. */
export function vorratAbonnieren(key: keyof typeof schluessel, cb: () => void): () => void {
  const k = schluessel[key];
  let set = horcher.get(k);
  if (!set) {
    set = new Set();
    horcher.set(k, set);
  }
  set.add(cb);
  return () => {
    set?.delete(cb);
  };
}

/** Verwirft einen Eintrag, damit der nächste Zugriff frisch lädt. */
export function vorratVerwerfen(key: keyof typeof schluessel): void {
  const k = schluessel[key];
  const e = speicher.get(k);
  if (!e) return;
  e.wert = null;
  e.stand = 0;
  e.laeuft = null;
  melde(k);
}

/** Verwirft alle Einträge, deren Schlüssel mit `praefix` beginnt. */
export function vorratVerwerfenPraefix(praefix: string): void {
  for (const [k, e] of speicher.entries()) {
    if (!k.startsWith(praefix)) continue;
    e.wert = null;
    e.stand = 0;
    e.laeuft = null;
    melde(k);
  }
}

/** Verwirft alles — nach einem Garmin-Sync oder einer Änderung an mehreren Stellen. */
export function vorratAllesVerwerfen(): void {
  for (const k of Object.values(schluessel)) {
    const e = speicher.get(k);
    if (!e) continue;
    e.wert = null;
    e.stand = 0;
    e.laeuft = null;
    melde(k);
  }
}

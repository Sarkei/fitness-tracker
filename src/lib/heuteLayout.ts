/**
 * Reihenfolge und Sichtbarkeit der Zeilen auf „Heute".
 *
 * Tims Wunsch: die Startseite selbst anordnen — Zeilen ausblenden und
 * verschieben, nicht nur ansehen. Deshalb liegt die Anordnung am Profil
 * (`profile_extras.dashboardLayout`), nicht im Gerät: Handy und Rechner zeigen
 * dieselbe Reihenfolge.
 *
 * Alles hier ist rein und ohne React — damit prüfbar (scripts/heute-layout-selftest.ts).
 * Gespeichert wird bewusst nur, was vom Standard abweicht. Fehlt eine Zeile im
 * gespeicherten Wert (neue Version bringt eine neue Zeile mit), landet sie an
 * ihrer Standardstelle — sonst würde eine neue Karte bei Bestandsnutzern
 * unsichtbar bleiben.
 */

export type HeuteZeileId =
  | 'fasten'
  | 'tagesform'
  | 'training'
  | 'essen'
  | 'wasser'
  | 'bodybattery'
  | 'schnellzugriff';

export type HeuteZeile = {
  id: HeuteZeileId;
  titel: string;
  hinweis: string;
  /** 2 = volle Breite (Bento-Zeile), 1 = halbe Kachel. */
  breite: 1 | 2;
};

/** Alle Zeilen in Standardreihenfolge — die Reihenfolge dieser Liste ist der Standard. */
export const HEUTE_ZEILEN: readonly HeuteZeile[] = [
  {
    id: 'fasten',
    titel: 'Intervallfasten',
    hinweis: 'Timer mit Phase und Restzeit. Erscheint, sobald Fasten im Profil an ist.',
    breite: 2,
  },
  {
    id: 'tagesform',
    titel: 'Tagesform',
    hinweis: 'Ring mit Score, darunter Schlaf, Puls und Schritte.',
    breite: 2,
  },
  {
    id: 'training',
    titel: 'Training',
    hinweis: 'Heutige Einheit, Serie und letzte Einheit.',
    breite: 2,
  },
  {
    id: 'essen',
    titel: 'Ernährung',
    hinweis: 'Kalorien, Makros und die letzten Mahlzeiten.',
    breite: 2,
  },
  {
    id: 'wasser',
    titel: 'Wasser',
    hinweis: 'Kleine Kachel mit Tagesstand und Ziel.',
    breite: 1,
  },
  {
    id: 'bodybattery',
    titel: 'Body Battery',
    hinweis: 'Kleine Kachel mit dem Höchstwert von der Uhr.',
    breite: 1,
  },
  {
    id: 'schnellzugriff',
    titel: 'Schnellzugriff',
    hinweis: 'Chips zu Verlauf, Coach und Statistik.',
    breite: 2,
  },
];

export const HEUTE_ZEILEN_IDS: HeuteZeileId[] = HEUTE_ZEILEN.map((z) => z.id);

export type HeuteLayout = {
  /** Sichtbare und ausgeblendete Zeilen in Anzeigereihenfolge. */
  reihenfolge: HeuteZeileId[];
  /** Zeilen, die nicht erscheinen sollen. */
  aus: HeuteZeileId[];
};

export const STANDARD_LAYOUT: HeuteLayout = {
  reihenfolge: [...HEUTE_ZEILEN_IDS],
  aus: [],
};

export function zeileInfo(id: HeuteZeileId): HeuteZeile {
  return HEUTE_ZEILEN.find((z) => z.id === id) ?? HEUTE_ZEILEN[0];
}

function istZeile(v: unknown): v is HeuteZeileId {
  return typeof v === 'string' && (HEUTE_ZEILEN_IDS as string[]).includes(v);
}

/**
 * Gespeicherten Wert in eine gültige Anordnung bringen: unbekannte und doppelte
 * Kennungen raus, fehlende in Standardreihenfolge hinten anhängen.
 */
export function normalisiereLayout(roh: unknown): HeuteLayout {
  const quelle = (roh ?? {}) as { reihenfolge?: unknown; aus?: unknown };
  const gespeichert = Array.isArray(quelle.reihenfolge) ? quelle.reihenfolge : [];
  const reihenfolge: HeuteZeileId[] = [];
  for (const eintrag of gespeichert) {
    if (istZeile(eintrag) && !reihenfolge.includes(eintrag)) reihenfolge.push(eintrag);
  }
  for (const id of HEUTE_ZEILEN_IDS) {
    if (!reihenfolge.includes(id)) reihenfolge.push(id);
  }
  const ausRoh = Array.isArray(quelle.aus) ? quelle.aus : [];
  const aus: HeuteZeileId[] = [];
  for (const eintrag of ausRoh) {
    if (istZeile(eintrag) && !aus.includes(eintrag)) aus.push(eintrag);
  }
  return { reihenfolge, aus };
}

/** Nur die Zeilen, die wirklich gezeichnet werden — in Reihenfolge. */
export function sichtbareZeilen(layout: HeuteLayout): HeuteZeileId[] {
  const { reihenfolge, aus } = normalisiereLayout(layout);
  return reihenfolge.filter((id) => !aus.includes(id));
}

export function istSichtbar(layout: HeuteLayout, id: HeuteZeileId): boolean {
  return !normalisiereLayout(layout).aus.includes(id);
}

/** Ein- oder ausblenden. */
export function schalteZeile(layout: HeuteLayout, id: HeuteZeileId): HeuteLayout {
  const sauber = normalisiereLayout(layout);
  const aus = sauber.aus.includes(id)
    ? sauber.aus.filter((x) => x !== id)
    : [...sauber.aus, id];
  return { ...sauber, aus };
}

/** Eine Position nach oben (-1) oder unten (+1). Am Rand passiert nichts. */
export function verschiebeZeile(layout: HeuteLayout, id: HeuteZeileId, richtung: -1 | 1): HeuteLayout {
  const sauber = normalisiereLayout(layout);
  const von = sauber.reihenfolge.indexOf(id);
  if (von < 0) return sauber;
  const nach = von + richtung;
  if (nach < 0 || nach >= sauber.reihenfolge.length) return sauber;
  const reihenfolge = [...sauber.reihenfolge];
  [reihenfolge[von], reihenfolge[nach]] = [reihenfolge[nach], reihenfolge[von]];
  return { ...sauber, reihenfolge };
}

/** Ziehen: `id` an die Stelle von `zielId` setzen (davor, wenn von oben gezogen). */
export function verschiebeAuf(layout: HeuteLayout, id: HeuteZeileId, zielId: HeuteZeileId): HeuteLayout {
  const sauber = normalisiereLayout(layout);
  if (id === zielId) return sauber;
  const von = sauber.reihenfolge.indexOf(id);
  const nach = sauber.reihenfolge.indexOf(zielId);
  if (von < 0 || nach < 0) return sauber;
  const reihenfolge = [...sauber.reihenfolge];
  reihenfolge.splice(von, 1);
  reihenfolge.splice(nach, 0, id);
  return { ...sauber, reihenfolge };
}

export function istStandard(layout: HeuteLayout): boolean {
  const sauber = normalisiereLayout(layout);
  return (
    sauber.aus.length === 0 &&
    sauber.reihenfolge.length === STANDARD_LAYOUT.reihenfolge.length &&
    sauber.reihenfolge.every((id, i) => id === STANDARD_LAYOUT.reihenfolge[i])
  );
}

/** Standard wiederherstellen. */
export function zuruecksetzen(): HeuteLayout {
  return { reihenfolge: [...STANDARD_LAYOUT.reihenfolge], aus: [] };
}

/**
 * Ketten-Nährwerte für deutsche Filialen, bevor irgendetwas geschätzt wird.
 *
 * Warum eine eigene Quelle:
 *   - Open Food Facts führt McDonald's-Produkte oft als Eintrag, aber OHNE
 *     Nährwerte (Big Rösti: Treffer vorhanden, `energy-kcal_100g` fehlt).
 *   - USDA kennt nur die US-Karte — „Big Rösti" und „Pflaume Zimt Tasche" gibt
 *     es dort nicht, dafür kam „McDONALD'S, BIG MAC" als Fehltreffer.
 *
 * Ergebnis ohne diese Tabelle: geschätzte 210 kcal/100 g statt offizieller 304
 * und 120 g Portion statt 280 g — zusammen 252 statt 850 kcal für einen Burger.
 *
 * Quelle der Werte: Produktseiten von mcdonalds.com/de, Stand 2026.
 */
import chainProducts from './chainProducts.de.json';

export type ChainProdukt = {
  name: string;
  portionGrams: number | null;
  kcal_100g: number;
  protein_100g: number;
  carbs_100g: number;
  fat_100g: number;
  fiber_100g: number | null;
  quelle: string;
};

type Tabelle = {
  kette: string;
  produkte: Record<string, ChainProdukt>;
};

const tabelle = chainProducts as unknown as Tabelle;

/** Normalisiert für den Vergleich: klein, ohne Akzente/Sonderzeichen. */
function norm(v: string): string {
  return String(v ?? '')
    .toLowerCase()
    .replace(/ß/g, 'ss')
    .replace(/[äàá]/g, 'a')
    .replace(/[öó]/g, 'o')
    .replace(/[üú]/g, 'u')
    .replace(/['’`´]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/**
 * Sucht ein Kettenprodukt zum Komponentennamen.
 *
 * Längster Treffer gewinnt: „Big Rösti Cranberry" darf nicht auf „Big Rösti"
 * fallen, und „Pflaume" allein soll nicht die Zimt-Tasche bedeuten.
 */
export function sucheKettenprodukt(name: string): ChainProdukt | null {
  const key = norm(name);
  if (!key) return null;

  let best: ChainProdukt | null = null;
  let bestLen = 0;
  for (const [schluessel, produkt] of Object.entries(tabelle.produkte)) {
    const k = norm(schluessel);
    if (!k) continue;
    if (key === k || key.includes(k)) {
      if (k.length > bestLen) {
        best = produkt;
        bestLen = k.length;
      }
    }
  }
  return best;
}

/** Ist ein Kettenprodukt bekannt? Für Vorabprüfungen ohne Datenbankabruf. */
export function hatKettenprodukt(name: string): boolean {
  return sucheKettenprodukt(name) !== null;
}

/**
 * Eindeutige Kettenmarken (Big Rösti, McChicken, Big Mac, Zimt Tasche, Cola Zero)
 * bezeichnen die Kette selbst und treffen immer zu. Generische Alltagsschlüssel
 * wie Semmel, Pommes oder Currywurst sind nur mit Kettenkontext gültig.
 */
const KETTENMARKEN_MUSTER = /big roesti|big rosti|zimt tasche|big mac|mc|cola|coca/;

export function istKettenmarke(name: string): boolean {
  return KETTENMARKEN_MUSTER.test(norm(name));
}

/** Wie viele Produkte stehen in der Tabelle? Für Logs und Diagnose. */
export function anzahlKettenprodukte(): number {
  return Object.keys(tabelle.produkte).length;
}

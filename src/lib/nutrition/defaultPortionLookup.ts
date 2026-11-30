import defaultPortions from './defaultPortions.de.json';

export type DefaultPortionEntry = { grams: number; unit: string };

const portionMap = defaultPortions as Record<string, DefaultPortionEntry>;

/**
 * Längster passender Schlüssel (key.includes(hint)), vermeidet z. B. „reis“ in „reibekäse“.
 *
 * Exakter Treffer gewinnt immer: „Semmel" darf nicht auf „bratwurst mit brötchen"
 * (180 g) fallen, nur weil dessen Schlüssel die Zeichenfolge enthält. Genau das
 * machte aus einem 60-g-Brötchen 180 g und 491 statt 164 kcal.
 */
export function lookupDefaultPortion(foodName: string): DefaultPortionEntry | null {
  const key = foodName.trim().toLowerCase();
  if (!key) return null;

  const exakt = portionMap[key];
  if (exakt) return exakt;

  let bestHint: string | null = null;
  let best: DefaultPortionEntry | null = null;
  for (const [hint, value] of Object.entries(portionMap)) {
    if (!hint || !key.includes(hint)) continue;
    if (!bestHint || hint.length > bestHint.length) {
      bestHint = hint;
      best = value;
    }
  }
  return best;
}

export function allDefaultPortionHints(): string[] {
  return Object.keys(portionMap);
}

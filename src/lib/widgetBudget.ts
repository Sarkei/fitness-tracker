/**
 * Kalorienbudget für die Widgets.
 *
 * Die Heute-Seite rechnet mit `garminGesamt ?? zielKcal`: Garmins
 * Tagesverbrauch, wenn einer vorliegt, sonst das Profilziel. Die Widgets haben
 * bisher immer das Profilziel genommen — deshalb stand dort eine ausgerechnete
 * Zahl, während die App Garmins Verbrauch zeigte. Diese Funktion ist die eine
 * Stelle, an der die Reihenfolge festgelegt ist.
 */

/** Profilziel, wenn weder Garmin noch Profil etwas Brauchbares liefern. */
export const ZIEL_KCAL_FALLBACK = 2400;

export type Budget = { budget: number; quelle: "garmin" | "ziel" };

/**
 * Garmins Verbrauch, sonst das Profilziel.
 *
 * `verbraucht <= 0` heißt: Garmin hat für heute noch nichts geschrieben (neuer
 * Tag, Uhr nicht abgeglichen). Dann gilt das Profilziel, damit das Widget keine
 * Nullen zeigt.
 */
export function kcalBudgetAus(verbraucht: number, zielKcal: number): Budget {
  const garmin = Number.isFinite(verbraucht) ? Math.round(verbraucht) : 0;
  if (garmin > 0) {
    return { budget: garmin, quelle: "garmin" };
  }
  const ziel = Number.isFinite(zielKcal) && zielKcal > 0 ? Math.round(zielKcal) : ZIEL_KCAL_FALLBACK;
  return { budget: ziel, quelle: "ziel" };
}

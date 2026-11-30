/**
 * Tempo-Angabe für eine Einheit — passend zur Sportart.
 *
 * Pace (min/km) ist beim Laufen und Gehen die gewohnte Größe, beim Radfahren
 * und Schwimmen nicht: dort liest man km/h bzw. min/100 m. Vorher stand auf
 * der Startseite auch bei einer virtuellen Radtour „Ø Pace 1:51 min/km" —
 * rechnerisch richtig, aber eine Zahl, mit der niemand etwas anfängt.
 */

/** Sportarten, bei denen Geschwindigkeit statt Pace gehört. */
const FAHRRAD = /bike|cycl|ride|fahrrad|rad\b|e-?bike|mountain_?bike|gravel|indoor_?cycl/i;
/** Schwimmen: min/100 m ist die übliche Einheit. */
const SCHWIMMEN = /swim|schwimm/i;

/**
 * @param typ   Garmin-Typ (`virtual_ride`, `running`, `lap_swimming` …)
 * @param km    Distanz in Kilometern
 * @param min   Dauer in Minuten
 * @returns     `null`, wenn keine Aussage möglich ist
 */
export function tempoAngabe(
  typ: string | null | undefined,
  km: number | null,
  min: number | null,
): { label: string; wert: string } | null {
  if (km == null || min == null || km <= 0 || min <= 0) return null;
  const art = String(typ ?? '');

  if (SCHWIMMEN.test(art)) {
    /* 100 m in Minuten → „2:05 /100 m" */
    const pro100m = (min * 60) / ((km * 1000) / 100);
    return {
      label: 'Ø Tempo',
      wert: `${Math.floor(pro100m / 60)}:${String(Math.round(pro100m % 60)).padStart(2, '0')} /100 m`,
    };
  }

  if (FAHRRAD.test(art)) {
    const kmh = km / (min / 60);
    return { label: 'Ø Tempo', wert: `${kmh.toFixed(1)} km/h` };
  }

  /* Laufen, Gehen, Wandern: Pace. */
  const pace = min / km;
  return {
    label: 'Ø Pace',
    wert: `${Math.floor(pace)}:${String(Math.round((pace % 1) * 60)).padStart(2, '0')} min/km`,
  };
}

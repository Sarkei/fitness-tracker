/**
 * Bewertung von Gesundheitswerten für die Verlaufsdiagramme.
 *
 * Ziel (Tims Vorgabe): Auf einen Blick sehen, wie gut ein Wert ist — über Farbe
 * und ein Soll-Band, wie in der Garmin-App. Wer die Zahlen nicht deuten kann,
 * sieht trotzdem sofort: im Rahmen oder nicht.
 *
 * Grundsätze:
 *  - **Kein Erfinden.** Wo es fachlich keine belegte Grenze gibt, wird nichts
 *    eingefärbt. Lieber neutral als falsch bewertet.
 *  - **Richtung beachten.** Hoher Ruhepuls ist ungünstig, hohe HRV günstig,
 *    Schlafdauer hat einen Zielbereich (zu viel ist auch nicht besser).
 *  - Schwellen sind bewusst großzügig: Die Farbe soll auffallen, nicht jede
 *    normale Schwankung rot machen.
 */
import type { Bewertung } from '@/src/components/wellness/VerlaufsDiagramm';

export type KennzahlArt =
  | 'hrv'
  | 'ruhepuls'
  | 'schlafStunden'
  | 'schlafScore'
  | 'bodyBattery'
  | 'stress'
  | 'spo2'
  | 'atemfrequenz'
  | 'schritte'
  | 'vo2max'
  | 'gewicht'
  | 'etagen'
  | 'form'
  | 'fitness'
  | 'ermuedung';

/**
 * Berechnetes Soll-Band aus dem eigenen Verlauf.
 *
 * Tims Vorgabe: „nicht nur beim HRV, sondern bei allen Daten." Garmin blende
 * einen Bereich ein, in dem der Wert normalerweise liegt — genau das macht
 * diese Funktion, aber nachvollziehbar: Mittelwert ± Streuung der letzten
 * 28 Tage.
 *
 * **Warum nicht die Standardabweichung?** Sie wird von einzelnen Ausreißern
 * (ein Wanderurlaub, ein Krankheitstag) stark verzerrt. Bei einer Handvoll
 * Werten pro Halbmonat ist das der Normalfall. Deshalb Perzentile: die mittleren
 * 60 % der Tage bilden das Band. Das ist robuster und verständlicher — „in
 * diesem Bereich lagen 60 % deiner Tage".
 *
 * Es wird nur ein Band geliefert, wenn genug Vergleichstage da sind. Bei drei
 * Messwerten wäre jedes „Band" Zufall.
 */
export function berechneBand(
  werte: Array<number | null | undefined>,
  mindestTage = 10,
): { von: number; bis: number; tage: number } | null {
  const echte = werte
    .filter((v): v is number => typeof v === 'number' && Number.isFinite(v))
    .sort((a, b) => a - b);
  if (echte.length < mindestTage) return null;

  const unten = echte[Math.floor(echte.length * 0.2)];
  const oben = echte[Math.floor(echte.length * 0.8)];
  /* Ein Band, das auf einen Punkt zusammenfällt, sagt nichts. */
  if (!(oben > unten)) return null;

  return {
    von: Math.round(unten * 10) / 10,
    bis: Math.round(oben * 10) / 10,
    tage: echte.length,
  };
}

type Regel = {
  /** Soll-Band (hellgrauer Streifen). Belegt, wo möglich. */
  band?: { von: number; bis: number };
  /**
   * Gleitendes Band mit diesem Fenster (Tage links und rechts).
   *
   * Beim HRV wie in Garmin Connect: Der graue Bereich folgt dem Verlauf, statt
   * über den ganzen Zeitraum starr zu bleiben. Bei steigender HRV wandert er
   * mit — man sieht, ob man sich im eigenen Rahmen bewegt.
   */
  gleitend?: number;
  /**
   * Bewertung eines Werts.
   * `band` ist das oben genannte Band, damit die Funktion es nicht doppelt kennt.
   */
  bewerten: (wert: number, durchschnitt: number | null) => Bewertung;
};

/**
 * Regeln je Kennzahl.
 *
 * Die Soll-Bänder folgen den in der App bereits verwendeten Größen:
 *  - HRV: Garmins eigene Basis („27–37 ms") kommt aus `/api/integrations/garmin/stats`;
 *    wenn sie fehlt, dient der 7-Tage-Schnitt als Mitte.
 *  - Ruhepuls: kein festes Band — bewertet wird gegen den eigenen Schnitt.
 *    Eine generelle Grenze („unter 60 ist gut") wäre bei 62er-Schnitt falsch.
 *  - Schlaf: 7–9 h ist der übliche empfohlene Bereich.
 *  - SpO₂: unter 95 % ist auffällig.
 */
export function regelnFuer(art: KennzahlArt, durchschnitt: number | null): Regel {
  switch (art) {
    case 'hrv':
      return {
        /* ±7 Tage: das entspricht Garmins gleitender HRV-Basis. */
        gleitend: 7,
        band:
          durchschnitt != null
            ? { von: Math.round(durchschnitt * 0.9), bis: Math.round(durchschnitt * 1.1) }
            : undefined,
        bewerten: (wert, schnitt) => {
          if (schnitt == null || schnitt <= 0) return 'mittel';
          if (wert >= schnitt * 0.95) return 'gut';
          if (wert >= schnitt * 0.85) return 'mittel';
          return 'schlecht';
        },
      };

    case 'ruhepuls':
      return {
        /* Träge Größe: mehr Tage, damit das Band nicht jedem Messfehler folgt. */
        gleitend: 10,
        bewerten: (wert, schnitt) => {
          /*
           * Ohne eigenen Schnitt keine Bewertung: Ein Anfänger mit 70 bpm ist
           * nicht „schlecht", ein trainierter mit 55 aber auch nicht automatisch
           * gesund. Erst der Vergleich mit sich selbst sagt etwas aus.
           */
          if (schnitt == null || schnitt <= 0) return 'mittel';
          if (wert <= schnitt * 1.02) return 'gut';
          if (wert <= schnitt * 1.08) return 'mittel';
          return 'schlecht';
        },
      };

    case 'schlafStunden':
      return {
        /* Die Nacht schwankt; ±7 Tage glättet Wochenenden und Nachtschichten. */
        gleitend: 7,
        band: { von: 7, bis: 9 },
        bewerten: (wert) => {
          if (wert >= 7 && wert <= 9) return 'gut';
          if (wert >= 6 && wert <= 10) return 'mittel';
          return 'schlecht';
        },
      };

    case 'schlafScore':
      return {
        gleitend: 7,
        band: { von: 70, bis: 100 },
        bewerten: (wert) => (wert >= 80 ? 'gut' : wert >= 60 ? 'mittel' : 'schlecht'),
      };

    case 'bodyBattery':
      return {
        gleitend: 7,
        band: { von: 50, bis: 100 },
        bewerten: (wert) => (wert >= 60 ? 'gut' : wert >= 30 ? 'mittel' : 'schlecht'),
      };

    case 'stress':
      return {
        /* Sehr tagesabhängig — kürzeres Fenster, damit das Band mitgeht. */
        gleitend: 5,
        band: { von: 0, bis: 25 },
        bewerten: (wert) => (wert <= 25 ? 'gut' : wert <= 50 ? 'mittel' : 'schlecht'),
      };

    case 'spo2':
      return {
        gleitend: 7,
        band: { von: 95, bis: 100 },
        bewerten: (wert) => (wert >= 95 ? 'gut' : wert >= 92 ? 'mittel' : 'schlecht'),
      };

    case 'atemfrequenz':
      /* 12–20 Atemzüge/min gelten im Schlaf als normal. */
      return {
        gleitend: 7,
        band: { von: 12, bis: 20 },
        bewerten: (wert) =>
          wert >= 12 && wert <= 20 ? 'gut' : wert >= 10 && wert <= 22 ? 'mittel' : 'schlecht',
      };

    case 'schritte':
      /*
       * Kein fachliches Soll-Band: 10.000 ist eine Marketingzahl, keine
       * medizinische Grenze. Der graue Bereich kommt aus dem gleitenden
       * eigenen Verlauf — Alltag schwankt stark, deshalb nur ±5 Tage.
       */
      return {
        gleitend: 5,
        bewerten: (wert, schnitt) => {
          if (schnitt == null || schnitt <= 0) return 'mittel';
          if (wert >= schnitt * 1.1) return 'gut';
          if (wert >= schnitt * 0.7) return 'mittel';
          return 'schlecht';
        },
      };

    case 'vo2max':
      return {
        /* Ändert sich über Wochen kaum — größeres Fenster für ein ruhiges Band. */
        gleitend: 14,
        bewerten: (wert, schnitt) => {
          if (schnitt == null || schnitt <= 0) return 'mittel';
          return wert >= schnitt ? 'gut' : wert >= schnitt * 0.95 ? 'mittel' : 'schlecht';
        },
      };

    /*
     * Trainingsbelastung (TSB/CTL/ATL): kein fachliches Band — die sinnvollen
     * Bereiche hängen von Umfang und Ziel ab. Bewertet wird gegen den eigenen
     * Verlauf, das Band kommt aus `berechneBand`.
     */
    case 'form':
      return {
        gleitend: 7,
        bewerten: (wert) => {
          /* TSB: über +5 frisch, -10 bis +5 normal, unter -30 überlastet. */
          if (wert > 5) return 'gut';
          if (wert >= -20) return 'mittel';
          return 'schlecht';
        },
      };

    case 'fitness':
    case 'ermuedung':
      return {
        gleitend: 7,
        bewerten: (wert, schnitt) => {
          /*
           * Beide sind reine Belastungsgrößen ohne „gut/schlecht": Hohe Fitness
           * ist kein Ziel an sich, hohe Ermüdung nicht automatisch schlecht.
           * Deshalb nur gegen den eigenen Schnitt — ohne Vergleich neutral.
           */
          if (schnitt == null || schnitt <= 0) return 'mittel';
          const abweichung = (wert - schnitt) / schnitt;
          if (Math.abs(abweichung) <= 0.1) return 'gut';
          return Math.abs(abweichung) <= 0.25 ? 'mittel' : 'schlecht';
        },
      };

    default:
      return { bewerten: () => 'mittel' };
  }
}

/**
 * Durchschnitt der vorhandenen Werte — für die Bewertung „gegen sich selbst".
 * Lücken (null) zählen nicht mit.
 */
export function mittelwert(werte: Array<number | null | undefined>): number | null {
  const echte = werte.filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
  if (!echte.length) return null;
  return echte.reduce((a, b) => a + b, 0) / echte.length;
}

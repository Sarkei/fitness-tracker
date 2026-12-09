/**
 * Tagesform-Score — gerechnet, nicht dekoriert.
 *
 * Vier Teile, jeder 0–100, fehlende Teile werden anteilig umverteilt:
 *   Schlaf      35 %  Dauer gegen das persönliche Mittel der letzten 14 Tage
 *   Ruhepuls    20 %  gegen das 14-Tage-Mittel (niedriger ist besser)
 *   Ermüdung    25 %  Wochenermüdung aus RPE und Volumen, umgekehrt
 *   Belastung   20 %  heutiges Volumen gegen das Wochenmittel
 *
 * Sind weniger als zwei Teile vorhanden, gibt es keinen Score — dann steht
 * „noch keine Werte" statt einer erfundenen Zahl.
 */

export type TagesformTeil = {
  id: 'schlaf' | 'puls' | 'ermuedung' | 'belastung';
  label: string;
  /** Teilwert 0–100. */
  wert: number;
  /** Rohwert in Klartext, z. B. „7,5 h". */
  roh: string;
  /** Gewicht in Prozent. */
  gewicht: number;
};

export type Tagesform = {
  score: number;
  urteil: string;
  teile: TagesformTeil[];
};

const klemme = (v: number) => Math.max(0, Math.min(100, v));

export function berechneTagesform({
  schlafStunden,
  schlafSchnitt,
  ruhepuls,
  ruhepulsSchnitt,
  ermuedung,
  belastungHeute,
  belastungSchnitt,
}: {
  schlafStunden?: number | null;
  schlafSchnitt?: number | null;
  ruhepuls?: number | null;
  ruhepulsSchnitt?: number | null;
  /** 0–100 aus computeWeeklyFatigue. */
  ermuedung?: number | null;
  belastungHeute?: number | null;
  belastungSchnitt?: number | null;
}): Tagesform | null {
  const teile: TagesformTeil[] = [];

  if (schlafStunden != null && schlafStunden > 0) {
    const basis = schlafSchnitt && schlafSchnitt > 0 ? schlafSchnitt : 8;
    const verhaeltnis = schlafStunden / basis;
    /* 100 % des Mittels ergibt 78 Punkte — mehr Schlaf hilft, aber gedeckelt. */
    const wert = klemme(78 * Math.min(1.18, verhaeltnis));
    teile.push({
      id: 'schlaf',
      label: 'Schlaf',
      wert,
      roh: `${schlafStunden.toLocaleString('de-DE', { maximumFractionDigits: 1 })} h`,
      gewicht: 35,
    });
  }

  if (ruhepuls != null && ruhepuls > 0) {
    const basis = ruhepulsSchnitt && ruhepulsSchnitt > 0 ? ruhepulsSchnitt : ruhepuls;
    const wert = klemme(78 + (basis - ruhepuls) * 6);
    teile.push({
      id: 'puls',
      label: 'Ruhepuls',
      wert,
      roh: `${Math.round(ruhepuls)} bpm`,
      gewicht: 20,
    });
  }

  if (ermuedung != null) {
    teile.push({
      id: 'ermuedung',
      label: 'Ermüdung',
      wert: klemme(100 - ermuedung),
      roh: `${Math.round(ermuedung)}/100`,
      gewicht: 25,
    });
  }

  if (belastungHeute != null && belastungHeute > 0) {
    const basis = belastungSchnitt && belastungSchnitt > 0 ? belastungSchnitt : belastungHeute;
    const verhaeltnis = belastungHeute / basis;
    /* Ein normaler Tag kostet kaum Punkte, ein doppelter Tag deutlich. */
    const wert = klemme(100 - Math.max(0, verhaeltnis - 0.8) * 55);
    teile.push({
      id: 'belastung',
      label: 'Belastung',
      wert,
      roh: `${Math.round(belastungHeute).toLocaleString('de-DE')} kg`,
      gewicht: 20,
    });
  }

  if (teile.length < 2) return null;

  const summeGewicht = teile.reduce((a, t) => a + t.gewicht, 0);
  const score = Math.round(teile.reduce((a, t) => a + (t.wert * t.gewicht) / summeGewicht, 0));

  return { score, urteil: urteilZu(score), teile };
}

export function urteilZu(score: number): string {
  if (score >= 82) return 'Bereit für Schwer';
  if (score >= 68) return 'Guter Tag für Belastung';
  if (score >= 52) return 'Normale Einheit passt';
  if (score >= 36) return 'Ruhiger Tag';
  return 'Erholung hat Vorrang';
}

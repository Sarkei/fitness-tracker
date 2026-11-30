/**
 * Kennzahl-Detailansicht: öffnet sich per Klick auf eine Kachel.
 *
 * Zeigt Verlauf, Kennzahlen (Schnitt, Min, Max, Trend) und die Tagesliste.
 * Bewusst generisch: dieselbe Ansicht dient für Schlaf, Schritte, HRV, Puls,
 * Etagen, Form und alles, was später dazukommt.
 */

import { useMemo } from 'react';
import { createPortal } from 'react-dom';
import { X, TrendingUp, TrendingDown, Minus } from 'lucide-react';
import { Sparkline } from '@/src/simple/ui';
import VerlaufsDiagramm from './VerlaufsDiagramm';
import { regelnFuer, berechneBand, type KennzahlArt } from '@/src/lib/wellnessBewertung';
import { useMobileOverlaySheet } from '@/src/lib/mobileViewport';

export type KennzahlPunkt = { datum: string; wert: number | null };

export type KennzahlDef = {
  key: string;
  titel: string;
  einheit?: string;
  /** Wie der Wert angezeigt wird (z. B. 7.2 statt 7.2000001). */
  format?: (v: number) => string;
  /** Höher ist besser? Für die Trendfarbe. */
  hoeherBesser?: boolean;
  hinweis?: string;
  /**
   * Art der Kennzahl — steuert Soll-Band und Punktfarbe im Diagramm
   * (siehe `src/lib/wellnessBewertung.ts`).
   */
  art?: KennzahlArt;
  /** Festes Soll-Band, wenn Garmin eines liefert (z. B. HRV-Basis). */
  sollBand?: { von: number; bis: number } | null;
};

function datumKurz(ymd: string): string {
  const [, m, d] = ymd.split('-');
  return `${d}.${m}.`;
}

function datumLang(ymd: string): string {
  const d = new Date(`${ymd}T12:00:00`);
  if (Number.isNaN(d.getTime())) return ymd;
  return d.toLocaleDateString('de-DE', { weekday: 'short', day: '2-digit', month: 'short' });
}

export function KennzahlSheet({
  def,
  punkte,
  onClose,
  onTag,
}: {
  def: KennzahlDef;
  punkte: KennzahlPunkt[];
  onClose: () => void;
  /** Wenn gesetzt, ist jeder Tag anklickbar und oeffnet die Tagesansicht. */
  onTag?: (datum: string) => void;
}): React.ReactElement {
  /* Hintergrund sperren, solange das Sheet offen ist. */
  useMobileOverlaySheet(true);
  const { werte, mitWert } = useMemo(() => {
    const w = punkte.map((p) => p.wert).filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
    return { werte: w, mitWert: punkte.filter((p) => typeof p.wert === 'number') };
  }, [punkte]);

  const fmt = def.format ?? ((v: number) => String(Math.round(v)));

  const statistik = useMemo(() => {
    if (werte.length === 0) return null;
    const summe = werte.reduce((a, b) => a + b, 0);
    const schnitt = summe / werte.length;
    const min = Math.min(...werte);
    const max = Math.max(...werte);

    // Trend: letzte 7 gegen die 7 davor
    let trend: number | null = null;
    if (mitWert.length >= 8) {
      const hinten = mitWert.slice(-7).map((p) => p.wert as number);
      const davor = mitWert.slice(-14, -7).map((p) => p.wert as number);
      if (davor.length > 0) {
        const a = davor.reduce((x, y) => x + y, 0) / davor.length;
        const b = hinten.reduce((x, y) => x + y, 0) / hinten.length;
        trend = b - a;
      }
    }
    return { schnitt, min, max, trend, anzahl: werte.length };
  }, [werte, mitWert]);

  const trendPfeil = (() => {
    if (!statistik || statistik.trend == null) return null;
    const t = statistik.trend;
    if (Math.abs(t) < 0.01) return { icon: Minus, farbe: 'var(--text-muted)', text: 'unverändert' };
    const besser = def.hoeherBesser === false ? t < 0 : t > 0;
    return {
      icon: t > 0 ? TrendingUp : TrendingDown,
      farbe: besser ? 'var(--simple-accent)' : '#dc5a4a',
      text: `${t > 0 ? '+' : ''}${fmt(t)} ${def.einheit ?? ''} zur Vorwoche`,
    };
  })();

  /*
   * Nur Tage mit echtem Messwert in die Kurve.
   *
   * Vorher stand hier `p.wert ?? 0`: jeder Tag ohne Messung wurde als 0
   * eingetragen. Ueber 90 Tage mit fuenf Wiegungen ergab das eine Kurve, die
   * fast nur aus Nullen bestand (y-Achse bis 0, Linie stuerzt ab) — der Verlauf
   * war unlesbar. Jetzt zaehlt nur, was tatsaechlich gemessen wurde.
   */
  const mitWertPunkte = punkte.filter((p) => typeof p.wert === 'number' && Number.isFinite(p.wert));
  const reihe = mitWertPunkte.map((p) => p.wert as number);

  /*
   * Soll-Band bestimmen.
   *
   * Reihenfolge:
   *  1. Ein von Garmin geliefertes Band (`def.sollBand`) hat Vorrang — das ist
   *     die echte Basis der Uhr.
   *  2. Ein fachlich belegtes Band (Schlaf 7–9 h, SpO2 ≥95 % …) aus den Regeln.
   *  3. Sonst aus dem eigenen Verlauf berechnet (mittlere 60 % der letzten
   *     28 Tage) — Tims Vorgabe „bei allen Daten", nicht nur beim HRV.
   *
   * `bandHerkunft` landet als Hinweis im Diagramm, damit klar bleibt, dass ein
   * berechnetes Band keine Vorgabe von Garmin ist.
   */
  const fachBand = def.sollBand ?? (def.art ? regelnFuer(def.art, null).band ?? null : null);
  const eigenes = fachBand ? null : berechneBand(punkte.map((p) => p.wert), 10);
  const sollBand = fachBand ?? (eigenes ? { von: eigenes.von, bis: eigenes.bis } : null);
  const bandHerkunft = fachBand ? null : eigenes ? `üblich ${eigenes.von}–${eigenes.bis} (${eigenes.tage} Tage)` : null;

  const inhalt = (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-0 sm:items-center sm:p-6"
      role="dialog"
      aria-modal="true"
      onClick={onClose}
    >
      <div
        className="max-h-[var(--vv-height,92dvh)] w-full max-w-2xl overflow-hidden rounded-t-[1.75rem] bg-[var(--card-bg)] shadow-2xl sm:rounded-[1.75rem]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 border-b border-[var(--border-muted)] p-4">
          <div>
            <h2 className="text-lg font-semibold text-[var(--foreground)]">{def.titel}</h2>
            {def.hinweis && (
              <p className="mt-0.5 text-[11.5px] leading-relaxed text-[var(--text-muted)]">{def.hinweis}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-[var(--text-muted)] transition hover:text-[var(--foreground)]"
            aria-label="Schließen"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="max-h-[calc(92dvh-4rem)] overflow-y-auto p-4">
          {!statistik ? (
            <p className="py-8 text-center text-sm text-[var(--text-muted)]">
              Für diesen Zeitraum liegen keine Werte vor.
            </p>
          ) : (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {[
                  { label: 'Schnitt', wert: fmt(statistik.schnitt) },
                  { label: 'Niedrigster', wert: fmt(statistik.min) },
                  { label: 'Höchster', wert: fmt(statistik.max) },
                  { label: 'Tage mit Wert', wert: String(statistik.anzahl) },
                ].map((s) => (
                  <div key={s.label} className="rounded-xl bg-[var(--surface-gray)] px-3 py-2">
                    <p className="text-[9.5px] font-semibold uppercase tracking-[0.1em] text-[var(--text-muted)]">
                      {s.label}
                    </p>
                    <p className="text-[15px] font-semibold tabular-nums text-[var(--foreground)]">
                      {s.wert}
                      {def.einheit ? (
                        <span className="ml-1 text-[10px] font-normal text-[var(--text-muted)]">{def.einheit}</span>
                      ) : null}
                    </p>
                  </div>
                ))}
              </div>

              {trendPfeil && (
                <p className="flex items-center gap-1.5 text-[12px] font-semibold" style={{ color: trendPfeil.farbe }}>
                  <trendPfeil.icon className="h-3.5 w-3.5" />
                  {trendPfeil.text}
                </p>
              )}

              <div className="rounded-xl border border-[var(--border-muted)] p-3">
                <p className="mb-2 text-[10px] font-semibold uppercase tracking-[0.14em] text-[var(--text-muted)]">
                  Verlauf
                </p>
                {reihe.length >= 2 ? (
                  <VerlaufsDiagramm
                    punkte={punkte.map((p) => ({ datum: p.datum, wert: p.wert }))}
                    sollBand={sollBand}
                    bewerten={
                      def.art
                        ? (wert) => regelnFuer(def.art!, statistik.schnitt).bewerten(wert, statistik.schnitt)
                        : undefined
                    }
                    formatieren={fmt}
                    hoehe={130}
                    einheit={def.einheit}
                    titel={def.titel}
                    /*
                     * Beim Gewicht die Punkte durchverbinden: Zwischen zwei
                     * Wiegungen hat sich etwas getan, es wurde nur nicht
                     * gemessen. Bei allen anderen Kennzahlen heißt „kein Wert"
                     * dagegen „keine Messung" — dort bleibt die Linie offen.
                     */
                    verbinden={def.key === 'gewicht'}
                    gleitendesBand={
                      def.art && regelnFuer(def.art, null).gleitend
                        ? { fenster: regelnFuer(def.art, null).gleitend! }
                        : null
                    }
                  />
                ) : (
                  <p className="py-6 text-center text-[11.5px] leading-relaxed text-[var(--text-muted)]">
                    {reihe.length === 1
                      ? `Nur ein Messwert im Zeitraum (${fmt(reihe[0])}${def.einheit ? ` ${def.einheit}` : ''}) — für einen Verlauf wähle oben einen längeren Zeitraum.`
                      : 'Keine Messwerte im Zeitraum.'}
                  </p>
                )}
                {/*
                  Herkunft des Bands benennen: Ein berechnetes Band (aus den
                  eigenen 28 Tagen) ist keine Vorgabe von Garmin. Wer das nicht
                  weiß, hält eine Abweichung für einen Verstoß gegen eine
                  medizinische Norm.
                */}
                {bandHerkunft && (
                  <p className="mt-1.5 text-[10px] leading-relaxed text-[var(--text-muted)]">
                    Grauer Bereich: {bandHerkunft} — berechnet aus deinem Verlauf, keine Vorgabe.
                  </p>
                )}
              </div>

              <div className="rounded-xl border border-[var(--border-muted)]">
                <table className="w-full text-[12px]">
                  <thead className="text-[9.5px] uppercase tracking-[0.1em] text-[var(--text-muted)]">
                    <tr>
                      <th className="px-3 py-2 text-left font-semibold">Tag</th>
                      <th className="px-3 py-2 text-right font-semibold">{def.titel}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-muted)]">
                    {/*
                      Nur Tage mit echtem Messwert.

                      Tims Vorgabe: „in der Verlaufsliste darunter nur die Tage
                      anzeigen, wo auch Daten vorhanden sind". Vorher standen
                      alle Tage des Zeitraums drin, die meisten mit „—" — bei
                      Gewicht (wenige Wiegungen) war die Liste fast leer.
                    */}
                    {[...punkte].reverse().filter((p) => p.wert != null).map((p) => (
                      <tr
                        key={p.datum}
                        onClick={onTag ? () => onTag(p.datum) : undefined}
                        className={onTag ? 'cursor-pointer transition hover:bg-[var(--surface-gray)]' : undefined}
                      >
                        <td className="px-3 py-1.5 text-[var(--text-muted)]">{datumLang(p.datum)}</td>
                        <td className="px-3 py-1.5 text-right tabular-nums font-semibold">
                          {p.wert == null ? '—' : `${fmt(p.wert)}${def.einheit ? ` ${def.einheit}` : ''}`}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );

  // Portal statt Inline: der Sheet haengt an <body> und kann die Seite nicht mehr
  // verschieben, wenn nach dem Eintragen neue Werte dazukommen.
  return typeof document === "undefined" ? inhalt : createPortal(inhalt, document.body);
}

/** Klickbare Kachel: gleiche Optik wie StatTile, aber als Button. */
export function KlickKachel({
  label,
  value,
  unit,
  hint,
  onClick,
}: {
  label: string;
  value: string | number;
  unit?: string;
  hint?: string;
  onClick: () => void;
}) {
  return (
    /*
     * Fester Aufbau statt frei fließend: Beschriftung (2 Zeilen), Wert, Hinweis.
     *
     * Zwei Fehler waren hier drin, beide sichtbar als „Werte stehen nicht auf
     * einer Höhe":
     *  1. Lange Beschriftungen brachen um und schoben den Wert nach unten.
     *  2. Kacheln mit `hint` hatten den Wert weiter oben als Kacheln ohne —
     *     gemessen 19 px Versatz zwischen „Verbrauch" und „Body Battery".
     * Deshalb: feste Label-Höhe, und der Hinweis-Bereich existiert immer,
     * auch wenn er leer ist. Damit sitzt der Wert in jeder Kachel gleich.
     */
    <button
      type="button"
      onClick={onClick}
      className="group flex h-full min-w-0 flex-col rounded-2xl border border-[var(--border-muted)] bg-[var(--card-bg)] px-3 py-2.5 text-left transition hover:border-[var(--simple-accent)]"
    >
      <p
        className="line-clamp-2 min-h-[2rem] text-[9.5px] font-semibold uppercase leading-4 tracking-[0.06em] text-[var(--text-muted)]"
        title={label}
      >
        {label}
      </p>
      <p className="text-[19px] font-semibold leading-none tabular-nums text-[var(--foreground)]">
        {value}
        {unit ? <span className="ml-1 text-[10.5px] font-normal text-[var(--text-muted)]">{unit}</span> : null}
      </p>
      {/* Immer vorhanden — sonst verschiebt sich der Wert gegenüber Kacheln ohne Hinweis. */}
      <p className="mt-1 min-h-[0.875rem] truncate text-[10px] leading-[0.875rem] text-[var(--text-muted)]">
        {hint ?? ''}
      </p>
    </button>
  );
}

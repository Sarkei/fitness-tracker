/**
 * Kennzahl-Detailansicht: öffnet sich per Klick auf eine Kachel.
 *
 * Zeigt Verlauf, Kennzahlen (Schnitt, Min, Max, Trend) und die Tagesliste.
 * Bewusst generisch: dieselbe Ansicht dient für Schlaf, Schritte, HRV, Puls,
 * Etagen, Form und alles, was später dazukommt.
 *
 * Gestaltung: Schicht „Puls" — die Hülle ist das Kit-Sheet, innen Karten,
 * Kennzahlen und Zeilen. Rechenwege und Auswahl-Logik sind unverändert.
 */

import { useMemo } from 'react';
import { Minus, TrendingDown, TrendingUp } from 'lucide-react';
import VerlaufsDiagramm from './VerlaufsDiagramm';
import { regelnFuer, berechneBand, type KennzahlArt } from '@/src/lib/wellnessBewertung';
import { useMobileOverlaySheet } from '@/src/lib/mobileViewport';
import { Badge, Karte, Kennzahl, Leer, Sheet, Zeile } from '@/src/components/kit/kit';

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
    if (Math.abs(t) < 0.01) return { icon: Minus, farbe: 'var(--muted)', text: 'unverändert' };
    const besser = def.hoeherBesser === false ? t < 0 : t > 0;
    return {
      icon: t > 0 ? TrendingUp : TrendingDown,
      farbe: besser ? 'var(--success)' : 'var(--danger)',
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

  return (
    <Sheet offen onClose={onClose} titel={def.titel} label={`Verlauf ${def.titel}`}>
      {def.hinweis && (
        <p style={{ margin: '0 0 16px', fontSize: 12, lineHeight: 1.5, color: 'var(--muted)' }}>{def.hinweis}</p>
      )}

      {!statistik ? (
        <Leer
          symbol={<TrendingUp size={20} />}
          titel="Keine Werte im Zeitraum"
          text="Für diese Kennzahl liegt im gewählten Zeitraum kein Messwert vor."
        />
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div className="p-raster p-raster--2">
            <Karte>
              <Kennzahl label="Schnitt" wert={fmt(statistik.schnitt)} einheit={def.einheit} fuss="Zeitraum" />
            </Karte>
            <Karte>
              <Kennzahl label="Niedrigster" wert={fmt(statistik.min)} einheit={def.einheit} fuss="Tiefpunkt" />
            </Karte>
            <Karte>
              <Kennzahl label="Höchster" wert={fmt(statistik.max)} einheit={def.einheit} fuss="Höchstwert" />
            </Karte>
            <Karte>
              <Kennzahl label="Tage mit Wert" wert={statistik.anzahl} einheit="Tage" fuss="gemessen" />
            </Karte>
          </div>

          {trendPfeil && (
            <Badge ton={trendPfeil.farbe === 'var(--success)' ? 'gut' : trendPfeil.farbe === 'var(--danger)' ? 'schlecht' : 'neutral'}>
              <trendPfeil.icon size={12} aria-hidden />
              {trendPfeil.text}
            </Badge>
          )}

          <Karte>
            <p
              style={{
                margin: '0 0 10px',
                fontSize: 10.5,
                fontWeight: 650,
                letterSpacing: '0.07em',
                textTransform: 'uppercase',
                color: 'var(--muted)',
              }}
            >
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
              <p style={{ margin: 0, padding: '18px 0', textAlign: 'center', fontSize: 12, lineHeight: 1.5, color: 'var(--muted)' }}>
                {reihe.length === 1
                  ? `Nur ein Messwert im Zeitraum (${fmt(reihe[0])}${def.einheit ? ` ${def.einheit}` : ''}) — für einen Verlauf wähle einen längeren Zeitraum.`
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
              <p style={{ margin: '10px 0 0', fontSize: 11, lineHeight: 1.5, color: 'var(--muted)' }}>
                Grauer Bereich: {bandHerkunft} — berechnet aus deinem Verlauf, keine Vorgabe.
              </p>
            )}
          </Karte>

          <Karte>
            {/*
              Nur Tage mit echtem Messwert.

              Tims Vorgabe: „in der Verlaufsliste darunter nur die Tage
              anzeigen, wo auch Daten vorhanden sind". Vorher standen
              alle Tage des Zeitraums drin, die meisten mit „—" — bei
              Gewicht (wenige Wiegungen) war die Liste fast leer.
            */}
            {[...punkte].reverse().filter((p) => p.wert != null).map((p) => (
              <Zeile
                key={p.datum}
                titel={datumLang(p.datum)}
                neben={datumKurz(p.datum)}
                wert={
                  <span style={{ display: 'inline-flex', alignItems: 'baseline', gap: 3, fontVariantNumeric: 'tabular-nums' }}>
                    {p.wert == null ? '—' : fmt(p.wert)}
                    {def.einheit ? (
                      <span style={{ fontSize: 11, fontWeight: 500, color: 'var(--muted)' }}>{def.einheit}</span>
                    ) : null}
                  </span>
                }
                onClick={onTag ? () => onTag(p.datum) : undefined}
              />
            ))}
          </Karte>
        </div>
      )}
    </Sheet>
  );
}

/** Klickbare Kachel: gleiche Optik wie die Kennzahl-Karten, aber als Knopf. */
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
      className="p-karte"
      style={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'flex-start',
        gap: 2,
        minHeight: 44,
        width: '100%',
        textAlign: 'left',
        font: 'inherit',
        color: 'var(--ink)',
        cursor: 'pointer',
      }}
    >
      <span
        className="p-kennzahl__label"
        style={{ minHeight: '2.2em', display: 'block', overflow: 'hidden' }}
        title={label}
      >
        {label}
      </span>
      <span className="p-kennzahl__wert" style={{ fontSize: 19 }}>
        {value}
        {unit ? <small>{unit}</small> : null}
      </span>
      {/* Immer vorhanden — sonst verschiebt sich der Wert gegenüber Kacheln ohne Hinweis. */}
      <span className="p-kennzahl__fuss" style={{ minHeight: '1em', display: 'block' }}>
        {hint ?? ''}
      </span>
    </button>
  );
}

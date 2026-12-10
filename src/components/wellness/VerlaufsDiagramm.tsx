import { useMemo, useRef, useState } from 'react';

/**
 * Verlaufsdiagramm im Stil der Garmin-Connect-App.
 *
 * Was es von einer normalen Linie unterscheidet — und warum:
 *
 *  - **Soll-Band**: ein hellgrauer Streifen zeigt, wo der Wert liegen sollte
 *    (z. B. HRV-Basis 27–37 ms). Auf einen Blick erkennbar, ob man im Rahmen ist,
 *    ohne Zahlen zu lesen.
 *  - **Farbige Punkte**: jeder Tag ist ein Punkt, eingefärbt nach Bewertung
 *    (gut / mittel / schlecht). Die Form zeigt den Verlauf, die Farbe die Lage.
 *  - **Antippen oder Überfahren**: ein Fadenkreuz mit Datum und Wert. Auf dem
 *    Handy reicht Wischen — der nächstgelegene Punkt wird gewählt.
 *
 * Bewusst als eigenes SVG statt Diagrammbibliothek: das Projekt hat keine, und
 * ~200 Zeilen sind billiger als eine Abhängigkeit mit eigenem Styling.
 */

export type VerlaufsPunkt = {
  /** Datum als YYYY-MM-DD. */
  datum: string;
  /** Wert; `null` = kein Messwert an dem Tag (Lücke, kein Nullwert). */
  wert: number | null;
};

export type Bewertung = 'gut' | 'mittel' | 'schlecht';

export type VerlaufsDiagrammProps = {
  punkte: VerlaufsPunkt[];
  /** Untere und obere Grenze des Soll-Bereichs (grauer Streifen). */
  sollBand?: { von: number; bis: number } | null;
  /** Bewertung eines Werts — bestimmt die Punktfarbe. Ohne Angabe: Akzentfarbe. */
  bewerten?: (wert: number, punkt: VerlaufsPunkt) => Bewertung;
  /** Wert-Formatierung im Tooltip und an der Achse (z. B. 8:20 h). */
  formatieren?: (wert: number) => string;
  /** Höhe des Diagrammbereichs in Pixeln. */
  hoehe?: number;
  /** Achsenbeschriftung links (z. B. „ms", „bpm"). */
  einheit?: string;
  /** Beschriftung unter dem Tooltip, z. B. „Schlaf". */
  titel?: string;
  /**
   * Feste Achsengrenzen (z. B. 0–100 für Body Battery).
   *
   * Ohne sie rechnet das Diagramm aus den vorhandenen Werten — bei Werten
   * zwischen 44 und 74 entstand so eine Achse „41 bis 109", die bei einer
   * Punktzahl von 100 keinen Sinn ergibt.
   */
  grenzen?: { von: number; bis: number };
  /**
   * Gleitendes Soll-Band (wie in Garmin Connect beim HRV).
   *
   * Statt eines festen Streifens über den ganzen Zeitraum wird für jeden Tag
   * das Band aus den umliegenden Tagen berechnet. Steigt der Wert über Wochen,
   * wandert der graue Bereich mit — so sieht man, ob man sich im eigenen
   * Rahmen bewegt, nicht ob man eine feste Norm erfüllt.
   *
   * `fenster` ist die Anzahl Tage links und rechts, die einbezogen werden.
   */
  gleitendesBand?: { fenster: number } | null;
  /**
   * Alle Punkte mit einer Linie verbinden, auch über Tage ohne Messwert.
   *
   * Für Gewicht sinnvoll: Zwischen zwei Wiegungen hat sich das Gewicht
   * verändert, nur wurde es nicht gemessen. Die Linie zeigt den Verlauf,
   * die Liste darunter nennt weiterhin nur die echten Messtage.
   */
  verbinden?: boolean;
  /** Achsenbeschriftung und Tooltip-Zeile ausblenden (für Mini-Diagramme). */
  kompakt?: boolean;
  /**
   * Beschriftung der x-Achse anzeigen.
   *
   * Sinnvoll bei 7 oder 30 Tagen: Ein Punkt ist ein Tag, also gehört ein Datum
   * darunter. Bei einem einzelnen Wert (nur heute) wäre eine Achse sinnlos —
   * dort `false` setzen. Standard: an, sobald mindestens drei Punkte da sind.
   */
  xAchse?: boolean;
  /** Farbe der Linie (Standard: Akzentfarbe). Für Phasen-Vergleiche. */
  farbe?: string;
};

const FARBEN: Record<Bewertung, string> = {
  gut: 'var(--accent)',
  mittel: 'var(--warn)',
  schlecht: 'var(--danger)',
};

/** 2026-11-30 → „Mo., 30.11." */
function tagLabel(datum: string): string {
  const d = new Date(`${datum}T12:00:00`);
  if (Number.isNaN(d.getTime())) return datum;
  return d.toLocaleDateString('de-DE', { weekday: 'short', day: '2-digit', month: '2-digit' });
}

export default function VerlaufsDiagramm({
  punkte,
  sollBand,
  bewerten,
  formatieren,
  hoehe = 132,
  einheit,
  titel,
  grenzen,
  kompakt,
  gleitendesBand,
  verbinden,
  xAchse,
  farbe,
}: VerlaufsDiagrammProps) {
  const [aktiv, setAktiv] = useState<number | null>(null);
  const flaecheRef = useRef<HTMLDivElement | null>(null);

  const werte = useMemo(
    () => punkte.map((p) => p.wert).filter((v): v is number => v != null),
    [punkte],
  );

  /* Achsengrenzen: Daten plus Soll-Band, damit das Band nie abgeschnitten wird. */
  const { min, max } = useMemo(() => {
    if (grenzen) return { min: grenzen.von, max: grenzen.bis };
    const kandidaten = [...werte];
    if (sollBand) kandidaten.push(sollBand.von, sollBand.bis);
    if (!kandidaten.length) return { min: 0, max: 1 };
    const rohMin = Math.min(...kandidaten);
    const rohMax = Math.max(...kandidaten);
    const spanne = rohMax - rohMin || Math.max(1, rohMax * 0.1);
    const polster = spanne * 0.18;
    return { min: rohMin - polster, max: rohMax + polster };
  }, [werte, sollBand, grenzen]);

  const w = 100;
  const h = hoehe;
  const spanne = max - min || 1;
  const y = (v: number) => h - ((v - min) / spanne) * h;
  const x = (i: number) => (punkte.length <= 1 ? w / 2 : (i / (punkte.length - 1)) * w);

  /** Nächsten Punkt zur Zeigerposition wählen (Wischen und Hovern). */
  const waehle = (clientX: number) => {
    const el = flaecheRef.current;
    if (!el || punkte.length === 0) return;
    const r = el.getBoundingClientRect();
    const anteil = Math.min(1, Math.max(0, (clientX - r.left) / (r.width || 1)));
    const index = Math.round(anteil * (punkte.length - 1));
    setAktiv(index);
  };

  const zeigeWert = (v: number) => (formatieren ? formatieren(v) : String(Math.round(v)));

  /* Pfad über die vorhandenen Punkte; Lücken werden übersprungen. */
  const pfad = useMemo(() => {
    let d = '';
    let offen = false;
    punkte.forEach((p, i) => {
      if (p.wert == null) {
        /*
         * Lücke: Ohne `verbinden` wird die Linie unterbrochen (richtig für
         * Schlaf, HRV, Schritte — dort heißt „kein Wert" auch „keine
         * Messung"). Mit `verbinden` läuft die Linie weiter, sobald wieder ein
         * Wert kommt (richtig für Gewicht: dazwischen hat sich etwas getan,
         * es wurde nur nicht gewogen).
         */
        if (!verbinden) offen = false;
        return;
      }
      d += `${offen ? 'L' : 'M'}${x(i).toFixed(2)},${y(p.wert).toFixed(2)} `;
      offen = true;
    });
    return d.trim();
  }, [punkte, min, max, hoehe, verbinden]);

  /**
   * Gleitendes Band: für jeden Tag das 20./80.-Perzentil der Nachbartage.
   *
   * Ergibt eine Fläche, die dem Verlauf folgt — bei steigender HRV wandert
   * auch der graue Bereich nach oben. Intervalle ohne genug Nachbarwerte
   * bleiben lückenhaft; das ist gewollt, denn am Rand gibt es keine Basis.
   */
  const gleitBandPfad = useMemo(() => {
    if (!gleitendesBand) return null;
    const k = Math.max(2, gleitendesBand.fenster);
    const oben: Array<{ x: number; y: number }> = [];
    const unten: Array<{ x: number; y: number }> = [];
    punkte.forEach((p, i) => {
      const nachbarn: number[] = [];
      for (let j = Math.max(0, i - k); j <= Math.min(punkte.length - 1, i + k); j++) {
        const w = punkte[j]?.wert;
        if (typeof w === 'number') nachbarn.push(w);
      }
      /* Ohne mindestens vier Vergleichswerte ist das Band Zufall. */
      if (nachbarn.length < 4) return;
      nachbarn.sort((a, b) => a - b);
      const untenWert = nachbarn[Math.floor(nachbarn.length * 0.2)];
      const obenWert = nachbarn[Math.floor(nachbarn.length * 0.8)];
      oben.push({ x: x(i), y: y(obenWert) });
      unten.push({ x: x(i), y: y(untenWert) });
    });
    if (oben.length < 2) return null;
    const hin = oben.map((pt, i) => `${i === 0 ? 'M' : 'L'}${pt.x.toFixed(2)},${pt.y.toFixed(2)}`).join(' ');
    const zurueck = [...unten].reverse().map((pt) => `L${pt.x.toFixed(2)},${pt.y.toFixed(2)}`).join(' ');
    return `${hin} ${zurueck} Z`;
  }, [punkte, gleitendesBand, min, max, hoehe]);

  /*
   * x-Achsen-Beschriftung: höchstens vier Labels, sonst überlappen sie auf
   * 390 px. Bei wenigen Tagen bekommt jeder Tag sein Label.
   */
  const zeigeXAchse = xAchse ?? punkte.length >= 3;
  const xLabels = useMemo(() => {
    if (!zeigeXAchse || punkte.length === 0) return [] as Array<{ i: number; text: string }>;
    const maxLabels = punkte.length <= 7 ? punkte.length : 4;
    const schritt = Math.max(1, Math.floor((punkte.length - 1) / Math.max(1, maxLabels - 1)));
    const indizes: number[] = [];
    for (let i = 0; i < punkte.length; i += schritt) indizes.push(i);
    /* Letzten Punkt immer mitnehmen, damit der Zeitraum klar endet. */
    if (indizes[indizes.length - 1] !== punkte.length - 1) indizes.push(punkte.length - 1);
    return indizes.slice(-5).map((i) => {
      const d = new Date(`${punkte[i].datum.slice(0, 10)}T12:00:00`);
      if (Number.isNaN(d.getTime())) return { i, text: punkte[i].datum.slice(5) };
      /* Kurz: Wochentag bei wenigen Tagen, sonst Tag.Monat. */
      const text =
        punkte.length <= 7
          ? d.toLocaleDateString('de-DE', { weekday: 'short' })
          : d.toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit' });
      return { i, text: text.replace('.', '') };
    });
  }, [punkte, zeigeXAchse]);

  const aktiverPunkt = aktiv != null ? punkte[aktiv] : null;
  const bandOben = sollBand ? y(sollBand.bis) : null;
  const bandUnten = sollBand ? y(sollBand.von) : null;

  if (punkte.length === 0) {
    return (
      <div
        className="flex items-center justify-center text-[13px] text-[var(--muted)]"
        style={{ height: hoehe }}
      >
        Keine Daten im Zeitraum
      </div>
    );
  }

  return (
    <div className="select-none">
      <div className="flex items-stretch gap-2">
        {/* Wertachse (bei kompakt ausgeblendet) */}
        <div
          className={`flex flex-col justify-between text-[10px] tabular-nums text-[var(--muted)] ${kompakt ? 'hidden' : ''}`}
          style={{ height: hoehe }}
        >
          <span>{zeigeWert(max)}</span>
          <span>{zeigeWert((max + min) / 2)}</span>
          <span>{zeigeWert(min)}</span>
        </div>

        {/* Diagrammfläche */}
        <div
          ref={flaecheRef}
          className="relative min-w-0 flex-1 touch-pan-y"
          style={{ height: hoehe }}
          onPointerMove={(e) => waehle(e.clientX)}
          onPointerDown={(e) => waehle(e.clientX)}
          onPointerLeave={() => setAktiv(null)}
        >
          <svg
            viewBox={`0 0 ${w} ${h}`}
            preserveAspectRatio="none"
            className="h-full w-full"
            role="img"
            aria-label={titel ? `Verlauf ${titel}` : 'Verlauf'}
          >
            {/*
              Soll-Band, wie in der Garmin-App.
              Entweder gleitend (folgt dem Verlauf) oder als fester Streifen.
            */}
            {gleitBandPfad ? (
              <path d={gleitBandPfad} fill="var(--line)" opacity={0.55} />
            ) : bandOben != null && bandUnten != null ? (
              <rect
                x={0}
                y={Math.min(bandOben, bandUnten)}
                width={w}
                height={Math.abs(bandUnten - bandOben)}
                fill="var(--line)"
                opacity={0.55}
              />
            ) : null}

            {/* Grundlinien */}
            {[0, 0.5, 1].map((t) => (
              <line
                key={t}
                x1={0}
                x2={w}
                y1={t * h}
                y2={t * h}
                stroke="var(--line)"
                strokeWidth={1}
                vectorEffect="non-scaling-stroke"
              />
            ))}

            {/* Linie */}
            <path
              d={pfad}
              fill="none"
              stroke={farbe ?? 'var(--ink)'}
              strokeWidth={1.6}
              strokeLinejoin="round"
              strokeLinecap="round"
              vectorEffect="non-scaling-stroke"
              opacity={0.85}
            />

            {/* Fadenkreuz am aktiven Tag */}
            {aktiverPunkt?.wert != null && (
              <line
                x1={x(aktiv!)}
                x2={x(aktiv!)}
                y1={0}
                y2={h}
                stroke="var(--ink)"
                strokeWidth={1}
                strokeDasharray="3 3"
                vectorEffect="non-scaling-stroke"
                opacity={0.4}
              />
            )}
          </svg>

          {/* Punkte als HTML-Ebene: so bleiben sie rund, auch bei gestreckter SVG */}
          <div className="pointer-events-none absolute inset-0">
            {punkte.map((p, i) => {
              if (p.wert == null) return null;
              const farbe = bewerten ? FARBEN[bewerten(p.wert, p)] : 'var(--accent)';
              const istAktiv = aktiv === i;
              return (
                <span
                  key={p.datum}
                  className="absolute rounded-full"
                  style={{
                    left: `${(x(i) / w) * 100}%`,
                    top: `${(y(p.wert) / h) * 100}%`,
                    width: istAktiv ? 11 : 7,
                    height: istAktiv ? 11 : 7,
                    marginLeft: istAktiv ? -5.5 : -3.5,
                    marginTop: istAktiv ? -5.5 : -3.5,
                    background: farbe,
                    boxShadow: istAktiv ? '0 0 0 3px color-mix(in srgb, var(--bg) 80%, transparent)' : undefined,
                    transition: 'width 90ms ease, height 90ms ease',
                  }}
                />
              );
            })}
          </div>
        </div>
      </div>

      {/*
        x-Achse: ein Label je Punkt (bei wenigen Tagen) oder vier Stützpunkte.
        Bei einem einzelnen Wert entfällt sie ganz — ein Punkt ist ein Tag, das
        erschließt sich.
      */}
      {zeigeXAchse && xLabels.length > 0 && !kompakt && (
        <div className="relative mt-1 h-3.5" aria-hidden>
          {xLabels.map(({ i, text }) => (
            <span
              key={`x-${i}`}
              className="absolute -translate-x-1/2 text-[9.5px] tabular-nums text-[var(--muted)]"
              style={{ left: `${(x(i) / w) * 100}%` }}
            >
              {text}
            </span>
          ))}
        </div>
      )}

      {/* Tooltip-Zeile unter dem Diagramm — verdeckt nie die Kurve */}
      <div className={`mt-1.5 flex h-5 items-center justify-between text-[11px] tabular-nums ${kompakt ? 'hidden' : ''}`}>
        {aktiverPunkt ? (
          <>
            <span className="text-[var(--muted)]">{tagLabel(aktiverPunkt.datum)}</span>
            <span className="font-semibold">
              {aktiverPunkt.wert != null ? zeigeWert(aktiverPunkt.wert) : '—'}
              {einheit ? ` ${einheit}` : ''}
            </span>
          </>
        ) : (
          <>
            <span className="text-[var(--muted)]">
              {titel ? titel : ''}
            </span>
            <span className="text-[var(--muted)]">Antippen für Werte</span>
          </>
        )}
      </div>
    </div>
  );
}

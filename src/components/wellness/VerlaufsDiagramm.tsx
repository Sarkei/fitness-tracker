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
  /** Achsenbeschriftung und Tooltip-Zeile ausblenden (für Mini-Diagramme). */
  kompakt?: boolean;
};

const FARBEN: Record<Bewertung, string> = {
  gut: 'var(--accent)',
  mittel: '#e8b25f',
  schlecht: '#dc5a4a',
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
        offen = false;
        return;
      }
      d += `${offen ? 'L' : 'M'}${x(i).toFixed(2)},${y(p.wert).toFixed(2)} `;
      offen = true;
    });
    return d.trim();
  }, [punkte, min, max, hoehe]);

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
            {/* Soll-Band: hellgrauer Streifen, wie in der Garmin-App */}
            {bandOben != null && bandUnten != null && (
              <rect
                x={0}
                y={Math.min(bandOben, bandUnten)}
                width={w}
                height={Math.abs(bandUnten - bandOben)}
                fill="var(--line)"
                opacity={0.55}
              />
            )}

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
              stroke="var(--ink)"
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

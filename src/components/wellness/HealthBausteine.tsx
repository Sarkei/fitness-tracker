/**
 * Health-Bausteine für alle vier Bereiche.
 *
 * Tims Vorgabe: Jeder Bereich zeigt oben **heute** groß, darunter die
 * **letzten 7 Tage** als Diagramm und als anklickbare Liste, dann die
 * **letzten 30 Tage** mit Verlauf und Durchschnitten. Der Zeitraum-Filter
 * (Heute/7/14/30/90) entfällt.
 */
import type { ReactNode } from 'react';

/** „30.11." — kurzes Datum für Listen. */
export function kurzDatum(ymd: string): string {
  const [, m, d] = String(ymd).slice(0, 10).split('-');
  return m && d ? `${d}.${m}.` : ymd;
}

/** „So., 30.11." — für die Tagesliste. */
export function tagDatum(ymd: string): string {
  const d = new Date(`${String(ymd).slice(0, 10)}T12:00:00`);
  if (Number.isNaN(d.getTime())) return ymd;
  return d.toLocaleDateString('de-DE', { weekday: 'short', day: '2-digit', month: '2-digit' });
}

/**
 * „Heute" im Vordergrund: großer Wert, Einheit, ein Satz Einordnung.
 * Farbe kommt von außen, damit sie zur Kennzahl passt.
 */
export function TagesHero({
  titel,
  wert,
  einheit,
  zusatz,
  farbe,
  icon,
}: {
  titel: string;
  wert: string;
  einheit?: string;
  zusatz?: string;
  farbe?: string;
  icon?: ReactNode;
}) {
  return (
    <section
      className="rounded-2xl border p-5"
      style={{
        borderColor: 'var(--line)',
        background: 'color-mix(in srgb, var(--surface-2) 70%, var(--bg))',
      }}
    >
      <div className="flex items-center gap-2">
        {icon && <span style={{ color: farbe ?? 'var(--accent)' }}>{icon}</span>}
        <p className="text-[10.5px] font-semibold uppercase tracking-[0.16em] text-[var(--muted)]">
          {titel} · heute
        </p>
      </div>
      <p
        className="mt-1.5 text-[40px] font-semibold leading-none tabular-nums"
        style={{ color: farbe ?? 'var(--ink)', fontFamily: 'var(--font-serif)' }}
      >
        {wert}
        {einheit && (
          <span className="ml-2 text-[15px] font-normal text-[var(--muted)]">{einheit}</span>
        )}
      </p>
      {zusatz && (
        <p className="mt-2 text-[12px] leading-relaxed" style={{ color: farbe ?? 'var(--muted)' }}>
          {zusatz}
        </p>
      )}
    </section>
  );
}

/** Überschrift für einen Abschnitt (7 Tage / 30 Tage). */
export function Abschnitt({
  titel,
  hinweis,
  children,
}: {
  titel: string;
  hinweis?: string;
  children: ReactNode;
}) {
  return (
    <section className="space-y-3">
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[var(--muted)]">
          {titel}
        </h2>
        {hinweis && <span className="text-[10.5px] text-[var(--muted)]">{hinweis}</span>}
      </div>
      {children}
    </section>
  );
}

/**
 * Sieben Tage als Zeilen: links Datum, rechts ein Wert je Kennzahl.
 * Jede Zeile öffnet das Tagesdetail.
 */
export function WochenListe({
  zeilen,
  spalten,
  onTag,
}: {
  zeilen: Array<{ datum: string; heute?: boolean }>;
  spalten: Array<{ titel: string; wert: (datum: string) => string }>;
  onTag: (datum: string) => void;
}) {
  return (
    <div className="overflow-hidden rounded-2xl border border-[var(--line)]">
      <div
        className="grid gap-2 border-b border-[var(--line)] px-3 py-2 text-[9.5px] font-semibold uppercase tracking-[0.1em] text-[var(--muted)]"
        style={{ gridTemplateColumns: `1.2fr repeat(${spalten.length}, 1fr)` }}
      >
        <span>Tag</span>
        {spalten.map((s) => (
          <span key={s.titel} className="text-right">
            {s.titel}
          </span>
        ))}
      </div>
      {zeilen.map((z) => (
        <button
          key={z.datum}
          type="button"
          onClick={() => onTag(z.datum)}
          className="grid w-full items-center gap-2 border-b border-[var(--line)] px-3 py-2.5 text-left transition last:border-b-0 hover:bg-[var(--surface-2)]"
          style={{ gridTemplateColumns: `1.2fr repeat(${spalten.length}, 1fr)` }}
        >
          <span className="truncate text-[12px] font-semibold text-[var(--ink)]">
            {tagDatum(z.datum)}
            {z.heute && (
              <span className="ml-1 text-[9px] font-semibold uppercase text-[var(--accent)]">heute</span>
            )}
          </span>
          {spalten.map((s) => (
            <span key={s.titel} className="text-right text-[12.5px] tabular-nums text-[var(--ink)]">
              {s.wert(z.datum)}
            </span>
          ))}
        </button>
      ))}
    </div>
  );
}

/**
 * Kleine Wertekachel für den Heute-Block.
 * Tims Vorgabe: bei „heute" deutlich mehr Informationen als eine einzige Zahl —
 * jede Kachel zeigt einen echten Tageswert mit Einheit und kurzer Einordnung.
 */
export function Kachel({
  label,
  wert,
  einheit,
  hinweis,
  farbe,
  onClick,
}: {
  label: string;
  wert: string;
  einheit?: string;
  hinweis?: string;
  farbe?: string;
  onClick?: () => void;
}) {
  const inhalt = (
    <>
      <p className="text-[9.5px] font-semibold uppercase tracking-[0.1em] text-[var(--muted)]">
        {label}
      </p>
      <p
        className="mt-0.5 text-[17px] font-semibold leading-tight tabular-nums"
        style={{ color: farbe ?? 'var(--ink)' }}
      >
        {wert}
        {einheit && <span className="ml-1 text-[10.5px] font-normal text-[var(--muted)]">{einheit}</span>}
      </p>
      {hinweis && <p className="mt-0.5 text-[10px] leading-snug text-[var(--muted)]">{hinweis}</p>}
    </>
  );

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        className="rounded-2xl border border-[var(--line)] p-3 text-left transition hover:border-[var(--accent)]"
      >
        {inhalt}
      </button>
    );
  }
  return <div className="rounded-2xl border border-[var(--line)] p-3">{inhalt}</div>;
}

/**
 * Gitter aus Wertekacheln. Mobil zwei Spalten, ab Tablet vier — damit die
 * Kacheln auf 390 px lesbar bleiben und am Rechner nicht auseinanderlaufen.
 */
export function WerteGitter({
  werte,
}: {
  werte: Array<{
    label: string;
    wert: string;
    einheit?: string;
    hinweis?: string;
    farbe?: string;
    onClick?: () => void;
  }>;
}) {
  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
      {werte.map((w) => (
        <Kachel key={w.label} {...w} />
      ))}
    </div>
  );
}

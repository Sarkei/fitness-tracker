/**
 * Wellness: Bewegung. Nur Alltagsbewegung: Schritte und Etagen.
 */

import { useState } from 'react';
import { Footprints, Mountain } from 'lucide-react';
import { Card } from '@/src/simple/ui';
import VerlaufsDiagramm from './VerlaufsDiagramm';
import { berechneBand, regelnFuer } from '@/src/lib/wellnessBewertung';
import { WellnessToolbar, useWellness } from './WellnessProvider';
import { KennzahlSheet, KlickKachel } from './KennzahlSheet';
import { Tagesdetail, TagesZeile } from './Tagesdetail';
import { mittel, summe, zeitraumWert } from '@/src/lib/wellness';

export default function WellnessBewegung() {
  const { daten, zeitraum } = useWellness();
  const tage = daten.tage;
  /** Diagramme und Detail-Sheets: immer mind. 7 Tage, auch bei "Heute". */
  const trendTage = daten.trendTage ?? tage;
  const [detail, setDetail] = useState<'schritte' | 'etagen' | null>(null);
  const [tagOffen, setTagOffen] = useState<string | null>(null);
  const nurHeute = zeitraum === 1;

  const schritte = tage.map((t) => t.steps ?? 0);
  const etagen = tage.map((t) => t.floors ?? 0);
  const hatSchritte = daten.verfuegbar.schritte;

  const heuteSchritte = [...tage].reverse().find((t) => t.steps != null)?.steps ?? null;
  const heuteEtagen = [...tage].reverse().find((t) => t.floors != null)?.floors ?? null;
  const schnittSchritte = mittel(tage.map((t) => t.steps));
  const schnittEtagen = mittel(tage.map((t) => t.floors));
  /* 7/14/30/90 zeigen nur Durchschnitte, „Heute" den Tageswert. */
  const schritteKachel = zeitraumWert(zeitraum, heuteSchritte, schnittSchritte);
  const etagenKachel = zeitraumWert(zeitraum, heuteEtagen, schnittEtagen);
  const summeSchritte = summe(tage.map((t) => t.steps));
  const summeEtagen = summe(tage.map((t) => t.floors));

  const besteTag = [...tage]
    .filter((t) => t.steps != null)
    .sort((a, b) => (b.steps ?? 0) - (a.steps ?? 0))[0];

  if (!hatSchritte) {
    return (
      <div className="space-y-4">
        <WellnessToolbar />
        <Card className="p-5">
          <p className="text-sm text-[var(--text-muted)]">Für diesen Zeitraum liegen keine Schrittdaten vor.</p>
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <WellnessToolbar />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <KlickKachel
          label={nurHeute ? 'Schritte heute' : 'Ø Schritte'}
          value={schritteKachel != null ? Math.round(schritteKachel).toLocaleString('de-DE') : '—'}
          hint={nurHeute ? 'heute' : 'pro Tag'}
          onClick={() => setDetail('schritte')}
        />
        <KlickKachel
          label={nurHeute ? 'Etagen heute' : 'Ø Etagen'}
          value={etagenKachel != null ? Math.round(etagenKachel).toLocaleString('de-DE') : '—'}
          hint={nurHeute ? 'heute' : 'pro Tag'}
          onClick={() => setDetail('etagen')}
        />
        {!nurHeute && (
          <KlickKachel
            label="Bester Tag"
            value={besteTag?.steps != null ? Math.round(besteTag.steps).toLocaleString('de-DE') : '—'}
            hint={besteTag ? `${besteTag.date.split('-').reverse().slice(0, 2).join('.')}.` : 'Schritte'}
            onClick={() => setDetail('schritte')}
          />
        )}
        {!nurHeute && (
          <KlickKachel
            label="Gesamt"
            value={summeSchritte != null ? Math.round(summeSchritte).toLocaleString('de-DE') : '—'}
            hint={`Schritte · ${summeEtagen != null ? Math.round(summeEtagen).toLocaleString('de-DE') : '—'} Etg.`}
            onClick={() => setDetail('schritte')}
          />
        )}
      </div>

      {/*
        Verlaufs-Karten wie im Tagesform-Bereich: Soll-Band, farbige Punkte,
        Achse und Hover. Vorher stand hier nur eine nackte Linie ohne Skala,
        und bei „Heute" war die Seite bis auf zwei Kacheln leer — das war der
        „lieblos"-Eindruck.
      */}
      <Card className="space-y-3 p-5">
        <div className="flex items-baseline justify-between gap-2">
          <div className="flex items-center gap-2">
            <Footprints className="h-3.5 w-3.5 text-[var(--simple-accent)]" />
            <p className="text-[12.5px] font-semibold text-[var(--foreground)]">Schritte</p>
          </div>
          <span className="text-[11px] tabular-nums text-[var(--text-muted)]">
            {besteTag?.steps != null
              ? `bester Tag ${Math.round(besteTag.steps).toLocaleString('de-DE')}`
              : ''}
          </span>
        </div>
        <VerlaufsDiagramm
          punkte={trendTage.map((t) => ({ datum: t.date, wert: t.steps ?? null }))}
          sollBand={berechneBand(trendTage.map((t) => t.steps), 10) ?? null}
          bewerten={(w) => regelnFuer('schritte', mittel(trendTage.map((t) => t.steps))).bewerten(w, mittel(trendTage.map((t) => t.steps)))}
          formatieren={(v) => Math.round(v).toLocaleString('de-DE')}
          gleitendesBand={{ fenster: regelnFuer('schritte', null).gleitend ?? 5 }}
          hoehe={130}
          titel="Schritte"
        />
      </Card>

      {daten.verfuegbar.etagen && (
        <Card className="space-y-3 p-5">
          <div className="flex items-center gap-2">
            <Mountain className="h-3.5 w-3.5 text-[var(--simple-accent)]" />
            <p className="text-[12.5px] font-semibold text-[var(--foreground)]">Etagen</p>
          </div>
          <VerlaufsDiagramm
            punkte={trendTage.map((t) => ({ datum: t.date, wert: t.floors ?? null }))}
            sollBand={berechneBand(trendTage.map((t) => t.floors), 10) ?? null}
            formatieren={(v) => String(Math.round(v))}
            gleitendesBand={{ fenster: 7 }}
            hoehe={110}
            titel="Etagen"
          />
        </Card>
      )}

      {tagOffen && (() => {
        const t = tage.find((x) => x.date === tagOffen);
        return t ? (
          <Tagesdetail tag={t} aktivitaeten={daten.aktivitaeten} fokus="bewegung" onClose={() => setTagOffen(null)} />
        ) : null;
      })()}

      {detail === 'schritte' && (
        <KennzahlSheet
          def={{ key: 'schritte', titel: 'Schritte', format: (v) => Math.round(v).toLocaleString('de-DE'), hoeherBesser: true, art: 'schritte',
            hinweis: 'Alltagsbewegung pro Tag.' }}
          punkte={trendTage.map((t) => ({ datum: t.date, wert: t.steps ?? null }))}
          onClose={() => setDetail(null)}
        />
      )}
      {detail === 'etagen' && (
        <KennzahlSheet
          def={{ key: 'etagen', titel: 'Etagen', hoeherBesser: true, hinweis: 'Erstiegene Etagen pro Tag.' }}
          punkte={trendTage.map((t) => ({ datum: t.date, wert: t.floors ?? null }))}
          onClose={() => setDetail(null)}
        />
      )}

      {!nurHeute && (
      <Card className="p-5">
        <p className="mb-2 text-[10px] font-semibold uppercase tracking-[0.16em] text-[var(--text-muted)]">
          Tageswerte
        </p>
        <div className="max-h-80 overflow-y-auto">
          <table className="w-full text-[12px]">
            <thead className="sticky top-0 bg-[var(--card-bg)] text-[10px] uppercase tracking-[0.1em] text-[var(--text-muted)]">
              <tr>
                <th className="py-1.5 text-left font-semibold">Datum</th>
                <th className="py-1.5 text-right font-semibold">Schritte</th>
                <th className="py-1.5 text-right font-semibold">Etagen</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-muted)]">
              {[...tage].reverse().map((t) => (
                <TagesZeile key={t.date} onClick={() => setTagOffen(t.date)}>
                  <td className="py-1.5 text-[var(--text-muted)]">{t.date}</td>
                  <td className="py-1.5 text-right tabular-nums">
                    {t.steps != null ? Math.round(t.steps).toLocaleString('de-DE') : '—'}
                  </td>
                  <td className="py-1.5 text-right tabular-nums">
                    {t.floors != null ? Math.round(t.floors) : '—'}
                  </td>
                </TagesZeile>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
      )}
    </div>
  );
}

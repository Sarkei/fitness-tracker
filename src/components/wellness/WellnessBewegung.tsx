/**
 * Health: Bewegung.
 *
 * Aufbau wie im Schlaf-Bereich: heute groß, dann 7 Tage (Diagramm + Liste),
 * dann 30 Tage. Kein Zeitraum-Filter.
 */

import { useMemo, useState } from 'react';
import { Footprints, Mountain } from 'lucide-react';
import { Card } from '@/src/simple/ui';
import VerlaufsDiagramm from './VerlaufsDiagramm';
import { regelnFuer } from '@/src/lib/wellnessBewertung';
import { WellnessToolbar, useWellness } from './WellnessProvider';
import { KennzahlSheet } from './KennzahlSheet';
import { Tagesdetail } from './Tagesdetail';
import { Abschnitt, TagesHero, WerteGitter, WochenListe } from './HealthBausteine';
import { mittel, summe } from '@/src/lib/wellness';
import { kurzDatum } from './HealthBausteine';

const zahl = (v: number) => Math.round(v).toLocaleString('de-DE');

export default function WellnessBewegung() {
  const { daten } = useWellness();
  const tage = daten.trendTage ?? daten.tage;
  const [detail, setDetail] = useState<'schritte' | 'etagen' | null>(null);
  const [tagOffen, setTagOffen] = useState<string | null>(null);

  const letzte7 = useMemo(() => tage.slice(-7), [tage]);
  const heute = useMemo(() => [...tage].reverse().find((t) => t.steps != null) ?? null, [tage]);

  const schnittSchritte = mittel(tage.map((t) => t.steps));
  const schnittEtagen = mittel(tage.map((t) => t.floors));
  const summeSchritte = summe(tage.map((t) => t.steps));
  const summeEtagen = summe(tage.map((t) => t.floors));

  const besteTag = useMemo(
    () =>
      [...tage].filter((t) => t.steps != null).sort((a, b) => (b.steps ?? 0) - (a.steps ?? 0))[0] ??
      null,
    [tage],
  );

  if (!daten.verfuegbar.schritte && !heute) {
    return (
      <div className="space-y-4">
        <WellnessToolbar />
        <Card className="p-5">
          <p className="text-sm text-[var(--muted)]">
            Für diesen Zeitraum liegen keine Schrittdaten vor. Die Uhr muss Schritte
            aufgezeichnet und hochgeladen haben.
          </p>
        </Card>
      </div>
    );
  }

  const schritteHeute = heute?.steps != null ? Number(heute.steps) : null;
  const imZiel =
    schnittSchritte != null && schritteHeute != null ? schritteHeute >= schnittSchritte : null;

  /**
   * Reine Schrittstrecke. Garmins `distanceMeters` ist die Tagesdistanz inklusive
   * Aktivitaeten (Radfahren, Laufen) und deshalb kein Maß fuer die Schritte —
   * am 30.11. standen dort 18,8 km bei 1.609 Schritten. Wir rechnen die Strecke
   * aus der Schrittlaenge und nennen die Aktivitaetsdistanz getrennt.
   */
  const schrittdistanzKm =
    heute?.distanceMeters != null &&
    schritteHeute != null &&
    schritteHeute > 0 &&
    Number(heute.distanceMeters) / schritteHeute <= 1.2
      ? Number(heute.distanceMeters) / 1000
      : schritteHeute != null
        ? (schritteHeute * 0.75) / 1000
        : null;

  return (
    <div className="space-y-6">
      <WellnessToolbar />

      {/* 1 — Heute */}
      <TagesHero
        titel="Schritte"
        icon={<Footprints className="h-3.5 w-3.5" />}
        wert={schritteHeute != null ? zahl(schritteHeute) : '—'}
        zusatz={
          schnittSchritte != null
            ? `${imZiel ? 'Über' : 'Unter'} deinem Schnitt von ${zahl(schnittSchritte)}`
            : 'Noch keine Daten für heute'
        }
        farbe={imZiel === false ? 'var(--warn)' : 'var(--accent)'}
      />

      {/* Alles, was den Tag ausmacht — nicht nur die Schrittzahl */}
      <WerteGitter
        werte={[
          {
            label: 'Etagen',
            wert: heute?.floors != null ? String(Math.round(Number(heute.floors))) : '—',
            hinweis:
              schnittEtagen != null && heute?.floors != null
                ? `Ø ${Math.round(schnittEtagen)}`
                : undefined,
          },
          {
            label: 'Strecke',
            wert: schrittdistanzKm != null ? schrittdistanzKm.toFixed(1) : '—',
            einheit: 'km',
            hinweis:
              heute?.distanceMeters != null && Number(heute.distanceMeters) / 1000 > (schrittdistanzKm ?? 0) * 1.3
                ? `${(Number(heute.distanceMeters) / 1000).toFixed(1)} km mit Sport`
                : 'aus Schritten',
          },
          {
            label: 'Aktive kcal',
            wert: heute?.activeCalories != null ? zahl(Number(heute.activeCalories)) : '—',
            hinweis:
              heute?.totalCalories != null
                ? `${zahl(Number(heute.totalCalories))} gesamt`
                : undefined,
          },
          {
            label: 'Bester Tag',
            wert: besteTag?.steps != null ? zahl(Number(besteTag.steps)) : '—',
            hinweis: besteTag ? kurzDatum(besteTag.date) : undefined,
          },
        ]}
      />

      {/* 2 — Letzte 7 Tage */}
      <Abschnitt titel="Letzte 7 Tage" hinweis="Tag antippen für Details">
        <Card className="space-y-2 p-4">
          <VerlaufsDiagramm
            punkte={letzte7.map((t) => ({ datum: t.date, wert: t.steps ?? null }))}
            sollBand={null}
            gleitendesBand={{ fenster: regelnFuer('schritte', null).gleitend ?? 5 }}
            bewerten={(w) =>
              regelnFuer('schritte', mittel(letzte7.map((t) => t.steps))).bewerten(
                w,
                mittel(letzte7.map((t) => t.steps)),
              )
            }
            formatieren={(v) => zahl(v)}
            hoehe={120}
            titel="Schritte"
          />
        </Card>
        <WochenListe
          zeilen={[...letzte7].reverse().map((t) => ({ datum: t.date }))}
          spalten={[
            {
              titel: 'Schritte',
              wert: (d) => {
                const s = letzte7.find((x) => x.date === d)?.steps;
                return s != null ? zahl(Number(s)) : '—';
              },
            },
            {
              titel: 'Etagen',
              wert: (d) => {
                const f = letzte7.find((x) => x.date === d)?.floors;
                return f != null ? String(Math.round(Number(f))) : '—';
              },
            },
          ]}
          onTag={setTagOffen}
        />
      </Abschnitt>

      {/* 3 — Letzte 30 Tage */}
      <Abschnitt
        titel="Letzte 30 Tage"
        hinweis={summeSchritte ? `${zahl(summeSchritte)} Schritte` : undefined}
      >
        <Card className="space-y-2 p-4">
          <div className="flex items-center justify-between">
            <p className="text-[12px] font-semibold text-[var(--ink)]">Schritte</p>
            <button
              type="button"
              onClick={() => setDetail('schritte')}
              className="text-[11px] font-semibold text-[var(--accent)]"
            >
              Details
            </button>
          </div>
          <VerlaufsDiagramm
            punkte={tage.map((t) => ({ datum: t.date, wert: t.steps ?? null }))}
            sollBand={null}
            gleitendesBand={{ fenster: regelnFuer('schritte', null).gleitend ?? 5 }}
            bewerten={(w) => regelnFuer('schritte', schnittSchritte).bewerten(w, schnittSchritte)}
            formatieren={(v) => zahl(v)}
            hoehe={130}
            titel="Schritte"
          />
        </Card>

        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {[
            { label: 'Ø Schritte', wert: schnittSchritte != null ? zahl(schnittSchritte) : '—' },
            { label: 'Ø Etagen', wert: schnittEtagen != null ? zahl(schnittEtagen) : '—' },
            { label: 'Bester Tag', wert: besteTag?.steps != null ? zahl(Number(besteTag.steps)) : '—' },
            {
              label: 'Ø Distanz',
              wert: schnittSchritte != null ? `${((schnittSchritte * 0.75) / 1000).toFixed(1)} km` : '—',
            },
          ].map((k) => (
            <Card key={k.label} className="p-3">
              <p className="text-[9.5px] font-semibold uppercase tracking-[0.1em] text-[var(--muted)]">
                {k.label}
              </p>
              <p className="mt-0.5 text-[16px] font-semibold tabular-nums text-[var(--ink)]">{k.wert}</p>
            </Card>
          ))}
        </div>

        {summeEtagen > 0 && (
          <p className="text-[11.5px] leading-relaxed text-[var(--muted)]">
            Insgesamt {zahl(summeSchritte)} Schritte und {zahl(summeEtagen)} Etagen im Zeitraum.
          </p>
        )}
      </Abschnitt>

      {detail === 'schritte' && (
        <KennzahlSheet
          def={{
            key: 'schritte',
            titel: 'Schritte',
            format: (v) => zahl(v),
            hoeherBesser: true,
            art: 'schritte',
            hinweis: 'Alltagsbewegung pro Tag.',
          }}
          punkte={tage.map((t) => ({ datum: t.date, wert: t.steps ?? null }))}
          onClose={() => setDetail(null)}
        />
      )}
      {detail === 'etagen' && (
        <KennzahlSheet
          def={{
            key: 'etagen',
            titel: 'Etagen',
            hoeherBesser: true,
            art: 'etagen',
            hinweis: 'Erstiegene Etagen pro Tag.',
          }}
          punkte={tage.map((t) => ({ datum: t.date, wert: t.floors ?? null }))}
          onClose={() => setDetail(null)}
        />
      )}
      {tagOffen && (() => {
        const t = tage.find((x) => x.date === tagOffen);
        return t ? (
          <Tagesdetail
            tag={t}
            aktivitaeten={daten.aktivitaeten}
            fokus="bewegung"
            onClose={() => setTagOffen(null)}
          />
        ) : null;
      })()}
    </div>
  );
}

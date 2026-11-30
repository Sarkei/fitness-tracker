/**
 * Health: Schlaf.
 *
 * Aufbau nach Tims Vorgabe (Vorbild für alle vier Bereiche):
 *   1. heute groß im Vordergrund,
 *   2. letzte 7 Nächte als Diagramm UND anklickbare Liste,
 *   3. letzte 30 Nächte für den Verlauf.
 * Kein Zeitraum-Filter mehr — die Seite zeigt immer alle drei Tiefen.
 */

import { useMemo, useState } from 'react';
import { Moon } from 'lucide-react';
import { Card } from '@/src/simple/ui';
import { WellnessToolbar, useWellness } from './WellnessProvider';
import { KennzahlSheet } from './KennzahlSheet';
import { Tagesdetail } from './Tagesdetail';
import VerlaufsDiagramm from './VerlaufsDiagramm';
import { Abschnitt, TagesHero, WerteGitter, WochenListe } from './HealthBausteine';
import { regelnFuer } from '@/src/lib/wellnessBewertung';
import { mittel, schlafBewertung, schlafFarben, schlafStufe, schlafStunden, stundenAlsHHMM } from '@/src/lib/wellness';

export default function WellnessSchlaf() {
  const { daten } = useWellness();
  /** Immer die volle Reihe: heute, 7 Tage und 30 Tage aus derselben Quelle. */
  const tage = daten.trendTage ?? daten.tage;
  const [detail, setDetail] = useState<'dauer' | 'score' | null>(null);
  const [tagOffen, setTagOffen] = useState<string | null>(null);

  /** Neueste Nacht mit Wert — heute kann noch leer sein. */
  const nacht = useMemo(() => [...tage].reverse().find((t) => t.sleepSecs != null) ?? null, [tage]);
  const letzte7 = useMemo(() => tage.slice(-7), [tage]);

  const dauerReihe = tage.map((t) => schlafStunden(t.sleepSecs));
  const scoreReihe = tage.map((t) => (t.sleepScore != null ? Number(t.sleepScore) : null));
  const mitWert = dauerReihe.filter((v): v is number => v != null);

  const oDauer = mittel(mitWert);
  const oScore = mittel(scoreReihe.filter((v): v is number => v != null));
  const guteNaechte = mitWert.filter((v) => v >= 7).length;
  const zuKurz = mitWert.filter((v) => v < 6).length;

  if (!daten.verfuegbar.schlaf && !nacht) {
    return (
      <div className="space-y-4">
        <WellnessToolbar />
        <Card className="p-5">
          <p className="text-sm text-[var(--muted)]">
            Für diesen Zeitraum liegen keine Schlafdaten vor. Die Uhr muss den Schlaf
            aufgezeichnet und hochgeladen haben.
          </p>
        </Card>
      </div>
    );
  }

  const dauerHeute = nacht ? schlafStunden(nacht.sleepSecs) : null;
  const scoreHeute = nacht?.sleepScore != null ? Number(nacht.sleepScore) : null;
  const urteil = scoreHeute != null ? schlafBewertung(scoreHeute) : null;
  const phasenDa = letzte7.some((t) => t.deepSecs != null || t.remSecs != null);

  return (
    <div className="space-y-6">
      <WellnessToolbar />

      {/* 1 — Heute */}
      <TagesHero
        titel="Schlaf"
        icon={<Moon className="h-3.5 w-3.5" />}
        wert={dauerHeute != null ? stundenAlsHHMM(dauerHeute) : '—'}
        einheit={dauerHeute != null ? 'h' : undefined}
        zusatz={
          scoreHeute != null
            ? `Score ${scoreHeute}${urteil ? ` · ${urteil}` : ''}`
            : 'Noch keine Nacht aufgezeichnet'
        }
        farbe={scoreHeute != null && scoreHeute < 60 ? 'var(--warn)' : 'var(--accent)'}
      />

      {/* Alle Werte der letzten Nacht — Dauer und Score allein sagen zu wenig */}
      <WerteGitter
        werte={[
          {
            label: 'Tiefschlaf',
            wert: nacht?.deepSecs != null ? (stundenAlsHHMM(Number(nacht.deepSecs) / 3600) ?? '—') : '—',
            einheit: 'h',
            hinweis:
              nacht?.deepSecs != null && dauerHeute
                ? `${Math.round((Number(nacht.deepSecs) / 3600 / dauerHeute) * 100)} % der Nacht`
                : undefined,
          },
          {
            label: 'REM',
            wert: nacht?.remSecs != null ? (stundenAlsHHMM(Number(nacht.remSecs) / 3600) ?? '—') : '—',
            einheit: 'h',
            hinweis:
              nacht?.remSecs != null && dauerHeute
                ? `${Math.round((Number(nacht.remSecs) / 3600 / dauerHeute) * 100)} % der Nacht`
                : undefined,
          },
          {
            label: 'Leichtschlaf',
            wert: nacht?.lightSecs != null ? (stundenAlsHHMM(Number(nacht.lightSecs) / 3600) ?? '—') : '—',
            einheit: 'h',
            hinweis:
              nacht?.lightSecs != null && dauerHeute
                ? `${Math.round((Number(nacht.lightSecs) / 3600 / dauerHeute) * 100)} % der Nacht`
                : undefined,
          },
          {
            label: 'Wach',
            wert: nacht?.awakeSecs != null ? String(Math.round(Number(nacht.awakeSecs) / 60)) : '—',
            einheit: 'min',
            hinweis: nacht?.awakeSecs != null ? 'in der Nacht' : undefined,
            farbe: nacht?.awakeSecs != null && Number(nacht.awakeSecs) > 3600 ? 'var(--warn)' : undefined,
          },
        ]}
      />

      {/* Phasen der letzten Nacht als gestapelter Balken — ein Bild statt vier Zahlen */}
      {nacht?.deepSecs != null && (
        <Card className="space-y-2.5 p-4">
          <p className="text-[12px] font-semibold text-[var(--ink)]">Schlafphasen der letzten Nacht</p>
          {(() => {
            const teile = [
              { label: 'Tief', wert: Number(nacht.deepSecs ?? 0), farbe: '#1f6b4a' },
              { label: 'REM', wert: Number(nacht.remSecs ?? 0), farbe: '#4d9f6b' },
              { label: 'Leicht', wert: Number(nacht.lightSecs ?? 0), farbe: '#9cc7ae' },
            ];
            const gesamt = teile.reduce((a, t) => a + t.wert, 0) || 1;
            return (
              <>
                <div className="flex h-7 w-full overflow-hidden rounded-lg">
                  {teile.map((t) => (
                    <div
                      key={t.label}
                      style={{ width: `${(t.wert / gesamt) * 100}%`, background: t.farbe }}
                      title={`${t.label}: ${stundenAlsHHMM(t.wert / 3600) ?? '—'} h`}
                    />
                  ))}
                </div>
                <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px]">
                  {teile.map((t) => (
                    <span key={t.label} className="inline-flex items-center gap-1.5">
                      <span
                        className="inline-block h-2 w-2 rounded-full"
                        style={{ background: t.farbe }}
                      />
                      <span className="text-[var(--muted)]">{t.label}</span>
                      <span className="font-semibold tabular-nums text-[var(--ink)]">
                        {Math.round((t.wert / gesamt) * 100)} %
                      </span>
                    </span>
                  ))}
                </div>
                <p className="text-[10.5px] leading-relaxed text-[var(--muted)]">
                  Richtwerte: Tiefschlaf 15–25 %, REM 20–25 %, Leichtschlaf 45–60 %.
                </p>
              </>
            );
          })()}
        </Card>
      )}

      {/* 2 — Letzte 7 Nächte: Diagramm, Phasen, anklickbare Liste */}
      <Abschnitt titel="Letzte 7 Nächte" hinweis="Tag antippen für Details">
        <Card className="space-y-2 p-4">
          <VerlaufsDiagramm
            punkte={letzte7.map((t) => ({ datum: t.date, wert: schlafStunden(t.sleepSecs) }))}
            sollBand={regelnFuer('schlafStunden', null).band ?? null}
            gleitendesBand={{ fenster: regelnFuer('schlafStunden', null).gleitend ?? 7 }}
            bewerten={(w) => regelnFuer('schlafStunden', null).bewerten(w, null)}
            formatieren={(v) => stundenAlsHHMM(v)}
            hoehe={120}
            einheit="h"
            titel="Schlafdauer"
          />
        </Card>

        <WochenListe
          zeilen={[...letzte7].reverse().map((t) => ({ datum: t.date }))}
          spalten={[
            {
              titel: 'Dauer',
              wert: (d) => {
                const s = schlafStunden(letzte7.find((x) => x.date === d)?.sleepSecs);
                return s != null ? stundenAlsHHMM(s) : '—';
              },
            },
            {
              titel: 'Score',
              wert: (d) => {
                const t = letzte7.find((x) => x.date === d);
                return t?.sleepScore != null ? String(Math.round(Number(t.sleepScore))) : '—';
              },
            },
          ]}
          onTag={setTagOffen}
        />
      </Abschnitt>

      {/* 3 — Letzte 30 Nächte */}
      <Abschnitt
        titel="Letzte 30 Nächte"
        hinweis={mitWert.length ? `${mitWert.length} Nächte` : undefined}
      >
        <Card className="space-y-2 p-4">
          <div className="flex items-center justify-between">
            <p className="text-[12px] font-semibold text-[var(--ink)]">Schlafscore</p>
            <button
              type="button"
              onClick={() => setDetail('score')}
              className="text-[11px] font-semibold text-[var(--accent)]"
            >
              Details
            </button>
          </div>
          <VerlaufsDiagramm
            punkte={tage.map((t) => ({
              datum: t.date,
              wert: t.sleepScore != null ? Number(t.sleepScore) : null,
            }))}
            sollBand={regelnFuer('schlafScore', null).band ?? null}
            gleitendesBand={{ fenster: regelnFuer('schlafScore', null).gleitend ?? 7 }}
            bewerten={(w) => regelnFuer('schlafScore', null).bewerten(w, null)}
            formatieren={(v) => String(Math.round(v))}
            hoehe={110}
            titel="Schlafscore"
          />
        </Card>

        <div className="grid grid-cols-3 gap-2">
          {[
            { label: 'Ø Dauer', wert: oDauer != null ? stundenAlsHHMM(oDauer) : '—' },
            { label: 'Ø Score', wert: oScore != null ? String(Math.round(oScore)) : '—' },
            { label: '≥ 7 h', wert: `${guteNaechte}` },
          ].map((k) => (
            <Card key={k.label} className="p-3">
              <p className="text-[9.5px] font-semibold uppercase tracking-[0.1em] text-[var(--muted)]">
                {k.label}
              </p>
              <p className="mt-0.5 text-[17px] font-semibold tabular-nums text-[var(--ink)]">{k.wert}</p>
            </Card>
          ))}
        </div>

        {zuKurz > 0 && (
          <p className="text-[11.5px] leading-relaxed text-[var(--muted)]">
            {zuKurz} {zuKurz === 1 ? 'Nacht war' : 'Nächte waren'} unter 6 Stunden — dort fehlt
            Erholung, nicht nur Schlafzeit.
          </p>
        )}

        {/* Nacht für Nacht: anklickbare Liste über den ganzen Zeitraum */}
        <div className="overflow-hidden rounded-2xl border border-[var(--line)]">
          <div className="max-h-72 overflow-y-auto">
            <table className="w-full text-[12px]">
              <thead className="sticky top-0 bg-[var(--card-bg)] text-[9.5px] uppercase tracking-[0.1em] text-[var(--muted)]">
                <tr>
                  <th className="px-3 py-2 text-left font-semibold">Nacht</th>
                  <th className="px-3 py-2 text-right font-semibold">Dauer</th>
                  <th className="px-3 py-2 text-right font-semibold">Score</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--line)]">
                {[...tage]
                  .reverse()
                  .filter((t) => schlafStunden(t.sleepSecs) != null)
                  .map((t) => {
                    const f = schlafFarben(schlafStufe(t.sleepScore));
                    return (
                      <tr
                        key={t.date}
                        onClick={() => setTagOffen(t.date)}
                        className="cursor-pointer transition hover:bg-[var(--surface-2)]"
                      >
                        <td className="px-3 py-1.5 text-[var(--muted)]">{t.date.split('-').reverse().join('.')}</td>
                        <td className="px-3 py-1.5 text-right tabular-nums">
                          {stundenAlsHHMM(schlafStunden(t.sleepSecs))} h
                        </td>
                        <td className="px-3 py-1.5 text-right">
                          <span className={`inline-block rounded-md border px-2 py-0.5 text-[10.5px] font-semibold ${f.bg} ${f.text} ${f.rand}`}>
                            {t.sleepScore != null ? Math.round(Number(t.sleepScore)) : '—'}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
              </tbody>
            </table>
          </div>
        </div>
      </Abschnitt>

      {detail === 'dauer' && (
        <KennzahlSheet
          def={{
            key: 'dauer',
            titel: 'Schlafdauer',
            einheit: 'h',
            format: (v) => v.toFixed(1),
            hoeherBesser: true,
            art: 'schlafStunden',
            hinweis: 'Nacht für Nacht. Unter 7 Stunden gilt als zu kurz.',
          }}
          punkte={tage.map((t) => ({ datum: t.date, wert: schlafStunden(t.sleepSecs) }))}
          onClose={() => setDetail(null)}
        />
      )}
      {detail === 'score' && (
        <KennzahlSheet
          def={{
            key: 'score',
            titel: 'Schlafscore',
            format: (v) => String(Math.round(v)),
            hoeherBesser: true,
            art: 'schlafScore',
            hinweis: 'Qualität der Nacht: 80+ sehr gut, unter 40 schlecht.',
          }}
          punkte={tage.map((t) => ({
            datum: t.date,
            wert: t.sleepScore != null ? Number(t.sleepScore) : null,
          }))}
          onClose={() => setDetail(null)}
        />
      )}
      {tagOffen && (() => {
        const t = tage.find((x) => x.date === tagOffen);
        return t ? (
          <Tagesdetail
            tag={t}
            aktivitaeten={daten.aktivitaeten}
            fokus="schlaf"
            onClose={() => setTagOffen(null)}
          />
        ) : null;
      })()}
    </div>
  );
}

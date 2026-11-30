/**
 * Wellness: Schlaf. Nur Schlaf: Dauer, Score, Verlauf, Tagesliste.
 */

import { useEffect, useState } from 'react';
import { Moon } from 'lucide-react';
import { api } from '@/src/lib/api';
import { Card, Sparkline } from '@/src/simple/ui';
import { WellnessToolbar, useWellness } from './WellnessProvider';
import { KennzahlSheet, KlickKachel } from './KennzahlSheet';
import { Tagesdetail, TagesZeile } from './Tagesdetail';
import { alsHHMM, mittel, schlafBewertung, schlafFarben, schlafStufe, schlafStunden, stundenAlsHHMM } from '@/src/lib/wellness';

export default function WellnessSchlaf() {
  const { daten, zeitraum } = useWellness();
  const tage = daten.tage;
  /** Diagramme und Detail-Sheets: immer mind. 7 Tage, auch bei "Heute". */
  const trendTage = daten.trendTage ?? tage;

  /*
   * Tabelle "Nacht fuer Nacht" immer ueber 30 Naechte.
   *
   * Sie hing am Zeitraum-Filter — bei "Heute" blieb deshalb eine einzige Zeile
   * stehen. Die Bewertungen sollen aber unabhaengig vom Filter ablesbar sein.
   */
  const [historie, setHistorie] = useState<Array<{
    date: string;
    sleepSecs?: number | null;
    sleepScore?: number | null;
  }>>([]);

  useEffect(() => {
    let abgebrochen = false;
    api<{ tage?: Array<{ date: string; sleepSecs?: number | null; sleepScore?: number | null }> }>(
      '/api/integrations/intervals/wellness?days=30',
    )
      .then((r) => {
        if (abgebrochen) return;
        const liste = Array.isArray(r.tage) ? r.tage : [];
        setHistorie(liste.filter((t) => t.sleepSecs != null && t.sleepSecs > 0));
      })
      .catch(() => {});
    return () => {
      abgebrochen = true;
    };
  }, []);

  /**
   * Anzahl der Felder in "Letzte Naechte": bei Heute/7 Tagen genau 7 (ohne
   * Scrollen), bei groesseren Zeitraeumen entsprechend mehr.
   */
  const anzahlNaechte = zeitraum <= 7 ? 7 : zeitraum;

  /** Fuer die Tabelle: 30 Naechte, sonst der gefilterte Zeitraum. */
  const tabellenTage = historie.length ? historie : tage;
  /** Bei "Heute" gibt es keine Serie — dann nur reelle Werte der letzten Nacht. */
  const nurHeute = zeitraum === 1;
  const [detail, setDetail] = useState<'dauer' | 'score' | null>(null);
  const [tagOffen, setTagOffen] = useState<string | null>(null);

  const naechte = tage.map((t) => t.sleepSecs);
  const reihe = naechte.map((s) => schlafStunden(s) ?? 0);
  const schnitt = mittel(reihe.filter((v) => v > 0));
  /*
   * Beide „Heute"-Werte kommen aus `trendTage` (mindestens sieben Tage), nicht
   * aus dem gefilterten Zeitraum: frueh am Morgen hat der heutige Tag oft noch
   * keinen Schlafwert, und mit `tage` waeren die Kacheln dann leer.
   */
  const letzteNachtSek = [...trendTage].reverse().find((t) => t.sleepSecs)?.sleepSecs ?? null;
  const scores = tage.map((t) => t.sleepScore).filter((s): s is number => s != null);
  const scoreSchnitt = mittel(scores);
  const scoreHeute = [...trendTage].reverse().find((t) => t.sleepScore != null)?.sleepScore ?? null;

  /*
   * Schlafphasen: Garmin teilt die Nacht in Tief-, REM-, Leichtschlaf und Wachzeit.
   * Intervals liefert sie nicht — fehlen sie, bleibt der Block ausgeblendet.
   */
  const phasenReihe = tage.map((t) => ({
    datum: t.date,
    tief: t.deepSecs != null ? t.deepSecs / 3600 : null,
    rem: t.remSecs != null ? t.remSecs / 3600 : null,
    leicht: t.lightSecs != null ? t.lightSecs / 3600 : null,
    wach: t.awakeSecs != null ? t.awakeSecs / 60 : null,
  }));
  const letztePhasen = [...phasenReihe].reverse().find((p) => p.tief != null || p.rem != null) ?? null;
  const phaseSchnitt = (feld: 'tief' | 'rem' | 'leicht' | 'wach') => {
    const werte = phasenReihe.map((p) => p[feld]).filter((v): v is number => v != null && v > 0);
    return werte.length ? werte.reduce((a, b) => a + b, 0) / werte.length : null;
  };
  /*
   * Bei 7/14/30/90 Tagen zeigen die Phasen den Durchschnitt, nicht die letzte
   * Nacht — sonst stuende ein Einzelwert mitten in einer Mehrtagesansicht.
   */
  const phasenAnzeige = nurHeute
    ? letztePhasen
    : (() => {
        const tief = phaseSchnitt('tief');
        const rem = phaseSchnitt('rem');
        const leicht = phaseSchnitt('leicht');
        const wach = phaseSchnitt('wach');
        if (tief == null && rem == null && leicht == null) return null;
        return { datum: '', tief, rem, leicht, wach };
      })();
  const hatPhasen = phasenAnzeige != null;

  const gut = reihe.filter((v) => v >= 7 && v > 0).length;
  const mittelWert = reihe.filter((v) => v >= 6 && v < 7).length;
  const schlecht = reihe.filter((v) => v > 0 && v < 6).length;

  if (!daten.verfuegbar.schlaf) {
    return (
      <div className="space-y-4">
        <WellnessToolbar />
        <Card className="p-5">
          <p className="text-sm text-[var(--text-muted)]">Für diesen Zeitraum liegen keine Schlafdaten vor.</p>
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <WellnessToolbar />

      {/*
        Bei "Heute" gibt es nur zwei Werte (Dauer, Score). Die laufen dann je
        ueber die volle Breite — vorher standen sie in einem 4er-Raster halb
        leer nebeneinander.
      */}
      {/*
        Zwei Kacheln ueber die volle Breite: Dauer und Score je zur Haelfte.
        Darunter die vier Phasen je zu einem Viertel — jede Zeile spannt den
        ganzen Bereich.
      */}
      {/*
        Tims Vorgabe: bei 7/14/30/90 ausschliesslich Durchschnitte, kein
        Tageswert daneben. Bei „Heute" bleibt es der reine Tageswert.
      */}
      <div className="grid grid-cols-2 gap-3">
        <KlickKachel
          label={nurHeute ? 'Letzte Nacht' : 'Ø Schlafdauer'}
          value={
            nurHeute
              ? (alsHHMM(letzteNachtSek) ?? '—')
              : schnitt != null
                ? (stundenAlsHHMM(schnitt) ?? '—')
                : '—'
          }
          unit="h"
          hint={nurHeute ? 'geschlafen' : `${naechte.filter((s) => s).length} Nächte`}
          onClick={() => setDetail('dauer')}
        />
        {!nurHeute && (
          <KlickKachel
            label="Zu kurz (unter 6 h)"
            value={schlecht}
            unit={`von ${reihe.filter((v) => v > 0).length}`}
            hint="Nächte"
            onClick={() => setDetail('dauer')}
          />
        )}
        <KlickKachel
          label={nurHeute ? 'Schlafscore' : 'Ø Schlafscore'}
          value={
            (nurHeute ? scoreHeute : scoreSchnitt) != null
              ? Math.round((nurHeute ? scoreHeute : scoreSchnitt) as number)
              : '—'
          }
          hint={
            (nurHeute ? scoreHeute : scoreSchnitt) != null
              ? schlafBewertung((nurHeute ? scoreHeute : scoreSchnitt) as number)
              : 'kein Score'
          }
          onClick={() => setDetail('score')}
        />
        {!nurHeute && (
          <KlickKachel
            label={`Nächte ≥ 7 h`}
            value={gut}
            unit={`von ${reihe.filter((v) => v > 0).length}`}
            hint="ausreichend"
            onClick={() => setDetail('dauer')}
          />
        )}
      </div>

      {/* Schlafphasen der letzten Nacht — Kacheln oben, Balken darunter */}
      {hatPhasen && (
        <>
          {/* Vier Phasen nebeneinander, je ein Viertel der Breite.
              Kurze Labels, damit sie auf schmalen Handys einzeilig bleiben. */}
          <div className="grid grid-cols-4 gap-2 sm:gap-3">
            <KlickKachel
              label="Tief"
              value={phasenAnzeige?.tief != null ? (stundenAlsHHMM(phasenAnzeige.tief) ?? '—') : '—'}
              unit="h"
              onClick={() => setDetail('dauer')}
            />
            <KlickKachel
              label="REM"
              value={phasenAnzeige?.rem != null ? (stundenAlsHHMM(phasenAnzeige.rem) ?? '—') : '—'}
              unit="h"
              onClick={() => setDetail('dauer')}
            />
            <KlickKachel
              label="Leicht"
              value={phasenAnzeige?.leicht != null ? (stundenAlsHHMM(phasenAnzeige.leicht) ?? '—') : '—'}
              unit="h"
              onClick={() => setDetail('dauer')}
            />
            <KlickKachel
              label="Wach"
              value={phasenAnzeige?.wach != null ? Math.round(phasenAnzeige.wach) : '—'}
              unit="min"
              onClick={() => setDetail('dauer')}
            />
          </div>

          <Card className="space-y-3 p-5">
            <div className="flex items-center gap-2">
              <Moon className="h-3.5 w-3.5 text-[var(--simple-accent)]" />
              <p className="text-[12.5px] font-semibold text-[var(--foreground)]">
                {nurHeute ? 'Schlafphasen der letzten Nacht' : 'Schlafphasen im Schnitt'}
              </p>
            </div>
            {(() => {
              const p = phasenAnzeige;
              if (!p) return null;
              const teile = [
                { label: 'Tief', wert: p.tief ?? 0, farbe: '#1f6b4a' },
                { label: 'REM', wert: p.rem ?? 0, farbe: '#4d9f6b' },
                { label: 'Leicht', wert: p.leicht ?? 0, farbe: '#9cc7ae' },
              ];
              const gesamt = teile.reduce((a, t) => a + t.wert, 0) || 1;
              return (
                <>
                  {/* Gestapelter Balken: Anteile auf einen Blick */}
                  <div className="flex h-7 w-full overflow-hidden rounded-lg">
                    {teile.map((t) => (
                      <div
                        key={t.label}
                        style={{ width: `${(t.wert / gesamt) * 100}%`, background: t.farbe }}
                        title={`${t.label}: ${stundenAlsHHMM(t.wert) ?? t.wert.toFixed(1)} h`}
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
                        <span className="text-[var(--text-muted)]">{t.label}</span>
                        <span className="font-semibold tabular-nums">
                          {stundenAlsHHMM(t.wert) ?? t.wert.toFixed(1)} h · {Math.round((t.wert / gesamt) * 100)} %
                        </span>
                      </span>
                    ))}
                  </div>
                  <p className="text-[10.5px] leading-relaxed text-[var(--text-muted)]">
                    Richtwerte: Tiefschlaf 15–25 %, REM 20–25 %, Leichtschlaf 45–60 % der Nacht.
                  </p>
                </>
              );
            })()}
          </Card>

          {/* Verlauf je Phase — nur bei Mehrtaegesansicht sinnvoll */}
          {!nurHeute && (
          <Card className="space-y-3 p-5">
            <p className="text-[12.5px] font-semibold text-[var(--foreground)]">
              Phasen im Verlauf
            </p>
            <div className="space-y-2">
              {[
                { label: 'Tiefschlaf', feld: 'tief' as const, farbe: '#1f6b4a' },
                { label: 'REM', feld: 'rem' as const, farbe: '#4d9f6b' },
                { label: 'Leichtschlaf', feld: 'leicht' as const, farbe: '#9cc7ae' },
              ].map(({ label, feld, farbe }) => {
                const schnittPhase = phaseSchnitt(feld);
                return (
                  <div key={feld} className="flex items-center gap-3">
                    <span className="w-24 shrink-0 text-[11px] text-[var(--text-muted)]">{label}</span>
                    <div className="min-w-0 flex-1">
                      <Sparkline
                        values={phasenReihe.map((p) => p[feld] ?? 0)}
                        height={36}
                        color={farbe}
                        einheit="h"
                        achseAlsHHMM
                      />
                    </div>
                    <span className="w-14 shrink-0 text-right text-[11px] font-semibold tabular-nums">
                      {schnittPhase != null ? `${stundenAlsHHMM(schnittPhase) ?? schnittPhase.toFixed(1)} h` : '—'}
                    </span>
                  </div>
                );
              })}
            </div>
            <p className="text-[10.5px] text-[var(--text-muted)]">
              Ø über die Nächte mit Messung. Leere Nächte zählen nicht mit.
            </p>
          </Card>
          )}
        </>
      )}

      {!nurHeute && (
      <Card className="space-y-2 p-5">
        <div className="flex items-center gap-2">
          <Moon className="h-3.5 w-3.5 text-[var(--simple-accent)]" />
          <p className="text-[12.5px] font-semibold text-[var(--foreground)]">Schlafdauer im Verlauf</p>
        </div>
        <Sparkline values={reihe} height={90} einheit="h" achseAlsHHMM />
      </Card>
      )}

      {!nurHeute && (
      <Card className="space-y-2 p-5">
        <p className="text-[12.5px] font-semibold text-[var(--foreground)]">Verteilung</p>
        <div className="space-y-1.5">
          {[
            { label: '≥ 7 h ausreichend', wert: gut, farbe: 'var(--simple-accent)' },
            { label: '6–7 h knapp', wert: mittelWert, farbe: '#d98a2b' },
            { label: '< 6 h zu kurz', wert: schlecht, farbe: '#dc5a4a' },
          ].map((z) => {
            const gesamt = gut + mittelWert + schlecht || 1;
            return (
              <div key={z.label} className="space-y-1">
                <div className="flex justify-between text-[11.5px]">
                  <span className="text-[var(--text-muted)]">{z.label}</span>
                  <span className="font-semibold tabular-nums text-[var(--foreground)]">{z.wert}</span>
                </div>
                <div className="h-1.5 overflow-hidden rounded-full bg-[var(--border-muted)]">
                  <div
                    className="h-full rounded-full"
                    style={{ width: `${(z.wert / gesamt) * 100}%`, background: z.farbe }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </Card>
      )}

      {tagOffen && (() => {
        /*
         * Nachschlagen in der 30-Tage-Historie, nicht in `tage`: bei „Heute"
         * enthaelt `tage` nur einen Tag, der Klick auf eine der sieben Naechte
         * lief sonst ins Leere.
         */
        const t = tabellenTage.find((x) => x.date === tagOffen);
        return t ? (
          <Tagesdetail
            tag={t as typeof tage[number]}
            aktivitaeten={daten.aktivitaeten}
            fokus="schlaf"
            onClose={() => setTagOffen(null)}
          />
        ) : null;
      })()}

      {detail === 'dauer' && (
        <KennzahlSheet
          def={{ key: 'dauer', titel: 'Schlafdauer', einheit: 'h', format: (v) => v.toFixed(1), hoeherBesser: true, art: 'schlafStunden',
            hinweis: 'Nacht für Nacht. Unter 7 Stunden gilt als zu kurz.' }}
          punkte={trendTage.map((t) => ({ datum: t.date, wert: schlafStunden(t.sleepSecs) }))}
          onClose={() => setDetail(null)}
        />
      )}
      {detail === 'score' && (
        <KennzahlSheet
          def={{ key: 'score', titel: 'Schlafscore', format: (v) => String(Math.round(v)), hoeherBesser: true, art: 'schlafScore',
            hinweis: 'Qualität der Nacht: 80+ sehr gut, unter 40 schlecht.' }}
          punkte={trendTage.map((t) => ({ datum: t.date, wert: t.sleepScore ?? null }))}
          onClose={() => setDetail(null)}
        />
      )}

      {/* Auf einen Blick: jede Nacht als farbige Box, grün = gut, rot = schlecht */}
      <Card className="p-5">
        <div className="mb-2 flex items-center justify-between">
          <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[var(--text-muted)]">
            Letzte 7 Nächte
          </p>
          <div className="flex items-center gap-2 text-[9px] text-[var(--text-muted)]">
            {[3, 2, 1, 0].map((stufe) => {
              const f = schlafFarben(stufe as 0 | 1 | 2 | 3);
              return (
                <span key={stufe} className={`inline-block h-2.5 w-2.5 rounded-sm ${f.bg} border ${f.rand}`} />
              );
            })}
          </div>
        </div>
        {/*
          Sieben Felder fuellen die Breite genau aus (je 1/7), alles darueber
          laesst sich waagerecht scrollen. Vorher wurden die Felder umgebrochen
          und liessen Luecken.

          min-w-max + w-[calc(100%/7)] sorgt dafuer, dass genau sieben in die
          Karte passen — unabhaengig vom gewaehlten Zeitraum.
        */}
        {/*
          Wie viele Naechte gezeigt werden:
            Heute / 7 Tage -> genau 7, ohne Scrollen (jedes Feld ein Siebtel)
            14/30/90 Tage -> entsprechend mehr, dann waagerecht scrollbar.
          So passt die Zeile bei kleinen Zeitraeumen exakt in die Karte.
        */}
        <div
          className={`-mx-1 flex gap-1.5 px-1 pb-1 ${
            anzahlNaechte > 7 ? 'overflow-x-auto [scrollbar-width:thin]' : ''
          }`}
        >
          {[...tabellenTage]
            .reverse()
            .filter((t) => schlafStunden(t.sleepSecs) != null)
            .slice(0, anzahlNaechte)
            .map((t) => {
              const stufe = schlafStufe(t.sleepScore);
              const f = schlafFarben(stufe);
              const [, monat, tagNr] = t.date.split('-');
              return (
                <button
                  key={t.date}
                  type="button"
                  onClick={() => setTagOffen(t.date)}
                  title={`${tagNr}.${monat}. · ${alsHHMM(t.sleepSecs) ?? schlafStunden(t.sleepSecs)?.toFixed(1)} h · Score ${
                    t.sleepScore != null ? Math.round(t.sleepScore) : '—'
                  }`}
                  className="flex shrink-0 flex-col items-center gap-1 transition hover:opacity-80"
                  style={{
                    width:
                      anzahlNaechte <= 7
                        ? 'calc((100% - 6 * 0.375rem) / 7)'
                        : 'calc((100% - 13 * 0.375rem) / 14)',
                  }}
                >
                  {/* Datum ausserhalb der Box — sonst stehen zwei nackte Zahlen uebereinander. */}
                  <span className="text-[9px] tabular-nums text-[var(--text-muted)]">
                    {tagNr}.{monat}.
                  </span>
                  <span
                    className={`flex h-8 w-full items-center justify-center rounded-md border text-[12px] font-semibold tabular-nums ${f.bg} ${f.text} ${f.rand}`}
                  >
                    {t.sleepScore != null ? Math.round(t.sleepScore) : '—'}
                  </span>
                </button>
              );
            })}
        </div>
      </Card>

      <Card className="p-5">
        <p className="mb-2 text-[10px] font-semibold uppercase tracking-[0.16em] text-[var(--text-muted)]">
          Nacht für Nacht · 30 Tage
        </p>
        {/* Scrollbar unsichtbar: sie lag über der rechten Spalte (Bewertung). */}
        <div className="max-h-80 overflow-y-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          <table className="w-full text-[12px]">
            <thead className="sticky top-0 bg-[var(--card-bg)] text-[10px] uppercase tracking-[0.1em] text-[var(--text-muted)]">
              <tr>
                <th className="py-1.5 text-left font-semibold">Datum</th>
                <th className="py-1.5 text-right font-semibold">Dauer</th>
                <th className="py-1.5 text-right font-semibold">Score</th>
                <th className="py-1.5 text-right font-semibold">Bewertung</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-muted)]">
              {[...tabellenTage].reverse().map((t) => {
                const h = schlafStunden(t.sleepSecs);
                if (h == null) return null;
                return (
                  <TagesZeile key={t.date} onClick={() => setTagOffen(t.date)}>
                    <td className="py-1.5 text-[var(--text-muted)]">{t.date}</td>
                    <td className="py-1.5 text-right tabular-nums">{alsHHMM(t.sleepSecs) ?? `${h.toFixed(1)}`} h</td>
                    <td className="py-1.5 text-right tabular-nums">
                      {t.sleepScore != null ? Math.round(t.sleepScore) : '—'}
                    </td>
                    <td className="py-1.5 text-right">
                      {(() => {
                        const stufe = schlafStufe(t.sleepScore);
                        const f = schlafFarben(stufe);
                        return (
                          <span
                            className={`inline-block rounded-md border px-2 py-0.5 text-[10.5px] font-semibold capitalize ${f.bg} ${f.text} ${f.rand}`}
                          >
                            {schlafBewertung(t.sleepScore)}
                          </span>
                        );
                      })()}
                    </td>
                  </TagesZeile>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}

/**
 * Health: Schlaf.
 *
 * Aufbau nach Tims Vorgabe (Vorbild für alle Bereiche):
 *   1. heute groß im Vordergrund,
 *   2. letzte 7 Nächte als Diagramm UND anklickbare Liste,
 *   3. letzte 30 Nächte für den Verlauf.
 * Kein Zeitraum-Filter mehr — die Seite zeigt immer alle drei Tiefen.
 *
 * Gestaltung: Schicht „Puls" (Kit-Bausteine, p-Klassen, Farben nur über
 * CSS-Variablen). Daten, Ableitungen und Handler sind unverändert.
 */

import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertCircle, Moon } from 'lucide-react';
import { WellnessToolbar, useWellness } from './WellnessProvider';
import { KennzahlSheet } from './KennzahlSheet';
import { Tagesdetail } from './Tagesdetail';
import VerlaufsDiagramm from './VerlaufsDiagramm';
import { regelnFuer } from '@/src/lib/wellnessBewertung';
import { mittel, schlafBewertung, schlafStufe, schlafStunden, stundenAlsHHMM } from '@/src/lib/wellness';
import {
  Abschnitt,
  Badge,
  Kapseln,
  Karte,
  Kennzahl,
  Knopf,
  Leer,
  Skelett,
  Zeile,
} from '@/src/components/kit/kit';

/** „12.02." — kurzes Datum als Datenstand. */
function kurzDatum(ymd?: string | null): string | null {
  const [, m, d] = String(ymd ?? '').slice(0, 10).split('-');
  return m && d ? `${d}.${m}.` : null;
}

/** Wochentag als Kapselbeschriftung. */
function tagKurz(ymd: string): string {
  const d = new Date(`${String(ymd).slice(0, 10)}T12:00:00`);
  if (Number.isNaN(d.getTime())) return String(ymd).slice(8, 10);
  return d.toLocaleDateString('de-DE', { weekday: 'short' });
}

/** Schlafstufe auf eine Badge-Tönung abbilden — die Zahl steht immer daneben. */
function schlafTon(score?: number | null): 'gut' | 'warn' | 'schlecht' | 'neutral' {
  const stufe = schlafStufe(score ?? null);
  if (stufe === 3 || stufe === 2) return 'gut';
  if (stufe === 1) return 'warn';
  if (stufe === 0) return 'schlecht';
  return 'neutral';
}

export default function WellnessSchlaf() {
  const { daten, laedt, neuLaden } = useWellness();
  const navigate = useNavigate();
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

  const quelleText = daten.quelle === 'garmin' ? 'Uhr (Garmin)' : 'Intervals.icu';

  /* Ladeform in der Gestalt der Seite: Held, Kacheln, Verlauf. */
  if (laedt && !nacht) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <Skelett hoehe={20} breite="30%" />
        <Skelett hoehe={140} radius={26} />
        <div className="p-raster p-raster--2">
          {[0, 1, 2, 3].map((i) => (
            <Skelett key={i} hoehe={78} />
          ))}
        </div>
        <Skelett hoehe={150} />
      </div>
    );
  }

  if (!daten.verfuegbar.schlaf && !nacht) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <Abschnitt titel="Heute" aktion={<WellnessToolbar />} />
        <Karte variante="gross">
          {daten.lastError ? (
            <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10 }}>
              <AlertCircle size={17} style={{ color: 'var(--danger)', flexShrink: 0, marginTop: 2 }} />
              <div>
                <p style={{ margin: 0, fontSize: 14, fontWeight: 620 }}>Schlafdaten nicht erreichbar</p>
                <p style={{ margin: '4px 0 0', fontSize: 13, lineHeight: 1.5, color: 'var(--muted)' }}>
                  {daten.lastError}
                </p>
                <Knopf variante="rand" onClick={neuLaden} style={{ marginTop: 12 }}>
                  Erneut versuchen
                </Knopf>
              </div>
            </div>
          ) : (
            <Leer
              symbol={<Moon size={20} />}
              titel="Noch keine Schlafdaten"
              text="Die Uhr muss die Nacht aufzeichnen und hochladen — dann stehen Dauer, Phasen und Score hier."
              aktion={
                <Knopf variante="voll" onClick={() => navigate('/profile')}>
                  Garmin verbinden
                </Knopf>
              }
            />
          )}
        </Karte>
      </div>
    );
  }

  const dauerHeute = nacht ? schlafStunden(nacht.sleepSecs) : null;
  const scoreHeute = nacht?.sleepScore != null ? Number(nacht.sleepScore) : null;
  const urteil = scoreHeute != null ? schlafBewertung(scoreHeute) : null;
  const phasenDa = letzte7.some((t) => t.deepSecs != null || t.remSecs != null);

  /* Schlafphasen als gestapelter Balken — ein Bild statt vier Zahlen.
     Drei Glut-Töne aus solar.css: Tief am sattesten, REM in der Mitte, Leicht am
     hellsten. Vorher war Leichtschlaf grau und REM trug denselben Ton wie Tief. */
  const phasen = nacht?.deepSecs != null
    ? [
        { label: 'Tief', wert: Number(nacht.deepSecs ?? 0), farbe: 'var(--a-schlaf-tief)' },
        { label: 'REM', wert: Number(nacht.remSecs ?? 0), farbe: 'var(--a-schlaf-rem)' },
        { label: 'Leicht', wert: Number(nacht.lightSecs ?? 0), farbe: 'var(--a-schlaf-leicht)' },
      ]
    : [];
  const phasenSumme = phasen.reduce((a, t) => a + t.wert, 0) || 1;

  const wochenKapseln = letzte7.map((t) => ({
    ymd: t.date,
    label: tagKurz(t.date),
    wert: schlafStunden(t.sleepSecs),
    istHeute: t.date === tage[tage.length - 1]?.date,
    titel: `${kurzDatum(t.date) ?? t.date}: ${stundenAlsHHMM(schlafStunden(t.sleepSecs)) ?? '—'} h`,
  }));

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <Abschnitt titel="Heute" aktion={<WellnessToolbar />} />

      {/* 1 — Heute: Dauer als Held-Kennzahl, Score als Einordnung */}
      <Karte variante="gross">
        <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12 }}>
          <Kennzahl
            held
            label="Schlafdauer · letzte Nacht"
            wert={dauerHeute != null ? stundenAlsHHMM(dauerHeute) : '—'}
            einheit={dauerHeute != null ? 'h' : undefined}
            fuss={
              scoreHeute != null
                ? `Score ${scoreHeute}${urteil ? ` · ${urteil}` : ''}`
                : 'Noch keine Nacht aufgezeichnet'
            }
          />
          <Badge ton={schlafTon(scoreHeute)}>
            <Moon size={11} aria-hidden />
            {scoreHeute != null ? `${scoreHeute} Punkte` : 'kein Score'}
          </Badge>
        </div>
        <p style={{ margin: '14px 0 0', fontSize: 12, color: 'var(--muted)' }}>
          {quelleText} · Datenstand {kurzDatum(nacht?.date) ?? 'unbekannt'}
        </p>
      </Karte>

      {/* Alle Werte der letzten Nacht — Dauer und Score allein sagen zu wenig */}
      <div className="p-raster p-raster--2">
        <Karte>
          <Kennzahl
            label="Tiefschlaf"
            wert={nacht?.deepSecs != null ? (stundenAlsHHMM(Number(nacht.deepSecs) / 3600) ?? '—') : '—'}
            einheit="h"
            fuss={
              nacht?.deepSecs != null && dauerHeute
                ? `${Math.round((Number(nacht.deepSecs) / 3600 / dauerHeute) * 100)} % der Nacht`
                : 'von der Uhr nicht geliefert'
            }
          />
        </Karte>
        <Karte>
          <Kennzahl
            label="REM"
            wert={nacht?.remSecs != null ? (stundenAlsHHMM(Number(nacht.remSecs) / 3600) ?? '—') : '—'}
            einheit="h"
            fuss={
              nacht?.remSecs != null && dauerHeute
                ? `${Math.round((Number(nacht.remSecs) / 3600 / dauerHeute) * 100)} % der Nacht`
                : 'von der Uhr nicht geliefert'
            }
          />
        </Karte>
        <Karte>
          <Kennzahl
            label="Leichtschlaf"
            wert={nacht?.lightSecs != null ? (stundenAlsHHMM(Number(nacht.lightSecs) / 3600) ?? '—') : '—'}
            einheit="h"
            fuss={
              nacht?.lightSecs != null && dauerHeute
                ? `${Math.round((Number(nacht.lightSecs) / 3600 / dauerHeute) * 100)} % der Nacht`
                : 'von der Uhr nicht geliefert'
            }
          />
        </Karte>
        <Karte>
          <Kennzahl
            label="Wach"
            wert={nacht?.awakeSecs != null ? String(Math.round(Number(nacht.awakeSecs) / 60)) : '—'}
            einheit="min"
            fuss={
              nacht?.awakeSecs == null
                ? 'von der Uhr nicht geliefert'
                : Number(nacht.awakeSecs) > 3600
                  ? 'viel wach in der Nacht'
                  : 'in der Nacht'
            }
            farbe={nacht?.awakeSecs != null && Number(nacht.awakeSecs) > 3600 ? 'var(--warn)' : undefined}
          />
        </Karte>
      </div>

      {/* Schlafphasen der letzten Nacht */}
      {phasen.length > 0 && (
        <>
          <Abschnitt titel="Schlafphasen" aktion={<span style={{ fontSize: 11.5, color: 'var(--muted)' }}>letzte Nacht</span>} />
          <Karte>
            <div
              style={{ display: 'flex', height: 26, width: '100%', overflow: 'hidden', borderRadius: 'var(--radius-sm)' }}
              role="img"
              aria-label={`Schlafphasen: ${phasen
                .map((t) => `${t.label} ${Math.round((t.wert / phasenSumme) * 100)} Prozent`)
                .join(', ')}`}
            >
              {phasen.map((t) => (
                <div
                  key={t.label}
                  style={{ width: `${(t.wert / phasenSumme) * 100}%`, background: t.farbe }}
                  title={`${t.label}: ${stundenAlsHHMM(t.wert / 3600) ?? '—'} h`}
                />
              ))}
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px 16px', marginTop: 12, fontSize: 11.5 }}>
              {phasen.map((t) => (
                <span key={t.label} style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <span style={{ display: 'inline-block', width: 8, height: 8, borderRadius: 999, background: t.farbe }} aria-hidden />
                  <span style={{ color: 'var(--muted)' }}>{t.label}</span>
                  <span style={{ fontWeight: 650, fontVariantNumeric: 'tabular-nums' }}>
                    {Math.round((t.wert / phasenSumme) * 100)} %
                  </span>
                </span>
              ))}
            </div>
            <p style={{ margin: '10px 0 0', fontSize: 11.5, lineHeight: 1.5, color: 'var(--muted)' }}>
              Richtwerte: Tiefschlaf 15–25 %, REM 20–25 %, Leichtschlaf 45–60 %.
            </p>
          </Karte>
        </>
      )}

      {/* 2 — Letzte 7 Nächte: Kapseln, Diagramm, Liste */}
      <Abschnitt
        titel="Letzte 7 Nächte"
        aktion={<span style={{ fontSize: 11.5, color: 'var(--muted)' }}>Tag antippen für Details</span>}
      />

      <Karte>
        <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 12, marginBottom: 14 }}>
          <Kennzahl
            label="Woche"
            wert={oDauer != null ? stundenAlsHHMM(oDauer) : '—'}
            einheit={oDauer != null ? 'h' : undefined}
            fuss={`Ø ${mitWert.length} Nächte`}
          />
          <Badge ton={guteNaechte > 0 ? 'gut' : 'neutral'}>{guteNaechte} × ≥ 7 h</Badge>
        </div>
        <Kapseln tage={wochenKapseln} schnitt={oDauer} onWaehlen={setTagOffen} />
      </Karte>

      <Karte>
        <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 12, marginBottom: 6 }}>
          <p style={{ margin: 0, fontSize: 13, fontWeight: 620 }}>Schlafdauer je Nacht</p>
          <span style={{ fontSize: 11.5, color: 'var(--muted)' }}>h</span>
        </div>
        <VerlaufsDiagramm
          punkte={letzte7.map((t) => ({ datum: t.date, wert: schlafStunden(t.sleepSecs) }))}
          sollBand={regelnFuer('schlafStunden', null).band ?? null}
          gleitendesBand={{ fenster: regelnFuer('schlafStunden', null).gleitend ?? 7 }}
          bewerten={(w) => regelnFuer('schlafStunden', null).bewerten(w, null)}
          formatieren={(v) => stundenAlsHHMM(v) ?? ''}
          hoehe={120}
          einheit="h"
          titel="Schlafdauer"
        />
      </Karte>

      <Karte>
        {[...letzte7].reverse().map((t) => {
          const d = schlafStunden(t.sleepSecs);
          const score = t.sleepScore != null ? Number(t.sleepScore) : null;
          return (
            <Zeile
              key={t.date}
              titel={tagKurz(t.date)}
              neben={kurzDatum(t.date) ?? t.date}
              wert={
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                  <span style={{ fontVariantNumeric: 'tabular-nums' }}>{d != null ? `${stundenAlsHHMM(d)} h` : '—'}</span>
                  <Badge ton={schlafTon(score)}>{score != null ? score : '—'}</Badge>
                </span>
              }
              onClick={() => setTagOffen(t.date)}
            />
          );
        })}
        {letzte7.every((t) => schlafStunden(t.sleepSecs) == null) && (
          <p style={{ margin: 0, padding: '10px 2px', fontSize: 13, color: 'var(--muted)' }}>
            Für die letzten sieben Nächte liegt kein Wert vor.
          </p>
        )}
      </Karte>

      {/* 3 — Letzte 30 Nächte */}
      <Abschnitt
        titel="Letzte 30 Nächte"
        aktion={
          <span style={{ fontSize: 11.5, color: 'var(--muted)' }}>
            {mitWert.length ? `${mitWert.length} Nächte` : 'keine Nacht'}
          </span>
        }
      />

      <Karte>
        <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 12, marginBottom: 6 }}>
          <p style={{ margin: 0, fontSize: 13, fontWeight: 620 }}>Schlafscore</p>
          <Knopf variante="still" onClick={() => setDetail('score')} style={{ minHeight: 44, padding: '0 12px', fontSize: 12.5 }}>
            Details
          </Knopf>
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
      </Karte>

      <div className="p-raster p-raster--3">
        <Karte>
          <Kennzahl label="Ø Dauer" wert={oDauer != null ? stundenAlsHHMM(oDauer) : '—'} einheit={oDauer != null ? 'h' : undefined} fuss="je Nacht" />
        </Karte>
        <Karte>
          <Kennzahl label="Ø Score" wert={oScore != null ? String(Math.round(oScore)) : '—'} fuss="Punkte" />
        </Karte>
        <Karte>
          <Kennzahl label="≥ 7 h" wert={String(guteNaechte)} fuss="Nächte" />
        </Karte>
      </div>

      {zuKurz > 0 && (
        <Karte variante="zwei">
          <p style={{ margin: 0, fontSize: 12, lineHeight: 1.5, color: 'var(--muted)' }}>
            {zuKurz} {zuKurz === 1 ? 'Nacht war' : 'Nächte waren'} unter 6 Stunden — dort fehlt
            Erholung, nicht nur Schlafzeit.
          </p>
        </Karte>
      )}

      {/* Nacht für Nacht: anklickbare Liste über den ganzen Zeitraum */}
      <Abschnitt titel="Nacht für Nacht" />
      <Karte>
        <div style={{ maxHeight: 320, overflowY: 'auto' }}>
          {[...tage]
            .reverse()
            .filter((t) => schlafStunden(t.sleepSecs) != null)
            .map((t) => {
              const d = schlafStunden(t.sleepSecs);
              const score = t.sleepScore != null ? Number(t.sleepScore) : null;
              return (
                <Zeile
                  key={t.date}
                  titel={tagKurz(t.date)}
                  neben={`${kurzDatum(t.date) ?? t.date} · ${schlafBewertung(score)}`}
                  wert={
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                      <span style={{ fontVariantNumeric: 'tabular-nums' }}>{d != null ? `${stundenAlsHHMM(d)} h` : '—'}</span>
                      <Badge ton={schlafTon(score)}>{score != null ? score : '—'}</Badge>
                    </span>
                  }
                  onClick={() => setTagOffen(t.date)}
                />
              );
            })}
        </div>
      </Karte>

      {!phasenDa && (
        <Karte variante="zwei">
          <p style={{ margin: 0, fontSize: 12, lineHeight: 1.5, color: 'var(--muted)' }}>
            Deine Uhr liefert keine Schlafphasen — Dauer und Score kommen trotzdem aus derselben Quelle.
          </p>
        </Karte>
      )}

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

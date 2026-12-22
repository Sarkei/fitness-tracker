/**
 * FortschrittPage — Volumen, Körpergewicht, Bestwerte, Muskelbalance.
 *
 * Datenwege unverändert (analytics + /api/weight/history). Neu: Held mit
 * Volumen-Säulen, Gewicht als echter Flächenverlauf, Bento statt Kartenstapel.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowDown,
  ArrowRight,
  ArrowUp,
  Award,
  HeartPulse,
  Scale,
  Sparkles,
  TrendingUp,
  Trophy,
} from 'lucide-react';
import { useAuth } from '../lib/AuthContext';
import { api } from '../lib/api';
import { vorratMonat, vorratWorkouts } from '@/src/lib/vorladen';
import { vorratSync } from '@/src/lib/datenVorrat';
import type { FoodEntry, WorkoutEntry } from '../simple/simpleApi';
import { formatDay } from '../simple/simpleApi';
import {
  bestleistungen,
  gesamtzahlen,
  gewichtsTrend,
  gewichtsverlauf,
  muskelbalance,
  shiftYmdLocal,
  toYmd,
  todayYmdLocal,
  volumen,
  wochenvergleich,
  workoutStreak,
} from '../simple/analytics';
import { berechneErfolge, wochenZiel } from '@/src/lib/awards';
import {
  Abschnitt,
  Badge,
  Balken,
  Karte,
  Kennzahl,
  Kopf,
  Leer,
  Saeulen,
  Segment,
  Skelett,
  Sparkline,
  Zahl,
  Zeile,
  tick,
} from './kit';

type Zeitraum = '7' | '30' | '90';

function Delta({ jetzt, vorher, einheit }: { jetzt: number; vorher: number; einheit?: string }) {
  const delta = jetzt - vorher;
  const Icon = delta === 0 ? ArrowRight : delta > 0 ? ArrowUp : ArrowDown;
  const farbe = delta === 0 ? 'var(--a-muted)' : delta > 0 ? 'var(--a-mint)' : 'var(--a-koralle)';
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3, fontSize: 11.5, fontWeight: 620, color: farbe }}>
      <Icon size={12} />
      {delta === 0 ? 'gleich' : `${delta > 0 ? '+' : ''}${Math.round(delta * 10) / 10}${einheit ?? ''}`}
    </span>
  );
}

export default function FortschrittPage() {
  const { profile } = useAuth();
  const navigate = useNavigate();
  const [zeitraum, setZeitraum] = useState<Zeitraum>('30');
  const [laedt, setLaedt] = useState(() => !vorratSync('workouts'));
  const [workouts, setWorkouts] = useState<WorkoutEntry[]>(
    () => vorratSync<WorkoutEntry[]>('workouts') ?? [],
  );
  const [entries, setEntries] = useState<FoodEntry[]>(
    () => vorratSync<FoodEntry[]>('monat') ?? [],
  );
  const [gewichtReihe, setGewichtReihe] = useState<Array<{ date: string; value: number }>>([]);

  const laden = useCallback(async () => {
    try {
      const [w, f, gw] = await Promise.all([
        vorratWorkouts(),
        vorratMonat(),
        api<{ punkte: Array<{ date: string; value: number }> }>('/api/weight/history?days=180')
          .then((r) => (Array.isArray(r.punkte) ? r.punkte : []))
          .catch(() => []),
      ]);
      setWorkouts(w);
      setEntries(f);
      setGewichtReihe(gw);
    } finally {
      setLaedt(false);
    }
  }, []);

  useEffect(() => {
    void laden();
  }, [laden]);

  const goals = (profile?.goals ?? {}) as { targetWeight?: number; macros?: { protein?: number } };
  const zielGewicht = Number(goals.targetWeight) || 0;
  const proteinZiel = Number(goals.macros?.protein) || 180;

  const punkte = gewichtsverlauf(gewichtReihe.map((g) => ({ date: g.date, weight: g.value })), 90);
  const trend = gewichtsTrend(punkte);
  const zahlen = gesamtzahlen(workouts);
  const streak = workoutStreak(workouts);
  const vol = volumen(workouts, Number(zeitraum));
  const rekorde = bestleistungen(workouts, 5);
  const aufgabe = useMemo(() => wochenZiel(workouts), [workouts]);
  const erfolge = useMemo(() => berechneErfolge(workouts, streak.laengste), [workouts, streak.laengste]);
  const muskel = muskelbalance(workouts, 30);
  const maxMuskel = Math.max(1, ...muskel.map((m) => m.saetze));
  const vergleich = wochenvergleich(workouts, entries, proteinZiel);

  const tage = useMemo(() => {
    const anzahl = Number(zeitraum);
    const heute = todayYmdLocal();
    const proTag = new Map<string, number>();
    for (const w of workouts) {
      const ymd = toYmd(w.date);
      const volumenTag = (w.exercises ?? []).reduce((a, e) => {
        const saetze = Array.isArray((e as { sets?: unknown }).sets)
          ? ((e as { sets?: Array<{ reps?: number; weight?: number }> }).sets ?? [])
          : [];
        return a + saetze.reduce((b, s) => b + (Number(s.weight) || 0) * (Number(s.reps) || 0), 0);
      }, 0);
      proTag.set(ymd, (proTag.get(ymd) ?? 0) + volumenTag);
    }
    const schritt = anzahl === 90 ? 7 : anzahl === 30 ? 3 : 1;
    const punkteAnzahl = Math.min(10, Math.ceil(anzahl / schritt));
    return Array.from({ length: punkteAnzahl }, (_, i) => {
      const start = shiftYmdLocal(heute, -(punkteAnzahl - 1 - i) * schritt);
      let summe = 0;
      for (let d = 0; d < schritt; d += 1) summe += proTag.get(shiftYmdLocal(start, d)) ?? 0;
      return {
        label: new Date(`${start}T12:00:00`).toLocaleDateString('de-DE', { day: 'numeric', month: 'short' }).split(' ')[0],
        wert: summe,
        heute: start === heute,
        titel: `${formatDay(start)}: ${Math.round(summe).toLocaleString('de-DE')} kg Volumen`,
      };
    });
  }, [workouts, zeitraum]);

  const linie = punkte.slice(-30).map((p) => p.weight);

  if (laedt) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 14, paddingTop: 8 }}>
        <Skelett hoehe={30} breite="40%" />
        <Skelett hoehe={220} radius={34} />
        <div className="a-bento">
          {[0, 1, 2, 3].map((i) => (
            <Skelett key={i} hoehe={92} radius={26} />
          ))}
        </div>
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <Kopf
        augenbraue="Langzeit"
        titel="Fortschritt"
        hinweis={
          trend.aktuell
            ? `Gewicht ${trend.aktuell} kg${trend.delta !== null ? ` · ${trend.delta > 0 ? '+' : ''}${trend.delta} kg gesamt` : ''}`
            : 'Noch kein Gewicht eingetragen'
        }
      />

      <Segment<Zeitraum>
        werte={[
          { wert: '7', label: '7 Tage' },
          { wert: '30', label: '30 Tage' },
          { wert: '90', label: '3 Monate' },
        ]}
        aktiv={zeitraum}
        onChange={(v) => {
          tick(5);
          setZeitraum(v);
        }}
        ariaLabel="Zeitraum"
      />

      {/* ------------------------------------------------------- Volumen */}
      <Karte variante="held" verzoegerung={0.02}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12 }}>
          <div>
            <span className="a-ueber">Volumen · {zeitraum} Tage</span>
            <div style={{ display: 'flex', alignItems: 'baseline', gap: 5, marginTop: 2 }}>
              <span className="a-display" style={{ fontSize: 44 }}>
                <Zahl wert={vol} />
              </span>
              <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--a-muted)' }}>kg</span>
            </div>
          </div>
          <Badge ton={vergleich.volumen.jetzt >= vergleich.volumen.vorher ? 'mint' : 'still'}>
            Woche: <Delta jetzt={vergleich.volumen.jetzt} vorher={vergleich.volumen.vorher} />
          </Badge>
        </div>
        {tage.some((t) => t.wert > 0) ? (
          <Saeulen werte={tage} ariaLabel="Trainingsvolumen je Abschnitt" />
        ) : (
          <p className="a-leise" style={{ margin: '8px 0 0' }}>
            Kein Volumen in diesem Zeitraum aufgezeichnet.
          </p>
        )}
      </Karte>

      {/* ------------------------------------------------------- Kennzahlen */}
      <div className="a-bento">
        <Karte verzoegerung={0.05}>
          <Kennzahl
            label="Einheiten"
            wert={<Zahl wert={vergleich.einheiten.jetzt} />}
            einheit="/ Woche"
            fuss={<Delta jetzt={vergleich.einheiten.jetzt} vorher={vergleich.einheiten.vorher} />}
          />
        </Karte>
        <Karte verzoegerung={0.07}>
          <Kennzahl
            label="Sätze"
            wert={<Zahl wert={zahlen.saetze} />}
            fuss={`${zahlen.uebungen} Übungen gesamt`}
          />
        </Karte>
        <Karte verzoegerung={0.09}>
          <Kennzahl
            label="Minuten"
            wert={<Zahl wert={Math.round(vergleich.minuten.jetzt)} />}
            einheit="/ Woche"
            fuss={<Delta jetzt={vergleich.minuten.jetzt} vorher={vergleich.minuten.vorher} einheit=" min" />}
          />
        </Karte>
        <Karte verzoegerung={0.11}>
          <Kennzahl label="Serie" wert={<Zahl wert={streak.aktuell} />} einheit="Tage" fuss={`Rekord ${streak.laengste}`} />
        </Karte>
      </div>

      {/* -------------------------------------------------------- Gewicht */}
      <Abschnitt
        titel="Körpergewicht"
        aktion={zielGewicht > 0 ? <span style={{ fontSize: 12, color: 'var(--a-muted)' }}>Ziel {zielGewicht} kg</span> : undefined}
      />
      <Karte verzoegerung={0.13}>
        {punkte.length === 0 ? (
          <Leer
            symbol={<Scale size={20} />}
            titel="Noch kein Gewicht"
            text="Gewicht im Profil eintragen oder die Uhr wiegen lassen — dann entsteht hier der Verlauf."
            aktion={
              <button type="button" className="a-knopf a-knopf--rand" onClick={() => navigate('/profile')}>
                Gewicht eintragen
              </button>
            }
          />
        ) : (
          <>
            <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', gap: 12 }}>
              <div>
                <span className="a-ueber">Aktuell</span>
                <div style={{ display: 'flex', alignItems: 'baseline', gap: 4 }}>
                  <span className="a-display" style={{ fontSize: 40 }}>{trend.aktuell}</span>
                  <span style={{ fontSize: 13, color: 'var(--a-muted)', fontWeight: 600 }}>kg</span>
                </div>
              </div>
              <div style={{ textAlign: 'right' }}>
                <p style={{ margin: 0, fontSize: 12, color: 'var(--a-muted)' }}>
                  {trend.proWoche !== null
                    ? `${trend.proWoche > 0 ? '+' : ''}${trend.proWoche} kg / Woche`
                    : 'kein Trend'}
                </p>
                {zielGewicht > 0 && trend.aktuell !== null ? (
                  <p style={{ margin: '2px 0 0', fontSize: 12, color: 'var(--a-muted)' }}>
                    {Math.abs(Math.round((zielGewicht - trend.aktuell) * 10) / 10)} kg bis Ziel
                  </p>
                ) : null}
              </div>
            </div>
            <Sparkline werte={linie} hoehe={76} ariaLabel="Gewichtsverlauf der letzten 30 Einträge" />
          </>
        )}
      </Karte>

      {/* ------------------------------------------------------- Bestwerte */}
      <Abschnitt titel="Bestwerte" aktion={<Award size={15} style={{ color: 'var(--a-muted)' }} />} />
      <Karte verzoegerung={0.15}>
        {rekorde.length === 0 ? (
          <p className="a-leise" style={{ margin: 0 }}>Noch keine Gewichte aufgezeichnet.</p>
        ) : (
          rekorde.map((r) => (
            <Zeile
              key={r.uebung}
              titel={r.uebung}
              neben={`${r.reps} Wdh · ${formatDay(r.datum)}`}
              wert={`${r.gewicht} kg`}
              symbol={<Trophy size={16} />}
              farbe="var(--a-gelb-weich)"
            />
          ))
        )}
      </Karte>

      {/* ---------------------------------------------------- Wochenaufgabe */}
      <Abschnitt titel="Wochenaufgabe" />
      <Karte verzoegerung={0.16}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 10 }}>
            <p style={{ margin: 0, fontSize: 14, fontWeight: 620 }}>{aufgabe.titel}</p>
            {aufgabe.ist >= aufgabe.soll ? <Badge ton="gut">geschafft</Badge> : null}
          </div>
          <Balken
            wert={Math.min(aufgabe.ist, aufgabe.soll)}
            max={aufgabe.soll}
            ariaLabel={`${aufgabe.titel}: ${Math.round(aufgabe.ist)} von ${Math.round(aufgabe.soll)}`}
          />
          <p className="a-leise" style={{ margin: 0 }}>
            {aufgabe.beschreibung} · {Math.round(aufgabe.ist).toLocaleString('de-DE')} / {Math.round(aufgabe.soll).toLocaleString('de-DE')}
          </p>
        </div>
      </Karte>

      {/* ------------------------------------------------------- Erfolge */}
      <Abschnitt titel="Erfolge" aktion={<Trophy size={15} style={{ color: 'var(--a-muted)' }} />} />
      <Karte verzoegerung={0.18}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {erfolge.map((a) => (
            <Zeile
              key={a.id}
              titel={a.titel}
              neben={
                a.erreicht
                  ? a.beschreibung
                  : `${a.beschreibung} · ${Math.round(a.bisher).toLocaleString('de-DE')} / ${a.ziel.toLocaleString('de-DE')}`
              }
              symbol={<Trophy size={16} />}
              farbe={a.erreicht ? 'var(--a-gelb-weich)' : undefined}
              wert={
                a.erreicht ? (
                  <Badge ton="gut">erreicht</Badge>
                ) : (
                  `${Math.min(100, Math.round((a.bisher / a.ziel) * 100))}%`
                )
              }
            />
          ))}
        </div>
      </Karte>

      {/* ---------------------------------------------------- Muskelbalance */}
      {muskel.length > 0 ? (
        <>
          <Abschnitt titel="Muskelbalance · 30 Tage" />
          <Karte verzoegerung={0.17}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {muskel.slice(0, 8).map((m) => (
                <div key={m.gruppe} style={{ display: 'grid', gridTemplateColumns: '104px 1fr 34px', gap: 10, alignItems: 'center' }}>
                  <span style={{ fontSize: 12, color: 'var(--a-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {m.gruppe}
                  </span>
                  <Balken wert={m.saetze} max={maxMuskel} hoehe={6} ariaLabel={m.gruppe} />
                  <span style={{ fontSize: 11.5, textAlign: 'right', color: 'var(--a-muted)', fontVariantNumeric: 'tabular-nums' }}>
                    {m.saetze}
                  </span>
                </div>
              ))}
            </div>
          </Karte>
        </>
      ) : null}

      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <button type="button" className="a-chip" onClick={() => navigate('/stats')}>
          <TrendingUp size={13} /> Statistik
        </button>
        <button type="button" className="a-chip" onClick={() => navigate('/health')}>
          <HeartPulse size={13} /> Körper
        </button>
        <button type="button" className="a-chip" onClick={() => navigate('/verlauf')}>
          <Trophy size={13} /> Verlauf
        </button>
        <button type="button" className="a-chip" onClick={() => navigate('/coach')}>
          <Sparkles size={13} /> Coach
        </button>
      </div>
    </div>
  );
}

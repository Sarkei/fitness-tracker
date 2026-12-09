import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowDown, ArrowRight, ArrowUp, Award, HeartPulse, Scale, Sparkles, Target, TrendingUp, Trophy } from 'lucide-react';
import { useAuth } from '../lib/AuthContext';
import { api } from '../lib/api';
import {
  Abschnitt,
  Badge,
  Balken,
  Kapseln,
  Karte,
  Kennzahl,
  Knopf,
  Leer,
  Pille,
  Ring,
  Seitenkopf,
  Skelett,
  Zeile,
} from '../components/kit/kit';
import { fetchMonth, fetchWorkouts, formatDay, type FoodEntry, type WorkoutEntry } from './simpleApi';
import { vorratMonat, vorratWorkouts } from '@/src/lib/vorladen';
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
} from './analytics';

type Zeitraum = '7' | '30' | '90';

function Delta({ jetzt, vorher, einheit }: { jetzt: number; vorher: number; einheit?: string }) {
  const delta = jetzt - vorher;
  const Icon = delta === 0 ? ArrowRight : delta > 0 ? ArrowUp : ArrowDown;
  const farbe = delta === 0 ? 'var(--muted)' : delta > 0 ? 'var(--success)' : 'var(--danger)';
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3, fontSize: 11.5, fontWeight: 600, color: farbe }}>
      <Icon size={12} />
      {delta === 0 ? 'gleich' : `${delta > 0 ? '+' : ''}${Math.round(delta * 10) / 10}${einheit ?? ''}`}
    </span>
  );
}

export default function ProgressPage() {
  const { profile } = useAuth();
  const navigate = useNavigate();
  const [zeitraum, setZeitraum] = useState<Zeitraum>('30');
  const [laedt, setLaedt] = useState(true);
  const [workouts, setWorkouts] = useState<WorkoutEntry[]>([]);
  const [entries, setEntries] = useState<FoodEntry[]>([]);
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
        const saetze = Array.isArray((e as { sets?: unknown }).sets) ? ((e as { sets?: Array<{ reps?: number; weight?: number }> }).sets ?? []) : [];
        return a + saetze.reduce((b, s) => b + (Number(s.weight) || 0) * (Number(s.reps) || 0), 0);
      }, 0);
      proTag.set(ymd, (proTag.get(ymd) ?? 0) + volumenTag);
    }
    /* Auf 390 px sind mehr als zehn Kapseln nicht lesbar — zusammenfassen. */
    const schritt = anzahl === 90 ? 7 : anzahl === 30 ? 3 : 1;
    const punkteAnzahl = Math.min(10, Math.ceil(anzahl / schritt));
    return Array.from({ length: punkteAnzahl }, (_, i) => {
      const start = shiftYmdLocal(heute, -(punkteAnzahl - 1 - i) * schritt);
      let summe = 0;
      for (let d = 0; d < schritt; d += 1) summe += proTag.get(shiftYmdLocal(start, d)) ?? 0;
      return {
        ymd: start,
        label: new Date(`${start}T12:00:00`).toLocaleDateString('de-DE', { day: 'numeric', month: 'short' }).split(' ')[0],
        wert: summe,
        istHeute: start === heute,
        titel: `${formatDay(start)}: ${Math.round(summe).toLocaleString('de-DE')} kg Volumen`,
      };
    });
  }, [workouts, zeitraum]);

  const schnitt = tage.filter((t) => t.wert > 0).reduce((a, t, _, arr) => a + t.wert / arr.length, 0);
  const linie = punkte.slice(-30).map((p) => p.weight);

  if (laedt) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16, paddingTop: 12 }}>
        <Skelett hoehe={30} breite="40%" />
        <Skelett hoehe={560} radius={26} />
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      <Seitenkopf
        augenbraue="Langzeit"
        titel="Fortschritt"
        hinweis={trend.aktuell ? `Gewicht ${trend.aktuell} kg${trend.delta !== null ? ` · ${trend.delta > 0 ? '+' : ''}${trend.delta} kg gesamt` : ''}` : 'Noch kein Gewicht eingetragen'}
        aktion={
          <div style={{ display: 'flex', gap: 4 }}>
            {(['7', '30', '90'] as Zeitraum[]).map((z) => (
              <Pille key={z} aktiv={zeitraum === z} onClick={() => setZeitraum(z)}>
                {z === '90' ? '3 M' : `${z} T`}
              </Pille>
            ))}
          </div>
        }
      />

      {/* Volumen-Balken */}
      <Karte variante="gross">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 12, marginBottom: 14 }}>
          <div>
            <p style={{ margin: 0, fontSize: 11, fontWeight: 650, letterSpacing: '.06em', textTransform: 'uppercase', color: 'var(--muted)' }}>
              Volumen · {zeitraum} Tage
            </p>
            <p style={{ margin: '4px 0 0', fontSize: 30, fontWeight: 500, letterSpacing: '-0.04em' }}>
              {Math.round(vol).toLocaleString('de-DE')}
              <span style={{ fontSize: 13, fontWeight: 500, color: 'var(--muted)', marginLeft: 6 }}>kg</span>
            </p>
          </div>
          <Badge ton={vergleich.volumen.jetzt >= vergleich.volumen.vorher ? 'gut' : 'neutral'}>
            Woche <Delta jetzt={vergleich.volumen.jetzt} vorher={vergleich.volumen.vorher} />
          </Badge>
        </div>
        <Kapseln tage={tage} schnitt={schnitt || null} />
      </Karte>

      {/* 2×2 Kennzahlen */}
      <div className="p-raster p-raster--2">
        <Karte>
          <Kennzahl
            label="Einheiten"
            wert={vergleich.einheiten.jetzt}
            einheit="/ Woche"
            fuss={<Delta jetzt={vergleich.einheiten.jetzt} vorher={vergleich.einheiten.vorher} />}
          />
        </Karte>
        <Karte>
          <Kennzahl
            label="Sätze"
            wert={zahlen.saetze.toLocaleString('de-DE')}
            fuss={`${zahlen.uebungen} Übungen gesamt`}
          />
        </Karte>
        <Karte>
          <Kennzahl
            label="Minuten"
            wert={Math.round(vergleich.minuten.jetzt)}
            einheit="/ Woche"
            fuss={<Delta jetzt={vergleich.minuten.jetzt} vorher={vergleich.minuten.vorher} einheit=" min" />}
          />
        </Karte>
        <Karte>
          <Kennzahl label="Serie" wert={streak.aktuell} einheit="Tage" fuss={`Rekord ${streak.laengste}`} />
        </Karte>
      </div>

      {/* Gewicht */}
      <Abschnitt titel="Körpergewicht" aktion={zielGewicht > 0 ? <span style={{ fontSize: 12, color: 'var(--muted)' }}>Ziel {zielGewicht} kg</span> : undefined} />
      <Karte>
        {punkte.length === 0 ? (
          <Leer
            symbol={<Scale size={20} />}
            titel="Noch kein Gewicht"
            text="Gewicht im Profil eintragen oder die Uhr wiegen lassen — dann entsteht hier der Verlauf."
            aktion={<Knopf variante="rand" onClick={() => navigate('/profile')}>Gewicht eintragen</Knopf>}
          />
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', gap: 12 }}>
              <div>
                <p style={{ margin: 0, fontSize: 11, fontWeight: 650, letterSpacing: '.06em', textTransform: 'uppercase', color: 'var(--muted)' }}>Aktuell</p>
                <p style={{ margin: '2px 0 0', fontSize: 32, fontWeight: 500, letterSpacing: '-0.04em' }}>
                  {trend.aktuell}
                  <span style={{ fontSize: 13, color: 'var(--muted)', marginLeft: 4 }}>kg</span>
                </p>
              </div>
              <div style={{ textAlign: 'right' }}>
                <p style={{ margin: 0, fontSize: 12, color: 'var(--muted)' }}>
                  {trend.proWoche !== null ? `${trend.proWoche > 0 ? '+' : ''}${trend.proWoche} kg / Woche` : 'kein Trend'}
                </p>
                {zielGewicht > 0 && trend.aktuell !== null ? (
                  <p style={{ margin: '2px 0 0', fontSize: 12, color: 'var(--muted)' }}>
                    {Math.abs(Math.round((zielGewicht - trend.aktuell) * 10) / 10)} kg bis Ziel
                  </p>
                ) : null}
              </div>
            </div>
            <div style={{ display: 'flex', alignItems: 'flex-end', gap: 2, height: 64 }} aria-hidden>
              {linie.map((wert, i) => {
                const min = Math.min(...linie);
                const max = Math.max(...linie);
                const h = max > min ? 10 + ((wert - min) / (max - min)) * 54 : 30;
                return (
                  <span
                    key={i}
                    style={{
                      flex: 1,
                      height: h,
                      borderRadius: 4,
                      background: i === linie.length - 1 ? 'var(--akzent-flaeche)' : 'var(--surface-3)',
                    }}
                  />
                );
              })}
            </div>
          </div>
        )}
      </Karte>

      {/* Bestwerte */}
      <Abschnitt titel="Bestwerte" aktion={<Award size={15} style={{ color: 'var(--muted)' }} />} />
      <Karte>
        {rekorde.length === 0 ? (
          <p style={{ margin: 0, fontSize: 13, color: 'var(--muted)' }}>Noch keine Gewichte aufgezeichnet.</p>
        ) : (
          rekorde.map((r) => (
            <Zeile
              key={r.uebung}
              titel={r.uebung}
              neben={`${r.reps} Wdh · ${formatDay(r.datum)}`}
              wert={`${r.gewicht} kg`}
            />
          ))
        )}
      </Karte>

      {/* Muskelbalance */}
      {muskel.length > 0 ? (
        <>
          <Abschnitt titel="Muskelbalance · 30 Tage" />
          <Karte>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {muskel.slice(0, 8).map((m) => (
                <div key={m.gruppe} style={{ display: 'grid', gridTemplateColumns: '96px 1fr 40px', gap: 10, alignItems: 'center' }}>
                  <span style={{ fontSize: 12, color: 'var(--muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{m.gruppe}</span>
                  <Balken wert={m.saetze} max={maxMuskel} hoehe={6} />
                  <span style={{ fontSize: 11.5, textAlign: 'right', color: 'var(--muted)' }}>{m.saetze}</span>
                </div>
              ))}
            </div>
          </Karte>
        </>
      ) : null}

      {/* Wege */}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <Pille onClick={() => navigate('/stats')}><TrendingUp size={13} /> Statistik</Pille>
        <Pille onClick={() => navigate('/health')}><HeartPulse size={13} /> Körper</Pille>
        <Pille onClick={() => navigate('/verlauf')}><Trophy size={13} /> Verlauf</Pille>
        <Pille onClick={() => navigate('/coach')}><Sparkles size={13} /> Coach</Pille>
      </div>

      <Karte>
        <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
          <Ring wert={streak.aktuell} max={Math.max(7, streak.laengste)} groesse={56} dicke={6}>
            <span style={{ fontSize: 14, fontWeight: 600 }}>{streak.aktuell}</span>
          </Ring>
          <div>
            <p style={{ margin: 0, fontSize: 13, fontWeight: 600 }}>Serie halten</p>
            <p style={{ margin: '2px 0 0', fontSize: 11.5, color: 'var(--muted)' }}>
              <Target size={11} style={{ display: 'inline', marginRight: 3 }} />
              Rekord {streak.laengste} Tage
            </p>
          </div>
        </div>
      </Karte>
    </div>
  );
}

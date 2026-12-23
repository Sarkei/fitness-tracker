/**
 * HeutePage — Kommandozentrale des VRTX-Redesigns (Session B, Maske 02/03).
 *
 * Vier priorisierte Karten nach dem abgenommenen Design-Set v9:
 * Tagesform (Ring als Blickfang), Nächste Einheit (primäre Aktion),
 * drei Tageswerte und die Woche. Ohne Daten führt genau eine primäre
 * Aktion in den Inhalt (Leerzustands-Dramaturgie, Maske 03).
 *
 * Bewusst weggefallen (Redesign-Entscheidung aus dem UX-Audit):
 * - das Bento-Raster mit selbst verschiebbaren Zeilen (Ansicht bearbeiten),
 * - Mahlzeit- und Barcode-Erfassung (wandert mit Session D in die Ernährung),
 * - das Overlay-Update-Banner (P1-Befund): der Hinweis ist jetzt eine
 *   dezente Pille im Seitenfluss.
 */
import { useCallback, useEffect, useMemo, useState, type CSSProperties } from 'react';
import { useNavigate } from 'react-router-dom';
import { Check, RefreshCw, Sparkles } from 'lucide-react';
import { useAuth } from '../lib/AuthContext';
import { api } from '../lib/api';
import { FastenKarte } from './FastenKarte';
import { toYmd } from '../simple/analytics';
import { vorratGarminStats, vorratPlan, vorratWorkouts } from '@/src/lib/vorladen';
import { vorratSync } from '@/src/lib/datenVorrat';
import { computeWeeklyFatigue } from '@/src/lib/fatigueScore';
import { strengthVolumeForWorkout } from '@/src/lib/workoutAnalytics';
import { trainingGeplant } from '../simple/serien';
import type { Workout } from '../types';
import { berechneTagesform } from '@/src/lib/tagesform';
import { abonniereUpdate, hartesNeuladen } from '@/src/lib/updateHinweis';
import {
  fetchDay,
  todayYmd,
  totals,
  type FoodEntry,
  type PlanWeek,
  type WorkoutEntry,
} from '../simple/simpleApi';
import { Karte, Knopf, Balken, Ring, Leer, Skelett, tick } from '../components/kit/kit';

type GarminZeile = {
  date: string;
  schlafStunden?: number | null;
  schlafScore?: number | null;
  hrv?: number | null;
  ruhepuls?: number | null;
  schritte?: number | null;
  stress?: number | null;
  bodyBatteryMax?: number | null;
};

type PlanHeute = {
  id: string;
  name: string;
  dauer_min: number | null;
  inhalt?: {
    sessionSlot?: string;
    uebungen?: Array<{ sets?: number }>;
  };
};

function gruss(stunde: number): string {
  if (stunde < 11) return 'Guten Morgen';
  if (stunde < 18) return 'Guten Tag';
  return 'Guten Abend';
}

function zahl(v: number): string {
  return Math.round(v).toLocaleString('de-DE');
}

/** 7,4 Stunden als „7:24“. */
function zeitAusStunden(stunden: number | null | undefined): string | null {
  if (typeof stunden !== 'number' || stunden <= 0) return null;
  const minuten = Math.round(stunden * 60);
  const h = Math.floor(minuten / 60);
  const m = minuten % 60;
  return `${h}:${String(m).padStart(2, '0')}`;
}

function isoWoche(d: Date): number {
  const datum = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  const tag = datum.getUTCDay() || 7;
  datum.setUTCDate(datum.getUTCDate() + 4 - tag);
  const jahresstart = new Date(Date.UTC(datum.getUTCFullYear(), 0, 1));
  return Math.ceil(((datum.getTime() - jahresstart.getTime()) / 86_400_000 + 1) / 7);
}

/** Montag der ISO-Woche des Datums. */
function montagVon(d: Date): Date {
  const kopie = new Date(d);
  const verschiebung = (kopie.getDay() + 6) % 7;
  kopie.setDate(kopie.getDate() - verschiebung);
  return kopie;
}

const WOCHENTAGE = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'];

export default function HeutePage() {
  const { profile } = useAuth();
  const navigate = useNavigate();
  const date = todayYmd();

  const [entries, setEntries] = useState<FoodEntry[]>(() => {
    const monat = vorratSync<FoodEntry[]>('monat');
    return monat ? monat.filter((e) => String(e.date).slice(0, 10) === date) : [];
  });
  const [workouts, setWorkouts] = useState<WorkoutEntry[]>(
    () => vorratSync<WorkoutEntry[]>('workouts') ?? [],
  );
  const [laedt, setLaedt] = useState(() => !vorratSync('monat'));
  const [fehler, setFehler] = useState(false);
  const [planWochen, setPlanWochen] = useState<PlanWeek[]>([]);
  const [tage, setTage] = useState<GarminZeile[]>([]);
  const [garminGesamt, setGarminGesamt] = useState<number | null>(null);
  const [planHeute, setPlanHeute] = useState<PlanHeute[]>([]);
  const [update, setUpdate] = useState<string | null>(null);

  useEffect(() => abonniereUpdate(setUpdate), []);

  const laden = useCallback(async () => {
    setFehler(false);
    try {
      const [tag, einheiten, plan, garminStats, garminHeute, planZeilen] = await Promise.allSettled([
        fetchDay(date),
        vorratWorkouts(),
        vorratPlan(),
        vorratGarminStats(),
        api<{ gesamt?: number | null; verbunden?: boolean }>(`/api/integrations/garmin/heute?date=${date}`),
        api<{ eintraege?: PlanHeute[] }>(`/api/trainings/plan?von=${date}&bis=${date}`),
      ]);

      if (tag.status === 'fulfilled') setEntries(tag.value);
      if (einheiten.status === 'fulfilled') setWorkouts(einheiten.value);
      if (plan.status === 'fulfilled' && plan.value) setPlanWochen(plan.value.weeks);
      if (planZeilen.status === 'fulfilled') {
        setPlanHeute(Array.isArray(planZeilen.value.eintraege) ? planZeilen.value.eintraege : []);
      }
      if (garminStats.status === 'fulfilled') setTage((garminStats.value.reihe ?? []) as GarminZeile[]);
      if (garminHeute.status === 'fulfilled' && garminHeute.value.verbunden !== false) {
        setGarminGesamt(
          garminHeute.value.gesamt != null && garminHeute.value.gesamt > 0
            ? Math.round(garminHeute.value.gesamt)
            : null,
        );
      }
      if (tag.status === 'rejected' && einheiten.status === 'rejected') setFehler(true);
    } catch {
      setFehler(true);
    } finally {
      setLaedt(false);
    }
  }, [date]);

  useEffect(() => {
    void laden();
    const beiSichtbar = () => {
      if (document.visibilityState === 'visible') void laden();
    };
    document.addEventListener('visibilitychange', beiSichtbar);
    const timer = window.setInterval(() => void laden(), 5 * 60_000);
    return () => {
      document.removeEventListener('visibilitychange', beiSichtbar);
      window.clearInterval(timer);
    };
  }, [laden]);

  const sum = totals(entries);
  const goals = (profile?.goals ?? {}) as {
    dailyCalories?: number;
    dailyWater?: number;
  };
  const zielKcal = Number(goals.dailyCalories) || 2400;
  const budget = garminGesamt ?? zielKcal;
  const wasserLog = ((profile as unknown as { dailyWaterLog?: Record<string, number> } | null)?.dailyWaterLog ?? {}) as Record<string, number>;
  const wasserHeute = Number(wasserLog[date] ?? 0);
  const zielWasser = Number(goals.dailyWater) || 2000;

  const tagesform = useMemo(() => {
    const reihe = tage.filter((t) => t.date && String(t.date).slice(0, 10) <= date);
    const heute = reihe[reihe.length - 1] ?? null;
    const schlafZeile = [...reihe].reverse().find((t) => (t.schlafStunden ?? 0) > 0) ?? null;
    const schlafWerte = reihe
      .slice(-14)
      .map((t) => t.schlafStunden)
      .filter((v): v is number => typeof v === 'number' && v > 0);
    const pulsWerte = reihe
      .slice(-14)
      .map((t) => t.ruhepuls)
      .filter((v): v is number => typeof v === 'number' && v > 0);
    const mittel = (werte: number[]) =>
      werte.length ? werte.reduce((a, b) => a + b, 0) / werte.length : null;

    const ermuedung = workouts.length
      ? computeWeeklyFatigue(workouts as unknown as Workout[], { refDate: new Date(`${date}T12:00:00`) })
      : null;

    const volumenHeute = workouts
      .filter((w) => toYmd(w.date) === date)
      .reduce((a, w) => a + strengthVolumeForWorkout(w as unknown as Workout), 0);
    const volumenWoche = workouts
      .filter((w) => toYmd(w.date) <= date && toYmd(w.date) >= date.slice(0, 8) + '01')
      .reduce((a, w) => a + strengthVolumeForWorkout(w as unknown as Workout), 0);
    const tageMitTraining = new Set(workouts.map((w) => toYmd(w.date))).size || 1;

    return {
      rechnung: berechneTagesform({
        schlafStunden: schlafZeile?.schlafStunden ?? null,
        schlafSchnitt: mittel(schlafWerte),
        ruhepuls: heute?.ruhepuls ?? null,
        ruhepulsSchnitt: mittel(pulsWerte),
        ermuedung: ermuedung?.score ?? null,
        belastungHeute: volumenHeute,
        belastungSchnitt: volumenWoche / tageMitTraining,
      }),
      heute,
    };
  }, [tage, workouts, date]);

  /* HRV heute gegen den Schnitt der letzten 14 Tage (ohne heute). */
  const hrvDelta = useMemo(() => {
    const hrvHeute = tagesform.heute?.hrv ?? null;
    if (typeof hrvHeute !== 'number' || hrvHeute <= 0) return null;
    const andere = tage
      .filter((t) => String(t.date).slice(0, 10) < date)
      .slice(-14)
      .map((t) => t.hrv)
      .filter((v): v is number => typeof v === 'number' && v > 0);
    if (!andere.length) return null;
    const schnitt = andere.reduce((a, b) => a + b, 0) / andere.length;
    return Math.round(hrvHeute - schnitt);
  }, [tagesform.heute, tage, date]);

  /* Woche: geplante Tage aus dem Plan, erledigte aus der Historie. */
  const woche = useMemo(() => {
    const montag = montagVon(new Date(`${date}T12:00:00`));
    const tageDerWoche = WOCHENTAGE.map((label, i) => {
      const d = new Date(montag);
      d.setDate(d.getDate() + i);
      const ymd = toYmd(d);
      return {
        label,
        ymd,
        heute: ymd === date,
        geplant: trainingGeplant(ymd, planWochen),
        erledigt: workouts.some((w) => toYmd(w.date) === ymd),
      };
    });
    const erledigt = tageDerWoche.filter((t) => t.erledigt).length;
    const geplant = planWochen.length ? tageDerWoche.filter((t) => t.geplant).length : 0;
    return { tageDerWoche, erledigt, geplant };
  }, [date, planWochen, workouts]);

  const einheit = planHeute[0] ?? null;
  const uebungen = Array.isArray(einheit?.inhalt?.uebungen) ? (einheit?.inhalt?.uebungen?.length ?? 0) : 0;
  const saetze =
    Array.isArray(einheit?.inhalt?.uebungen)
      ? (einheit?.inhalt?.uebungen ?? []).reduce((a, u) => a + (Number(u.sets) || 0), 0)
      : 0;

  const komplettLeer =
    !laedt &&
    !fehler &&
    entries.length === 0 &&
    workouts.length === 0 &&
    tage.length === 0 &&
    planHeute.length === 0;

  if (laedt && entries.length === 0 && workouts.length === 0) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16, paddingTop: 8 }}>
        <Skelett hoehe={30} breite="55%" />
        <Skelett hoehe={176} radius={14} />
        <Skelett hoehe={148} radius={14} />
        <Skelett hoehe={104} radius={14} />
      </div>
    );
  }

  if (fehler && entries.length === 0 && workouts.length === 0) {
    return (
      <Karte>
        <Leer
          symbol={<RefreshCw size={22} />}
          titel="Heute konnte nicht geladen werden"
          text="Der Server hat nicht geantwortet. Deine Daten sind gespeichert — es fehlt nur die Verbindung."
          aktion={
            <Knopf variante="voll" onClick={() => void laden()}>
              Erneut versuchen
            </Knopf>
          }
        />
      </Karte>
    );
  }

  const initial = (profile?.displayName || profile?.firstName || profile?.email || 'T').trim().charAt(0).toUpperCase() || 'T';
  const datumText = new Intl.DateTimeFormat('de-DE', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  }).format(new Date());
  const score = tagesform.rechnung?.score ?? null;
  const urteil = tagesform.rechnung?.urteil ?? 'Tagesform';
  const empfehlung =
    score == null
      ? 'Werte fehlen noch'
      : score >= 68
        ? 'Bereit für Intensives'
        : score >= 52
          ? 'Normale Einheit passt'
          : 'Leichte Einheit oder Pause';
  const schlafText = zeitAusStunden(tagesform.heute?.schlafStunden);
  const schlafQualitaet = tagesform.heute?.schlafScore ?? null;
  const hrv = tagesform.heute?.hrv ?? null;

  /* --- Leerzustand (Maske 03): eine Karte, eine Hauptaktion ------------ */
  if (komplettLeer) {
    return (
      <div>
        <Karte style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 0, padding: '48px 24px 40px', textAlign: 'center' }}>
          <div
            style={{
              display: 'grid',
              placeItems: 'center',
              width: 56,
              height: 56,
              borderRadius: 28,
              background: 'var(--accent-soft)',
              color: 'var(--accent)',
            }}
          >
            <Sparkles size={22} />
          </div>
          <h2
            style={{
              margin: '28px 0 0',
              fontSize: 'var(--fs-vrtx-titel)',
              fontWeight: 700,
              letterSpacing: '-0.02em',
            }}
          >
            Noch keine Daten heute
          </h2>
          <p style={{ margin: '10px 0 0', fontSize: 'var(--fs-vrtx-body)', color: 'var(--muted)', lineHeight: 1.55 }}>
            Starte deine erste Einheit. Danach füllt sich dein Cockpit
            <br />
            automatisch mit Werten.
          </p>
          <Knopf
            variante="voll"
            weit
            style={{ marginTop: 36 }}
            onClick={() => {
              tick(10);
              navigate('/training');
            }}
          >
            Erste Einheit starten
          </Knopf>
          <Knopf variante="rand" weit style={{ marginTop: 12 }} onClick={() => navigate('/profile')}>
            Uhr verbinden
          </Knopf>
          <p style={{ margin: '36px 0 0', fontSize: 'var(--fs-vrtx-klein)', color: 'var(--muted)' }}>
            Karten erscheinen erst mit echten Daten
          </p>
        </Karte>
      </div>
    );
  }

  /* --- Cockpit (Maske 02) ---------------------------------------------- */
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16, paddingTop: 8 }}>
      {/* Kopf: Begrüßung, Datum, Woche, Coach und Profil */}
      <header style={{ display: 'flex', alignItems: 'flex-start', gap: 12 }}>
        <div style={{ minWidth: 0, flex: 1 }}>
          <h1
            style={{
              margin: 0,
              fontSize: 'var(--fs-vrtx-titel)',
              fontWeight: 700,
              letterSpacing: '-0.02em',
            }}
          >
            {gruss(new Date().getHours())}, {profile?.firstName || 'Tim'}
          </h1>
          <p style={{ margin: '4px 0 0', fontSize: 'var(--fs-vrtx-klein)', color: 'var(--muted)' }}>
            {datumText} · Woche {isoWoche(new Date())}
          </p>
        </div>
        <button
          type="button"
          aria-label="Coach öffnen"
          onClick={() => {
            tick(6);
            navigate('/coach');
          }}
          style={{
            display: 'grid',
            placeItems: 'center',
            width: 36,
            height: 36,
            borderRadius: 18,
            border: '1px solid var(--line)',
            background: 'var(--surface)',
            color: 'var(--muted)',
            cursor: 'pointer',
            flexShrink: 0,
          }}
        >
          <Sparkles size={16} />
        </button>
        <button
          type="button"
          aria-label="Profil öffnen"
          onClick={() => {
            tick(6);
            navigate('/profile');
          }}
          style={{
            display: 'grid',
            placeItems: 'center',
            width: 36,
            height: 36,
            borderRadius: 18,
            border: 0,
            background: 'var(--accent-soft)',
            color: 'var(--accent)',
            fontSize: 14,
            fontWeight: 700,
            cursor: 'pointer',
            flexShrink: 0,
          }}
        >
          {initial}
        </button>
      </header>

      {/* Tagesform: Ring als Blickfang */}
      <Karte>
        <span className="p-kennzahl__label" style={{ fontSize: 'var(--fs-vrtx-label)' }}>
          Tagesform
        </span>
        <div style={{ display: 'grid', gridTemplateColumns: 'auto minmax(0, 1fr)', gap: 20, alignItems: 'center', marginTop: 10 }}>
          <Ring
            wert={score ?? 0}
            max={100}
            groesse={100}
            dicke={10}
            farbe="var(--accent)"
            label={`Tagesform ${score ?? 0} von 100`}
          >
            <span style={{ fontSize: 34, fontWeight: 700, letterSpacing: '-0.03em', fontVariantNumeric: 'tabular-nums' }}>
              {score ?? '—'}
            </span>
            <span style={{ fontSize: 10, color: 'var(--muted)' }}>von 100</span>
          </Ring>
          <div style={{ minWidth: 0, display: 'flex', flexDirection: 'column', gap: 8 }}>
            <span style={{ fontSize: 'var(--fs-vrtx-karte)', fontWeight: 600 }}>{urteil}</span>
            <span style={{ fontSize: 'var(--fs-vrtx-label)', color: 'var(--muted)' }}>
              {typeof hrv === 'number' && hrv > 0
                ? `HRV ${Math.round(hrv)} ms${hrvDelta != null ? ` (${hrvDelta >= 0 ? '+' : ''}${hrvDelta})` : ''}`
                : 'HRV liegt noch nicht vor'}
            </span>
            <span style={{ fontSize: 'var(--fs-vrtx-label)', color: 'var(--muted)' }}>
              {typeof schlafQualitaet === 'number' && schlafQualitaet > 0
                ? `Schlaf ${Math.round(schlafQualitaet)} % Qualität`
                : 'Schlafqualität folgt mit der Uhr'}
            </span>
            <span style={{ fontSize: 'var(--fs-vrtx-label)', color: 'var(--muted)' }}>{empfehlung}</span>
          </div>
        </div>
      </Karte>

      {/* Nächste Einheit: die primäre Aktion des Tages */}
      <Karte>
        <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 12 }}>
          <span className="p-kennzahl__label" style={{ fontSize: 'var(--fs-vrtx-label)' }}>
            Nächste Einheit
          </span>
          {einheit?.dauer_min ? (
            <span style={{ fontSize: 'var(--fs-vrtx-label)', color: 'var(--muted)' }}>{einheit.dauer_min} min</span>
          ) : null}
        </div>
        <h2 style={{ margin: '10px 0 0', fontSize: 18, fontWeight: 700, letterSpacing: '-0.02em' }}>
          {einheit?.name ?? 'Keine Einheit geplant'}
        </h2>
        <p style={{ margin: '4px 0 0', fontSize: 'var(--fs-vrtx-label)', color: 'var(--muted)' }}>
          {einheit
            ? [
                einheit.inhalt?.sessionSlot ? `Heute ${einheit.inhalt.sessionSlot}` : null,
                uebungen > 0 ? `${uebungen} Übungen` : null,
                saetze > 0 ? `${saetze} Sätze` : null,
              ]
                .filter(Boolean)
                .join(' · ') || 'Starte direkt aus dem Plan'
            : 'Plane deine nächste Einheit im Trainingsbereich'}
        </p>
        {einheit ? (
          <Knopf
            variante="voll"
            weit
            style={{ marginTop: 14, minHeight: 44 }}
            onClick={() => {
              tick(10);
              navigate(`/einheit/${einheit.id}`);
            }}
          >
            Jetzt starten
          </Knopf>
        ) : (
          <Knopf
            variante="voll"
            weit
            style={{ marginTop: 14, minHeight: 44 }}
            onClick={() => {
              tick(10);
              navigate('/training');
            }}
          >
            Training öffnen
          </Knopf>
        )}
      </Karte>

      {/* Drei Tageswerte */}
      <Karte>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 12 }}>
          {[
            {
              label: 'Schlaf',
              wert: schlafText ?? '—',
              fuss:
                typeof schlafQualitaet === 'number' && schlafQualitaet > 0
                  ? `${Math.round(schlafQualitaet)} % Qualität`
                  : 'von der Uhr',
              balken: schlafQualitaet ?? 0,
              balkenMax: 100,
            },
            {
              label: 'Energie',
              wert: zahl(sum.kcal),
              fuss: `von ${zahl(budget)} kcal`,
              balken: sum.kcal,
              balkenMax: budget,
            },
            {
              label: 'Wasser',
              wert: `${(wasserHeute / 1000).toLocaleString('de-DE', { maximumFractionDigits: 1 })} l`,
              fuss: `von ${(zielWasser / 1000).toLocaleString('de-DE', { maximumFractionDigits: 1 })} l`,
              balken: wasserHeute,
              balkenMax: zielWasser,
            },
          ].map((spalte) => (
            <div key={spalte.label} style={{ display: 'flex', flexDirection: 'column', gap: 6, minWidth: 0 }}>
              <span className="p-kennzahl__label" style={{ fontSize: 'var(--fs-vrtx-label)' }}>
                {spalte.label}
              </span>
              <span style={{ fontSize: 22, fontWeight: 700, letterSpacing: '-0.02em', fontVariantNumeric: 'tabular-nums' }}>
                {spalte.wert}
              </span>
              <span style={{ fontSize: 'var(--fs-vrtx-klein)', color: 'var(--muted)' }}>{spalte.fuss}</span>
              <Balken wert={spalte.balken} max={spalte.balkenMax} hoehe={4} />
            </div>
          ))}
        </div>
      </Karte>

      {/* Deine Woche */}
      <Karte>
        <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 12 }}>
          <span className="p-kennzahl__label" style={{ fontSize: 'var(--fs-vrtx-label)' }}>
            Deine Woche
          </span>
          <span style={{ fontSize: 'var(--fs-vrtx-label)', fontWeight: 700, color: 'var(--accent)' }}>
            {woche.geplant > 0 ? `${woche.erledigt} von ${woche.geplant}` : `${woche.erledigt} ${woche.erledigt === 1 ? 'Einheit' : 'Einheiten'}`}
          </span>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, minmax(0, 1fr))', gap: 4, marginTop: 12 }}>
          {woche.tageDerWoche.map((tag) => {
            const gemeinsamerStil: CSSProperties = {
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 2,
              minHeight: 38,
              borderRadius: 10,
              fontSize: 'var(--fs-vrtx-label)',
              fontWeight: 600,
            };
            if (tag.heute) {
              return (
                <span key={tag.ymd} style={{ ...gemeinsamerStil, background: 'var(--accent)', color: 'var(--auf-akzent)' }}>
                  {tag.label}
                </span>
              );
            }
            if (tag.erledigt) {
              return (
                <span key={tag.ymd} style={{ ...gemeinsamerStil, background: 'var(--accent-soft)' }}>
                  <Check size={12} strokeWidth={2.4} style={{ color: 'var(--accent)' }} />
                  <span style={{ fontSize: 9, lineHeight: 1, color: 'var(--accent)' }}>{tag.label}</span>
                </span>
              );
            }
            return (
              <span key={tag.ymd} style={{ ...gemeinsamerStil, background: 'var(--surface)', border: '1px solid var(--line)', color: 'var(--muted)' }}>
                {tag.label}
              </span>
            );
          })}
        </div>
      </Karte>

      {/* Fasten-Timer nur für Nutzer mit aktivem Fastenplan (FastenKarte
          rendert selbst nichts, wenn kein Plan im Profil liegt). */}
      <FastenKarte />

      {/* Update-Hinweis: dezente Pille statt Overlay (P1 aus dem Audit) */}
      {update ? (
        <button
          type="button"
          onClick={() => void hartesNeuladen()}
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            minHeight: 36,
            borderRadius: 18,
            border: '1px solid var(--line)',
            background: 'var(--surface)',
            color: 'var(--muted)',
            fontSize: 'var(--fs-vrtx-klein)',
            cursor: 'pointer',
          }}
        >
          Neue Version verfügbar · Tippen zum Laden
        </button>
      ) : null}
    </div>
  );
}

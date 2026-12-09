import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  Camera,
  ChevronRight,
  Dumbbell,
  Footprints,
  HeartPulse,
  Moon,
  Plus,
  RefreshCw,
  ScanBarcode,
  Search,
  Sparkles,
  Utensils,
} from 'lucide-react';
import { useAuth } from '../lib/AuthContext';
import { api } from '../lib/api';
import {
  Abschnitt,
  Badge,
  Balken,
  Karte,
  Kennzahl,
  Knopf,
  Leer,
  Pille,
  Ring,
  Seitenkopf,
  Sheet,
  Skelett,
} from '../components/kit/kit';
import PhotoMealSheet from './PhotoMealSheet';
import { BarcodeSheet } from './BarcodeSheet';
import {
  fetchActivePlan,
  fetchDay,
  fetchWorkouts,
  formatDay,
  todayYmd,
  totals,
  type FoodEntry,
  type PlanWeek,
  type WorkoutEntry,
} from './simpleApi';
import { toYmd } from './analytics';
import { trainingsSerie } from './serien';
import { vorratGarminStats, vorratPlan, vorratWorkouts } from '@/src/lib/vorladen';
import { computeWeeklyFatigue } from '@/src/lib/fatigueScore';
import { strengthVolumeForWorkout } from '@/src/lib/workoutAnalytics';
import type { Workout } from '@/src/types';
import { berechneTagesform } from '@/src/lib/tagesform';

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
  inhalt?: { uebungen?: unknown[] };
};

function gruss(stunde: number): string {
  if (stunde < 11) return 'Guten Morgen';
  if (stunde < 18) return 'Guten Tag';
  return 'Guten Abend';
}

function zahl(v: number): string {
  return Math.round(v).toLocaleString('de-DE');
}

/** „Heute" — Zustand, Plan, Essen, Historie. Genau in dieser Reihenfolge. */
export default function TodayPage() {
  const { profile } = useAuth();
  const navigate = useNavigate();
  const date = todayYmd();

  const [laedt, setLaedt] = useState(true);
  const [fehler, setFehler] = useState(false);
  const [entries, setEntries] = useState<FoodEntry[]>([]);
  const [workouts, setWorkouts] = useState<WorkoutEntry[]>([]);
  const [planWochen, setPlanWochen] = useState<PlanWeek[]>([]);
  const [tage, setTage] = useState<GarminZeile[]>([]);
  const [garminGesamt, setGarminGesamt] = useState<number | null>(null);
  const [planHeute, setPlanHeute] = useState<PlanHeute[]>([]);
  const [scoreOffen, setScoreOffen] = useState(false);
  const [erfassenOffen, setErfassenOffen] = useState(false);
  const [fotoOffen, setFotoOffen] = useState(false);
  const [barcodeOffen, setBarcodeOffen] = useState(false);

  const laden = useCallback(async () => {
    setFehler(false);
    try {
      const [tag, einheiten, plan, garminStats, garminHeute, planZeilen] = await Promise.allSettled([
        fetchDay(date),
        fetchWorkouts(),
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
      if (garminStats.status === 'fulfilled') {
        setTage((garminStats.value.reihe ?? []) as GarminZeile[]);
      }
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
    /* Nach einem Garmin-Abgleich und beim Zurückkommen aus dem Hintergrund neu. */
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
    macros?: { protein?: number; carbs?: number; fat?: number };
    type?: string;
  };
  const zielKcal = Number(goals.dailyCalories) || 2400;
  const zielProtein = Number(goals.macros?.protein) || 180;
  const zielCarbs = Number(goals.macros?.carbs) || 240;
  const zielFett = Number(goals.macros?.fat) || 80;
  const budget = garminGesamt ?? zielKcal;
  const offen = Math.round(budget - sum.kcal);

  /* --- Tagesform ------------------------------------------------------ */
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

    return berechneTagesform({
      schlafStunden: schlafZeile?.schlafStunden ?? null,
      schlafSchnitt: mittel(schlafWerte),
      ruhepuls: heute?.ruhepuls ?? null,
      ruhepulsSchnitt: mittel(pulsWerte),
      ermuedung: ermuedung?.score ?? null,
      belastungHeute: volumenHeute,
      belastungSchnitt: volumenWoche / tageMitTraining,
    });
  }, [tage, workouts, date]);

  const heuteUhr = useMemo(() => {
    const t = tage.find((x) => String(x.date).slice(0, 10) === date);
    return t ?? tage[tage.length - 1] ?? null;
  }, [tage, date]);

  const serie = useMemo(() => trainingsSerie(workouts, planWochen, date), [workouts, planWochen, date]);
  const letzte = useMemo(
    () => [...workouts].sort((a, b) => String(b.date).localeCompare(String(a.date)))[0] ?? null,
    [workouts],
  );
  const heuteEinheit = planHeute[0] ?? null;
  const heuteTrainingApp = workouts.find((w) => toYmd(w.date) === date) ?? null;

  const letzteDrei = useMemo(() => {
    const abend = new Map<string, FoodEntry[]>();
    for (const e of entries.slice(-40)) {
      const schluessel = `${e.meal}`;
      abend.set(schluessel, [...(abend.get(schluessel) ?? []), e]);
    }
    return [...abend.values()].slice(0, 3).map((gruppe) => ({
      titel: gruppe[0]?.meal || 'Mahlzeit',
      kcal: gruppe.reduce((a, e) => a + (Number(e.calories) || 0), 0),
    }));
  }, [entries]);

  const makroSumme = sum.protein + sum.carbs + sum.fat;

  if (laedt && entries.length === 0) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16, paddingTop: 12 }}>
        <Skelett hoehe={28} breite="55%" />
        <Skelett hoehe={190} radius={26} />
        <div className="p-raster p-raster--3">
          <Skelett hoehe={84} radius={18} />
          <Skelett hoehe={84} radius={18} />
          <Skelett hoehe={84} radius={18} />
        </div>
        <Skelett hoehe={120} radius={18} />
      </div>
    );
  }

  if (fehler && entries.length === 0) {
    return (
      <Karte variante="gross">
        <Leer
          symbol={<RefreshCw size={22} />}
          titel="Heute konnte nicht geladen werden"
          text="Der Server hat nicht geantwortet. Deine Daten sind gespeichert — es fehlt nur die Verbindung."
          aktion={<Knopf variante="voll" onClick={() => void laden()}>Erneut versuchen</Knopf>}
        />
      </Karte>
    );
  }

  const stunde = new Date().getHours();

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      <Seitenkopf
        augenbraue={formatDay(date)}
        titel={`${gruss(stunde)}, ${profile?.firstName || 'Tim'}`}
        hinweis={tagesform ? tagesform.urteil : 'Noch keine Werte für heute — die Uhr hat noch nicht synchronisiert.'}
        aktion={
          serie.aktuell > 0 ? (
            <Badge ton="akzent">{serie.aktuell} Tage Serie</Badge>
          ) : undefined
        }
      />

      {/* --- Hero: Tagesform ------------------------------------------- */}
      <Karte variante="gross" style={{ padding: 0, overflow: 'hidden' }}>
        <button
          type="button"
          onClick={() => setScoreOffen(true)}
          style={{
            display: 'grid',
            gridTemplateColumns: 'auto minmax(0, 1fr)',
            gap: 20,
            alignItems: 'center',
            width: '100%',
            padding: 22,
            background: 'none',
            border: 0,
            textAlign: 'left',
            cursor: 'pointer',
            color: 'inherit',
          }}
        >
          {tagesform ? (
            <Ring wert={tagesform.score} max={100} groesse={132} dicke={11}>
              <span className="p-ring__zahl">{tagesform.score}</span>
              <span className="p-ring__einheit">Tagesform</span>
            </Ring>
          ) : (
            <Ring wert={0} max={100} groesse={132} dicke={11}>
              <span className="p-ring__zahl" style={{ fontSize: 20 }}>—</span>
              <span className="p-ring__einheit">keine Werte</span>
            </Ring>
          )}

          <div style={{ minWidth: 0, display: 'flex', flexDirection: 'column', gap: 8 }}>
            <span style={{ fontSize: 11, fontWeight: 650, letterSpacing: '.07em', textTransform: 'uppercase', color: 'var(--muted)' }}>
              {tagesform ? tagesform.urteil : 'Tagesform'}
            </span>
            <span style={{ fontSize: 17, fontWeight: 560, lineHeight: 1.3, letterSpacing: '-0.02em' }}>
              {tagesform
                ? 'Aus Schlaf, Puls, Ermüdung und Belastung gerechnet.'
                : 'Zwei Werte fehlen noch. Schlaf und Ruhepuls kommen von der Uhr.'}
            </span>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 12.5, fontWeight: 600, color: 'var(--accent)' }}>
              Aufschlüsselung <ChevronRight size={14} />
            </span>
          </div>
        </button>
      </Karte>

      {/* --- Glas-Pillen: Schlaf, Puls, Schritte ----------------------- */}
      <div className="p-raster p-raster--3">
        <button type="button" className="p-karte" onClick={() => navigate('/health/schlaf')} style={{ textAlign: 'left', cursor: 'pointer', display: 'flex', flexDirection: 'column', gap: 6 }}>
          <span style={{ display: 'flex', alignItems: 'center', gap: 6, color: 'var(--muted)', fontSize: 11, fontWeight: 650, letterSpacing: '.06em', textTransform: 'uppercase' }}>
            <Moon size={13} /> Schlaf
          </span>
          <span style={{ fontSize: 25, fontWeight: 540, letterSpacing: '-0.035em' }}>
            {heuteUhr?.schlafStunden != null ? `${heuteUhr.schlafStunden.toLocaleString('de-DE', { maximumFractionDigits: 1 })} h` : '—'}
          </span>
          <span style={{ fontSize: 11.5, color: 'var(--muted)' }}>
            {heuteUhr?.schlafScore != null ? `Score ${Math.round(heuteUhr.schlafScore)}` : 'keine Nacht erfasst'}
          </span>
        </button>

        <button type="button" className="p-karte" onClick={() => navigate('/health/koerper')} style={{ textAlign: 'left', cursor: 'pointer', display: 'flex', flexDirection: 'column', gap: 6 }}>
          <span style={{ display: 'flex', alignItems: 'center', gap: 6, color: 'var(--muted)', fontSize: 11, fontWeight: 650, letterSpacing: '.06em', textTransform: 'uppercase' }}>
            <HeartPulse size={13} /> Ruhepuls
          </span>
          <span style={{ fontSize: 25, fontWeight: 540, letterSpacing: '-0.035em' }}>
            {heuteUhr?.ruhepuls != null ? `${Math.round(heuteUhr.ruhepuls)}` : '—'}
            {heuteUhr?.ruhepuls != null ? <span style={{ fontSize: 12, color: 'var(--muted)', marginLeft: 4 }}>bpm</span> : null}
          </span>
          <span style={{ fontSize: 11.5, color: 'var(--muted)' }}>
            {heuteUhr?.hrv != null ? `HRV ${Math.round(heuteUhr.hrv)} ms` : 'kein HRV-Wert'}
          </span>
        </button>

        <button type="button" className="p-karte" onClick={() => navigate('/health')} style={{ textAlign: 'left', cursor: 'pointer', display: 'flex', flexDirection: 'column', gap: 6 }}>
          <span style={{ display: 'flex', alignItems: 'center', gap: 6, color: 'var(--muted)', fontSize: 11, fontWeight: 650, letterSpacing: '.06em', textTransform: 'uppercase' }}>
            <Footprints size={13} /> Schritte
          </span>
          <span style={{ fontSize: 25, fontWeight: 540, letterSpacing: '-0.035em' }}>
            {heuteUhr?.schritte != null ? zahl(heuteUhr.schritte) : '—'}
          </span>
          <span style={{ fontSize: 11.5, color: 'var(--muted)' }}>
            {heuteUhr?.bodyBatteryMax != null ? `Body Battery ${Math.round(heuteUhr.bodyBatteryMax)}` : 'Stand der Uhr'}
          </span>
        </button>
      </div>

      {/* --- Training heute ------------------------------------------- */}
      <Abschnitt titel="Training heute" aktion={<button type="button" className="p-pille" onClick={() => navigate('/training')}>Plan</button>} />
      <Karte variante="gross">
        {heuteTrainingApp ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12 }}>
              <div>
                <p style={{ margin: 0, fontSize: 11, fontWeight: 650, letterSpacing: '.06em', textTransform: 'uppercase', color: 'var(--muted)' }}>Erledigt</p>
                <h2 style={{ margin: '4px 0 0', fontSize: 22, fontWeight: 600 }}>{heuteTrainingApp.name}</h2>
                <p style={{ margin: '4px 0 0', fontSize: 13, color: 'var(--muted)' }}>
                  {Math.round(Number(heuteTrainingApp.duration || heuteTrainingApp.duration_min || 0))} min
                  {heuteTrainingApp.calories ? ` · ${Math.round(Number(heuteTrainingApp.calories))} kcal` : ''}
                </p>
              </div>
              <Badge ton="gut">gespeichert</Badge>
            </div>
            <Knopf variante="rand" weit onClick={() => navigate('/verlauf')}>
              Einheit ansehen <ArrowRight size={16} />
            </Knopf>
          </div>
        ) : heuteEinheit ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <div>
              <p style={{ margin: 0, fontSize: 11, fontWeight: 650, letterSpacing: '.06em', textTransform: 'uppercase', color: 'var(--muted)' }}>Ansteht</p>
              <h2 style={{ margin: '4px 0 0', fontSize: 24, fontWeight: 600, letterSpacing: '-0.03em' }}>{heuteEinheit.name}</h2>
              <p style={{ margin: '6px 0 0', fontSize: 13, color: 'var(--muted)' }}>
                {heuteEinheit.dauer_min ? `${Math.round(heuteEinheit.dauer_min)} min` : 'Dauer offen'}
                {heuteEinheit.inhalt?.uebungen?.length ? ` · ${heuteEinheit.inhalt.uebungen.length} Übungen` : ''}
              </p>
            </div>
            <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
              <button
                type="button"
                onClick={() => navigate(`/einheit/${heuteEinheit.id}`)}
                aria-label="Training starten"
                style={{
                  width: 64,
                  height: 64,
                  borderRadius: 'var(--radius-pill)',
                  border: 0,
                  background: 'var(--akzent-flaeche)',
                  color: 'var(--auf-akzent)',
                  display: 'grid',
                  placeItems: 'center',
                  cursor: 'pointer',
                  flexShrink: 0,
                }}
              >
                <Dumbbell size={24} />
              </button>
              <div style={{ flex: 1, minWidth: 0 }}>
                <p style={{ margin: 0, fontSize: 14, fontWeight: 600 }}>Training starten</p>
                <p style={{ margin: 2, fontSize: 12, color: 'var(--muted)' }}>Sätze werden einzeln festgehalten.</p>
              </div>
            </div>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div>
              <p style={{ margin: 0, fontSize: 11, fontWeight: 650, letterSpacing: '.06em', textTransform: 'uppercase', color: 'var(--muted)' }}>Ruhetag</p>
              <h2 style={{ margin: '4px 0 0', fontSize: 21, fontWeight: 600 }}>Heute steht nichts an</h2>
              <p style={{ margin: '6px 0 0', fontSize: 13, color: 'var(--muted)' }}>
                {letzte ? `Letzte Einheit: ${letzte.name}` : 'Noch keine Einheit aufgezeichnet.'}
              </p>
            </div>
            <Knopf variante="voll" onClick={() => navigate('/training')}>
              <Dumbbell size={16} /> Trotzdem trainieren
            </Knopf>
          </div>
        )}
      </Karte>

      {/* --- Heute gegessen ------------------------------------------- */}
      <Abschnitt titel="Heute gegessen" aktion={<span style={{ fontSize: 12, color: 'var(--muted)' }}>Ziel {zahl(budget)} kcal</span>} />
      <Karte variante="gross">
        <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 16 }}>
          <div style={{ minWidth: 0 }}>
            <p style={{ margin: 0, fontSize: 11, fontWeight: 650, letterSpacing: '.06em', textTransform: 'uppercase', color: 'var(--muted)' }}>
              {offen >= 0 ? 'Noch offen' : 'Über dem Budget'}
            </p>
            <p style={{ margin: '4px 0 0', fontSize: 38, fontWeight: 480, letterSpacing: '-0.045em', lineHeight: 1 }}>
              {zahl(Math.abs(offen))}
              <span style={{ fontSize: 14, fontWeight: 500, color: 'var(--muted)', marginLeft: 6 }}>kcal</span>
            </p>
            <p style={{ margin: '6px 0 0', fontSize: 12.5, color: 'var(--muted)' }}>
              {zahl(sum.kcal)} gegessen von {zahl(budget)}
            </p>
          </div>
          <Pille onClick={() => setErfassenOffen(true)}>
            <Plus size={14} /> Erfassen
          </Pille>
        </div>

        <div style={{ display: 'flex', height: 8, borderRadius: 999, overflow: 'hidden', background: 'var(--surface-2)', margin: '16px 0 10px' }}>
          <span style={{ width: `${makroSumme ? (sum.protein / makroSumme) * 100 : 0}%`, background: 'var(--makro-protein)' }} />
          <span style={{ width: `${makroSumme ? (sum.carbs / makroSumme) * 100 : 0}%`, background: 'var(--makro-carbs)' }} />
          <span style={{ width: `${makroSumme ? (sum.fat / makroSumme) * 100 : 0}%`, background: 'var(--makro-fett)' }} />
        </div>
        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11.5, color: 'var(--muted)' }}>
          <span>Eiweiß {Math.round(sum.protein)} / {zielProtein} g</span>
          <span>Kohlenhydrate {Math.round(sum.carbs)} / {zielCarbs} g</span>
          <span>Fett {Math.round(sum.fat)} / {zielFett} g</span>
        </div>

        {letzteDrei.length > 0 ? (
          <div style={{ marginTop: 12 }}>
            {letzteDrei.map((z) => (
              <div key={z.titel} className="p-zeile">
                <span className="p-zeile__haupt">
                  <span className="p-zeile__titel">{z.titel}</span>
                  <span className="p-zeile__neben">{entries.filter((e) => e.meal === z.titel).length} Einträge</span>
                </span>
                <span className="p-zeile__wert">{zahl(z.kcal)} kcal</span>
              </div>
            ))}
          </div>
        ) : (
          <p style={{ margin: '12px 0 0', fontSize: 13, color: 'var(--muted)' }}>
            Noch nichts erfasst. Foto, Barcode oder Suche — alles in einem Schritt.
          </p>
        )}

        <Knopf variante="rand" weit style={{ marginTop: 14 }} onClick={() => navigate('/foods')}>
          <Utensils size={16} /> Ernährung öffnen
        </Knopf>
      </Karte>

      {/* --- Serie und letzte Einheit --------------------------------- */}
      <div className="p-raster p-raster--2">
        <Karte>
          <Kennzahl
            label="Serie"
            wert={serie.aktuell}
            einheit="Tage"
            fuss={serie.aktuell > 0 ? 'in Folge trainiert' : 'starte heute'}
          />
        </Karte>
        <Karte>
          <Kennzahl
            label="Letzte Einheit"
            wert={letzte ? Math.round(Number(letzte.duration || letzte.duration_min || 0)) : '—'}
            einheit={letzte ? 'min' : undefined}
            fuss={letzte ? `${letzte.name} · ${formatDay(toYmd(letzte.date))}` : 'noch nichts aufgezeichnet'}
          />
        </Karte>
      </div>

      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <Pille onClick={() => navigate('/verlauf')}>Verlauf</Pille>
        <Pille onClick={() => navigate('/coach')}><Sparkles size={13} /> Coach fragen</Pille>
        <Pille onClick={() => navigate('/stats')}>Statistik</Pille>
      </div>

      {/* --- Aufschlüsselung ----------------------------------------- */}
      <Sheet offen={scoreOffen} onClose={() => setScoreOffen(false)} titel="Tagesform">
        {tagesform ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
              <Ring wert={tagesform.score} max={100} groesse={92} dicke={8}>
                <span className="p-ring__zahl" style={{ fontSize: 28 }}>{tagesform.score}</span>
              </Ring>
              <div>
                <p style={{ margin: 0, fontSize: 17, fontWeight: 600 }}>{tagesform.urteil}</p>
                <p style={{ margin: '4px 0 0', fontSize: 12.5, color: 'var(--muted)' }}>
                  {tagesform.teile.length} von 4 Werten vorhanden
                </p>
              </div>
            </div>
            {tagesform.teile.map((t) => (
              <div key={t.id} style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13 }}>
                  <span style={{ fontWeight: 600 }}>{t.label}</span>
                  <span style={{ color: 'var(--muted)' }}>{t.roh} · {Math.round(t.wert)}</span>
                </div>
                <Balken wert={t.wert} max={100} />
                <span style={{ fontSize: 11, color: 'var(--muted)' }}>Gewicht {t.gewicht} %</span>
              </div>
            ))}
            <p style={{ margin: 0, fontSize: 12, color: 'var(--muted)', lineHeight: 1.5 }}>
              Der Score ist gerechnet, nicht geschätzt: Schlaf und Puls gegen dein 14-Tage-Mittel,
              Ermüdung aus RPE und Volumen, Belastung aus dem heutigen Trainingsvolumen.
            </p>
          </div>
        ) : (
          <Leer
            symbol={<RefreshCw size={20} />}
            titel="Noch keine Werte"
            text="Für einen Score braucht es mindestens zwei Werte: Schlaf, Ruhepuls, Ermüdung oder Belastung. Verbinde die Uhr im Profil, dann füllt sich das von selbst."
            aktion={<Knopf variante="voll" onClick={() => navigate('/profile')}>Körper verbinden</Knopf>}
          />
        )}
      </Sheet>

      {/* --- Erfassen ------------------------------------------------- */}
      <Sheet offen={erfassenOffen} onClose={() => setErfassenOffen(false)} titel="Essen erfassen">
        <div className="p-raster p-raster--2" style={{ gap: 10 }}>
          <Knopf variante="rand" gross style={{ flexDirection: 'column', height: 96, gap: 6 }} onClick={() => { setErfassenOffen(false); setFotoOffen(true); }}>
            <Camera size={20} /> Foto
          </Knopf>
          <Knopf variante="rand" gross style={{ flexDirection: 'column', height: 96, gap: 6 }} onClick={() => { setErfassenOffen(false); setBarcodeOffen(true); }}>
            <ScanBarcode size={20} /> Barcode
          </Knopf>
          <Knopf variante="rand" gross style={{ flexDirection: 'column', height: 96, gap: 6 }} onClick={() => { setErfassenOffen(false); navigate('/foods'); }}>
            <Search size={20} /> Suche
          </Knopf>
          <Knopf variante="rand" gross style={{ flexDirection: 'column', height: 96, gap: 6 }} onClick={() => { setErfassenOffen(false); navigate('/foods'); }}>
            <Utensils size={20} /> Schnell
          </Knopf>
        </div>
      </Sheet>

      {fotoOffen ? (
        <PhotoMealSheet
          date={date}
          onClose={() => setFotoOffen(false)}
          onSaved={() => { setFotoOffen(false); void laden(); }}
          onScan={() => { setFotoOffen(false); setBarcodeOffen(true); }}
        />
      ) : null}

      {barcodeOffen ? (
        <BarcodeSheet
          category="lunch"
          date={date}
          onClose={() => setBarcodeOffen(false)}
          onSaved={() => { setBarcodeOffen(false); void laden(); }}
        />
      ) : null}
    </div>
  );
}

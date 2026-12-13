/**
 * HeutePage — Startbildschirm der Gestaltungsschicht 3.0.
 *
 * Ein Held (Tagesform), darunter ein Bento-Raster aus Zeilen. Bis 4.3.0 war die
 * Reihenfolge fest (Zustand → Plan → Essen → Serie). Seit 4.4.0 ordnet Tim sie
 * selbst: „Ansicht bearbeiten" unten blendet Zeilen aus und verschiebt sie, die
 * Anordnung liegt im Profil (`dashboardLayout`). Die Karten selbst und ihre
 * Datenwege sind unverändert.
 */
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion } from 'motion/react';
import {
  ArrowRight,
  Camera,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Dumbbell,
  Flame,
  Footprints,
  GripVertical,
  HeartPulse,
  Moon,
  Plus,
  RefreshCw,
  RotateCcw,
  ScanBarcode,
  Search,
  SlidersHorizontal,
  Sparkles,
  Trophy,
  Utensils,
} from 'lucide-react';
import { useAuth } from '../lib/AuthContext';
import { api } from '../lib/api';
import PhotoMealSheet from '../simple/PhotoMealSheet';
import {
  fetchDay,
  formatDay,
  todayYmd,
  totals,
  type FoodEntry,
  type PlanWeek,
  type WorkoutEntry,
} from '../simple/simpleApi';
import { FastenKarte } from './FastenKarte';
import { toYmd } from '../simple/analytics';
import { trainingsSerie } from '../simple/serien';
import { vorratGarminStats, vorratPlan, vorratWorkouts } from '@/src/lib/vorladen';
import { vorratSync } from '@/src/lib/datenVorrat';
import {
  istStandard,
  normalisiereLayout,
  schalteZeile,
  sichtbareZeilen,
  verschiebeAuf,
  verschiebeZeile,
  zeileInfo,
  zuruecksetzen,
  type HeuteLayout,
  type HeuteZeileId,
} from '@/src/lib/heuteLayout';
import { computeWeeklyFatigue } from '@/src/lib/fatigueScore';
import { strengthVolumeForWorkout } from '@/src/lib/workoutAnalytics';
import type { Workout } from '@/src/types';
import { berechneTagesform } from '@/src/lib/tagesform';
import {
  Badge,
  Balken,
  Karte,
  Kopf,
  Kennzahl,
  Leer,
  Ring,
  Sheet,
  Skelett,
  Zahl,
  Zeile,
  tick,
} from './kit';

/* Barcode-Decoder (ZXing, ~1,3 MB Quellcode) erst beim Oeffnen des Scanners —
   im Startpaket kostete er jeden Kaltstart mit. */
const BarcodeSheet = lazy(() =>
  import('../simple/BarcodeSheet').then((m) => ({ default: m.BarcodeSheet })),
);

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

export default function HeutePage() {
  const { profile, updateProfile } = useAuth();
  const navigate = useNavigate();
  const date = todayYmd();

  /*
   * Erster Anstrich aus dem Vorrat: kommt man aus einem anderen Bereich zurück,
   * steht die Seite sofort da. Der Abruf darunter frischt nur noch auf.
   */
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
  /* Anordnung der Zeilen: aus dem Profil, lokal sofort angewendet. */
  const gespeichertLayout = useMemo(
    () => normalisiereLayout((profile as unknown as { dashboardLayout?: unknown } | null)?.dashboardLayout),
    [profile],
  );
  const [entwurf, setEntwurf] = useState<HeuteLayout | null>(null);
  const [ansichtOffen, setAnsichtOffen] = useState(false);
  const [ansichtFehler, setAnsichtFehler] = useState(false);
  const [speichert, setSpeichert] = useState(false);
  const [ziehId, setZiehId] = useState<HeuteZeileId | null>(null);

  const layout = entwurf ?? gespeichertLayout;
  const sichtbare = useMemo(() => sichtbareZeilen(layout), [layout]);

  /*
   * `updateProfile` bekommt bei jedem Profilwechsel eine neue Kennung. Über den
   * Ref bleibt der Rückruf stabil, sonst würde ein Effekt endlos nachspeichern.
   */
  const profilSpeichern = useRef(updateProfile);
  profilSpeichern.current = updateProfile;

  /* Anordnung sofort anzeigen, dann speichern — ein Fehlschlag bleibt sichtbar. */
  async function speichereLayout(naechstes: HeuteLayout) {
    setEntwurf(naechstes);
    if (JSON.stringify(naechstes) === JSON.stringify(gespeichertLayout)) return;
    setSpeichert(true);
    setAnsichtFehler(false);
    try {
      await profilSpeichern.current({ dashboardLayout: naechstes });
    } catch {
      setAnsichtFehler(true);
    } finally {
      setSpeichert(false);
    }
  }

  const [scoreOffen, setScoreOffen] = useState(false);
  const [erfassenOffen, setErfassenOffen] = useState(false);
  const [fotoOffen, setFotoOffen] = useState(false);
  const [barcodeOffen, setBarcodeOffen] = useState(false);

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
    macros?: { protein?: number; carbs?: number; fat?: number };
    type?: string;
  };
  const zielKcal = Number(goals.dailyCalories) || 2400;
  const zielProtein = Number(goals.macros?.protein) || 180;
  const zielCarbs = Number(goals.macros?.carbs) || 240;
  const zielFett = Number(goals.macros?.fat) || 80;
  const budget = garminGesamt ?? zielKcal;
  const offen = Math.round(budget - sum.kcal);
  const wasserLog = ((profile as unknown as { dailyWaterLog?: Record<string, number> } | null)?.dailyWaterLog ?? {}) as Record<string, number>;
  const wasserHeute = Number(wasserLog[date] ?? 0);
  const zielWasser = Number((goals as { dailyWater?: number }).dailyWater) || 2000;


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
      abend.set(e.meal, [...(abend.get(e.meal) ?? []), e]);
    }
    return [...abend.values()].slice(0, 3).map((gruppe) => ({
      titel: gruppe[0]?.meal || 'Mahlzeit',
      anzahl: gruppe.length,
      kcal: gruppe.reduce((a, e) => a + (Number(e.calories) || 0), 0),
    }));
  }, [entries]);

  const makroSumme = sum.protein + sum.carbs + sum.fat;
  const kcalAnteil = budget > 0 ? Math.min(1, sum.kcal / budget) : 0;

  if (laedt && entries.length === 0) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 14, paddingTop: 8 }}>
        <Skelett hoehe={30} breite="60%" />
        <Skelett hoehe={216} radius={34} />
        <div className="a-bento">
          <Skelett hoehe={96} radius={26} />
          <Skelett hoehe={96} radius={26} />
          <Skelett hoehe={96} radius={26} />
          <Skelett hoehe={96} radius={26} />
        </div>
      </div>
    );
  }

  if (fehler && entries.length === 0) {
    return (
      <Karte variante="held">
        <Leer
          symbol={<RefreshCw size={22} />}
          titel="Heute konnte nicht geladen werden"
          text="Der Server hat nicht geantwortet. Deine Daten sind gespeichert — es fehlt nur die Verbindung."
          aktion={
            <button type="button" className="a-knopf a-knopf--voll" onClick={() => void laden()}>
              Erneut versuchen
            </button>
          }
        />
      </Karte>
    );
  }

  /**
   * Zeichnet eine Zeile der Startseite. Welche Zeilen in welcher Reihenfolge
   * erscheinen, steht in `layout` (Profil → `dashboardLayout`).
   */
  function zeileRendern(id: HeuteZeileId, index: number) {
    const verzoegerung = 0.02 + index * 0.03;

    switch (id) {
      /* Intervallfasten: Timer für Phase und Restzeit. */
      case 'fasten':
        return <FastenKarte key={id} />;

      case 'tagesform':
        return (
          <Karte key={id} variante="held" verzoegerung={verzoegerung} style={{ padding: 0 }}>
            <button
              type="button"
              onClick={() => {
                tick(6);
                setScoreOffen(true);
              }}
              style={{
                display: 'grid',
                gridTemplateColumns: 'auto minmax(0,1fr)',
                gap: 18,
                alignItems: 'center',
                width: '100%',
                padding: 20,
                background: 'none',
                border: 0,
                textAlign: 'left',
                color: 'inherit',
                cursor: 'pointer',
              }}
            >
              <Ring
                wert={tagesform?.score ?? 0}
                max={100}
                groesse={132}
                dicke={11}
                ariaLabel={`Tagesform ${tagesform?.score ?? 0} von 100`}
              >
                <span className="a-ring__zahl" style={{ fontSize: 44 }}>
                  {tagesform ? <Zahl wert={tagesform.score} /> : '—'}
                </span>
                {tagesform ? <span className="a-ring__einheit">von 100</span> : null}
              </Ring>

              <div style={{ minWidth: 0, display: 'flex', flexDirection: 'column', gap: 8 }}>
                <span className="a-ueber">{tagesform ? tagesform.urteil : 'Tagesform'}</span>
                <span style={{ fontSize: 16, fontWeight: 540, lineHeight: 1.32, letterSpacing: '-0.02em' }}>
                  {tagesform
                    ? 'Aus Schlaf, Ruhepuls, Ermüdung und Belastung gerechnet.'
                    : 'Zwei Werte fehlen noch. Schlaf und Ruhepuls kommen von der Uhr.'}
                </span>
                <span
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 4,
                    fontSize: 12.5,
                    fontWeight: 620,
                    color: 'var(--a-mint)',
                  }}
                >
                  Aufschlüsselung <ChevronRight size={14} />
                </span>
              </div>
            </button>

            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(3, minmax(0,1fr))',
                borderTop: '1px solid var(--a-linie)',
              }}
            >
              {[
                {
                  icon: Moon,
                  label: 'Schlaf',
                  wert: heuteUhr?.schlafStunden != null
                    ? `${heuteUhr.schlafStunden.toLocaleString('de-DE', { maximumFractionDigits: 1 })} h`
                    : '—',
                  fuss: heuteUhr?.schlafScore != null ? `Score ${Math.round(heuteUhr.schlafScore)}` : 'keine Nacht',
                  ziel: '/health/schlaf',
                },
                {
                  icon: HeartPulse,
                  label: 'Puls',
                  wert: heuteUhr?.ruhepuls != null ? `${Math.round(heuteUhr.ruhepuls)}` : '—',
                  fuss: heuteUhr?.hrv != null ? `HRV ${Math.round(heuteUhr.hrv)} ms` : 'kein HRV',
                  ziel: '/health/koerper',
                },
                {
                  icon: Footprints,
                  label: 'Schritte',
                  wert: heuteUhr?.schritte != null ? zahl(heuteUhr.schritte) : '—',
                  fuss: heuteUhr?.stress != null ? `Stress ${Math.round(heuteUhr.stress)}` : 'heute',
                  ziel: '/health',
                },
              ].map((kachel, i) => {
                const Icon = kachel.icon;
                return (
                  <button
                    key={kachel.label}
                    type="button"
                    onClick={() => {
                      tick(5);
                      navigate(kachel.ziel);
                    }}
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 3,
                      padding: '12px 14px',
                      border: 0,
                      borderLeft: i > 0 ? '1px solid var(--a-linie)' : 0,
                      background: 'none',
                      color: 'inherit',
                      textAlign: 'left',
                      cursor: 'pointer',
                      minWidth: 0,
                    }}
                  >
                    <span
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 5,
                        fontSize: 10.5,
                        fontWeight: 650,
                        letterSpacing: '.07em',
                        textTransform: 'uppercase',
                        color: 'var(--a-muted)',
                      }}
                    >
                      <Icon size={12} /> {kachel.label}
                    </span>
                    <span className="a-zahl" style={{ fontSize: 20 }}>{kachel.wert}</span>
                    <span style={{ fontSize: 10.5, color: 'var(--a-muted)' }}>{kachel.fuss}</span>
                  </button>
                );
              })}
            </div>
          </Karte>
        );

      case 'training':
        return (
          <Karte key={id} variante="flach" verzoegerung={verzoegerung} style={{ gap: 14 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <span
                style={{
                  display: 'grid',
                  placeItems: 'center',
                  width: 34,
                  height: 34,
                  borderRadius: 12,
                  background: 'var(--a-koralle-weich)',
                  color: 'var(--a-koralle)',
                }}
              >
                <Dumbbell size={17} />
              </span>
              <span style={{ flex: 1, minWidth: 0 }}>
                <span className="a-ueber" style={{ display: 'block' }}>
                  {heuteTrainingApp ? 'Heute erledigt' : heuteEinheit ? 'Heute im Plan' : 'Training'}
                </span>
                <span style={{ display: 'block', fontSize: 17, fontWeight: 580, letterSpacing: '-0.02em', marginTop: 2 }}>
                  {heuteTrainingApp?.name || heuteEinheit?.name || 'Ruhetag'}
                </span>
              </span>
              {heuteEinheit ? (
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.94 }}
                  onClick={() => {
                    tick(10);
                    navigate(`/einheit/${heuteEinheit.id}`);
                  }}
                  aria-label="Training starten"
                  style={{
                    width: 54,
                    height: 54,
                    borderRadius: '50%',
                    border: 0,
                    background: 'var(--a-verlauf-held)',
                    color: '#04120b',
                    display: 'grid',
                    placeItems: 'center',
                    cursor: 'pointer',
                    flexShrink: 0,
                    boxShadow: '0 12px 28px -14px rgb(73 200 242 / 0.7)',
                  }}
                >
                  <Dumbbell size={22} />
                </motion.button>
              ) : null}
            </div>

            <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap' }}>
              <div style={{ flex: '1 1 90px' }}>
                <Kennzahl
                  label="Serie"
                  wert={<Zahl wert={serie.aktuell} />}
                  einheit="Tage"
                  fuss={serie.aktuell > 0 ? 'in Folge' : 'starte heute'}
                />
              </div>
              <div style={{ flex: '1 1 90px' }}>
                <Kennzahl
                  label="Letzte Einheit"
                  wert={letzte ? <Zahl wert={Number(letzte.duration || letzte.duration_min || 0)} /> : '—'}
                  einheit={letzte ? 'min' : undefined}
                  fuss={letzte ? `${letzte.name}` : 'nichts aufgezeichnet'}
                />
              </div>
              {!heuteEinheit ? (
                <button
                  type="button"
                  className="a-knopf a-knopf--rand"
                  onClick={() => navigate('/training')}
                  style={{ alignSelf: 'flex-end', flexShrink: 0 }}
                >
                  Trotzdem trainieren
                </button>
              ) : null}
            </div>
          </Karte>
        );

      case 'essen':
        return (
          <Karte key={id} variante="flach" verzoegerung={verzoegerung} style={{ gap: 14 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
              <Ring
                wert={sum.kcal}
                max={budget}
                groesse={74}
                dicke={8}
                verlauf="sonne"
                ariaLabel={`${zahl(sum.kcal)} von ${zahl(budget)} Kilokalorien`}
              >
                <span className="a-ring__zahl" style={{ fontSize: 16 }}>
                  {Math.round(kcalAnteil * 100)}
                </span>
                <span className="a-ring__einheit" style={{ fontSize: 8 }}>%</span>
              </Ring>
              <div style={{ flex: 1, minWidth: 0 }}>
                <span className="a-ueber">{offen >= 0 ? 'Noch offen' : 'Über dem Budget'}</span>
                <div style={{ display: 'flex', alignItems: 'baseline', gap: 5 }}>
                  <span className="a-display" style={{ fontSize: 40, color: offen >= 0 ? 'var(--a-ink)' : 'var(--a-koralle)' }}>
                    {zahl(Math.abs(offen))}
                  </span>
                  <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--a-muted)' }}>kcal</span>
                </div>
                <span style={{ fontSize: 11.5, color: 'var(--a-muted)' }}>
                  {zahl(sum.kcal)} gegessen von {zahl(budget)}
                </span>
              </div>
              <motion.button
                type="button"
                whileTap={{ scale: 0.94 }}
                onClick={() => {
                  tick(8);
                  setErfassenOffen(true);
                }}
                aria-label="Essen erfassen"
                style={{
                  width: 46,
                  height: 46,
                  borderRadius: '50%',
                  border: 0,
                  background: 'var(--a-violett-weich)',
                  color: 'var(--a-violett)',
                  display: 'grid',
                  placeItems: 'center',
                  cursor: 'pointer',
                  flexShrink: 0,
                }}
              >
                <Plus size={20} />
              </motion.button>
            </div>

            <div style={{ display: 'flex', height: 8, borderRadius: 999, overflow: 'hidden', background: 'var(--a-flaeche-3)' }}>
              <motion.span
                initial={{ width: 0 }}
                animate={{ width: `${makroSumme ? (sum.protein / makroSumme) * 100 : 0}%` }}
                transition={{ type: 'spring', stiffness: 80, damping: 18 }}
                style={{ background: 'var(--makro-protein)' }}
              />
              <motion.span
                initial={{ width: 0 }}
                animate={{ width: `${makroSumme ? (sum.carbs / makroSumme) * 100 : 0}%` }}
                transition={{ type: 'spring', stiffness: 80, damping: 18, delay: 0.05 }}
                style={{ background: 'var(--makro-carbs)' }}
              />
              <motion.span
                initial={{ width: 0 }}
                animate={{ width: `${makroSumme ? (sum.fat / makroSumme) * 100 : 0}%` }}
                transition={{ type: 'spring', stiffness: 80, damping: 18, delay: 0.1 }}
                style={{ background: 'var(--makro-fett)' }}
              />
            </div>

            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', fontSize: 11.5, color: 'var(--a-muted)' }}>
              <span>Eiweiß {Math.round(sum.protein)}/{zielProtein} g</span>
              <span>·</span>
              <span>Kohlenhydrate {Math.round(sum.carbs)}/{zielCarbs} g</span>
              <span>·</span>
              <span>Fett {Math.round(sum.fat)}/{zielFett} g</span>
            </div>

            {letzteDrei.length > 0 ? (
              <div>
                {letzteDrei.map((z) => (
                  <Zeile key={z.titel} titel={z.titel} neben={`${z.anzahl} Einträge`} wert={`${zahl(z.kcal)} kcal`} />
                ))}
              </div>
            ) : (
              <p className="a-leise" style={{ margin: 0 }}>
                Noch nichts erfasst. Foto, Barcode oder Suche — alles in einem Schritt.
              </p>
            )}

            <button type="button" className="a-knopf a-knopf--rand a-knopf--weit" onClick={() => navigate('/foods')}>
              <Utensils size={16} /> Ernährung öffnen
            </button>
          </Karte>
        );

      case 'wasser':
        return (
          <button
            key={id}
            type="button"
            className="a-karte a-karte--zwei"
            onClick={() => navigate('/foods')}
            style={{ textAlign: 'left', cursor: 'pointer', color: 'inherit', font: 'inherit' }}
          >
            <Kennzahl
              label="Wasser"
              wert={`${(wasserHeute / 1000).toLocaleString('de-DE', { maximumFractionDigits: 2 })}`}
              einheit={`/ ${(zielWasser / 1000).toLocaleString('de-DE', { maximumFractionDigits: 1 })} l`}
              fuss={wasserHeute >= zielWasser ? 'Ziel erreicht' : 'antippen zum Nachtragen'}
              kind={<Balken wert={wasserHeute} max={zielWasser} hoehe={5} ariaLabel="Wasser" />}
            />
          </button>
        );

      case 'bodybattery':
        return (
          <Karte key={id} variante="zwei" verzoegerung={verzoegerung}>
            <Kennzahl
              label="Body Battery"
              wert={<Zahl wert={heuteUhr?.bodyBatteryMax ?? null} />}
              einheit={heuteUhr?.bodyBatteryMax != null ? '%' : ''}
              fuss={heuteUhr?.bodyBatteryMax != null ? 'Höchstwert heute' : 'keine Uhr-Werte'}
            />
          </Karte>
        );

      case 'schnellzugriff':
        return (
          <div key={id} style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button type="button" className="a-chip" onClick={() => navigate('/verlauf')}>
              Verlauf <ArrowRight size={13} />
            </button>
            <button type="button" className="a-chip" onClick={() => navigate('/coach')}>
              <Sparkles size={13} /> Coach fragen
            </button>
            <button type="button" className="a-chip" onClick={() => navigate('/stats')}>
              <Trophy size={13} /> Statistik
            </button>
          </div>
        );

      default:
        return null;
    }
  }

  const stunde = new Date().getHours();
  const vorname = profile?.firstName || 'Tim';

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <Kopf
        augenbraue={formatDay(date)}
        titel={`${gruss(stunde)}, ${vorname}`}
        hinweis={
          tagesform
            ? tagesform.urteil
            : 'Noch keine Werte für heute — die Uhr hat noch nicht synchronisiert.'
        }
        aktion={serie.aktuell > 0 ? <Badge><Flame size={12} /> {serie.aktuell} Tage</Badge> : undefined}
      />

      {/* -------------------------------------------- Zeilen in eigener Ordnung */}
      <div className="a-bento a-bento--frei" style={{ gap: 16 }}>
        {sichtbare.map((id, i) => (
          <div
            key={id}
            className={[zeileInfo(id).breite === 2 ? 'a-span-2' : '', `a-bento__${id}`]
              .filter(Boolean)
              .join(' ')}
            style={{ minWidth: 0 }}
          >
            {zeileRendern(id, i)}
          </div>
        ))}
      </div>

      {sichtbare.length === 0 ? (
        <Karte variante="nackt">
          <Leer
            symbol={<SlidersHorizontal size={22} />}
            titel="Alles ausgeblendet"
            text="Jede Zeile ist abgeschaltet. Über „Ansicht bearbeiten“ unten holst du sie zurück."
          />
        </Karte>
      ) : null}

      <button
        type="button"
        className="a-knopf a-knopf--rand a-knopf--weit"
        onClick={() => {
          tick(6);
          setAnsichtOffen(true);
        }}
      >
        <SlidersHorizontal size={15} /> Ansicht bearbeiten
      </button>

      {/* ------------------------------------------------------ Ansicht ordnen */}
      <Sheet offen={ansichtOffen} onClose={() => setAnsichtOffen(false)} titel="Ansicht bearbeiten">
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <p style={{ margin: 0, fontSize: 12.5, lineHeight: 1.55, color: 'var(--a-muted)' }}>
            Zieh eine Zeile am Griff oder nimm die Pfeile. Der Schalter blendet sie aus. Die
            Anordnung liegt im Profil und gilt auf jedem Gerät.
          </p>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {layout.reihenfolge.map((id, i) => {
              const info = zeileInfo(id);
              const an = !layout.aus.includes(id);
              const erster = i === 0;
              const letzter = i === layout.reihenfolge.length - 1;
              return (
                <div
                  key={id}
                  draggable
                  onDragStart={() => setZiehId(id)}
                  onDragEnd={() => setZiehId(null)}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    e.preventDefault();
                    if (ziehId && ziehId !== id) void speichereLayout(verschiebeAuf(layout, ziehId, id));
                    setZiehId(null);
                  }}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 6,
                    padding: '8px 8px 8px 10px',
                    borderRadius: 18,
                    border: `1px solid ${ziehId === id ? 'var(--a-linie-stark)' : 'var(--a-linie)'}`,
                    background: an ? 'var(--a-flaeche-2)' : 'transparent',
                    opacity: an ? 1 : 0.5,
                  }}
                >
                  <GripVertical
                    size={15}
                    aria-hidden
                    style={{ flexShrink: 0, color: 'var(--a-muted)', cursor: 'grab' }}
                  />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <p style={{ margin: 0, fontSize: 13.5, fontWeight: 620 }}>{info.titel}</p>
                    <p style={{ margin: '2px 0 0', fontSize: 11, lineHeight: 1.35, color: 'var(--a-muted)' }}>
                      {info.hinweis}
                    </p>
                  </div>
                  <button
                    type="button"
                    aria-label={`${info.titel} nach oben`}
                    disabled={erster}
                    onClick={() => void speichereLayout(verschiebeZeile(layout, id, -1))}
                    style={{
                      display: 'grid',
                      placeItems: 'center',
                      width: 32,
                      height: 32,
                      flexShrink: 0,
                      border: 0,
                      borderRadius: '50%',
                      background: 'none',
                      color: 'var(--a-ink)',
                      cursor: erster ? 'default' : 'pointer',
                      opacity: erster ? 0.25 : 1,
                    }}
                  >
                    <ChevronUp size={17} />
                  </button>
                  <button
                    type="button"
                    aria-label={`${info.titel} nach unten`}
                    disabled={letzter}
                    onClick={() => void speichereLayout(verschiebeZeile(layout, id, 1))}
                    style={{
                      display: 'grid',
                      placeItems: 'center',
                      width: 32,
                      height: 32,
                      flexShrink: 0,
                      border: 0,
                      borderRadius: '50%',
                      background: 'none',
                      color: 'var(--a-ink)',
                      cursor: letzter ? 'default' : 'pointer',
                      opacity: letzter ? 0.25 : 1,
                    }}
                  >
                    <ChevronDown size={17} />
                  </button>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={an}
                    aria-label={`${info.titel} anzeigen`}
                    onClick={() => {
                      tick(5);
                      void speichereLayout(schalteZeile(layout, id));
                    }}
                    style={{
                      position: 'relative',
                      width: 46,
                      height: 28,
                      flexShrink: 0,
                      marginLeft: 2,
                      padding: 0,
                      border: '1px solid var(--a-linie-stark)',
                      borderRadius: 999,
                      background: an ? 'var(--a-verlauf-held)' : 'var(--a-flaeche-3)',
                      cursor: 'pointer',
                      transition: 'background 180ms var(--a-ease)',
                    }}
                  >
                    <span
                      aria-hidden
                      style={{
                        position: 'absolute',
                        top: 2,
                        left: an ? 20 : 2,
                        width: 22,
                        height: 22,
                        borderRadius: '50%',
                        background: 'var(--a-ink)',
                        transition: 'left 180ms var(--a-ease)',
                      }}
                    />
                  </button>
                </div>
              );
            })}
          </div>

          {ansichtFehler ? (
            <p role="alert" style={{ margin: 0, fontSize: 12, lineHeight: 1.5, color: 'var(--a-rot)' }}>
              Nicht gespeichert — der Server hat nicht geantwortet. Die Anordnung bleibt auf diesem
              Gerät, bis du erneut speicherst.
            </p>
          ) : null}

          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <button
              type="button"
              className="a-knopf a-knopf--still"
              disabled={istStandard(layout) || speichert}
              onClick={() => void speichereLayout(zuruecksetzen())}
            >
              <RotateCcw size={14} /> Standard
            </button>
            <span style={{ flex: 1 }} />
            <span style={{ fontSize: 11.5, color: 'var(--a-muted)' }}>
              {speichert ? 'Speichert …' : 'gespeichert'}
            </span>
          </div>

          <button
            type="button"
            className="a-knopf a-knopf--voll a-knopf--weit"
            onClick={() => setAnsichtOffen(false)}
          >
            Fertig
          </button>
        </div>
      </Sheet>


      {/* --------------------------------------------------- Aufschlüsselung */}
      <Sheet offen={scoreOffen} onClose={() => setScoreOffen(false)} titel="Tagesform">
        {tagesform ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
              <Ring wert={tagesform.score} max={100} groesse={96} dicke={9}>
                <span className="a-ring__zahl" style={{ fontSize: 30 }}>{tagesform.score}</span>
              </Ring>
              <div>
                <p style={{ margin: 0, fontSize: 17, fontWeight: 600 }}>{tagesform.urteil}</p>
                <p style={{ margin: '4px 0 0', fontSize: 12.5, color: 'var(--a-muted)' }}>
                  {tagesform.teile.length} von 4 Werten vorhanden
                </p>
              </div>
            </div>
            {tagesform.teile.map((teil) => (
              <div key={teil.id} style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13 }}>
                  <span style={{ fontWeight: 600 }}>{teil.label}</span>
                  <span style={{ color: 'var(--a-muted)' }}>{teil.roh} · {Math.round(teil.wert)}</span>
                </div>
                <Balken wert={teil.wert} max={100} ariaLabel={teil.label} />
                <span style={{ fontSize: 11, color: 'var(--a-muted)' }}>Gewicht {teil.gewicht} %</span>
              </div>
            ))}
            <p className="a-leise" style={{ margin: 0 }}>
              Der Score ist gerechnet, nicht geschätzt: Schlaf und Puls gegen dein 14-Tage-Mittel,
              Ermüdung aus RPE und Volumen, Belastung aus dem heutigen Trainingsvolumen.
            </p>
          </div>
        ) : (
          <Leer
            symbol={<RefreshCw size={20} />}
            titel="Noch keine Werte"
            text="Für einen Score braucht es mindestens zwei Werte: Schlaf, Ruhepuls, Ermüdung oder Belastung. Verbinde die Uhr im Profil, dann füllt sich das von selbst."
            aktion={
              <button type="button" className="a-knopf a-knopf--voll" onClick={() => navigate('/profile')}>
                Körper verbinden
              </button>
            }
          />
        )}
      </Sheet>

      {/* --------------------------------------------------------- Erfassen */}
      <Sheet offen={erfassenOffen} onClose={() => setErfassenOffen(false)} titel="Essen erfassen">
        <div className="a-bento" style={{ gap: 10 }}>
          {[
            { icon: Camera, label: 'Foto', tun: () => { setErfassenOffen(false); setFotoOffen(true); } },
            { icon: ScanBarcode, label: 'Barcode', tun: () => { setErfassenOffen(false); setBarcodeOffen(true); } },
            { icon: Search, label: 'Suche', tun: () => { setErfassenOffen(false); navigate('/foods'); } },
            { icon: Utensils, label: 'Schnell', tun: () => { setErfassenOffen(false); navigate('/foods'); } },
          ].map((weg) => {
            const Icon = weg.icon;
            return (
              <motion.button
                key={weg.label}
                type="button"
                whileTap={{ scale: 0.96 }}
                className="a-karte"
                onClick={() => {
                  tick(8);
                  weg.tun();
                }}
                style={{ alignItems: 'center', justifyContent: 'center', height: 96, gap: 8, cursor: 'pointer' }}
              >
                <Icon size={22} />
                <span style={{ fontSize: 13, fontWeight: 600 }}>{weg.label}</span>
              </motion.button>
            );
          })}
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
        <Suspense fallback={null}>
          <BarcodeSheet
            category="lunch"
            date={date}
            onClose={() => setBarcodeOffen(false)}
            onSaved={() => { setBarcodeOffen(false); void laden(); }}
          />
        </Suspense>
      ) : null}
    </div>
  );
}

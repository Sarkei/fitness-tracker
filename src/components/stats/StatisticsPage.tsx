/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useMemo, useState, type ReactElement, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '@/src/lib/api';
import CoachAdherenceWidget from '@/src/components/dashboard/CoachAdherenceWidget';
import type { CoachDashboardSummary } from '@/src/lib/coach/coachDashboardSummary';
import {
  Bar,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
  Area,
  AreaChart,
} from 'recharts';
import { useAuth } from '@/src/lib/AuthContext';
import { useWorkouts } from '@/src/lib/useWorkouts';
import { useNutrition } from '@/src/lib/useNutrition';
import { useAppBootstrap } from '@/src/lib/AppDataContext';
import {
  Activity,
  Apple,
  ArrowRight,
  BarChart2,
  Clock,
  Dumbbell,
  FileText,
  Flame,
  Layers2,
  Scale,
  Target,
  TrendingDown,
  TrendingUp,
  Trophy,
  Minus,
  RefreshCw,
  Zap,
} from 'lucide-react';
import { format, subDays, eachDayOfInterval, startOfWeek } from 'date-fns';
import { de as dfDe, enUS as dfEnUS } from 'date-fns/locale';
import { useI18n } from '@/src/lib/i18n';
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
  Skelett,
  Zeile,
} from '@/src/components/kit/kit';
import {
  computeExercisePRTable,
  computeVolumeByExercise,
  computeWeeklyEnergyBalance,
  KCAL_PER_KG_FAT_EQUIV,
} from '@/src/lib/fitnessInsights';
import {
  computeCardioAggregates,
  computeTopE1rmTable,
  computeVolumeByMuscle,
  dayTrainingVolume,
} from '@/src/lib/workoutAnalytics';
import { computeWeeklyFatigue } from '@/src/lib/fatigueScore';
import { e1rmReihe } from '@/src/lib/prDetection';
import { effectiveNutritionTotals } from '@/src/lib/nutritionTotals';
import { resolveWeightHistoryForProfile } from '@/src/lib/weightHistory';

function dayKey(date: string | Date): string {
  return typeof date === 'string' ? date.split('T')[0] : format(new Date(date), 'yyyy-MM-dd');
}

/* ---------------------------------------------------------- Diagramm-Sprache */

/** Fläche, Rand und Schrift der Tooltips — alles aus puls.css. */
const TT = {
  borderRadius: 14,
  backgroundColor: 'var(--surface)',
  border: '1px solid var(--line)',
  color: 'var(--ink)',
  fontSize: 11.5,
  fontWeight: 600,
  boxShadow: 'var(--ds-shadow)',
} as const;

/** Achsenbeschriftung: klein, ruhig, in Tinte-Nebenton. */
const ACHSE = { fontSize: 11, fill: 'var(--muted)', fontWeight: 600 } as const;

const GITTER = 'var(--line)';

/**
 * Zwei Karten nebeneinander, sobald Platz ist. Unter 430 px bleibt es eine
 * Spalte — Diagramme brauchen die volle Breite, um lesbar zu sein.
 */
const WEIT = {
  display: 'grid',
  gap: 16,
  gridTemplateColumns: 'repeat(auto-fit, minmax(min(430px, 100%), 1fr))',
} as const;

/** Kopf einer Diagrammkarte: Titel, Unterzeile, Symbol rechts. */
function Diagrammkopf({
  titel,
  unter,
  icon,
}: {
  titel: string;
  unter?: string;
  icon?: ReactNode;
}) {
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'flex-start',
        justifyContent: 'space-between',
        gap: 10,
        marginBottom: 12,
      }}
    >
      <div style={{ minWidth: 0 }}>
        <h3 style={{ margin: 0, fontSize: 14.5, fontWeight: 620, letterSpacing: '-0.02em' }}>{titel}</h3>
        {unter ? <p style={{ margin: '2px 0 0', fontSize: 12, color: 'var(--muted)' }}>{unter}</p> : null}
      </div>
      {icon ? <span style={{ color: 'var(--muted)', flexShrink: 0 }}>{icon}</span> : null}
    </div>
  );
}

/** Rahmen für ein Diagramm: feste Höhe, damit Recharts nicht springt. */
function Diagrammflaeche({ hoehe = 300, children }: { hoehe?: number; children: ReactElement }) {
  return (
    <div style={{ width: '100%', height: hoehe, minWidth: 0 }}>
      <ResponsiveContainer width="100%" height="100%">
        {children}
      </ResponsiveContainer>
    </div>
  );
}

type NutritionStatsTooltipProps = {
  active?: boolean;
  payload?: readonly { payload?: Record<string, unknown> }[];
  t: (key: string) => string;
  dfLocale: typeof dfDe;
};

function NutritionStatsTooltip({ active, payload, t, dfLocale }: NutritionStatsTooltipProps) {
  if (!active || !payload?.length) return null;
  type Row = { key?: string; calories?: number; target?: number };
  type SeriesPt = { payload?: Record<string, unknown>; dataKey?: string | number; value?: number | string };
  const list = payload as unknown as SeriesPt[];
  /** Gemeinsame Datenzeile – Nährwerte immer aus diesem Objekt (nicht `value` einzelner Serien, vermeidet Verwechslung mit Ziel-Linie). */
  const row = list.find(p => p.payload != null)?.payload as Row | undefined;
  if (!row?.key) return null;
  const dateLabel = format(new Date(`${row.key}T12:00:00`), 'PP', { locale: dfLocale });
  const kcal = Math.round(Number(row.calories ?? 0));
  const targetK = Math.round(Number(row.target ?? 0));
  return (
    <div
      style={{
        maxWidth: 220,
        padding: '10px 12px',
        borderRadius: 14,
        border: '1px solid var(--line)',
        background: 'var(--surface)',
        color: 'var(--ink)',
        boxShadow: 'var(--ds-shadow)',
      }}
    >
      <p
        style={{
          margin: '0 0 6px',
          fontSize: 10.5,
          fontWeight: 650,
          letterSpacing: '.07em',
          textTransform: 'uppercase',
          color: 'var(--muted)',
        }}
      >
        {dateLabel}
      </p>
      <p style={{ margin: 0, fontSize: 12.5, fontWeight: 620 }} className="tabular-nums">
        {t('stats.chart.kcal')}: {kcal} kcal
      </p>
      <p style={{ margin: '2px 0 0', fontSize: 12.5, fontWeight: 620, color: 'var(--warn)' }} className="tabular-nums">
        {t('stats.chart.target')}: {targetK} kcal
      </p>
    </div>
  );
}

type GoalType = 'lose' | 'maintain' | 'gain';

/** Maintain: Ø kcal/Tag vs. Ziel (avgNet) – innerhalb ± dieses Werts = „auf Kurs“. */
const MAINTAIN_AVG_NET_KCAL_BAND = 250;

/** Maintain: kg/Woche-Schätzung, rechnerisch konsistent zu {@link MAINTAIN_AVG_NET_KCAL_BAND}. */
const maintainProjectedKgOkBand = (MAINTAIN_AVG_NET_KCAL_BAND * 7) / KCAL_PER_KG_FAT_EQUIV;

/** Richtung passt zum Profilziel → Minze, sonst Ziegel. Nur über Tokens. */
const TREND_OK = 'var(--success)';
const TREND_BAD = 'var(--danger)';

/** Abweichung Ø/Tag vs. Ziel (intake − burn − Tagesziel): Farbe abhängig vom Profilziel. */
function energyKcalTrendColor(goal: GoalType | undefined, avgNet: number): string {
  const g = goal ?? 'maintain';
  if (g === 'lose') return avgNet <= 0 ? TREND_OK : TREND_BAD;
  if (g === 'gain') return avgNet >= 0 ? TREND_OK : TREND_BAD;
  return Math.abs(avgNet) <= MAINTAIN_AVG_NET_KCAL_BAND ? TREND_OK : TREND_BAD;
}

/** Geschätzte kg/Wochenänderung – Farbe abhängig vom Profilziel; Maintain mit Band zu ±250 kcal/Tag. */
function energyKgTrendColor(goal: GoalType | undefined, projectedKgPerWeek: number): string {
  const g = goal ?? 'maintain';
  if (g === 'lose') return projectedKgPerWeek <= 0 ? TREND_OK : TREND_BAD;
  if (g === 'gain') return projectedKgPerWeek >= 0 ? TREND_OK : TREND_BAD;
  return Math.abs(projectedKgPerWeek) <= maintainProjectedKgOkBand ? TREND_OK : TREND_BAD;
}

export default function StatisticsPage() {
  const { profile } = useAuth();
  const { t, locale } = useI18n();
  const dfLocale = locale === 'de' ? dfDe : dfEnUS;
  const { workouts } = useWorkouts();
  const { nutritionEntries } = useNutrition();
  const navigate = useNavigate();
  const { loading: bootstrapLoading, error: bootstrapError, retry: retryBootstrap } = useAppBootstrap();
  const [range, setRange] = useState<'7' | '14' | '30'>('14');
  const [coachSummary, setCoachSummary] = useState<CoachDashboardSummary | null>(null);

  useEffect(() => {
    void api<CoachDashboardSummary | null>('/api/coach/dashboard-summary')
      .then(setCoachSummary)
      .catch(() => setCoachSummary(null));
  }, []);

  const weekStart = startOfWeek(new Date(), { weekStartsOn: 1 });
  const dailyTargetKcal = profile?.goals?.dailyCalories || 2400;
  const goalType = (['lose', 'maintain', 'gain'].includes(String(profile?.goals?.type))
    ? profile?.goals?.type
    : 'maintain') as GoalType;

  const daySpan = range === '7' ? 7 : range === '14' ? 14 : 30;
  const rangeEnd = new Date();
  const rangeStart = subDays(rangeEnd, daySpan - 1);
  const dayKeys = useMemo(
    () => eachDayOfInterval({ start: rangeStart, end: rangeEnd }).map(d => format(d, 'yyyy-MM-dd')),
    [rangeStart, rangeEnd]
  );

  const rangeWorkouts = useMemo(
    () => workouts.filter(w => dayKeys.includes(dayKey(w.date))),
    [workouts, dayKeys],
  );

  const trainingSeries = useMemo(() => {
    return dayKeys.map(ds => {
      const dayWorkouts = workouts.filter(w => dayKey(w.date) === ds);
      const sessions = dayWorkouts.length;
      const volume = dayTrainingVolume(workouts, ds);
      const burned = dayWorkouts.reduce((s, w) => s + (w.caloriesBurned || 0), 0);
      return {
        key: ds,
        label: format(new Date(ds + 'T12:00:00'), 'EEE', { locale: dfLocale }),
        sessions,
        volume,
        burned,
      };
    });
  }, [dayKeys, workouts, dfLocale]);

  const nutritionByDay = useMemo(() => {
    const map = new Map<string, { kcal: number; p: number; c: number; f: number }>();
    for (const ds of dayKeys) map.set(ds, { kcal: 0, p: 0, c: 0, f: 0 });
    for (const e of nutritionEntries) {
      const ds = dayKey(e.date);
      const cur = map.get(ds);
      if (!cur) continue;
      const tot = effectiveNutritionTotals(e);
      cur.kcal += tot.calories;
      cur.p += tot.protein;
      cur.c += tot.carbs;
      cur.f += tot.fat;
    }
    return dayKeys.map(ds => {
      const x = map.get(ds)!;
      return {
        key: ds,
        label: format(new Date(ds + 'T12:00:00'), 'EEE', { locale: dfLocale }),
        calories: Math.round(x.kcal),
        protein: Math.round(x.p),
        carbs: Math.round(x.c),
        fat: Math.round(x.f),
        target: dailyTargetKcal,
      };
    });
  }, [dayKeys, nutritionEntries, dailyTargetKcal, dfLocale]);

  const weightHistory = useMemo(() => resolveWeightHistoryForProfile(profile), [profile]);
  const weightSeries = useMemo(() => {
    const sorted = [...weightHistory].sort(
      (a, b) => new Date(a.date).getTime() - new Date(b.date).getTime()
    );
    return sorted.slice(-24).map(w => ({
      date: format(new Date(w.date), 'd. MMM', { locale: dfLocale }),
      value: w.value,
    }));
  }, [weightHistory, dfLocale]);

  /**
   * Y-Achse des Gewichts: bei einem einzigen Wert ±2 kg um die Wiegung, bei mehreren
   * ein sinnvoller Puffer. Vorher zeigte die Autoskalierung eines einzelnen Punktes
   * 113–115 kg und täuschte einen starken Verlauf vor.
   */
  const weightDomain = useMemo<[number, number]>(() => {
    const werte = weightSeries.map((w) => Number(w.value)).filter((v) => Number.isFinite(v));
    if (!werte.length) return [0, 1];
    if (werte.length === 1) return [Math.round(werte[0]) - 2, Math.round(werte[0]) + 2];
    const min = Math.min(...werte);
    const max = Math.max(...werte);
    const puffer = Math.max(0.5, (max - min) * 0.25);
    return [Math.floor(min - puffer), Math.ceil(max + puffer)];
  }, [weightSeries]);

  const weightDelta = useMemo(() => {
    const sorted = [...weightHistory].sort(
      (a, b) => new Date(a.date).getTime() - new Date(b.date).getTime()
    );
    if (sorted.length < 2) return null;
    const first = sorted[0].value;
    const last = sorted[sorted.length - 1].value;
    return Math.round((last - first) * 10) / 10;
  }, [weightHistory]);

  const muscleBars = useMemo(() => {
    const rows = computeVolumeByMuscle(rangeWorkouts);
    const max = Math.max(...rows.map(r => r.volume), 1);
    const idMap: Record<string, string> = {
      brust: 'chest',
      rücken: 'back',
      beine: 'legs',
      arme: 'arms',
      core: 'core',
      schulter: 'shoulders',
    };
    return rows.map(r => ({
      id: idMap[r.muscleId] || r.muscleId,
      name: t(r.labelKey),
      pct: Math.round((r.volume / max) * 100),
      count: r.volume,
    }));
  }, [rangeWorkouts, t]);

  const weeklyFatigue = useMemo(() => computeWeeklyFatigue(workouts), [workouts]);
  const cardioAgg = useMemo(() => computeCardioAggregates(rangeWorkouts), [rangeWorkouts]);
  const e1rmTable = useMemo(() => computeTopE1rmTable(rangeWorkouts, 8), [rangeWorkouts]);
  const recentSessions = useMemo(
    () =>
      [...rangeWorkouts]
        .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())
        .slice(0, 6),
    [rangeWorkouts],
  );

  const sessionsInRange = useMemo(() => trainingSeries.reduce((s, d) => s + d.sessions, 0), [trainingSeries]);
  const volumeInRange = useMemo(() => trainingSeries.reduce((s, d) => s + d.volume, 0), [trainingSeries]);
  const nutritionDaysLogged = useMemo(() => nutritionByDay.filter(d => d.calories > 0).length, [nutritionByDay]);
  const avgKcalInRange = useMemo(() => {
    const sum = nutritionByDay.reduce((s, d) => s + d.calories, 0);
    return Math.round(sum / Math.max(1, nutritionDaysLogged));
  }, [nutritionByDay, nutritionDaysLogged]);
  const hasNutritionInRange = nutritionDaysLogged > 0;
  const hasTrainingInRange = sessionsInRange > 0;

  const activeTrainDays = useMemo(() => {
    const set = new Set(workouts.map(w => dayKey(w.date)));
    return [...set].filter(d => dayKeys.includes(d)).length;
  }, [workouts, dayKeys]);

  const consistencyPct = Math.min(100, Math.round((activeTrainDays / Math.max(1, daySpan)) * 100));

  const prTable = useMemo(() => computeExercisePRTable(workouts).slice(0, 8), [workouts]);
  const [prKurve, setPrKurve] = useState<string | null>(null);
  const prKurveReihe = useMemo(
    () => (prKurve ? e1rmReihe(workouts, prKurve) : []),
    [prKurve, workouts],
  );
  const topVolume = useMemo(() => computeVolumeByExercise(rangeWorkouts).slice(0, 5), [rangeWorkouts]);

  const energyWeek = useMemo(
    () => computeWeeklyEnergyBalance(workouts, nutritionEntries, weekStart, dailyTargetKcal, dfLocale),
    [workouts, nutritionEntries, weekStart, dailyTargetKcal, dfLocale]
  );

  const energyReliable = energyWeek.estimateReliable;
  const kcalColor = energyKcalTrendColor(goalType, energyWeek.avgNet);
  const kgColor = energyKgTrendColor(goalType, energyWeek.projectedKgDelta);

  const TrendIcon =
    weightDelta == null ? Minus : weightDelta > 0.05 ? TrendingUp : weightDelta < -0.05 ? TrendingDown : Minus;
  const trendColor =
    weightDelta == null
      ? 'var(--muted)'
      : weightDelta > 0.05
        ? 'var(--warn)'
        : weightDelta < -0.05
          ? 'var(--accent)'
          : 'var(--muted)';

  const fatigueColor =
    weeklyFatigue.score >= 75 ? 'var(--danger)' : weeklyFatigue.score >= 55 ? 'var(--warn)' : 'var(--success)';
  const fatigueTon: 'gut' | 'warn' | 'schlecht' =
    weeklyFatigue.score >= 75 ? 'schlecht' : weeklyFatigue.score >= 55 ? 'warn' : 'gut';

  const hasTraining = workouts.length > 0;
  const hasNutrition = nutritionEntries.length > 0;

  /* ------------------------------------------------------------- Zustände */

  if (bootstrapLoading) {
    return (
      <div
        role="status"
        aria-label={t('stats.loading')}
        style={{ display: 'flex', flexDirection: 'column', gap: 16, paddingTop: 8 }}
      >
        <Skelett hoehe={26} breite="45%" />
        <Skelett hoehe={14} breite="70%" />
        <div style={{ display: 'flex', gap: 6 }}>
          <Skelett hoehe={44} breite={86} radius={999} />
          <Skelett hoehe={44} breite={86} radius={999} />
          <Skelett hoehe={44} breite={86} radius={999} />
        </div>
        <div className="p-raster p-raster--2">
          <Skelett hoehe={96} radius={18} />
          <Skelett hoehe={96} radius={18} />
          <Skelett hoehe={96} radius={18} />
          <Skelett hoehe={96} radius={18} />
        </div>
        <Skelett hoehe={300} radius={26} />
        <Skelett hoehe={300} radius={26} />
        <Skelett hoehe={180} radius={26} />
      </div>
    );
  }

  if (bootstrapError) {
    return (
      <Karte variante="gross">
        <Leer
          symbol={<RefreshCw size={22} />}
          titel={t('common.error.bootstrap')}
          text="Der Server hat nicht geantwortet. Deine Daten sind gespeichert — es fehlt nur die Verbindung."
          aktion={
            <Knopf variante="voll" onClick={() => void retryBootstrap()}>
              Erneut versuchen
            </Knopf>
          }
        />
      </Karte>
    );
  }

  /** Leerzustand der Trainingskarten — immer mit dem Weg zum Training. */
  const leerTraining = (titel: string, symbol: ReactNode = <Dumbbell size={20} />) => (
    <Leer
      symbol={symbol}
      titel={titel}
      aktion={<Knopf variante="rand" onClick={() => navigate('/workouts')}>{t('stats.empty.workoutsCta')}</Knopf>}
    />
  );

  /* -------------------------------------------------------------- Inhalt */

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      <Seitenkopf
        augenbraue={t('stats.subtitle.label')}
        titel={t('stats.title')}
        hinweis={t('stats.subtitle.text')}
      />

      {/* Zeitraumwahl */}
      <div
        role="group"
        aria-label={t('stats.subtitle.label')}
        style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: -8 }}
      >
        {(['7', '14', '30'] as const).map((k) => (
          <Pille
            key={k}
            aktiv={range === k}
            onClick={() => setRange(k)}
            style={{ minHeight: 44, minWidth: 88, justifyContent: 'center', padding: '0 16px' }}
          >
            {t(`stats.range.${k}`)}
          </Pille>
        ))}
      </div>

      {coachSummary && <CoachAdherenceWidget summary={coachSummary} />}

      {/* Berichte */}
      <Karte style={{ padding: 0 }}>
        <Link
          to="/profile"
          state={{ tab: 'reports' }}
          className="p-zeile"
          style={{ padding: '16px 18px', gap: 14, minHeight: 76, borderBottom: 0, textDecoration: 'none' }}
        >
          <span
            style={{
              display: 'grid',
              placeItems: 'center',
              width: 40,
              height: 40,
              borderRadius: 12,
              background: 'var(--accent-soft)',
              color: 'var(--accent-ink)',
              flexShrink: 0,
            }}
            aria-hidden
          >
            <FileText size={18} />
          </span>
          <span className="p-zeile__haupt">
            <span className="p-zeile__titel">{t('dash.userReport.title')}</span>
            <span className="p-zeile__neben">{t('stats.userReport.cta')}</span>
          </span>
          <span
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 4,
              flexShrink: 0,
              fontSize: 12.5,
              fontWeight: 620,
              color: 'var(--accent)',
            }}
          >
            {t('stats.userReport.open')} <ArrowRight size={14} />
          </span>
        </Link>
      </Karte>

      {/* 2×2 Kennzahlen */}
      <div className="p-raster p-raster--2">
        <Karte>
          <Kennzahl
            label={t('stats.kpi.sessions')}
            wert={sessionsInRange}
            fuss={t('stats.kpi.sessionsHint', {
              days: activeTrainDays,
              avg: (sessionsInRange / Math.max(1, daySpan)).toFixed(1),
            })}
          />
        </Karte>
        <Karte>
          <Kennzahl
            label={t('stats.kpi.volume')}
            wert={volumeInRange > 999 ? `${(volumeInRange / 1000).toFixed(1)}k` : volumeInRange}
            fuss={t('stats.kpi.volumeHint')}
          />
        </Karte>
        <Karte>
          <Kennzahl
            label={t('stats.kpi.avgKcal')}
            wert={avgKcalInRange}
            einheit="kcal"
            fuss={t('stats.kpi.avgKcalHint', {
              goal: dailyTargetKcal,
              days: nutritionDaysLogged,
            })}
          />
        </Karte>
        <Karte>
          <Kennzahl
            label={t('stats.kpi.presence')}
            wert={consistencyPct}
            einheit="%"
            fuss={t('stats.kpi.presenceHint')}
          />
        </Karte>
      </div>

      {/* Ermüdung */}
      {hasTraining && (
        <Karte variante="gross">
          <Diagrammkopf
            titel={t('stats.fatigue.title')}
            unter={t('stats.fatigue.sub')}
            icon={<Zap size={17} />}
          />
          <div style={{ display: 'flex', alignItems: 'center', gap: 18, flexWrap: 'wrap' }}>
            <Ring
              wert={weeklyFatigue.score}
              max={100}
              groesse={104}
              dicke={9}
              farbe={fatigueColor}
              label={`${t('stats.fatigue.title')}: ${weeklyFatigue.score} von 100`}
            >
              <span className="p-ring__zahl">{weeklyFatigue.score}</span>
              <span className="p-ring__einheit">/ 100</span>
            </Ring>
            <div style={{ minWidth: 0, flex: 1, display: 'flex', flexDirection: 'column', gap: 6 }}>
              <Badge ton={fatigueTon}>{t(weeklyFatigue.labelKey)}</Badge>
              <p style={{ margin: 0, fontSize: 12.5, color: 'var(--muted)' }}>{t('stats.fatigue.scoreHint')}</p>
            </div>
          </div>
          <div className="p-raster p-raster--2" style={{ marginTop: 18 }}>
            <Kennzahl label={t('stats.fatigue.avgRpe')} wert={weeklyFatigue.avgRpe ?? '—'} />
            <Kennzahl
              label={t('stats.fatigue.volume')}
              wert={weeklyFatigue.volumeKg.toLocaleString('de-DE')}
              einheit="kg"
            />
            <Kennzahl label={t('stats.fatigue.sessions')} wert={weeklyFatigue.sessions} />
            <Kennzahl
              label={t('stats.fatigue.sleep')}
              wert={weeklyFatigue.sleepAvgMin != null ? Math.round(weeklyFatigue.sleepAvgMin / 60) : '—'}
              einheit={weeklyFatigue.sleepAvgMin != null ? 'h' : undefined}
            />
          </div>
        </Karte>
      )}

      {/* ---------------------------------------------------- Ernährung */}
      <Abschnitt
        titel={t('stats.group.nutrition')}
        aktion={<span style={{ fontSize: 12, color: 'var(--muted)' }}>{t(`stats.range.${range}`)}</span>}
      />

      <div style={WEIT}>
        <Karte variante="gross">
          <Diagrammkopf
            titel={t('stats.section.nutrition')}
            unter={t('stats.section.nutritionSub')}
            icon={<Apple size={17} />}
          />
          {!hasNutritionInRange ? (
            <Leer
              symbol={<Apple size={20} />}
              titel={hasNutrition ? t('stats.empty.nutritionRange') : t('stats.empty.nutrition')}
              aktion={
                <Knopf variante="rand" onClick={() => navigate('/foods')}>
                  {t('stats.empty.nutritionCta')}
                </Knopf>
              }
            />
          ) : (
            <Diagrammflaeche>
              <ComposedChart data={nutritionByDay} margin={{ top: 10, right: 12, left: 4, bottom: 32 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={GITTER} />
                <XAxis
                  dataKey="label"
                  tick={ACHSE}
                  axisLine={false}
                  tickLine={false}
                  label={{
                    value: t('stats.axis.day'),
                    position: 'bottom',
                    offset: 0,
                    fontSize: 11,
                    fill: 'var(--muted)',
                    fontWeight: 600,
                  }}
                />
                <YAxis
                  tick={ACHSE}
                  tickMargin={6}
                  width={54}
                  label={{
                    value: 'kcal',
                    angle: -90,
                    position: 'insideLeft',
                    fontSize: 11,
                    fill: 'var(--muted)',
                    fontWeight: 600,
                  }}
                />
                <Tooltip content={props => <NutritionStatsTooltip {...props} t={t} dfLocale={dfLocale} />} />
                <Legend
                  wrapperStyle={{ fontSize: 11, fontWeight: 600, paddingTop: 8, color: 'var(--muted)' }}
                  verticalAlign="bottom"
                />
                <Bar
                  dataKey="calories"
                  name={t('stats.chart.kcal')}
                  fill="var(--akzent-flaeche)"
                  radius={[6, 6, 0, 0]}
                  maxBarSize={28}
                />
                <Line
                  type="monotone"
                  dataKey="target"
                  name={t('stats.chart.target')}
                  stroke="var(--warn)"
                  strokeWidth={2}
                  strokeDasharray="6 4"
                  dot={false}
                />
              </ComposedChart>
            </Diagrammflaeche>
          )}
        </Karte>

        <Karte variante="gross">
          <Diagrammkopf
            titel={t('stats.energy.title')}
            unter={t('stats.energy.sub')}
            icon={<Flame size={17} />}
          />
          {!hasNutritionInRange ? (
            <Leer
              symbol={<Flame size={20} />}
              titel={t('stats.empty.energy')}
              aktion={
                <Knopf variante="rand" onClick={() => navigate('/foods')}>
                  {t('stats.empty.nutritionCta')}
                </Knopf>
              }
            />
          ) : (
            <>
              <Diagrammflaeche>
                <LineChart data={energyWeek.days} margin={{ top: 10, right: 12, left: 4, bottom: 32 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={GITTER} />
                  <XAxis
                    dataKey="label"
                    tick={ACHSE}
                    tickMargin={8}
                    axisLine={false}
                    tickLine={false}
                    label={{
                      value: t('stats.axis.day'),
                      position: 'bottom',
                      offset: 0,
                      fontSize: 11,
                      fill: 'var(--muted)',
                      fontWeight: 600,
                    }}
                  />
                  <YAxis
                    tick={ACHSE}
                    tickMargin={6}
                    width={60}
                    label={{
                      value: 'kcal',
                      angle: -90,
                      position: 'insideLeft',
                      fontSize: 11,
                      fill: 'var(--muted)',
                      fontWeight: 600,
                    }}
                  />
                  <Tooltip
                    contentStyle={TT}
                    formatter={(value: number | string | readonly (number | string)[] | undefined) => {
                      const n = Math.round(Number(value ?? 0));
                      const s = `${n > 0 ? '+' : ''}${n} kcal`;
                      return [s, t('stats.energy.balanceLine')];
                    }}
                  />
                  <Legend
                    wrapperStyle={{ fontSize: 11, fontWeight: 600, paddingTop: 6, color: 'var(--muted)' }}
                    verticalAlign="bottom"
                  />
                  <ReferenceLine y={0} stroke="var(--muted)" strokeDasharray="4 4" strokeOpacity={0.45} />
                  <Line
                    type="monotone"
                    dataKey="balanceVsTarget"
                    name={t('stats.energy.balanceLine')}
                    stroke="var(--accent)"
                    strokeWidth={2.5}
                    connectNulls={false}
                    dot={{ r: 3, fill: 'var(--accent)', stroke: 'var(--surface)', strokeWidth: 2 }}
                    activeDot={{ r: 5 }}
                  />
                </LineChart>
              </Diagrammflaeche>

              <div style={{ marginTop: 12 }}>
                <Zeile
                  icon={<Scale size={16} />}
                  titel={t('stats.energy.trend')}
                  wert={
                    <span style={{ color: kgColor }}>
                      {t('stats.energy.trendVal', {
                        n: `${energyWeek.projectedKgDelta >= 0 ? '+' : ''}${energyWeek.projectedKgDelta.toFixed(2)}`,
                      })}
                    </span>
                  }
                />
                <Zeile
                  icon={<Zap size={16} />}
                  titel={t('stats.energy.avgNet')}
                  wert={
                    <span style={{ color: kcalColor }}>
                      {t('stats.energy.avgNetVal', { n: Math.round(energyWeek.avgNet) })}
                    </span>
                  }
                />
              </div>
              <p style={{ margin: '10px 0 0', fontSize: 11.5, color: 'var(--muted)', lineHeight: 1.5 }}>
                {t('stats.energy.footnote')}
                {!energyReliable ? ` ${t('stats.energy.unreliableTrend')}` : ''}
              </p>
            </>
          )}
        </Karte>
      </div>

      {/* ------------------------------------------------------ Training */}
      <Abschnitt
        titel={t('stats.group.training')}
        aktion={<span style={{ fontSize: 12, color: 'var(--muted)' }}>{t(`stats.range.${range}`)}</span>}
      />

      <Karte variante="gross">
        <Diagrammkopf
          titel={t('stats.section.train')}
          unter={t('stats.section.trainSub')}
          icon={<Dumbbell size={17} />}
        />
        {!hasTrainingInRange ? (
          leerTraining(hasTraining ? t('stats.empty.workoutsRange') : t('stats.empty.workouts'))
        ) : (
          <Diagrammflaeche>
            <ComposedChart data={trainingSeries} margin={{ top: 10, right: 12, left: 4, bottom: 32 }}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={GITTER} />
              <XAxis
                dataKey="label"
                tick={ACHSE}
                tickMargin={8}
                axisLine={false}
                tickLine={false}
                label={{
                  value: t('stats.axis.day'),
                  position: 'bottom',
                  offset: 0,
                  fontSize: 11,
                  fill: 'var(--muted)',
                  fontWeight: 600,
                }}
              />
              <YAxis
                yAxisId="left"
                tick={ACHSE}
                tickMargin={6}
                width={46}
                allowDecimals={false}
                label={{
                  value: t('stats.axis.sessions'),
                  angle: -90,
                  position: 'insideLeft',
                  fontSize: 11,
                  fill: 'var(--muted)',
                  fontWeight: 600,
                }}
              />
              <YAxis
                yAxisId="right"
                orientation="right"
                tick={ACHSE}
                tickMargin={6}
                width={60}
                label={{
                  value: t('stats.axis.volume'),
                  angle: 90,
                  position: 'insideRight',
                  fontSize: 11,
                  fill: 'var(--muted)',
                  fontWeight: 600,
                }}
              />
              <Tooltip contentStyle={TT} />
              <Legend
                wrapperStyle={{ fontSize: 11, fontWeight: 600, paddingTop: 8, color: 'var(--muted)' }}
                verticalAlign="bottom"
              />
              <Bar
                yAxisId="left"
                dataKey="sessions"
                name={t('stats.chart.sessions')}
                fill="var(--akzent-flaeche)"
                radius={[6, 6, 0, 0]}
                maxBarSize={28}
              />
              <Line
                yAxisId="right"
                type="monotone"
                dataKey="volume"
                name={t('stats.chart.volume')}
                stroke="var(--ink)"
                strokeWidth={2}
                dot={false}
              />
            </ComposedChart>
          </Diagrammflaeche>
        )}
      </Karte>

      {/* Gewicht */}
      <Karte variante="gross">
        <Diagrammkopf
          titel={t('stats.section.weight')}
          unter={t('stats.section.weightSub')}
          icon={
            weightDelta != null ? (
              <span
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 4,
                  fontSize: 13,
                  fontWeight: 620,
                  color: trendColor,
                }}
                className="tabular-nums"
              >
                <TrendIcon size={16} />
                {weightDelta > 0 ? '+' : ''}
                {weightDelta} kg
              </span>
            ) : (
              <Scale size={17} />
            )
          }
        />
        {weightSeries.length === 0 ? (
          <Leer
            symbol={<Scale size={20} />}
            titel={t('stats.empty.weight')}
            aktion={
              <Knopf variante="rand" onClick={() => navigate('/profile')}>
                {t('stats.empty.weightCta')}
              </Knopf>
            }
          />
        ) : (
          <Diagrammflaeche hoehe={260}>
            <AreaChart data={weightSeries} margin={{ top: 10, right: 12, left: 4, bottom: 32 }}>
              <defs>
                <linearGradient id="wgrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="var(--akzent-flaeche)" stopOpacity={0.25} />
                  <stop offset="95%" stopColor="var(--akzent-flaeche)" stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={GITTER} />
              <XAxis
                dataKey="date"
                tick={ACHSE}
                tickMargin={8}
                axisLine={false}
                tickLine={false}
                label={{
                  value: t('stats.axis.date'),
                  position: 'bottom',
                  offset: 0,
                  fontSize: 11,
                  fill: 'var(--muted)',
                  fontWeight: 600,
                }}
              />
              <YAxis
                domain={weightDomain}
                tick={ACHSE}
                tickMargin={6}
                width={46}
                tickFormatter={(v: number) => String(Math.round(Number(v)))}
                label={{
                  value: 'kg',
                  angle: -90,
                  position: 'insideLeft',
                  fontSize: 11,
                  fill: 'var(--muted)',
                  fontWeight: 600,
                }}
              />
              <Tooltip
                contentStyle={TT}
                formatter={(value: number | string | readonly (number | string)[] | undefined) => [`${Number(value ?? 0).toFixed(1)} kg`, t('stats.section.weight')]}
              />
              <Area
                type="monotone"
                dataKey="value"
                stroke="var(--accent)"
                fill="url(#wgrad)"
                strokeWidth={2}
                dot={weightSeries.length === 1 ? { r: 4, fill: 'var(--accent)' } : false}
              />
            </AreaChart>
          </Diagrammflaeche>
        )}
      </Karte>

      <div style={WEIT}>
        {/* Muskelgruppen */}
        <Karte variante="gross">
          <Diagrammkopf
            titel={t('stats.section.muscle')}
            unter={t('stats.section.muscleSub')}
            icon={<Layers2 size={17} />}
          />
          {!hasTrainingInRange ? (
            leerTraining(hasTraining ? t('stats.empty.workoutsRange') : t('stats.empty.workouts'), <Layers2 size={20} />)
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              {muscleBars.map((m) => (
                <div key={m.id}>
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'baseline',
                      justifyContent: 'space-between',
                      gap: 10,
                      marginBottom: 6,
                    }}
                  >
                    <span style={{ fontSize: 12.5, fontWeight: 560 }}>{m.name}</span>
                    <span className="tabular-nums" style={{ fontSize: 11.5, color: 'var(--muted)' }}>
                      {m.count > 999 ? `${(m.count / 1000).toFixed(1)}k` : m.count} kg×Wdh.
                    </span>
                  </div>
                  <Balken wert={m.pct} max={100} hoehe={6} farbe="var(--akzent-flaeche)" />
                </div>
              ))}
            </div>
          )}
        </Karte>

        {/* Top Volumen */}
        <Karte variante="gross">
          <Diagrammkopf
            titel={t('stats.section.topVol')}
            unter={t('stats.section.topVolSub')}
            icon={<BarChart2 size={17} />}
          />
          {!hasTrainingInRange || topVolume.length === 0 ? (
            leerTraining(hasTraining ? t('stats.empty.workoutsRange') : t('stats.empty.workouts'), <BarChart2 size={20} />)
          ) : (
            <div>
              {topVolume.map((row) => (
                <Zeile
                  key={row.name}
                  titel={row.name}
                  wert={<span className="tabular-nums">{row.volume.toLocaleString()}</span>}
                />
              ))}
            </div>
          )}
        </Karte>
      </div>

      <div style={WEIT}>
        {/* Geschätztes 1RM */}
        {e1rmTable.length > 0 && (
          <Karte variante="gross">
            <Diagrammkopf
              titel={t('stats.e1rm.title')}
              unter={t('stats.e1rm.sub')}
              icon={<Zap size={17} />}
            />
            <div>
              {e1rmTable.map((row) => (
                <Zeile
                  key={row.exercise}
                  titel={row.exercise}
                  wert={<span className="tabular-nums">{row.e1rmKg} kg</span>}
                />
              ))}
            </div>
          </Karte>
        )}

        {/* Letzte Sessions */}
        {recentSessions.length > 0 && (
          <Karte variante="gross">
            <Diagrammkopf
              titel={t('stats.history.title')}
              unter={t('stats.history.sub')}
              icon={<Clock size={17} />}
            />
            <div>
              {recentSessions.map((w) => (
                <Zeile
                  key={w.id}
                  titel={w.name}
                  neben={format(new Date(w.date), 'd. MMM', { locale: dfLocale })}
                  wert={<span className="tabular-nums">{w.duration} min</span>}
                />
              ))}
            </div>
          </Karte>
        )}
      </div>

      {/* Personal Records */}
      <Karte variante="gross">
        <Diagrammkopf
          titel={t('stats.pr.title')}
          unter={t('stats.pr.sub')}
          icon={<Trophy size={17} />}
        />
        {prTable.length === 0 ? (
          <Leer
            symbol={<Trophy size={20} />}
            titel={t('stats.pr.empty')}
            aktion={
              <Knopf variante="rand" onClick={() => navigate('/workouts')}>
                {t('stats.empty.workoutsCta')}
              </Knopf>
            }
          />
        ) : (
          <div>
            {prTable.map((row) => (
              <Zeile
                key={row.exercise}
                titel={row.exercise}
                neben={`${t('stats.pr.col.bestset')}: ${row.bestVolumeSet} · ${row.sessions} ${t('stats.pr.col.logs')}`}
                wert={<span className="tabular-nums">{row.maxWeight} kg</span>}
                onClick={() => setPrKurve(prKurve === row.exercise ? null : row.exercise)}
              />
            ))}
            {!prKurve ? (
              <p style={{ margin: '8px 0 0', fontSize: 11.5, color: 'var(--muted)' }}>{t('stats.pr.curveHint')}</p>
            ) : null}
            {prKurve ? (
              prKurveReihe.length > 1 ? (
                <div style={{ marginTop: 10 }} role="img" aria-label={`${prKurve}: ${t('stats.pr.curve')}`}>
                  <Diagrammflaeche hoehe={220}>
                    <ComposedChart
                      data={prKurveReihe.map((p) => ({ ...p, label: p.datum.slice(5) }))}
                      margin={{ top: 10, right: 12, left: 4, bottom: 24 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={GITTER} />
                      <XAxis dataKey="label" tick={ACHSE} axisLine={false} tickLine={false} />
                      <YAxis tick={ACHSE} tickMargin={6} width={54} />
                      <Tooltip formatter={(value) => [`${String(value)} kg`, 'e1RM']} />
                      <Line
                        type="monotone"
                        dataKey="e1rm"
                        name={t('stats.pr.curve')}
                        stroke="var(--accent)"
                        strokeWidth={2.5}
                        dot={{ r: 3 }}
                      />
                    </ComposedChart>
                  </Diagrammflaeche>
                  <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 8 }}>
                    <Knopf variante="rand" onClick={() => setPrKurve(null)}>
                      {t('stats.pr.close')}
                    </Knopf>
                  </div>
                </div>
              ) : (
                <p style={{ margin: '10px 0 0', fontSize: 12.5, color: 'var(--muted)' }}>
                  {t('stats.pr.curveSingle')}
                </p>
              )
            ) : null}
          </div>
        )}
      </Karte>

      {/* Cardio */}
      {cardioAgg.sessions > 0 && (
        <Karte variante="gross">
          <Diagrammkopf
            titel={t('stats.cardio.title')}
            unter={t('stats.cardio.sub')}
            icon={<Activity size={17} />}
          />
          <div className="p-raster p-raster--3">
            <Kennzahl label={t('stats.cardio.sessions')} wert={cardioAgg.sessions} />
            <Kennzahl label={t('stats.cardio.minutes')} wert={cardioAgg.totalMinutes} einheit="min" />
            <Kennzahl label={t('stats.cardio.km')} wert={cardioAgg.totalKm} einheit="km" />
          </div>
        </Karte>
      )}

      {/* Wege */}
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
        <Pille onClick={() => navigate('/foods')} style={{ minHeight: 44, padding: '0 14px' }}>
          <Apple size={13} /> {t('stats.empty.nutritionCta')}
        </Pille>
        <Pille onClick={() => navigate('/workouts')} style={{ minHeight: 44, padding: '0 14px' }}>
          <Dumbbell size={13} /> {t('stats.empty.workoutsCta')}
        </Pille>
        <Pille onClick={() => navigate('/profile')} style={{ minHeight: 44, padding: '0 14px' }}>
          <Target size={13} /> {t('stats.empty.weightCta')}
        </Pille>
      </div>
    </div>
  );
}

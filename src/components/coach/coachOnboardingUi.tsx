import { CARDIO_DURATIONS, SESSION_COUNTS, STRENGTH_DURATIONS } from '@/src/lib/coachSessionVolume';
import { normalizeHhMmInput } from '@/src/lib/durationHhMmInput';
import { useI18n } from '@/src/lib/i18n';
import { normalizeDecimalInput, normalizeIntegerInput } from '@/src/lib/numericInput';
import { cn } from '@/src/lib/utils';
import { Activity, Bike, Footprints, Trophy, Waves } from 'lucide-react';

/** coachOnboardingUi: aus CoachOnboarding.tsx herausgetrennt (Phase 0). */

export const SPORT_OPTIONS = [
  { id: 'running', icon: Footprints },
  { id: 'cycling', icon: Bike },
  { id: 'swimming', icon: Waves },
  { id: 'rowing', icon: Activity },
] as const;

export const DIET_RESTRICTION_IDS = [
  'vegetarian', 'vegan', 'gluten_free', 'lactose_free',
  'halal', 'kosher', 'nut_allergy', 'shellfish_allergy', 'soy_free',
] as const;

export function BField({ labelKey, unitKey, placeholder, bmKey, benchmarks, onChange, t, numeric = 'integer' }: {
  labelKey: string; unitKey?: string; placeholder?: string; bmKey: string;
  benchmarks: Record<string, string>; onChange: (k: string, v: string) => void;
  t: (k: string) => string;
  numeric?: 'integer' | 'decimal';
}) {
  const normalize =
    numeric === 'decimal' ? normalizeDecimalInput : normalizeIntegerInput;
  return (
    <div>
      <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--text-muted)] mb-1">
        {t(labelKey)}{unitKey && <span className="ml-1 font-medium normal-case text-[var(--text-muted)]/80">({t(unitKey)})</span>}
      </p>
      <input
        type="text"
        inputMode={numeric === 'decimal' ? 'decimal' : 'numeric'}
        autoComplete="off"
        value={benchmarks[bmKey] || ''}
        onChange={e => onChange(bmKey, normalize(e.target.value))}
        placeholder={placeholder || '—'}
        className="w-full rounded-xl border border-[var(--border-muted)] bg-[var(--background)] px-3 py-2.5 text-sm font-bold tabular-nums text-[var(--text-primary)] placeholder:font-medium placeholder:text-[var(--text-placeholder)] focus:outline-none focus:ring-2 focus:ring-brand"
      />
    </div>
  );
}

/** Cardio-Streckenzeit: HH:MM, max. 4 Ziffern, Doppelpunkt nach Stunden automatisch. */
export function BTimeHhMmField({ labelKey, placeholder, bmKey, benchmarks, onChange, t }: {
  labelKey: string; placeholder?: string; bmKey: string;
  benchmarks: Record<string, string>; onChange: (k: string, v: string) => void;
  t: (k: string) => string;
}) {
  return (
    <div>
      <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--text-muted)] mb-1">
        {t(labelKey)}
        <span className="ml-1 font-medium normal-case text-[var(--text-muted)]/80">({t('coach.onb.unit.hhmm')})</span>
      </p>
      <input
        type="text"
        inputMode="numeric"
        autoComplete="off"
        maxLength={5}
        value={benchmarks[bmKey] || ''}
        onChange={e => onChange(bmKey, normalizeHhMmInput(e.target.value))}
        placeholder={placeholder || '00:00'}
        className="w-full rounded-xl border border-[var(--border-muted)] bg-[var(--background)] px-3 py-2.5 text-sm font-bold tabular-nums text-[var(--text-primary)] placeholder:font-medium placeholder:text-[var(--text-placeholder)] focus:outline-none focus:ring-2 focus:ring-brand"
      />
    </div>
  );
}

export function BenchmarksStep({ trainingStyle, equipment, sports, benchmarks, onChange }: {
  trainingStyle: string; equipment: string[]; sports: string[];
  benchmarks: Record<string, string>; onChange: (k: string, v: string) => void;
}) {
  const { t } = useI18n();
  const hasBarbell = equipment.includes('barbell') || equipment.includes('commercial_gym') || equipment.includes('full_home_gym');
  const hasDumbbells = equipment.includes('dumbbells');
  const hasKettlebells = equipment.includes('kettlebells');
  const hasBodyweight = equipment.includes('bodyweight') || equipment.includes('pull_up_bar');
  const hasRunning = sports.includes('running') || trainingStyle === 'endurance';
  const hasCycling = sports.includes('cycling');
  const hasSwimming = sports.includes('swimming');
  const hasRowing = sports.includes('rowing');
  const needsStrength = trainingStyle === 'strength' || trainingStyle === 'hybrid';
  const needsEndurance = trainingStyle === 'endurance' || trainingStyle === 'hybrid';

  return (
    <div className="space-y-6">
      <p className="text-sm font-medium text-[var(--text-muted)]">{t('coach.onb.bm.intro')}</p>

      {needsStrength && (
        <div className="space-y-3">
          <div className="flex items-center gap-2 mb-1">
            <Trophy size={14} className="text-violet-500" />
            <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--text-primary)]">{t('coach.onb.bm.strengthTitle')}</p>
          </div>
          {hasBarbell && (
            <div className="grid grid-cols-2 gap-3">
              <BField labelKey="coach.onb.bm.squat_1rm" unitKey="coach.onb.unit.kg" placeholder="100" bmKey="squat_1rm" benchmarks={benchmarks} onChange={onChange} t={t} />
              <BField labelKey="coach.onb.bm.bench_1rm" unitKey="coach.onb.unit.kg" placeholder="80" bmKey="bench_1rm" benchmarks={benchmarks} onChange={onChange} t={t} />
              <BField labelKey="coach.onb.bm.deadlift_1rm" unitKey="coach.onb.unit.kg" placeholder="120" bmKey="deadlift_1rm" benchmarks={benchmarks} onChange={onChange} t={t} />
              <BField labelKey="coach.onb.bm.ohp_1rm" unitKey="coach.onb.unit.kg" placeholder="60" bmKey="ohp_1rm" benchmarks={benchmarks} onChange={onChange} t={t} />
            </div>
          )}
          {(hasBodyweight || hasBarbell) && (
            <div className="grid grid-cols-2 gap-3">
              <BField labelKey="coach.onb.bm.pullups_max" unitKey="coach.onb.unit.reps" placeholder="10" bmKey="pullups_max" benchmarks={benchmarks} onChange={onChange} t={t} />
              <BField labelKey="coach.onb.bm.pushups_max" unitKey="coach.onb.unit.reps" placeholder="30" bmKey="pushups_max" benchmarks={benchmarks} onChange={onChange} t={t} />
            </div>
          )}
          {hasDumbbells && !hasBarbell && (
            <div className="grid grid-cols-2 gap-3">
              <BField labelKey="coach.onb.bm.db_bench" unitKey="coach.onb.unit.kg" placeholder="30" bmKey="db_bench" benchmarks={benchmarks} onChange={onChange} t={t} />
              <BField labelKey="coach.onb.bm.db_row" unitKey="coach.onb.unit.kg" placeholder="25" bmKey="db_row" benchmarks={benchmarks} onChange={onChange} t={t} />
            </div>
          )}
          {hasKettlebells && !hasBarbell && (
            <div className="grid grid-cols-2 gap-3">
              <BField labelKey="coach.onb.bm.kb_swing" unitKey="coach.onb.unit.kg" placeholder="24" bmKey="kb_swing" benchmarks={benchmarks} onChange={onChange} t={t} />
              <BField labelKey="coach.onb.bm.tgu" unitKey="coach.onb.unit.kg" placeholder="20" bmKey="tgu" benchmarks={benchmarks} onChange={onChange} t={t} />
            </div>
          )}
        </div>
      )}

      {needsEndurance && (
        <div className="space-y-3">
          <div className="flex items-center gap-2 mb-1">
            <Trophy size={14} className="text-blue-500" />
            <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--text-primary)]">{t('coach.onb.bm.enduranceTitle')}</p>
          </div>

          {hasRunning && (
            <div className="grid grid-cols-2 gap-3">
              <BTimeHhMmField labelKey="coach.onb.bm.run_5k" placeholder="00:25" bmKey="run_5k" benchmarks={benchmarks} onChange={onChange} t={t} />
              <BTimeHhMmField labelKey="coach.onb.bm.run_10k" placeholder="00:55" bmKey="run_10k" benchmarks={benchmarks} onChange={onChange} t={t} />
              <BTimeHhMmField labelKey="coach.onb.bm.run_half" placeholder="02:10" bmKey="run_half" benchmarks={benchmarks} onChange={onChange} t={t} />
              <BField labelKey="coach.onb.bm.run_longest" unitKey="coach.onb.unit.km" placeholder="15" bmKey="run_longest" benchmarks={benchmarks} onChange={onChange} t={t} numeric="decimal" />
              <BField labelKey="coach.onb.bm.run_weekly_km" unitKey="coach.onb.unit.km" placeholder="30" bmKey="run_weekly_km" benchmarks={benchmarks} onChange={onChange} t={t} numeric="decimal" />
            </div>
          )}

          {hasCycling && (
            <div className="grid grid-cols-2 gap-3">
              <BField labelKey="coach.onb.bm.ftp" unitKey="coach.onb.unit.watt" placeholder="200" bmKey="ftp" benchmarks={benchmarks} onChange={onChange} t={t} />
              <BField labelKey="coach.onb.bm.bike_longest" unitKey="coach.onb.unit.km" placeholder="80" bmKey="bike_longest" benchmarks={benchmarks} onChange={onChange} t={t} numeric="decimal" />
              <BField labelKey="coach.onb.bm.bike_avg_speed" unitKey="coach.onb.unit.kmh" placeholder="28" bmKey="bike_avg_speed" benchmarks={benchmarks} onChange={onChange} t={t} numeric="decimal" />
            </div>
          )}

          {hasSwimming && (
            <div className="grid grid-cols-2 gap-3">
              <BTimeHhMmField labelKey="coach.onb.bm.swim_100m" placeholder="00:02" bmKey="swim_100m" benchmarks={benchmarks} onChange={onChange} t={t} />
              <BTimeHhMmField labelKey="coach.onb.bm.swim_400m" placeholder="00:08" bmKey="swim_400m" benchmarks={benchmarks} onChange={onChange} t={t} />
              <BField labelKey="coach.onb.bm.swim_longest" unitKey="coach.onb.unit.m" placeholder="1500" bmKey="swim_longest" benchmarks={benchmarks} onChange={onChange} t={t} />
            </div>
          )}

          {hasRowing && (
            <div className="grid grid-cols-2 gap-3">
              <BTimeHhMmField labelKey="coach.onb.bm.row_500m" placeholder="00:02" bmKey="row_500m" benchmarks={benchmarks} onChange={onChange} t={t} />
              <BTimeHhMmField labelKey="coach.onb.bm.row_2000m" placeholder="00:08" bmKey="row_2000m" benchmarks={benchmarks} onChange={onChange} t={t} />
            </div>
          )}
        </div>
      )}

      {!needsStrength && !needsEndurance && (
        <div className="py-8 text-center text-[var(--text-muted)]">
          <p className="text-sm font-bold">{t('coach.onb.bm.needPrev')}</p>
        </div>
      )}
    </div>
  );
}

export function SessionVolumeSection({
  kind,
  sessions,
  duration,
  showSessionsPerWeek,
  coachDecidesSessions,
  coachDecidesDuration,
  onSessionsChange,
  onDurationChange,
  onCoachDecidesSessions,
  onCoachDecidesDuration,
  t,
}: {
  kind: 'strength' | 'cardio';
  sessions?: number;
  duration?: number;
  /** false = nur Dauer (eigener Wochenplan); true = Häufigkeit + Dauer (automatisch) */
  showSessionsPerWeek: boolean;
  coachDecidesSessions: boolean;
  coachDecidesDuration: boolean;
  onSessionsChange: (n: number) => void;
  onDurationChange: (n: number) => void;
  onCoachDecidesSessions: () => void;
  onCoachDecidesDuration: () => void;
  t: (k: string) => string;
}) {
  const countOptions = SESSION_COUNTS.filter(n => (kind === 'strength' ? n >= 1 : n >= 0));
  const durOptions = kind === 'strength' ? STRENGTH_DURATIONS : CARDIO_DURATIONS;
  const titleKey = kind === 'strength' ? 'coach.onb.volume.strengthTitle' : 'coach.onb.volume.cardioTitle';

  return (
    <div
      className={cn(
        'rounded-2xl border-2 bg-[var(--background)] p-4 space-y-4',
        kind === 'strength' ? 'border-violet-500/40' : 'border-cyan-500/40',
      )}
    >
      <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--text-primary)]">{t(titleKey)}</p>

      {showSessionsPerWeek && (
        <div>
          <div className="flex items-center justify-between gap-2 mb-2">
            <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--text-muted)]">
              {t('coach.onb.volume.sessionsPerWeek')}
            </p>
            <button
              type="button"
              onClick={onCoachDecidesSessions}
              className={cn(
                'shrink-0 min-h-[36px] px-3 rounded-xl border-2 text-[11px] font-semibold uppercase tracking-[0.12em] transition-all',
                coachDecidesSessions
                  ? 'border-brand bg-brand/15 text-[var(--text-primary)]'
                  : 'border-[var(--border-muted)] text-[var(--text-muted)] hover:border-brand/50',
              )}
            >
              {t('coach.onb.schedule.coachDecidesDays')}
            </button>
          </div>
          {!coachDecidesSessions && (
            <div className="flex gap-2 flex-wrap">
              {countOptions.map(n => (
                <button
                  key={n}
                  type="button"
                  onClick={() => onSessionsChange(n)}
                  className={cn(
                    'min-w-[2.5rem] flex-1 py-2.5 rounded-xl font-semibold text-sm border-2 transition-all',
                    sessions === n ? 'border-brand bg-brand/15 text-brand' : 'border-[var(--border-muted)] hover:border-brand/50',
                  )}
                >
                  {n}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      <div>
        <div className="flex items-center justify-between gap-2 mb-2">
          <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--text-muted)]">
            {t('coach.onb.volume.duration')}
          </p>
          <button
            type="button"
            onClick={onCoachDecidesDuration}
            className={cn(
              'shrink-0 min-h-[36px] px-3 rounded-xl border-2 text-[11px] font-semibold uppercase tracking-[0.12em] transition-all',
              coachDecidesDuration
                ? 'border-brand bg-brand/15 text-[var(--text-primary)]'
                : 'border-[var(--border-muted)] text-[var(--text-muted)] hover:border-brand/50',
            )}
          >
            {t('coach.onb.schedule.coachDecidesDuration')}
          </button>
        </div>
        {!coachDecidesDuration && (
          <div className="flex gap-2 flex-wrap">
            {durOptions.map(n => (
              <button
                key={n}
                type="button"
                onClick={() => onDurationChange(n)}
                className={cn(
                  'min-w-[3rem] flex-1 py-2.5 rounded-xl font-semibold text-sm border-2 transition-all',
                  duration === n ? 'border-brand bg-brand/15 text-brand' : 'border-[var(--border-muted)] hover:border-brand/50',
                )}
              >
                {n}m
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

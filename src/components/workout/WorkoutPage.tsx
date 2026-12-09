/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState, useMemo, useEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { useLocation, useSearchParams } from 'react-router-dom';
import { Plus, Dumbbell, Clock, Flame, Loader2, Trash2, Activity, Zap, Settings, Brain, ChevronRight, PlayCircle, Wand2, X as XIcon, CheckCircle2, Moon, RotateCcw, Calendar, Download } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import CoachPage from '@/src/components/coach/CoachPage';
import { useWorkouts, useCoachPlans, useAppBootstrap } from '@/src/lib/AppDataContext';
import { displayCoachExerciseName } from '@/src/lib/coachExerciseDisplay';
import type { LibraryExercise } from '@/src/lib/exerciseLibrary';
import { useAuth } from '@/src/lib/AuthContext';
import { format, addDays, startOfWeek, isSameDay, startOfDay, isAfter, type Locale as DateFnsLocale } from 'date-fns';
import { dateInCoachWeek, toLocalYmd, weekMondayForWorkoutView } from '@/src/lib/coachWeekWindow';
import {
  clampWeekOffset,
  mondayOfWeek,
  shiftWeek,
  weekRangeLabel,
  weekRelationLabel,
} from '@/src/lib/trainingWeekNav';
import {
  applyManualPlanWeekOverrides,
  manualPlanWeekStartYmd,
  pruneManualPlanWeekOverrides,
  upsertManualPlanWeekSwap,
} from '@/src/lib/manualPlanWeekOverrides';
import {
  coachDateForScheduleDay,
  coachScheduleRowsForCalendarDate,
  parseCoachStartYmd,
} from '@/src/lib/coachWeekDisplay';
import { de as dfDe, enUS as dfEnUS } from 'date-fns/locale';
import { Workout, WorkoutTemplate, PlannedSession, Exercise } from '@/src/types';
import WorkoutSessionPlayer from './WorkoutSessionPlayer';
import WorkoutCompleteSummaryModal from './WorkoutCompleteSummaryModal';
import RecoverSessionDraftBanner from './RecoverSessionDraftBanner';
import WorkoutTemplateEditor from './WorkoutTemplateEditor';
import { useSocial } from '@/src/lib/useSocial';
import { Share2 } from 'lucide-react';
import { api } from '@/src/lib/api';
import { useAiCapabilities } from '@/src/lib/AiCapabilitiesContext';
import { generateWorkoutTemplate, AIWorkoutRequest } from '@/src/services/aiWorkoutService';
import { downloadCsv, workoutTemplateToCsv } from '@/src/lib/workoutTemplateCsv';
import { useI18n } from '@/src/lib/i18n';
import {
  MobileOverlayRoot,
  mobileSheetOverlayClass,
  overlayPortal,
  resetMobileChromeAfterOverlay,
  useMobileOverlaySheet,
} from '@/src/lib/mobileViewport';
import { prepareExercisesForSession } from '@/src/lib/sessionExercisePrep';
import {
  coachDayHasWorkoutContent,
  coachDayToSessionExerciseList,
  coachRowExercises,
  coachRowHasExercises,
  resolveCoachScheduleDayList,
} from '@/src/lib/coachTemplateMappers';
import CoachWeekSessionChip from '@/src/components/coach/CoachWeekSessionChip';
import CoachWeekTypeLegend from '@/src/components/coach/CoachWeekTypeLegend';
import CoachSessionDetailContent from '@/src/components/coach/CoachSessionDetailContent';
import {
  coachDayGroupTrainingSessions,
  coachSessionExpandKey,
  sortCoachSessionsBySlot,
} from '@/src/lib/coachScheduleGrouping';
import { useExerciseDetail } from '@/src/lib/exerciseDetailContext';
import { formatCoachSessionType } from '@/src/lib/coachScheduleDisplay';
import { estimateWorkoutCalories } from '@/src/lib/workoutAnalytics';
import { buildWorkoutShareText } from '@/src/lib/workoutShare';
import { buildRepeatSessionFromWorkout, getLastCompletedWorkout } from '@/src/lib/repeatLastWorkout';
import {
  Abschnitt,
  Badge,
  Feld,
  Karte,
  Knopf,
  Leer,
  Segmentleiste,
  Seitenkopf,
  Skelett,
  Zeile,
} from '@/src/components/kit/kit';
import {
  buildCoachSessionSourceKey,
  buildTemplateSourceKey,
  clearSessionDraft,
  createSessionInstanceId,
  draftMatchesSourceKey,
  fetchSessionDraftFromServer,
  hasResumableSessionDraft,
  isSessionDraftAged,
  loadSessionDraft,
  persistInitialSessionDraft,
  todayWorkoutSourceKey,
  useSessionDraft,
  workoutFromSessionDraft,
} from '@/src/lib/sessionDraft';
import { useActiveWorkoutSession } from '@/src/lib/ActiveWorkoutSessionContext';
function startSessionPayload(payload: Partial<Workout>): Partial<Workout> {
  return { ...payload, sessionInstanceId: createSessionInstanceId() };
}

const DAY_IDX: Record<string, number> = { Sunday: 0, Monday: 1, Tuesday: 2, Wednesday: 3, Thursday: 4, Friday: 5, Saturday: 6 };
const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'] as const;

// ─── AI Template Generator Modal ──────────────────────────────────────────────

const EQUIPMENT_IDS = ['barbell', 'dumbbell', 'cables', 'machines', 'bodyweight', 'kettlebell', 'resistance_bands', 'pull_up_bar'] as const;

function workoutTypeUi(t: (k: string) => string, type: string): string {
  const m: Record<string, string> = {
    Strength: t('work.type.strength'),
    Cardio: t('work.type.cardio'),
    Hybrid: t('work.type.hybrid'),
    Other: t('work.type.other'),
  };
  return m[type] ?? type;
}

const DURATION_OPTIONS = [30, 45, 60, 75, 90];

function AITemplateGeneratorModal({
  onClose,
  onSave,
  userId,
}: {
  onClose: () => void;
  onSave: (template: Omit<WorkoutTemplate, 'id'>) => Promise<void>;
  userId: string;
}) {
  const { t, locale } = useI18n();
  const [equipment, setEquipment] = useState<string[]>([]);
  const [duration, setDuration]   = useState(60);
  const [type, setType]           = useState<'Strength' | 'Cardio' | 'Hybrid'>('Strength');
  const [special, setSpecial]     = useState('');
  const [generating, setGenerating] = useState(false);
  const [error, setError]         = useState<string | null>(null);

  const toggleEquip = (id: string) =>
    setEquipment(prev => prev.includes(id) ? prev.filter(e => e !== id) : [...prev, id]);

  const handleGenerate = async () => {
    setGenerating(true);
    setError(null);
    try {
      const req: AIWorkoutRequest = { equipment, duration, type, specialRequests: special };
      const result = await generateWorkoutTemplate(req);
      await onSave({
        name: result.name,
        type: result.type,
        exercises: result.exercises,
        userId,
        templateMode: 'workout',
      });
      onClose();
    } catch (e: unknown) {
      const msg = e instanceof Error && e.message?.trim() ? e.message : t('work.aiGen.errFallback');
      setError(msg);
    } finally {
      setGenerating(false);
    }
  };

  useMobileOverlaySheet(true);

  const sheet = (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
      className={mobileSheetOverlayClass()}>
      <button
        type="button"
        className="p-sheet-schleier"
        aria-label={t('profile.cancel')}
        onClick={onClose}
      />
      <motion.div
        initial={{ y: 40, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        className="relative z-10 w-full max-w-lg rounded-t-[var(--radius-xl)] lg:rounded-[var(--radius-xl)] flex flex-col overflow-hidden max-h-[min(92dvh,calc(100dvh-env(safe-area-inset-top)-env(safe-area-inset-bottom)))]"
        style={{
          background: 'var(--surface)',
          border: '1px solid var(--line)',
          boxShadow: 'var(--ds-shadow-lg)',
        }}
      >
        <div
          className="flex items-start justify-between gap-3 flex-shrink-0"
          style={{ padding: '18px 18px 14px', borderBottom: '1px solid var(--line)' }}
        >
          <div style={{ minWidth: 0 }}>
            <Badge ton="akzent">{t('work.aiGen.badge')}</Badge>
            <h3 style={{ margin: '8px 0 0', fontSize: 'var(--fs-h2)', fontWeight: 620, letterSpacing: '-0.03em' }}>
              {t('work.aiGen.title')}
            </h3>
          </div>
          <Knopf
            variante="still"
            onClick={onClose}
            aria-label={t('profile.cancel')}
            style={{ width: 44, height: 44, padding: 0, flexShrink: 0 }}
          >
            <XIcon size={18} />
          </Knopf>
        </div>

        <div
          className="flex-1 min-h-0 overflow-y-auto overscroll-y-contain [-webkit-overflow-scrolling:touch]"
          style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 18 }}
        >
          {/* Typ */}
          <div>
            <p className="p-feld-label">{t('work.aiGen.workoutType')}</p>
            <div className="p-raster p-raster--3">
              {(['Strength', 'Cardio', 'Hybrid'] as const).map(wt => (
                <Knopf
                  key={wt}
                  variante={type === wt ? 'voll' : 'rand'}
                  aria-pressed={type === wt}
                  onClick={() => setType(wt)}
                  style={{ padding: '0 8px', fontSize: 12.5 }}
                >
                  {workoutTypeUi(t, wt)}
                </Knopf>
              ))}
            </div>
          </div>

          {/* Dauer */}
          <div>
            <p className="p-feld-label">{t('work.aiGen.duration')}</p>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              {DURATION_OPTIONS.map(d => (
                <Knopf
                  key={d}
                  variante={duration === d ? 'voll' : 'rand'}
                  aria-pressed={duration === d}
                  onClick={() => setDuration(d)}
                >
                  {d}m
                </Knopf>
              ))}
            </div>
          </div>

          {/* Equipment */}
          <div>
            <p className="p-feld-label">{t('work.aiGen.equipment')}</p>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              {EQUIPMENT_IDS.map(eq => (
                <Knopf
                  key={eq}
                  variante={equipment.includes(eq) ? 'voll' : 'rand'}
                  aria-pressed={equipment.includes(eq)}
                  onClick={() => toggleEquip(eq)}
                  style={{ padding: '0 14px', fontSize: 13 }}
                >
                  {t('work.equip.' + eq)}
                </Knopf>
              ))}
            </div>
          </div>

          {/* Wünsche */}
          <div>
            <label className="p-feld-label" htmlFor="work-ai-gen-special">
              {t('work.aiGen.special')}
            </label>
            <textarea
              id="work-ai-gen-special"
              value={special}
              onChange={e => setSpecial(e.target.value)}
              placeholder={t('work.aiGen.placeholder')}
              className="p-feld"
              style={{ minHeight: 96, resize: 'none' }}
            />
          </div>

          {error && (
            <p
              style={{
                margin: 0,
                padding: '10px 12px',
                borderRadius: 'var(--radius)',
                background: 'var(--danger-soft)',
                color: 'var(--danger)',
                fontSize: 13,
                fontWeight: 600,
              }}
            >
              {error}
            </p>
          )}
        </div>

        <div className="flex-shrink-0" style={{ padding: '0 18px 18px' }}>
          <Knopf variante="voll" gross weit onClick={handleGenerate} disabled={generating}>
            {generating ? <Loader2 className="animate-spin" size={16} /> : <Wand2 size={16} />}
            {generating ? t('work.aiGen.generating') : t('work.aiGen.generate')}
          </Knopf>
        </div>
      </motion.div>
    </motion.div>
  );

  return typeof document !== 'undefined' ? createPortal(sheet, document.body) : sheet;
}

// ─── Day Assignment Modal ──────────────────────────────────────────────────────

function DayAssignModal({
  dayDate,
  templates,
  onAssign,
  onClose,
}: {
  dayDate: Date;
  templates: WorkoutTemplate[];
  onAssign: (assignment: { type: 'rest' | 'template'; templateId?: string; templateName?: string } | null) => void;
  onClose: () => void;
}) {
  const { t, locale } = useI18n();
  const dfLoc: DateFnsLocale = locale === 'de' ? dfDe : dfEnUS;
  const workoutTemplates = templates.filter(tpl => !tpl.templateMode || tpl.templateMode === 'workout');
  const heading = format(dayDate, 'EEEE, d. MMM', { locale: dfLoc });
  useMobileOverlaySheet(true);

  const sheet = (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
      className={mobileSheetOverlayClass()}>
      <button
        type="button"
        className="p-sheet-schleier"
        aria-label={t('profile.cancel')}
        onClick={onClose}
      />
      <motion.div initial={{ y: 30, opacity: 0 }} animate={{ y: 0, opacity: 1 }}
        className="relative z-10 w-full max-w-sm rounded-t-[var(--radius-xl)] lg:rounded-[var(--radius-xl)] flex flex-col overflow-hidden max-h-[min(92dvh,calc(100dvh-env(safe-area-inset-top)-env(safe-area-inset-bottom)))] max-lg:max-h-[min(85dvh,calc(100dvh-5.5rem-env(safe-area-inset-top)-env(safe-area-inset-bottom)))]"
        style={{
          background: 'var(--surface)',
          border: '1px solid var(--line)',
          boxShadow: 'var(--ds-shadow-lg)',
        }}>
        <div
          className="flex items-center justify-between gap-3 flex-shrink-0"
          style={{ padding: '18px 18px 14px', borderBottom: '1px solid var(--line)' }}
        >
          <h3 style={{ margin: 0, minWidth: 0, fontSize: 'var(--fs-h3)', fontWeight: 620, letterSpacing: '-0.02em' }}>
            {heading}
          </h3>
          <Knopf
            variante="still"
            onClick={onClose}
            aria-label={t('profile.cancel')}
            style={{ width: 44, height: 44, padding: 0, flexShrink: 0 }}
          >
            <XIcon size={16} />
          </Knopf>
        </div>
        <div
          className="flex-1 min-h-0 overflow-y-auto overscroll-y-contain [-webkit-overflow-scrolling:touch]"
          style={{ padding: '10px 16px 18px' }}
        >
          {/* Ruhetag */}
          <Zeile
            titel={t('work.assign.restTitle')}
            neben={t('work.assign.restSub')}
            icon={<Moon size={17} />}
            onClick={() => onAssign({ type: 'rest' })}
          />

          {/* Zuweisung entfernen */}
          <Zeile
            titel={t('work.assign.clearTitle')}
            neben={t('work.assign.clearSub')}
            icon={<RotateCcw size={17} />}
            onClick={() => onAssign(null)}
          />

          {workoutTemplates.length > 0 ? (
            <div style={{ marginTop: 14 }}>
              <p className="p-feld-label" style={{ padding: '0 2px' }}>
                {t('work.assign.templates')}
              </p>
              {workoutTemplates.map(tpl => (
                <Zeile
                  key={tpl.id}
                  titel={tpl.name}
                  neben={t('work.assign.meta', { type: workoutTypeUi(t, tpl.type), n: tpl.exercises.length })}
                  icon={<Dumbbell size={17} />}
                  onClick={() => onAssign({ type: 'template', templateId: tpl.id, templateName: tpl.name })}
                />
              ))}
            </div>
          ) : (
            <Leer symbol={<Dumbbell size={20} />} titel={t('work.assign.noTemplates')} />
          )}
        </div>
      </motion.div>
    </motion.div>
  );

  return typeof document !== 'undefined' ? createPortal(sheet, document.body) : sheet;
}

// ─── Extra-Workout (nur heute) ─────────────────────────────────────────────────

function SpontaneousWorkoutModal({
  onClose,
  onSave,
  logDate,
}: {
  onClose: () => void;
  onSave: (payload: {
    name: string;
    type: Workout['type'];
    duration: number;
    caloriesBurned: number;
    date: string;
  }) => Promise<void>;
  logDate: Date;
}) {
  const { t, locale } = useI18n();
  const dfLoc: DateFnsLocale = locale === 'de' ? dfDe : dfEnUS;
  const [label, setLabel] = useState('');
  const [type, setType] = useState<Workout['type']>('Cardio');
  const [duration, setDuration] = useState(30);
  const [calories, setCalories] = useState(200);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const dateStr = format(startOfDay(logDate), 'yyyy-MM-dd');
  const dateShown = format(logDate, 'EEE dd.MM.yyyy', { locale: dfLoc });

  const handleSubmit = async () => {
    const d = Math.max(1, Math.round(Number(duration)) || 0);
    const kcal = Math.max(0, Math.round(Number(calories)) || 0);
    const trimmed = label.trim();
    const name = trimmed || t('work.spon.defaultName');
    setSaving(true);
    setError(null);
    try {
      await onSave({ name, type, duration: d, caloriesBurned: kcal, date: dateStr });
      onClose();
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : t('work.err.save'));
    } finally {
      setSaving(false);
    }
  };

  useMobileOverlaySheet(true);

  const sheet = (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className={mobileSheetOverlayClass()}
    >
      <button
        type="button"
        className="p-sheet-schleier"
        aria-label={t('work.spon.closeAria')}
        onClick={onClose}
      />
      <motion.div
        initial={{ y: 30, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        className="relative z-10 w-full max-w-sm rounded-t-[var(--radius-xl)] lg:rounded-[var(--radius-xl)] flex flex-col overflow-hidden max-h-[min(92dvh,calc(100dvh-env(safe-area-inset-top)-env(safe-area-inset-bottom)))] max-lg:max-h-[min(85dvh,calc(100dvh-5.5rem-env(safe-area-inset-top)-env(safe-area-inset-bottom)))]"
        style={{
          background: 'var(--surface)',
          border: '1px solid var(--line)',
          boxShadow: 'var(--ds-shadow-lg)',
        }}
      >
        <div
          className="flex items-start justify-between gap-3 flex-shrink-0"
          style={{ padding: '18px 18px 14px', borderBottom: '1px solid var(--line)' }}
        >
          <div style={{ minWidth: 0 }}>
            <Badge ton="akzent">{t('work.spon.kicker')}</Badge>
            <h3 style={{ margin: '8px 0 0', fontSize: 'var(--fs-h3)', fontWeight: 620, letterSpacing: '-0.02em' }}>
              {t('work.spon.title')}
            </h3>
            <p style={{ margin: '4px 0 0', fontSize: 12, color: 'var(--muted)' }}>
              {dateShown}
            </p>
          </div>
          <Knopf
            variante="still"
            onClick={onClose}
            aria-label={t('work.spon.closeAria')}
            style={{ width: 44, height: 44, padding: 0, flexShrink: 0 }}
          >
            <XIcon size={16} />
          </Knopf>
        </div>

        <div
          className="flex-1 min-h-0 overflow-y-auto overscroll-y-contain [-webkit-overflow-scrolling:touch]"
          style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 16 }}
        >
          <Feld
            label={t('work.spon.activity')}
            type="text"
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            placeholder={t('work.spon.activityPh')}
          />

          <div>
            <p className="p-feld-label">{t('work.spon.type')}</p>
            <div className="p-raster p-raster--2">
              {(['Cardio', 'Strength', 'Hybrid', 'Other'] as const).map((wt) => (
                <Knopf
                  key={wt}
                  variante={type === wt ? 'voll' : 'rand'}
                  aria-pressed={type === wt}
                  onClick={() => setType(wt)}
                  style={{ padding: '0 10px', fontSize: 13 }}
                >
                  {workoutTypeUi(t, wt)}
                </Knopf>
              ))}
            </div>
          </div>

          <div>
            <p className="p-feld-label">{t('work.spon.duration')}</p>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              {[15, 30, 45, 60, 90].map((m) => (
                <Knopf
                  key={m}
                  variante={duration === m ? 'voll' : 'rand'}
                  aria-pressed={duration === m}
                  onClick={() => setDuration(m)}
                >
                  {m}m
                </Knopf>
              ))}
            </div>
          </div>

          <Feld
            label={t('work.spon.kcal')}
            type="number"
            inputMode="numeric"
            min={0}
            value={Number.isNaN(calories) ? '' : calories}
            onChange={(e) => setCalories(parseInt(e.target.value, 10) || 0)}
          />

          {error && (
            <p
              style={{
                margin: 0,
                padding: '10px 12px',
                borderRadius: 'var(--radius)',
                background: 'var(--danger-soft)',
                color: 'var(--danger)',
                fontSize: 13,
                fontWeight: 600,
              }}
            >
              {error}
            </p>
          )}
        </div>

        <div className="flex-shrink-0" style={{ padding: '0 18px 18px', display: 'flex', flexDirection: 'column', gap: 8 }}>
          <Knopf
            variante="voll"
            gross
            weit
            onClick={handleSubmit}
            disabled={saving}
          >
            {saving ? <Loader2 className="animate-spin" size={16} /> : <CheckCircle2 size={16} />}
            {saving ? t('work.spon.saving') : t('work.spon.save')}
          </Knopf>
          <Knopf variante="still" weit onClick={onClose}>
            {t('work.spon.cancel')}
          </Knopf>
        </div>
      </motion.div>
    </motion.div>
  );

  return typeof document !== 'undefined' ? createPortal(sheet, document.body) : sheet;
}

// ─── Main Component ───────────────────────────────────────────────────────────

export default function WorkoutPage() {
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const coachAutoStart = searchParams.get('coachOnboarding') === '1';
  const { profile, updateProfile, loading: authLoading } = useAuth();
  const { t, locale } = useI18n();
  const dfLoc: DateFnsLocale = locale === 'de' ? dfDe : dfEnUS;
  const aiCaps = useAiCapabilities();
  const coachTabDisabled = !aiCaps.loading && !aiCaps.enabled;
  const {
    workouts,
    templates,
    addWorkout,
    addTemplate,
    updateTemplate,
    deleteWorkout,
    deleteTemplate,
  } = useWorkouts();
  const { loading: bootstrapLoading, error: bootstrapError, retry: retryBootstrap } = useAppBootstrap();

  const [view, setView] = useState<'thisweek' | 'history' | 'templates' | 'coach'>('thisweek');
  /** Angesehene Woche im Trainingsstreifen: 0 = diese Woche, 1 = nächste … */
  const [weekOffset, setWeekOffset] = useState(0);
  const [swipeStart, setSwipeStart] = useState<{ x: number; y: number } | null>(null);

  useEffect(() => {
    if (coachTabDisabled && view === 'coach') setView('thisweek');
  }, [coachTabDisabled, view]);

  useEffect(() => {
    const st = location.state as { quickAction?: string } | null;
    if (st?.quickAction === 'log') {
      setView('thisweek');
      setSpontaneousLogForDate(new Date());
      window.history.replaceState({}, document.title);
    }
  }, [location.state]);

  const [activeSession, setActiveSession] = useState<Partial<Workout> | null>(null);
  const { startSession: registerActiveSession, clearSession: unregisterActiveSession, isActive: globalSessionActive } =
    useActiveWorkoutSession();
  const sessionDraft = useSessionDraft();
  /** ActiveWorkoutBar ist Primary-Resume — Today/Chips nicht parallel. */
  const barOwnsResume =
    globalSessionActive &&
    hasResumableSessionDraft(sessionDraft) &&
    !!sessionDraft &&
    !isSessionDraftAged(sessionDraft);
  const [draftConflict, setDraftConflict] = useState<{
    draftName: string;
    proceed: () => void;
  } | null>(null);

  const runOrConfirmOverwrite = useCallback(
    (intendedSourceKey: string | undefined, proceed: () => void) => {
      const draft = loadSessionDraft();
      if (!hasResumableSessionDraft(draft)) {
        proceed();
        return;
      }
      if (intendedSourceKey && draftMatchesSourceKey(draft, intendedSourceKey)) {
        proceed();
        return;
      }
      setDraftConflict({
        draftName: draft!.workoutMeta.name?.trim() || t('workout.new'),
        proceed,
      });
    },
    [t],
  );

  const beginWorkoutSession = useCallback(
    (payload: Partial<Workout>) => {
      runOrConfirmOverwrite(payload.sessionSourceKey, () => {
        const session = startSessionPayload(payload);
        persistInitialSessionDraft(session);
        registerActiveSession({ workoutId: session.id, workoutName: session.name });
        setActiveSession(session);
      });
    },
    [registerActiveSession, runOrConfirmOverwrite],
  );

  const resumeWorkoutSessionFromDraft = useCallback(
    (draft: NonNullable<ReturnType<typeof loadSessionDraft>>) => {
      const session = workoutFromSessionDraft(draft);
      if (!session.userId && profile?.uid) session.userId = profile.uid;
      registerActiveSession({
        workoutId: session.id,
        workoutName: session.name,
        startedAt: draft.startedAt ?? draft.savedAt,
        elapsedSeconds: draft.elapsedSeconds ?? 0,
        lastSavedAt: draft.savedAt,
      });
      setActiveSession(session);
    },
    [registerActiveSession, profile?.uid],
  );

  const openSessionForSourceKey = useCallback(
    (sourceKey: string, startFresh: () => void) => {
      const draft = loadSessionDraft();
      if (draftMatchesSourceKey(draft, sourceKey) && draft) {
        resumeWorkoutSessionFromDraft(draft);
        return;
      }
      runOrConfirmOverwrite(sourceKey, startFresh);
    },
    [resumeWorkoutSessionFromDraft, runOrConfirmOverwrite],
  );

  const endWorkoutSession = useCallback(() => {
    unregisterActiveSession();
    setActiveSession(null);
  }, [unregisterActiveSession]);

  useEffect(() => {
    const st = location.state as { resumeWorkout?: boolean } | null;
    if (!st?.resumeWorkout || activeSession || !profile?.uid) return;
    let cancelled = false;
    void (async () => {
      let draft = loadSessionDraft();
      if (!hasResumableSessionDraft(draft)) {
        draft = (await fetchSessionDraftFromServer(workouts)) ?? null;
      }
      if (cancelled || !hasResumableSessionDraft(draft) || !draft) return;
      resumeWorkoutSessionFromDraft(draft);
      window.history.replaceState({}, document.title);
    })();
    return () => {
      cancelled = true;
    };
  }, [location.state, activeSession, profile?.uid, resumeWorkoutSessionFromDraft, workouts]);

  const [editingTemplate, setEditingTemplate] = useState<Partial<WorkoutTemplate> | null>(null);
  const [completedWorkout, setCompletedWorkout] = useState<Partial<Workout> | null>(null);
  const [isPosting, setIsPosting] = useState(false);
  const [showAIGenerator, setShowAIGenerator] = useState(false);
  const [assigningDay, setAssigningDay] = useState<{ name: string; date: Date } | null>(null); // day name EN, e.g. Monday
  const [spontaneousLogForDate, setSpontaneousLogForDate] = useState<Date | null>(null);
  const { createPost } = useSocial();

  const [deepLinkToCoach, setDeepLinkToCoach] = useState<{ planId: string, day: string } | null>(null);
  const [expandedSessionKey, setExpandedSessionKey] = useState<string | null>(null);
  const { coachPlans, ready: coachPlansReady, refetch: refetchCoachPlans } = useCoachPlans();
  const { openExerciseDetail, openExerciseSwap } = useExerciseDetail();
  const [coachSwapBusy, setCoachSwapBusy] = useState(false);
  const [coachSwapToast, setCoachSwapToast] = useState('');

  const lastCompletedWorkout = useMemo(() => getLastCompletedWorkout(workouts), [workouts]);

  const singleWorkoutTemplates = useMemo(
    () => templates.filter(tpl => !tpl.templateMode || tpl.templateMode === 'workout'),
    [templates],
  );
  const strengthWorkoutTemplates = useMemo(
    () => singleWorkoutTemplates.filter(tpl => tpl.type !== 'Cardio'),
    [singleWorkoutTemplates],
  );
  const cardioWorkoutTemplates = useMemo(
    () => singleWorkoutTemplates.filter(tpl => tpl.type === 'Cardio'),
    [singleWorkoutTemplates],
  );

  const priorWorkoutsForSummary = useMemo(
    () => (completedWorkout?.id ? workouts.filter(w => w.id !== completedWorkout.id) : workouts),
    [workouts, completedWorkout?.id],
  );

  const startRepeatLastWorkout = useCallback(() => {
    if (!lastCompletedWorkout || !profile?.uid) return;
    beginWorkoutSession(
      buildRepeatSessionFromWorkout(lastCompletedWorkout, profile.uid, t('work.repeat.suffix')),
    );
  }, [lastCompletedWorkout, profile?.uid, t, beginWorkoutSession]);

  useEffect(() => {
    const state = location.state as { repeatLast?: boolean } | null;
    if (state?.repeatLast && lastCompletedWorkout && profile?.uid) {
      startRepeatLastWorkout();
      window.history.replaceState({}, document.title);
    }
  }, [location.state, lastCompletedWorkout, profile?.uid, startRepeatLastWorkout]);

  useEffect(() => {
    if (!activeSession) resetMobileChromeAfterOverlay();
  }, [activeSession]);

  // Unifies upcoming sessions from both AI Coach (priority) and manual plans
  const { upcomingSessions, activePlanName, hasActivePlan, isCoachPlan, activePlanId } = useMemo(() => {
    const today = startOfDay(new Date());

    const activeCoachPlan = coachPlans.find(p => p.type === 'workout' && p.status === 'active');
    const coachDayList = activeCoachPlan?.current_schedule?.schedule
      ? resolveCoachScheduleDayList(activeCoachPlan.current_schedule.schedule)
      : [];
    if (coachDayList.length > 0) {
      const schedule = coachDayList;
      const startYmd = parseCoachStartYmd(activeCoachPlan.current_schedule?.start_date);

      const sessions = schedule
        .map((s: any) => {
          if (!startYmd || !s.day) return null;
          const sessionDate = coachDateForScheduleDay(startYmd, String(s.day));
          if (!sessionDate || !dateInCoachWeek(startYmd, sessionDate)) return null;
          if (sessionDate < today) return null;
          return { ...s, date: sessionDate, activity: s.sessionType || activeCoachPlan.discipline };
        })
        .filter(Boolean);
      return {
        upcomingSessions: sessions.sort((a: any, b: any) => a.date.getTime() - b.date.getTime()),
        activePlanName: activeCoachPlan.discipline,
        hasActivePlan: true,
        isCoachPlan: true,
        activePlanId: activeCoachPlan.id,
      };
    }

    // Fallback to manual plan from profile
    if (profile?.workoutPlan?.schedule) {
      const weekStart = startOfWeek(today, { weekStartsOn: 1 });
      const sessions = profile.workoutPlan.schedule.map(s => {
        const sessionDate = addDays(weekStart, s.day - 1);
        if (sessionDate >= today) {
          return { ...s, date: sessionDate, isRest: s.isRestDay };
        }
        return null;
      }).filter(Boolean);
      return {
        upcomingSessions: sessions.sort((a: any, b: any) => a.date.getTime() - b.date.getTime()),
        activePlanName: profile.workoutPlan.name,
        hasActivePlan: true,
        isCoachPlan: false,
        activePlanId: null,
      };
    }

    return { upcomingSessions: [], activePlanName: null, hasActivePlan: false, isCoachPlan: false, activePlanId: null };
  }, [profile, coachPlans]);

  const activeCoachPlanMeta = useMemo(() => {
    if (!isCoachPlan || !activePlanId) return null;
    const plan = coachPlans.find(p => p.id === activePlanId);
    if (!plan) return null;
    const weekNumber =
      (plan.current_schedule as { week_number?: number } | undefined)?.week_number ??
      (typeof plan.current_week === 'number' ? plan.current_week : 1);
    return { planId: plan.id, weekNumber };
  }, [isCoachPlan, activePlanId, coachPlans]);

  const handleCoachSwapExercise = useCallback(
    async (dayName: string, exerciseIndex: number, repl: LibraryExercise) => {
      if (!activeCoachPlanMeta) return;
      setCoachSwapBusy(true);
      try {
        const nameDe = displayCoachExerciseName(
          { name: repl.name, exerciseKey: repl.key },
          locale,
        );
        await api(
          `/api/coach/plans/${activeCoachPlanMeta.planId}/schedules/${activeCoachPlanMeta.weekNumber}/swap-exercise`,
          {
            method: 'PATCH',
            body: JSON.stringify({
              day: dayName,
              exerciseIndex,
              exerciseKey: repl.key,
              name: nameDe,
            }),
          },
        );
        await refetchCoachPlans();
        setCoachSwapToast(`✅ ${t('coach.exercise.replaced')}`);
        window.setTimeout(() => setCoachSwapToast(''), 4500);
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : String(err);
        setCoachSwapToast(`${t('coach.toast.err')}: ${msg}`.trim());
        window.setTimeout(() => setCoachSwapToast(''), 5500);
      } finally {
        setCoachSwapBusy(false);
      }
    },
    [activeCoachPlanMeta, locale, refetchCoachPlans, t],
  );

  const manualViewWeekStartYmd = useMemo(() => {
    const activeCoachPlan = coachPlans.find((p: { type?: string; status?: string }) => p.type === 'workout' && p.status === 'active');
    return manualPlanWeekStartYmd(activeCoachPlan?.current_schedule?.start_date);
  }, [coachPlans]);

  const handleManualPlanSwapExercise = useCallback(
    async (weekStartYmd: string, dayNumber: number, exerciseIndex: number, repl: LibraryExercise) => {
      if (!profile?.workoutPlan?.schedule?.length) return;
      setCoachSwapBusy(true);
      try {
        const nameDe = displayCoachExerciseName(
          { name: repl.name, exerciseKey: repl.key },
          locale,
        );
        const baseDay = profile.workoutPlan.schedule.find(s => s.day === dayNumber);
        const prev = baseDay?.exercises?.[exerciseIndex];
        const swap = {
          exerciseKey: repl.key,
          name: nameDe,
          exerciseCategory: repl.category ?? prev?.exerciseCategory,
          id: prev?.id || globalThis.crypto?.randomUUID?.() || `ex-${Date.now()}`,
        };
        const overrides = pruneManualPlanWeekOverrides(
          upsertManualPlanWeekSwap(
            profile.manualPlanWeekOverrides,
            weekStartYmd,
            dayNumber,
            exerciseIndex,
            swap,
          ),
        );
        await updateProfile({ manualPlanWeekOverrides: overrides } as any);

        setCoachSwapToast(`✅ ${t('coach.exercise.replaced')}`);
        window.setTimeout(() => setCoachSwapToast(''), 4500);
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : String(err);
        setCoachSwapToast(`${t('coach.toast.err')}: ${msg}`.trim());
        window.setTimeout(() => setCoachSwapToast(''), 5500);
      } finally {
        setCoachSwapBusy(false);
      }
    },
    [profile?.workoutPlan, profile?.manualPlanWeekOverrides, locale, updateProfile, t],
  );

  // ── This Week: all 7 days Mon–Sun enriched with plan/free schedule ──────────

  const thisWeekDays = useMemo(() => {
    const activeCoachPlan = coachPlans.find((p: any) => p.type === 'workout' && p.status === 'active');
    // Basiswoche = die echte aktuelle Woche; angezeigt wird sie um `weekOffset` verschoben.
    const baseWeekStart = mondayOfWeek(new Date());
    const weekStart = shiftWeek(baseWeekStart, weekOffset);
    const coachWeekStart = weekMondayForWorkoutView(activeCoachPlan?.current_schedule?.start_date);
    const isCurrentWeek = weekOffset === 0;

    return WEEKDAYS.map((name, i) => {
      const date = addDays(weekStart, i);
      const dayNumber = i + 1;

      let planSessions: any[] | null = null;
      let planSession: any | null = null;

      const coachDays = activeCoachPlan?.current_schedule?.schedule
        ? resolveCoachScheduleDayList(activeCoachPlan.current_schedule.schedule)
        : [];
      if (coachDays.length > 0 && dateInCoachWeek(coachWeekStart ? toLocalYmd(coachWeekStart) : null, date)) {
        const startYmd = parseCoachStartYmd(activeCoachPlan.current_schedule?.start_date);
        const rows = coachScheduleRowsForCalendarDate(
          startYmd,
          date,
          coachDays,
        );
        if (rows.length) {
          planSessions = sortCoachSessionsBySlot(
            rows.map((s: any) => ({
              ...s,
              activity: s.sessionType || activeCoachPlan.discipline,
            })),
          );
          planSession = planSessions[0];
        }
      } else if (profile?.workoutPlan?.schedule) {
        const raw = profile.workoutPlan.schedule.find((s: any) => s.day === dayNumber);
        if (raw) {
          const weekStartYmd = toLocalYmd(weekStart);
          planSession = applyManualPlanWeekOverrides(
            { ...raw, isRest: raw.isRestDay },
            dayNumber,
            weekStartYmd,
            profile.manualPlanWeekOverrides,
          );
          planSessions = [planSession];
        }
      }

      return { name, date, dayNumber, planSession, planSessions, weekStartYmd: toLocalYmd(weekStart) };
    });
  }, [coachPlans, profile, weekOffset]);

  const hasManualWeek =
    !!profile?.workoutPlan?.schedule ||
    !!((profile as { freeWorkoutSchedule?: Record<number, unknown> })?.freeWorkoutSchedule &&
      Object.keys((profile as { freeWorkoutSchedule?: Record<number, unknown> }).freeWorkoutSchedule!).length > 0);

  const thisWeekScheduleReady =
    !authLoading && !!profile && (coachPlansReady || hasManualWeek);

  const startCoachSession = useCallback(
    (session: Record<string, unknown>, title: string, sourceKey: string, dateIso?: string) => {
      if (!profile?.uid) return;
      const rawExercises: Exercise[] = coachDayHasWorkoutContent(session)
        ? coachDayToSessionExerciseList(session, locale, profile ?? undefined)
        : [];
      const exercises = prepareExercisesForSession(rawExercises);
      const sessionType = session.sessionType as string | undefined;
      const workoutType: Workout['type'] =
        sessionType === 'Cardio' || sessionType === 'Intervals'
          ? 'Cardio'
          : sessionType === 'Strength'
            ? 'Strength'
            : 'Hybrid';
      beginWorkoutSession({
        name: title,
        type: workoutType,
        date: dateIso ?? new Date().toISOString(),
        exercises,
        isPlanned: true,
        userId: profile.uid,
        sessionSourceKey: sourceKey,
      });
    },
    [profile, locale, beginWorkoutSession],
  );

  const todayPlan = useMemo(() => {
    const today = new Date();
    const day = thisWeekDays.find(d => isSameDay(d.date, today));
    if (!day) return { isRest: true, canStart: false, title: '' as string, primary: null as any, assignedTemplate: null as WorkoutTemplate | null };
    const assignment = (profile as { freeWorkoutSchedule?: Record<number, { type: string; templateId?: string }> })?.freeWorkoutSchedule?.[day.dayNumber] ?? null;
    const sessions = sortCoachSessionsBySlot(
      day.planSessions?.length ? day.planSessions : day.planSession ? [day.planSession] : [],
    );
    const primary = sessions.find((s: { isRest?: boolean }) => !s.isRest) ?? sessions[0];
    const trainCount = sessions.filter((s: { isRest?: boolean; isRestDay?: boolean }) => !(s.isRest || s.isRestDay)).length;
    const isRest = assignment?.type === 'rest' || (sessions.length > 0 && trainCount === 0);
    const assignedTemplate = assignment?.templateId
      ? templates.find(tp => tp.id === assignment.templateId) ?? null
      : null;
    const title = primary
      ? isRest
        ? t('work.day.rest')
        : primary.title || t('work.day.training')
      : assignment?.type === 'rest'
        ? t('work.day.rest')
        : assignedTemplate?.name || null;
    const coachContent = primary && coachDayHasWorkoutContent(primary as Record<string, unknown>);
    const canStart =
      !isRest &&
      !!(
        coachContent ||
        (primary && coachRowHasExercises(primary as Record<string, unknown>)) ||
        assignedTemplate
      );
    return { isRest, canStart, title, primary, assignedTemplate, coachContent };
  }, [thisWeekDays, profile, templates, t]);

  const todayResumeSourceKey = useMemo(() => {
    const todayDay = thisWeekDays.find(d => isSameDay(d.date, new Date()));
    const primary = todayPlan.primary as Record<string, unknown> | undefined;
    if (todayPlan.coachContent && primary && todayDay) {
      return buildCoachSessionSourceKey(todayDay.name, primary, 0);
    }
    if (todayPlan.assignedTemplate) return buildTemplateSourceKey(todayPlan.assignedTemplate.id);
    return todayWorkoutSourceKey();
  }, [thisWeekDays, todayPlan]);

  const todayHasResumeDraft = draftMatchesSourceKey(sessionDraft, todayResumeSourceKey);
  const todayShowResumeCta = todayHasResumeDraft && !barOwnsResume;

  const startTodayWorkout = useCallback(() => {
    if (!profile?.uid) return;
    if (todayHasResumeDraft) {
      const draft = loadSessionDraft();
      if (draftMatchesSourceKey(draft, todayResumeSourceKey) && draft) {
        resumeWorkoutSessionFromDraft(draft);
      }
      return;
    }
    if (!todayPlan.canStart) return;
    const primary = todayPlan.primary as Record<string, unknown> | undefined;
    const todayDay = thisWeekDays.find(d => isSameDay(d.date, new Date()));
    if (todayPlan.coachContent && primary && todayDay) {
      const coachKey = buildCoachSessionSourceKey(todayDay.name, primary, 0);
      openSessionForSourceKey(coachKey, () =>
        startCoachSession(primary, todayPlan.title || t('work.day.training'), coachKey),
      );
      return;
    }
    if (todayPlan.assignedTemplate) {
      const templateKey = buildTemplateSourceKey(todayPlan.assignedTemplate.id);
      openSessionForSourceKey(templateKey, () => {
        beginWorkoutSession({
          name: todayPlan.assignedTemplate!.name,
          type: todayPlan.assignedTemplate!.type,
          date: new Date().toISOString(),
          exercises: prepareExercisesForSession(todayPlan.assignedTemplate!.exercises),
          isPlanned: true,
          userId: profile.uid,
          sessionSourceKey: templateKey,
        });
      });
      return;
    }
    const rawExercises =
      todayPlan.primary?.exercises || todayPlan.assignedTemplate?.exercises || [];
    const exercises = prepareExercisesForSession(rawExercises);
    const sessionType = primary?.sessionType as string | undefined;
    const workoutType: Workout['type'] =
      todayPlan.assignedTemplate?.type ||
      (sessionType === 'Cardio' || sessionType === 'Intervals'
        ? 'Cardio'
        : sessionType === 'Strength'
          ? 'Strength'
          : 'Hybrid');
    openSessionForSourceKey(todayResumeSourceKey, () =>
      beginWorkoutSession({
        name: todayPlan.title || t('work.day.training'),
        type: workoutType,
        date: new Date().toISOString(),
        exercises,
        isPlanned: true,
        userId: profile.uid,
        sessionSourceKey: todayResumeSourceKey,
      }),
    );
  }, [
    todayPlan,
    profile,
    t,
    startCoachSession,
    beginWorkoutSession,
    openSessionForSourceKey,
    thisWeekDays,
    todayResumeSourceKey,
    todayHasResumeDraft,
    resumeWorkoutSessionFromDraft,
  ]);

  useEffect(() => {
    if (coachAutoStart) setView('coach');
  }, [coachAutoStart]);

  // ── Save free-schedule day assignment ──────────────────────────────────────

  const handleDayAssign = async (
    dayName: string,
    assignment: { type: 'rest' | 'template'; templateId?: string; templateName?: string } | null
  ) => {
    const dayIdx = WEEKDAYS.indexOf(dayName as any) + 1;
    const current = (profile as any)?.freeWorkoutSchedule || {};
    await updateProfile({
      freeWorkoutSchedule: { ...current, [dayIdx]: assignment },
    } as any);
    setAssigningDay(null);
  };

  const handleCompleteWorkout = async (session: Partial<Workout>) => {
    const sessionData = {
      ...session,
      caloriesBurned: session.caloriesBurned ?? estimateWorkoutCalories(session),
      userId: profile?.uid,
      completedAt: new Date().toISOString(),
    } as any;

    const workoutId = await addWorkout(sessionData);
    setCompletedWorkout({ ...sessionData, id: workoutId });
    clearSessionDraft();
    endWorkoutSession();
  };

  const handleCopyWorkoutShare = async () => {
    if (!completedWorkout) return;
    const text = buildWorkoutShareText(completedWorkout, locale === 'de' ? 'de' : 'en');
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      /* ignore */
    }
  };

  const handleSpontaneousSave = async (payload: {
    name: string;
    type: Workout['type'];
    duration: number;
    caloriesBurned: number;
    date: string;
  }) => {
    const sessionData = {
      name: payload.name,
      type: payload.type,
      subtype: 'spontaneous',
      duration: payload.duration,
      caloriesBurned: payload.caloriesBurned,
      date: payload.date,
      exercises: [] as Workout['exercises'],
      userId: profile?.uid,
      completedAt: new Date().toISOString(),
    } as any;
    const workoutId = await addWorkout(sessionData);
    setCompletedWorkout({ ...sessionData, id: workoutId });
  };

  const handlePostToFeed = async () => {
    if (!completedWorkout || isPosting) return;
    setIsPosting(true);
    try {
      const content = t('work.feedPost', {
        name: String(completedWorkout.name || t('work.day.training')),
        duration: completedWorkout.duration ?? 0,
        kcal: completedWorkout.caloriesBurned ?? 0,
      });
      await createPost(content, undefined, 'workout', completedWorkout.id);
      setCompletedWorkout(null);
    } catch (error) {
       console.error(error);
    } finally {
      setIsPosting(false);
    }
  };

  const startPlannedWorkout = (session: PlannedSession & { date: Date }) => {
    beginWorkoutSession({
      name: session.title,
      type: 'Strength',
      date: new Date().toISOString(),
      exercises: prepareExercisesForSession(session.exercises),
      isPlanned: true,
      userId: profile?.uid || '',
    });
  };

  type WeekDayRow = (typeof thisWeekDays)[number];

  const toggleSessionExpand = useCallback((key: string) => {
    setExpandedSessionKey(prev => (prev === key ? null : key));
  }, []);

  const renderThisWeekDayRow = (day: WeekDayRow) => {
    const assignment = (profile as any)?.freeWorkoutSchedule?.[day.dayNumber] ?? null;
    const sessions = sortCoachSessionsBySlot(
      day.planSessions?.length ? day.planSessions : day.planSession ? [day.planSession] : [],
    );
    const trainingSessions = coachDayGroupTrainingSessions(sessions);
    const primary = trainingSessions[0] ?? sessions[0];
    const isRest = assignment?.type === 'rest' || (sessions.length > 0 && trainingSessions.length === 0);
    const isToday = isSameDay(day.date, new Date());
    const canStartDay = !isAfter(startOfDay(day.date), startOfDay(new Date()));
    const isCatchUp = canStartDay && !isToday;
    const isFreeMode = !hasActivePlan;
    const assignedTemplate = assignment?.templateId
      ? templates.find(tp => tp.id === assignment.templateId) ?? null
      : null;

    const chipSessions: Record<string, unknown>[] = trainingSessions.length
      ? (trainingSessions as Record<string, unknown>[])
      : assignedTemplate
        ? [
            {
              title: assignedTemplate.name,
              sessionType: assignedTemplate.type,
              exercises: assignedTemplate.exercises,
              day: day.name,
            },
          ]
        : primary && !primary.isRest
          ? [primary as Record<string, unknown>]
          : [];

    const fromManualWeekPlan =
      !isCoachPlan &&
      Boolean(profile?.workoutPlan?.schedule?.length) &&
      Boolean(day.planSession) &&
      !(day.planSession as { isRest?: boolean; isRestDay?: boolean }).isRest &&
      !(day.planSession as { isRestDay?: boolean }).isRestDay &&
      coachRowHasExercises(day.planSession as Record<string, unknown>) &&
      !assignedTemplate;

    const exerciseSwapEnabled = Boolean(isCoachPlan && activeCoachPlanMeta) || fromManualWeekPlan;

    const renderSessionChip = (
      sess: Record<string, unknown>,
      si: number,
      sourceKey: string | null,
      startFresh?: () => void,
    ) => {
      const key = coachSessionExpandKey(day.name, sess, si);
      const isResume = Boolean(sourceKey && draftMatchesSourceKey(sessionDraft, sourceKey));
      /** Eine Primary-Resume: Bar > Today-CTA > Chip */
      const chipShowsStart =
        canStartDay &&
        sourceKey &&
        startFresh &&
        !(isResume && barOwnsResume) &&
        !(isResume && todayShowResumeCta && sourceKey === todayResumeSourceKey);
      const onStart = chipShowsStart
        ? () => openSessionForSourceKey(sourceKey, startFresh)
        : undefined;
      return (
        <CoachWeekSessionChip
          key={key}
          session={sess}
          t={t}
          expanded={expandedSessionKey === key}
          onExpand={() => toggleSessionExpand(key)}
          isToday={isToday}
          startMode={isResume && onStart ? 'resume' : 'start'}
          onStart={onStart}
        >
          <CoachSessionDetailContent
            session={sess}
            locale={locale}
            t={t}
            preview={!exerciseSwapEnabled}
            dayName={day.name}
            templateBusy={coachSwapBusy}
            onOpenExercise={payload => openExerciseDetail(payload)}
            onOpenSwapPicker={
              exerciseSwapEnabled
                ? payload =>
                    openExerciseSwap({
                      exerciseKey: payload.exerciseKey,
                      name: payload.name,
                      onSwap: payload.onSwap,
                    })
                : undefined
            }
            onSwapExercise={
              isCoachPlan && activeCoachPlanMeta
                ? handleCoachSwapExercise
                : fromManualWeekPlan
                  ? (_dayName, exerciseIndex, repl) =>
                      void handleManualPlanSwapExercise(
                        day.weekStartYmd ?? manualViewWeekStartYmd,
                        day.dayNumber,
                        exerciseIndex,
                        repl,
                      )
                  : undefined
            }
          />
        </CoachWeekSessionChip>
      );
    };

    return (
      <Karte
        key={day.name}
        variante={isRest ? 'zwei' : 'flach'}
        className="flex flex-col gap-3 sm:flex-row sm:items-start"
        style={{
          padding: 14,
          opacity: isRest ? 0.72 : 1,
          borderStyle: isRest ? 'dashed' : 'solid',
          borderColor: isToday ? 'var(--accent)' : 'var(--kante)',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'flex-start', gap: 12, flexShrink: 0 }}>
          <div style={{ textAlign: 'center', width: 44, flexShrink: 0 }}>
            <p
              style={{
                margin: 0,
                fontSize: 10.5,
                fontWeight: 650,
                letterSpacing: '.07em',
                textTransform: 'uppercase',
                color: 'var(--muted)',
              }}
            >
              {format(day.date, 'EEE', { locale: dfLoc })}
            </p>
            <p
              style={{
                margin: 0,
                fontSize: 22,
                fontWeight: 600,
                letterSpacing: '-0.03em',
                lineHeight: 1.1,
                color: isToday ? 'var(--accent)' : 'var(--ink)',
              }}
            >
              {format(day.date, 'dd')}
            </p>
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {isToday ? <Badge ton="akzent">{t('work.day.today')}</Badge> : null}
            {isCatchUp ? <Badge ton="warn">{t('coach.day.catchUp')}</Badge> : null}
          </div>
        </div>

        <div className="flex-1 min-w-0 flex flex-col gap-2">
          {isRest ? (
            <p style={{ margin: 0, fontSize: 13, color: 'var(--muted)' }}>
              {t('work.day.rest')}
            </p>
          ) : chipSessions.length > 0 ? (
            chipSessions.map((sess, si) => {
              const sourceKey = buildCoachSessionSourceKey(day.name, sess, si);
              const title = String(
                sess.title || formatCoachSessionType(String(sess.sessionType || ''), t),
              );
              let startFresh: (() => void) | undefined;
              const dayIso = day.date.toISOString();
              if (canStartDay && coachDayHasWorkoutContent(sess)) {
                startFresh = () => startCoachSession(sess, title, sourceKey, dayIso);
              } else if (canStartDay && coachRowHasExercises(sess)) {
                startFresh = () =>
                  startCoachSession(sess, String(sess.title || t('work.day.training')), sourceKey, dayIso);
              } else if (canStartDay && assignedTemplate && si === 0) {
                const templateKey = buildTemplateSourceKey(assignedTemplate.id);
                startFresh = () =>
                  beginWorkoutSession({
                    name: assignedTemplate.name,
                    type: assignedTemplate.type,
                    date: dayIso,
                    exercises: prepareExercisesForSession(assignedTemplate.exercises),
                    isPlanned: true,
                    userId: profile?.uid || '',
                    sessionSourceKey: templateKey,
                  });
              } else if (canStartDay && primary && si === 0) {
                startFresh = () => {
                  const primaryExercises = (primary as { exercises?: Exercise[] }).exercises;
                  const exercises = prepareExercisesForSession(
                    Array.isArray(primaryExercises) ? primaryExercises : [],
                  );
                  beginWorkoutSession({
                    name: String(primary.title || t('work.day.training')),
                    type: 'Strength',
                    date: dayIso,
                    exercises,
                    isPlanned: true,
                    userId: profile?.uid || '',
                    sessionSourceKey: sourceKey,
                  });
                };
              }
              return renderSessionChip(
                sess,
                si,
                startFresh ? (assignedTemplate && si === 0 ? buildTemplateSourceKey(assignedTemplate.id) : sourceKey) : null,
                startFresh,
              );
            })
          ) : isFreeMode ? (
            <Knopf
              variante="rand"
              weit
              onClick={() => setAssigningDay({ name: day.name, date: day.date })}
              style={{ justifyContent: 'flex-start', borderStyle: 'dashed' }}
            >
              {t('work.day.assign')}
            </Knopf>
          ) : null}

          {isCoachPlan && activePlanId && primary?.day && !isRest ? (
            <Knopf
              variante="still"
              onClick={() => {
                setDeepLinkToCoach({ planId: activePlanId, day: String(primary.day) });
                setView('coach');
              }}
              style={{ alignSelf: 'flex-start', padding: 0, color: 'var(--accent)', fontSize: 13 }}
            >
              {t('work.plan.viewCoach')} <ChevronRight size={13} />
            </Knopf>
          ) : null}
        </div>

        <div className="flex items-center gap-2 sm:flex-col sm:items-end" style={{ flexShrink: 0 }}>
          {canStartDay && !isRest ? (
            <Knopf
              variante="rand"
              onClick={() => setSpontaneousLogForDate(day.date)}
              title={t('work.extra.tooltip')}
              aria-label={t('work.extra.tooltip')}
            >
              <Plus size={15} /> {t('work.extra.short')}
            </Knopf>
          ) : null}
          {isFreeMode ? (
            <Knopf
              variante="still"
              onClick={() => setAssigningDay({ name: day.name, date: day.date })}
              aria-label={t('work.day.assign')}
              style={{ width: 44, height: 44, padding: 0 }}
            >
              <Settings size={16} />
            </Knopf>
          ) : null}
        </div>
      </Karte>
    );
  };

  const startBlankTemplate = (mode: 'plan' | 'workout') => {
    setView('templates');
    setEditingTemplate({
      name: '',
      type: 'Strength',
      exercises: [],
      userId: profile?.uid || '',
      templateMode: mode,
    });
  };

  const templateIcon = (type: WorkoutTemplate['type']) => (
    <span
      style={{
        display: 'grid',
        placeItems: 'center',
        width: 38,
        height: 38,
        flexShrink: 0,
        borderRadius: 12,
        background: 'var(--surface-2)',
        color: 'var(--muted)',
      }}
    >
      {type === 'Strength' ? <Dumbbell size={18} /> : type === 'Cardio' ? <Zap size={18} /> : <Activity size={18} />}
    </span>
  );

  const exportTemplate = (template: WorkoutTemplate) =>
    downloadCsv(
      `${template.name.replace(/[^\w\-]+/g, '_')}.csv`,
      workoutTemplateToCsv(template),
    );

  /** Einzel-Workout-Vorlage: Loggen, Export, Löschen. */
  const renderWorkoutTemplateKarte = (template: WorkoutTemplate) => (
    <Karte key={template.id} className="flex flex-col gap-3" style={{ padding: 16 }}>
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-start gap-3" style={{ minWidth: 0 }}>
          {templateIcon(template.type)}
          <div style={{ minWidth: 0 }}>
            <h3 style={{ margin: 0, fontSize: 'var(--fs-h3)', fontWeight: 620, letterSpacing: '-0.02em' }}>
              {template.name}
            </h3>
            <div className="flex flex-wrap items-center gap-2" style={{ marginTop: 6 }}>
              <Badge ton="akzent">{workoutTypeUi(t, template.type)}</Badge>
              <span style={{ fontSize: 12, color: 'var(--muted)' }}>
                {t('work.tpl.units', { n: template.exercises.length })}
              </span>
            </div>
          </div>
        </div>
        <Knopf
          variante="still"
          onClick={() => setEditingTemplate(template)}
          aria-label={t('nut.day.editAria', { name: template.name })}
          style={{ width: 44, height: 44, padding: 0, flexShrink: 0 }}
        >
          <Settings size={16} />
        </Knopf>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Knopf
          variante="voll"
          onClick={() => {
            const templateKey = buildTemplateSourceKey(template.id);
            openSessionForSourceKey(templateKey, () =>
              beginWorkoutSession({
                ...template,
                exercises: prepareExercisesForSession(template.exercises),
                date: new Date().toISOString(),
                sessionSourceKey: templateKey,
              }),
            );
          }}
          style={{ flex: 1, minWidth: 140 }}
        >
          {t('work.tpl.logNow')}
        </Knopf>
        <Knopf
          variante="rand"
          onClick={() => exportTemplate(template)}
          title={t('tpl.exportCsvTitle')}
          aria-label={t('tpl.exportCsvTitle')}
          style={{ width: 44, height: 44, padding: 0 }}
        >
          <Download size={16} />
        </Knopf>
        <Knopf
          variante="rand"
          onClick={() => deleteTemplate(template.id)}
          aria-label={t('work.history.deleteAria')}
          style={{ width: 44, height: 44, padding: 0, color: 'var(--danger)' }}
        >
          <Trash2 size={16} />
        </Knopf>
      </div>
    </Karte>
  );

  const viewZiele: Array<{ id: typeof view; label: string }> = [
    { id: 'thisweek', label: t('work.tab.thisWeek') },
    { id: 'history', label: t('work.tab.history') },
    { id: 'templates', label: t('work.tab.templates') },
    { id: 'coach', label: t('work.tab.coach') },
  ];

  const planStand = isCoachPlan
    ? t('work.plan.aiCoach', { plan: activePlanName?.replace(/_/g, ' ') ?? '—' })
    : hasActivePlan
      ? t('work.plan.manual', { name: activePlanName ?? '—' })
      : t('work.plan.freeSchedule');

  if (bootstrapLoading) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }} aria-busy="true">
        <Skelett hoehe={28} breite="42%" />
        <Skelett hoehe={56} radius={999} />
        <Karte variante="gross" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <Skelett hoehe={16} breite="38%" />
          <Skelett hoehe={44} radius={999} />
        </Karte>
        {[0, 1, 2, 3].map((i) => (
          <Karte key={i} style={{ padding: 14 }}>
            <Skelett hoehe={62} radius={14} />
          </Karte>
        ))}
        <p style={{ margin: 0, fontSize: 12, color: 'var(--muted)', textAlign: 'center' }}>
          {t('work.loading')}
        </p>
      </div>
    );
  }

  if (bootstrapError) {
    return (
      <Karte variante="gross">
        <Leer
          symbol={<Activity size={22} />}
          titel={t('common.error.bootstrap')}
          aktion={
            <Knopf variante="voll" onClick={() => void retryBootstrap()}>
              {t('common.retry')}
            </Knopf>
          }
        />
      </Karte>
    );
  }

  return (
    <div className="relative isolate overflow-x-hidden" style={{ display: 'flex', flexDirection: 'column', gap: 18, paddingBottom: 8 }}>
      <AnimatePresence>
        {activeSession && (
          <WorkoutSessionPlayer
            key={activeSession.sessionInstanceId ?? 'session'}
            workout={activeSession}
            onComplete={handleCompleteWorkout}
            onCancel={() => {
              endWorkoutSession();
            }}
          />
        )}

        <WorkoutCompleteSummaryModal
          open={!!completedWorkout}
          workout={completedWorkout ?? {}}
          priorWorkouts={priorWorkoutsForSummary}
          onClose={() => setCompletedWorkout(null)}
          onShareFeed={() => void handlePostToFeed()}
          onCopyShare={() => void handleCopyWorkoutShare()}
          isPosting={isPosting}
        />
      </AnimatePresence>
      <RecoverSessionDraftBanner />

      <Seitenkopf
        augenbraue="Training"
        titel="Workouts"
        hinweis={planStand}
        aktion={
          <Knopf variante="voll" onClick={() => startBlankTemplate('workout')}>
            <Plus size={16} /> Neues Workout
          </Knopf>
        }
      />

      <Segmentleiste
        label={t('work.header.title')}
        ziele={viewZiele}
        aktiv={view}
        onChange={id => {
          if (id === 'coach' && coachTabDisabled) return;
          setView(id);
        }}
      />

      {coachTabDisabled ? (
        <p style={{ margin: 0, fontSize: 12.5, color: 'var(--muted)' }}>
          {t('work.ai.notConfigured')}
        </p>
      ) : null}

      {view === 'thisweek' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          {coachSwapToast ? (
            <Karte variante="zwei" style={{ padding: '10px 14px' }}>
              <p
                style={{
                  margin: 0,
                  fontSize: 13,
                  fontWeight: 600,
                  color: coachSwapToast.startsWith('✅') ? 'var(--success)' : 'var(--danger)',
                }}
              >
                {coachSwapToast}
              </p>
            </Karte>
          ) : null}

          <Abschnitt
            titel={t('work.tab.thisWeek')}
            aktion={
              isCoachPlan ? (
                <Knopf
                  variante="still"
                  onClick={() => setView('coach')}
                  style={{ padding: 0, minHeight: 44, fontSize: 13, color: 'var(--accent)' }}
                >
                  {t('work.plan.viewCoach')} <ChevronRight size={13} />
                </Knopf>
              ) : !hasActivePlan ? (
                <Knopf
                  variante="still"
                  title={!aiCaps.loading && !aiCaps.enabled ? t('work.ai.notConfigured') : undefined}
                  onClick={() => aiCaps.enabled && setView('coach')}
                  disabled={aiCaps.loading || !aiCaps.enabled}
                  style={{ padding: 0, minHeight: 44, fontSize: 13 }}
                >
                  <Brain size={13} /> {t('work.ai.getPlan')}
                </Knopf>
              ) : undefined
            }
          />

          {/* Heute: starten oder fortsetzen, zuletzt Gemachtes wiederholen */}
          <Karte variante="gross" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div className="flex items-start justify-between gap-3">
              <div style={{ minWidth: 0 }}>
                <p
                  style={{
                    margin: 0,
                    fontSize: 10.5,
                    fontWeight: 650,
                    letterSpacing: '.07em',
                    textTransform: 'uppercase',
                    color: 'var(--muted)',
                  }}
                >
                  {format(new Date(), 'EEEE, d. MMMM', { locale: dfLoc })}
                </p>
                <h2 style={{ margin: '4px 0 0', fontSize: 'var(--fs-h2)', fontWeight: 620, letterSpacing: '-0.03em' }}>
                  {todayPlan.title || t('work.day.rest')}
                </h2>
              </div>
              {todayPlan.isRest ? (
                <Badge>{t('work.day.rest')}</Badge>
              ) : (
                <Badge ton="akzent">{t('work.day.today')}</Badge>
              )}
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {!(todayHasResumeDraft && barOwnsResume) ? (
                <Knopf
                  variante="voll"
                  gross
                  weit
                  disabled={(!todayPlan.canStart && !todayShowResumeCta) || !!activeSession}
                  onClick={startTodayWorkout}
                >
                  {todayShowResumeCta ? <RotateCcw size={16} /> : <PlayCircle size={16} />}
                  {todayShowResumeCta
                    ? t('work.today.resume')
                    : todayPlan.canStart
                      ? t('work.today.start')
                      : t('work.today.rest')}
                </Knopf>
              ) : null}

              {lastCompletedWorkout && !activeSession ? (
                <Knopf variante="rand" onClick={startRepeatLastWorkout}>
                  <RotateCcw size={15} />
                  {t('work.repeat.title')}
                </Knopf>
              ) : null}
            </div>
          </Karte>

          {thisWeekScheduleReady && hasActivePlan && (
            <CoachWeekTypeLegend
              strengthLabel={t('work.type.strength')}
              cardioLabel={t('work.type.cardio')}
              className="px-1 pb-1"
            />
          )}

          {/* Wochen-Navigation: zurück · Titel · vor (Wischen auf dem Streifen) */}
          {(() => {
            const baseMonday = mondayOfWeek(new Date());
            const shownMonday = shiftWeek(baseMonday, weekOffset);
            const canBack = weekOffset > -8;
            const canForward = weekOffset < 8;
            return (
              <Karte
                className="flex items-center justify-between gap-2 select-none"
                style={{ padding: '6px 8px' }}
                onTouchStart={(e) => {
                  const t = e.touches[0];
                  setSwipeStart({ x: t.clientX, y: t.clientY });
                }}
                onTouchEnd={(e) => {
                  if (!swipeStart) return;
                  const t = e.changedTouches[0];
                  const dx = t.clientX - swipeStart.x;
                  const dy = t.clientY - swipeStart.y;
                  setSwipeStart(null);
                  // Nur waagrechte Wische (sonst würde vertikales Scrollen blättern)
                  if (Math.abs(dx) < 55 || Math.abs(dx) < Math.abs(dy) * 1.4) return;
                  setWeekOffset((prev) => clampWeekOffset(prev + (dx < 0 ? 1 : -1)));
                }}
                role="group"
                aria-label={t('work.week.navLabel')}
              >
                <Knopf
                  variante="still"
                  onClick={() => setWeekOffset((prev) => clampWeekOffset(prev - 1))}
                  disabled={!canBack}
                  aria-label={t('work.week.prev')}
                  style={{ width: 44, height: 44, padding: 0, flexShrink: 0 }}
                >
                  <ChevronRight size={17} style={{ transform: 'rotate(180deg)' }} />
                </Knopf>
                <div style={{ minWidth: 0, textAlign: 'center' }}>
                  <p
                    className="truncate"
                    style={{
                      margin: 0,
                      fontSize: 10.5,
                      fontWeight: 650,
                      letterSpacing: '.07em',
                      textTransform: 'uppercase',
                      color: 'var(--muted)',
                    }}
                  >
                    {weekRelationLabel(shownMonday, new Date(), locale === 'de' ? 'de' : 'en')}
                  </p>
                  <p className="truncate" style={{ margin: 0, fontSize: 13, fontWeight: 620 }}>
                    {weekRangeLabel(shownMonday, locale === 'de' ? 'de' : 'en')}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  {weekOffset !== 0 ? (
                    <Knopf
                      variante="still"
                      onClick={() => setWeekOffset(0)}
                      style={{ minHeight: 44, fontSize: 13, color: 'var(--accent)' }}
                    >
                      {t('work.week.today')}
                    </Knopf>
                  ) : null}
                  <Knopf
                    variante="still"
                    onClick={() => setWeekOffset((prev) => clampWeekOffset(prev + 1))}
                    disabled={!canForward}
                    aria-label={t('work.week.next')}
                    style={{ width: 44, height: 44, padding: 0, flexShrink: 0 }}
                  >
                    <ChevronRight size={17} />
                  </Knopf>
                </div>
              </Karte>
            );
          })()}

          {/* Week days — immer Montag → Sonntag (auch mobil) */}
          {!thisWeekScheduleReady ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {WEEKDAYS.map(name => (
                <Karte key={name} style={{ padding: 14 }}>
                  <Skelett hoehe={62} radius={14} />
                </Karte>
              ))}
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {thisWeekDays.map(renderThisWeekDayRow)}
            </div>
          )}
        </div>
      )}

      {view === 'history' && (
        <div className="p-raster md:grid-cols-2 xl:grid-cols-3">
          {workouts.length === 0 ? (
            <div className="md:col-span-2 xl:col-span-3">
              <Karte>
                <Leer
                  symbol={<Dumbbell size={22} />}
                  titel={t('work.history.empty')}
                  aktion={
                    <Knopf variante="rand" onClick={() => setView('templates')}>
                      {t('work.tab.templates')}
                    </Knopf>
                  }
                />
              </Karte>
            </div>
          ) : (
            workouts.map((workout) => (
              <Karte
                key={workout.id}
                className="flex flex-col gap-3"
                style={{ padding: 16 }}
              >
                <div className="flex items-start justify-between gap-2" style={{ minWidth: 0 }}>
                  <div style={{ minWidth: 0 }}>
                    <p
                      style={{
                        margin: 0,
                        fontSize: 10.5,
                        fontWeight: 650,
                        letterSpacing: '.07em',
                        textTransform: 'uppercase',
                        color: 'var(--muted)',
                      }}
                    >
                      {workoutTypeUi(t, workout.type)} · {format(new Date(workout.date), 'd. MMM yyyy', { locale: dfLoc })}
                    </p>
                    <h3
                      style={{
                        margin: '4px 0 0',
                        fontSize: 'var(--fs-h3)',
                        fontWeight: 620,
                        letterSpacing: '-0.02em',
                      }}
                    >
                      {workout.name}
                    </h3>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 2, flexShrink: 0 }}>
                    <span style={{ color: 'var(--muted)', padding: '0 6px' }}>
                      {workout.type === 'Cardio' ? <Zap size={17} /> : <Dumbbell size={17} />}
                    </span>
                    <Knopf
                      variante="still"
                      onClick={() => deleteWorkout(workout.id)}
                      aria-label={t('work.history.deleteAria')}
                      style={{ width: 44, height: 44, padding: 0, color: 'var(--danger)' }}
                    >
                      <Trash2 size={16} />
                    </Knopf>
                  </div>
                </div>

                {/* Uebungen einzeln antippbar: Erklaerung, Video, eigener Verlauf */}
                {Array.isArray(workout.exercises) && workout.exercises.length > 0 ? (
                  <div>
                    {(workout.exercises as unknown as Array<Record<string, unknown>>).slice(0, 12).map((ue, i) => {
                      const saetze = Array.isArray(ue.sets) ? (ue.sets as Array<Record<string, unknown>>) : [];
                      const zusammenfassung = saetze
                        .map((x) => `${x.weight ?? 0}×${x.reps ?? 0}`)
                        .filter((x) => !x.startsWith('0×'))
                        .join(' · ');
                      return (
                        <Zeile
                          key={`${String(ue.name)}-${i}`}
                          titel={String(ue.name ?? 'Übung')}
                          wert={zusammenfassung || undefined}
                          onClick={() =>
                            openExerciseDetail({
                              exerciseKey: String(ue.exerciseKey ?? '') || undefined,
                              name: String(ue.name ?? ''),
                            })
                          }
                        />
                      );
                    })}
                  </div>
                ) : null}

                <div
                  className="flex flex-wrap items-center gap-4"
                  style={{ borderTop: '1px solid var(--line)', paddingTop: 10 }}
                >
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 13, fontWeight: 600 }}>
                    <Clock size={14} style={{ color: 'var(--muted)' }} />
                    {workout.duration}m
                  </span>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 13, fontWeight: 600 }}>
                    <Flame size={14} style={{ color: 'var(--muted)' }} />
                    {workout.caloriesBurned} {t('dash.unit.kcal')}
                  </span>
                </div>
              </Karte>
            ))
          )}
        </div>
      )}

      {view === 'templates' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 22 }}>
          {/* Trainingspläne */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <Abschnitt
              titel={t('work.tpl.plansTitle')}
              aktion={
                <Knopf variante="voll" onClick={() => startBlankTemplate('plan')}>
                  <Plus size={15} /> {t('work.tpl.newPlan')}
                </Knopf>
              }
            />
            <p style={{ margin: 0, fontSize: 12, color: 'var(--muted)' }}>{t('work.tpl.plansSub')}</p>

            {templates.filter(tpl => tpl.templateMode === 'plan').length === 0 ? (
              <Karte>
                <Leer
                  symbol={<Calendar size={22} />}
                  titel={t('work.tpl.noPlans')}
                  text={t('work.tpl.noPlansHint')}
                  aktion={
                    <Knopf variante="voll" onClick={() => startBlankTemplate('plan')}>
                      <Plus size={15} /> {t('work.tpl.newPlan')}
                    </Knopf>
                  }
                />
              </Karte>
            ) : (
              <div className="p-raster md:grid-cols-2">
                {templates.filter(tpl => tpl.templateMode === 'plan').map(template => {
                  const trainingDays = template.weekPlan?.filter(d => !d.isRest).length ?? 0;
                  const isActivePlan = profile?.workoutPlan?.name === template.name;
                  return (
                    <Karte
                      key={template.id}
                      className="flex flex-col gap-3"
                      style={{ padding: 16, borderColor: isActivePlan ? 'var(--accent)' : 'var(--kante)' }}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-start gap-3" style={{ minWidth: 0 }}>
                          {templateIcon(template.type)}
                          <div style={{ minWidth: 0 }}>
                            <h3 style={{ margin: 0, fontSize: 'var(--fs-h3)', fontWeight: 620, letterSpacing: '-0.02em' }}>
                              {template.name}
                            </h3>
                            <p style={{ margin: '4px 0 0', fontSize: 12, color: 'var(--muted)' }}>
                              {t('work.tpl.perWeek', { n: trainingDays, type: workoutTypeUi(t, template.type) })}
                            </p>
                          </div>
                        </div>
                        {isActivePlan ? <Badge ton="gut">{t('work.tpl.activePill')}</Badge> : null}
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <Knopf
                          variante={isActivePlan ? 'rand' : 'voll'}
                          onClick={async () => {
                            if (!template.weekPlan) return;
                            const schedule = template.weekPlan
                              .filter(d => !d.isRest)
                              .map((d, i) => ({
                                day: ['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday'].indexOf(d.day) + 1,
                                title: d.name || d.day,
                                activity: d.type || template.type,
                                exercises: d.exercises,
                                isRestDay: false,
                              }));
                            await updateProfile({ workoutPlan: { name: template.name, schedule } } as any);
                          }}
                          style={isActivePlan ? { flex: 1, minWidth: 140, color: 'var(--success)' } : { flex: 1, minWidth: 140 }}
                        >
                          <PlayCircle size={15} /> {isActivePlan ? t('work.tpl.activePill') : t('work.tpl.activate')}
                        </Knopf>
                        <Knopf
                          variante="rand"
                          onClick={() => exportTemplate(template)}
                          title={t('tpl.exportCsvTitle')}
                          aria-label={t('tpl.exportCsvTitle')}
                          style={{ width: 44, height: 44, padding: 0 }}
                        >
                          <Download size={16} />
                        </Knopf>
                        <Knopf
                          variante="rand"
                          onClick={() => setEditingTemplate(template)}
                          aria-label={t('nut.day.editAria', { name: template.name })}
                          style={{ width: 44, height: 44, padding: 0 }}
                        >
                          <Settings size={16} />
                        </Knopf>
                        <Knopf
                          variante="rand"
                          onClick={() => deleteTemplate(template.id)}
                          aria-label={t('work.history.deleteAria')}
                          style={{ width: 44, height: 44, padding: 0, color: 'var(--danger)' }}
                        >
                          <Trash2 size={16} />
                        </Knopf>
                      </div>
                    </Karte>
                  );
                })}
              </div>
            )}
          </div>

          {/* Workout-Vorlagen */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <Abschnitt
              titel={t('work.tpl.workoutsTitle')}
              aktion={
                <div className="flex flex-wrap gap-2">
                  <Knopf
                    variante="rand"
                    title={!aiCaps.loading && !aiCaps.enabled ? t('work.ai.notConfigured') : undefined}
                    onClick={() => aiCaps.enabled && setShowAIGenerator(true)}
                    disabled={aiCaps.loading || !aiCaps.enabled}
                  >
                    <Wand2 size={15} /> {t('work.tpl.aiGen')}
                  </Knopf>
                  <Knopf variante="voll" onClick={() => startBlankTemplate('workout')}>
                    <Plus size={15} /> {t('work.tpl.manual')}
                  </Knopf>
                </div>
              }
            />
            <p style={{ margin: 0, fontSize: 12, color: 'var(--muted)' }}>{t('work.tpl.workoutsSub')}</p>

            {singleWorkoutTemplates.length === 0 ? (
              <Karte>
                <Leer
                  symbol={<Dumbbell size={22} />}
                  titel={t('work.tpl.noWorkouts')}
                  aktion={
                    <Knopf variante="voll" onClick={() => startBlankTemplate('workout')}>
                      <Plus size={15} /> {t('work.tpl.manual')}
                    </Knopf>
                  }
                />
              </Karte>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <p style={{ margin: 0, fontSize: 12, fontWeight: 600, color: 'var(--muted)' }}>
                    {t('work.tpl.sectionStrength')}
                  </p>
                  {strengthWorkoutTemplates.length === 0 ? (
                    <p style={{ margin: 0, fontSize: 13, color: 'var(--muted)' }}>{t('work.tpl.noStrength')}</p>
                  ) : (
                    <div className="p-raster md:grid-cols-2 xl:grid-cols-3">
                      {strengthWorkoutTemplates.map(renderWorkoutTemplateKarte)}
                    </div>
                  )}
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <p style={{ margin: 0, fontSize: 12, fontWeight: 600, color: 'var(--muted)' }}>
                    {t('work.tpl.sectionCardio')}
                  </p>
                  {cardioWorkoutTemplates.length === 0 ? (
                    <p style={{ margin: 0, fontSize: 13, color: 'var(--muted)' }}>{t('work.tpl.noCardio')}</p>
                  ) : (
                    <div className="p-raster md:grid-cols-2 xl:grid-cols-3">
                      {cardioWorkoutTemplates.map(renderWorkoutTemplateKarte)}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>

          <AnimatePresence>
            {editingTemplate && (
              <WorkoutTemplateEditor
                template={editingTemplate}
                onSave={async (data) => {
                  if (data.id) {
                    const { id, userId, ...updateData } = data as any;
                    await updateTemplate(id, updateData);
                  } else {
                    await addTemplate(data as Omit<WorkoutTemplate, 'id'>);
                  }
                  setEditingTemplate(null);
                }}
                onClose={() => setEditingTemplate(null)}
              />
            )}
          </AnimatePresence>
        </div>
      )}

      {view === 'coach' && (
        <CoachPage
          planType="workout"
          deepLink={deepLinkToCoach}
          autoStartOnboarding={coachAutoStart}
        />
      )}

      {/* ── AI Template Generator Modal ── */}
      <AnimatePresence>
        {showAIGenerator && (
          <AITemplateGeneratorModal
            onClose={() => setShowAIGenerator(false)}
            onSave={addTemplate}
            userId={profile?.uid || ''}
          />
        )}
      </AnimatePresence>

      {/* ── Day Assignment Modal ── */}
      <AnimatePresence>
        {assigningDay && (
          <DayAssignModal
            dayDate={assigningDay.date}
            templates={templates}
            onAssign={(assignment) => handleDayAssign(assigningDay.name, assignment)}
            onClose={() => setAssigningDay(null)}
          />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {spontaneousLogForDate && (
          <SpontaneousWorkoutModal
            logDate={spontaneousLogForDate}
            onClose={() => setSpontaneousLogForDate(null)}
            onSave={handleSpontaneousSave}
          />
        )}
      </AnimatePresence>

      <MobileOverlayRoot open={draftConflict != null}>
        <div className={mobileSheetOverlayClass()}>
          <button
            type="button"
            aria-label={t('common.dismiss')}
            className="p-sheet-schleier"
            onClick={() => setDraftConflict(null)}
          />
          <div
            role="dialog"
            aria-modal="true"
            className="relative z-10 w-full max-w-md rounded-t-[var(--radius-xl)] lg:rounded-[var(--radius-xl)]"
            style={{
              background: 'var(--surface)',
              border: '1px solid var(--line)',
              boxShadow: 'var(--ds-shadow-lg)',
              padding: 20,
              display: 'flex',
              flexDirection: 'column',
              gap: 14,
            }}
          >
            <h3 style={{ margin: 0, fontSize: 'var(--fs-h3)', fontWeight: 620, letterSpacing: '-0.02em' }}>
              {t('work.draftConflict.title')}
            </h3>
            <p style={{ margin: 0, fontSize: 13.5, lineHeight: 1.55, color: 'var(--muted)' }}>
              {t('work.draftConflict.body', { name: draftConflict?.draftName ?? '' })}
            </p>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <Knopf
                variante="voll"
                gross
                weit
                onClick={() => {
                  setDraftConflict(null);
                  const draft = loadSessionDraft();
                  if (hasResumableSessionDraft(draft) && draft) {
                    resumeWorkoutSessionFromDraft(draft);
                  }
                }}
              >
                {t('work.draftConflict.resume')}
              </Knopf>
              <Knopf
                variante="rand"
                weit
                onClick={() => {
                  const next = draftConflict?.proceed;
                  clearSessionDraft();
                  unregisterActiveSession();
                  setDraftConflict(null);
                  next?.();
                }}
                style={{ color: 'var(--danger)', borderColor: 'var(--danger)' }}
              >
                {t('work.draftConflict.discardStart')}
              </Knopf>
              <Knopf variante="still" weit onClick={() => setDraftConflict(null)}>
                {t('profile.cancel')}
              </Knopf>
            </div>
          </div>
        </div>
      </MobileOverlayRoot>

    </div>
  );
}

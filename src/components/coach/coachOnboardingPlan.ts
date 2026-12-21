import { CustomWeekPlan, countCustomWeekSessions, emptyCustomWeekPlan } from '@/src/lib/coachCustomWeekPlan';
import { customSlotDurationRequired, scheduleVolumeConfigValid } from '@/src/lib/coachSessionVolume';
import { FormState, ProceedBlock, WorkoutOnboardingData } from './coachOnboardingTypes';

/** coachOnboardingPlan: aus CoachOnboarding.tsx herausgetrennt (Phase 0). */

export function deriveDiscipline(d: Partial<WorkoutOnboardingData>): string {
  const { trainingStyle, workoutVibe, sports, planMode, eventName } = d;
  const evLow = (eventName || '').toLowerCase();
  if (evLow.includes('hyrox')) return 'hyrox';
  if (evLow.includes('triathlon') || evLow.includes('ironman')) return 'triathlon';
  if (evLow.includes('marathon') && (evLow.includes('rad') || evLow.includes('cycl') || evLow.includes('bike'))) return 'cycling_marathon';
  if (evLow.includes('marathon') || evLow.includes('half')) return evLow.includes('half') ? 'half_marathon' : 'marathon_running';
  if (trainingStyle === 'strength') {
    if (workoutVibe === 'functional') return 'crossfit';
    return 'strength';
  }
  if (trainingStyle === 'endurance') {
    const sp = sports || [];
    if (sp.includes('swimming') && sp.includes('cycling') && sp.includes('running')) return 'triathlon';
    if (sp.includes('cycling')) return 'cycling_marathon';
    if (sp.includes('swimming')) return 'swimming';
    return 'marathon_running';
  }
  if (trainingStyle === 'hybrid') {
    if (workoutVibe === 'functional') return 'crossfit';
    return 'hybrid_athlete';
  }
  return 'functional_fitness';
}

export const COACH_EN_WEEKDAYS = [
  'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday',
] as const;

export function buildCoachOnboardingCustomPreset(d: FormState): CustomWeekPlan {
  const plan = emptyCustomWeekPlan();
  const style = d.trainingStyle || 'hybrid';
  const strDur = d.coachDecidesStrengthDuration ? undefined : d.strengthSessionDurationMin ?? 60;
  const carDur = d.coachDecidesCardioDuration ? undefined : d.cardioSessionDurationMin ?? 45;

  if (style === 'strength') {
    for (const day of ['Monday', 'Wednesday', 'Friday'] as const) {
      plan[day] = [{ type: 'strength', sessionSlot: 'Morning', durationMin: strDur }];
    }
    return plan;
  }
  if (style === 'endurance') {
    for (const day of ['Monday', 'Wednesday', 'Friday', 'Saturday'] as const) {
      plan[day] = [{ type: 'cardio', sessionSlot: 'Morning', durationMin: carDur }];
    }
    return plan;
  }
  for (const day of ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'] as const) {
    plan[day] = [
      { type: 'strength', sessionSlot: 'Morning', durationMin: strDur },
      { type: 'cardio', sessionSlot: 'Evening', durationMin: carDur },
    ];
  }
  return plan;
}

export function getProceedBlock(
  planType: 'workout' | 'nutrition',
  stepId: string,
  d: FormState,
): ProceedBlock | null {
  if (planType === 'workout') {
    if (stepId === 'w_goal' && !d.primaryGoal) return { key: 'coach.onb.block.goal' };
    if (stepId === 'w_training_style' && !d.trainingStyle) return { key: 'coach.onb.block.trainingStyle' };
    if (stepId === 'w_strength_setup') {
      if (!d.workoutVibe) return { key: 'coach.onb.block.vibe' };
      if ((d.equipment?.length ?? 0) < 1) return { key: 'coach.onb.block.equipment' };
    }
    if (stepId === 'w_endurance_sports' && (d.sports?.length ?? 0) < 1) {
      return { key: 'coach.onb.block.sports' };
    }
    if (stepId === 'w_start_date' && !d.startDate) return { key: 'coach.onb.block.startDate' };
    if (stepId === 'w_plan_type') {
      if (d.planMode === 'ongoing') return null;
      if (!d.eventName || !d.eventDate) return { key: 'coach.onb.block.event' };
    }
    if (stepId === 'w_schedule') {
      const style = d.trainingStyle || 'strength';
      if (!d.trainingStyle) return { key: 'coach.onb.block.trainingStyle' };
      if (!d.fitnessLevel) return { key: 'coach.onb.block.fitnessLevel' };
      if (d.scheduleMode === 'custom') {
        if (countCustomWeekSessions(d.customWeekPlan || {}) < 1) {
          return { key: 'coach.onb.block.customPlanEmpty' };
        }
        const plan = d.customWeekPlan || {};
        for (const day of COACH_EN_WEEKDAYS) {
          for (const slot of plan[day] || []) {
            if (slot.type === 'strength' && style === 'endurance') continue;
            if (slot.type === 'cardio' && style === 'strength') continue;
            if (slot.type !== 'strength' && slot.type !== 'cardio') continue;
            if (customSlotDurationRequired(slot.type, d as Record<string, unknown>) && !slot.durationMin) {
              return { key: 'coach.onb.block.customSlotDuration' };
            }
          }
        }
        if (!scheduleVolumeConfigValid(d as Record<string, unknown>, style)) {
          return { key: 'coach.onb.block.volume' };
        }
        return null;
      }
      const avail = (d.availableTrainingDays || []).length;
      if (avail < 2) return { key: 'coach.onb.block.weekdays' };
      if (!scheduleVolumeConfigValid(d as Record<string, unknown>, style)) {
        return { key: 'coach.onb.block.volume' };
      }
      if (!(d.coachDecidesStrengthSessions || d.coachAdaptiveVolume) && style !== 'endurance') {
        const doubles = d.allowDoubleSessions !== false;
        const td = (d.strengthSessionsPerWeek ?? 0) + (d.cardioSessionsPerWeek ?? 0);
        if (td > avail && !doubles) {
          return { key: 'coach.onb.block.tooManySessions', vars: { sessions: td, days: avail } };
        }
      }
      return null;
    }
    return null;
  }
  if (stepId === 'n_goal' && !d.nutritionGoal) return { key: 'coach.onb.block.nutritionGoal' };
  if (stepId === 'n_body' && !(d.weight && d.height && d.activityLevel)) {
    return { key: 'coach.onb.block.body' };
  }
  if (stepId === 'n_schedule') {
    const days = d.mealScheduleDays || [];
    if (days.length < 1) return { key: 'coach.onb.block.mealDays' };
    if (!d.cookingTime || !d.budget) return { key: 'coach.onb.block.mealPrefs' };
    const slots = days.reduce((n, day) => n + ((d.mealSlotsByDay?.[day] || []).length), 0);
    if (slots < 1) return { key: 'coach.onb.block.mealSlots' };
  }
  if (stepId === 'n_start_date' && !d.startDate) return { key: 'coach.onb.block.startDate' };
  return null;
}

export function applyDefaultDurationToCustomPlan(
  plan: CustomWeekPlan | undefined,
  kind: 'strength' | 'cardio',
  min: number,
): CustomWeekPlan {
  const next = { ...(plan || emptyCustomWeekPlan()) };
  for (const day of COACH_EN_WEEKDAYS) {
    next[day] = (next[day] || []).map(s => {
      if (s.type !== kind) return s;
      return { ...s, durationMin: min };
    });
  }
  return next;
}

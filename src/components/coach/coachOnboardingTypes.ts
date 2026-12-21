import type { CustomWeekPlan } from '@/src/lib/coachCustomWeekPlan';
import type { MealSlotsByDay, NutritionDayMealPlan } from '@/src/lib/coachNutritionSchedule';

/** coachOnboardingTypes: aus CoachOnboarding.tsx herausgetrennt (Phase 0). */

export interface WorkoutOnboardingData {
  type: 'workout';
  primaryGoal: string;
  trainingStyle: 'strength' | 'endurance' | 'hybrid';
  equipment: string[];
  workoutVibe: string;
  sports: string[];
  planMode: 'ongoing' | 'event';
  eventName?: string;
  eventDate?: string;
  eventDistance?: string;
  trainingDays: number;
  sessionDuration: number;
  strengthSessionsPerWeek?: number;
  cardioSessionsPerWeek?: number;
  strengthSessionDurationMin?: number;
  cardioSessionDurationMin?: number;
  coachDecidesStrengthSessions?: boolean;
  coachDecidesCardioSessions?: boolean;
  coachDecidesStrengthDuration?: boolean;
  coachDecidesCardioDuration?: boolean;
  /** Coach wählt Trainingstage/Woche flexibel */
  coachDecidesTrainingDays?: boolean;
  /** Coach wählt Session-Dauer flexibel */
  coachDecidesSessionDuration?: boolean;
  /** @deprecated Legacy — gilt als beide Flags true */
  coachAdaptiveVolume?: boolean;
  fitnessLevel: string;
  /** Englische Wochentagsnamen (Monday…Sunday) — verfügbar für geplante Einheiten */
  availableTrainingDays?: string[];
  /** Mehr als eine Einheit am selben Wochentag erlauben */
  allowDoubleSessions?: boolean;
  /** auto = KI verteilt Einheiten; custom = Athlet legt Wochentage + Kraft/Cardio fest */
  scheduleMode?: 'auto' | 'custom';
  customWeekPlan?: CustomWeekPlan;
  // benchmarks
  benchmarks?: Record<string, string>;
  injuries?: string;
  extraWishes?: string;
  startDate?: string;
}

export interface NutritionOnboardingData {
  type: 'nutrition';
  nutritionGoal: string;
  age: number;
  gender: string;
  weight: number;
  height: number;
  activityLevel: string;
  restrictions: string[];
  allergies?: string;
  /** @deprecated Legacy — nur wenn mealSchedule fehlt */
  mealsPerDay?: number;
  /** Wochentage + Mahlzeiten-Slots inkl. Personenanzahl pro Slot */
  mealSchedule: NutritionDayMealPlan[];
  defaultMealServings?: number;
  cookingTime: string;
  foodPreferences?: string;
  budget: string;
  startDate?: string;
}

export type OnboardingData = WorkoutOnboardingData | NutritionOnboardingData;

export type ProceedBlock = { key: string; vars?: Record<string, string | number> };

export type FormState = {
  type?: string;
  primaryGoal?: string;
  trainingStyle?: string;
  equipment?: string[];
  workoutVibe?: string;
  sports?: string[];
  planMode?: string;
  eventName?: string;
  eventDate?: string;
  eventDistance?: string;
  trainingDays?: number;
  sessionDuration?: number;
  strengthSessionsPerWeek?: number;
  cardioSessionsPerWeek?: number;
  strengthSessionDurationMin?: number;
  cardioSessionDurationMin?: number;
  coachDecidesStrengthSessions?: boolean;
  coachDecidesCardioSessions?: boolean;
  coachDecidesStrengthDuration?: boolean;
  coachDecidesCardioDuration?: boolean;
  coachDecidesTrainingDays?: boolean;
  coachDecidesSessionDuration?: boolean;
  coachAdaptiveVolume?: boolean;
  fitnessLevel?: string;
  availableTrainingDays?: string[];
  allowDoubleSessions?: boolean;
  scheduleMode?: 'auto' | 'custom';
  customWeekPlan?: CustomWeekPlan;
  benchmarks?: Record<string, string>;
  injuries?: string;
  extraWishes?: string;
  nutritionGoal?: string;
  weight?: number;
  height?: number;
  activityLevel?: string;
  restrictions?: string[];
  allergies?: string;
  mealsPerDay?: number;
  mealScheduleDays?: string[];
  mealSlotsByDay?: MealSlotsByDay;
  defaultMealServings?: number;
  cookingTime?: string;
  foodPreferences?: string;
  budget?: string;
  startDate?: string;
};

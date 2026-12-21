import "../../../envBootstrap.ts";
import { readFileSync } from "node:fs";
import express, { Request, Response, NextFunction } from "express";
import {
  resolveAiCapabilities,
  completeCoachJson,
  completeMealAnalysis,
  completeWorkoutTemplateJson,
  setActiveProviderOverride,
  getActiveProviderOverride,
  syncActiveProviderFromEnv,
  testMistralApiKey,
  testGeminiApiKey,
  testDeepSeekApiKey,
  testOllamaConnection,
  pullOllamaModel,
  getOllamaBaseUrl,
  getLocalLlmModel,
  coachAreaForPlanType,
  completeCoachChat,
} from "../../../aiProviders";
import { reloadEnvFromFile, upsertEnvVar } from "../envFileManager";
import {
  buildCoachChatSystemPrompt,
  parseCoachChatReply,
  applyCoachChatActions,
  sinnvollerPlanName,
} from "../coachChat";
import {
  buildIntervalsContext,
  fetchAthlete,
  neuerStand,
  normalisiereIntervall,
  syncFaellig,
  syncIntervals,
  SYNC_INTERVAL_OPTIONS,
  type IntervalsSettings,
} from "../intervals";
import { anmelden, bestaetigeMfa, entschluesseln, verschluesseln, tagVoll, historieVoll, koerperWerte, aktivitaeten as garminAktivitaetenLogin, schreibeGewicht, schreibeWasser, tokensGueltig, garminZeitreiheLogin, garminAktivitaetDetail, garminAktivitaetRoute, type LoginTag } from "../garminLogin";
import {
  HEALTH_FELDER,
  HEALTH_FELD_LABEL,
  parseHealthNutzlast,
  tagVon as healthTagVon,
  zeit as healthZeit,
  type HealthFeld,
  type HealthQuelle,
  type TagesWerte,
} from "../healthQuellen";
import { syncGarmin, syncGarminHeute, garminToken, syncGarminAktivitaeten, ladeEinheitZeitreihen, felderStand, type GarminCache, type GarminAktivitaet } from "../garmin";
import {
  deleteEvent as intervalsDeleteEvent,
  syncWorkout as intervalsSyncWorkout,
  type SyncCall,
} from "../intervalsWorkoutSync";
import {
  AI_MODEL_AREAS,
  AI_MODEL_AREA_LABELS,
  AI_MODEL_RECOMMENDATIONS,
  getAllAiModels,
  getModelSelectOptions,
  type AiModelArea,
  type AiProviderName,
} from "../aiModelConfig";
import { addDaysYmd, calendarWeekMonday, coachWeekInclusiveEnd, parseLocalYmd, toLocalYmd } from "../coachWeekWindow";
import { finalizeCoachWorkoutWeek } from "../coachSchedulePostprocess";
import type { CoachWorkoutWeek } from "../coachScheduleZod";
import {
  applyDbGermanNamesToCoachWorkoutWeek,
  applyGermanNamesToCoachWorkoutWeek,
  pickCoachExerciseNameAfterResolve,
} from "../coachExerciseLocalization";
import { looksGermanExerciseName } from "../coachExerciseDisplay";
import { createPgExerciseNameLocalizationStore } from "../exerciseNameLocalizationDb";
import { workoutConstraintsFromOnboarding } from "../coachConstraints";
import {
  resolveTrainingSlotPlanFromOnboarding,
  formatExtendedSlotPlanForPrompt,
} from "../coachCustomWeekPlan";
import { formatSessionVolumeForPrompt, parseCoachSessionVolume } from "../coachSessionVolume";
import {
  assessRecoverableSessionDraft,
  buildWorkoutFromRecoverableDraft,
} from "../sessionDraftRecovery";
import { formatBenchmarksForCoachPrompt } from "../coachBenchmarkProfile";
import { formatCoachEquipmentForPrompt } from "../coachEquipment";
import { formatExerciseDbForCoachPrompt, formatExerciseDbForCoachPromptAsync } from "../coachExercisePrompt";
import { isExerciseDbConfigured, isExerciseDbCatalogKey, testExerciseDbApiKey } from "../exerciseDb";
import { getExerciseDbEnvDiagnostics } from "./exerciseDbEnv";
import {
  fetchExerciseDbById,
  fetchExerciseDbFilterLists,
  findSimilarExercises,
  fetchExerciseDbByBodyPart,
  searchExerciseDbByName,
  searchExerciseDbCatalog,
} from "../exerciseDbFetch";
import { buildUserContextForCoach } from "../buildUserContextForCoach";
import {
  DEFAULT_COACH_PLAN_STATE,
  loadCoachPlanState,
  saveCoachPlanState,
} from "../coach/coachPlanState";
import { buildAdaptationBlockFromReport } from "../coach/coachPromptBlocks";
import { generateCoachWeeklyReport } from "../coach/coachWeeklyReportService";
import { buildUserWeekFacts } from "../weeklyReport/buildUserWeekFacts";
import { generateUserWeeklyReport } from "../weeklyReport/generateUserWeeklyReport";
import {
  canGenerateLastWeekReport,
  getCompletedWeekRangeAtOffset,
  getLastCompletedWeekRange,
} from "../weeklyReport/weekWindow";
import { userWeeklyReportSchema } from "../weeklyReport/userWeeklyReportSchema";
import { loadWeekFactsSnapshot } from "../coach/coachWeekFactsService";
import { buildCoachDashboardSummary } from "../coach/coachDashboardSummary";
import { queryCoachOpsMetrics } from "../coach/coachOpsMetrics";
import {
  generateCoachWorkoutWeekWithPipeline,
  generateCoachNutritionWeekWithPipeline,
  CoachGenerationError,
  formatCoachGenerationErrorMessage,
} from "../coachGeneratePipeline";
import { weeklyReportSchema } from "../coachScheduleZod";
import { workoutTemplateAiSchema } from "../coach/workoutTemplateZod";
import { parseJsonLoose } from "../parseCoachJson";
import { logCoachAiRun, logMealAiRun } from "../aiRunLogger";
import { mealRecipeAiSchema } from "../mealRecipeZod";
import {
  formatMealScheduleForCoachPrompt,
  resolveNutritionMealSchedule,
} from "../coachNutritionSchedule";
import { computeMealTemplateNutritionForRecipe } from "../mealTemplateComputedNutrition";
import {
  ensureNutritionSchema,
  registerNutritionRoutes,
  resolveBarcodeForApi,
} from "../nutrition/nutritionRoutes";
import { getNutritionV3StatsSnapshot } from "../nutrition/pipeline/pipelineMetrics";
import {
  getNutritionV3DbStats,
  listNutritionV3Incidents,
} from "../nutrition/pipeline/nutritionMetricsStore";
import { createHash, randomBytes } from "crypto";
import { sendPasswordResetEmail } from "./sendPasswordResetEmail.ts";
import {
  buildSuggestCustomFoodDraftPrompt,
  buildDailyNutritionReviewPrompt,
  buildMealRecipeDraftPrompt,
  buildMealRecipeRefinePrompt,
} from "../aiPrompts/buildMealPrompts";
import {
  buildCoachWorkoutWeekPrompt,
  buildCoachNutritionWeekPrompt,
  buildCoachWeeklyReportPrompt,
  buildWorkoutTemplateGeneratePrompt,
} from "../aiPrompts/buildWorkoutPrompts";
import { parseCustomFoodDraftFromAi } from "../mealAiShared";
import { hasUsableNutrients, per100gIssues, validateLogEntry } from "../nutrition/quality";
import type { Food } from "../foodDatabase";
import { tierFoodsFromOffPool } from "../catalogSearch";
import {
  fetchOpenFoodFactsByBarcode,
  fetchOffCatalogFoods,
  isOffSearchUnavailable,
  searchOpenFoodFactsProducts,
} from "../openFoodFactsFetch";
import {
  getAppCustomFoodById,
  insertAppCustomFoodFromDraft,
  searchAppCustomFoods,
} from "./appCustomFoods";
import type { CustomFoodDraft } from "../../types";
import path from "path";
import { fileURLToPath } from "url";
import pg from "pg";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import type { Ingredient, ProposedDbFood } from "../../types";
import { buildDisplayName, resolveUserNameFields, splitNameParts, validateNameParts } from "../userName";
import {
  runUserDataMigration,
  flagAllUsersForMigration,
  getDataMigrationStatus,
  runBatchDataMigrationForAllUsers,
} from "./migrateUserData";
import type { BatchMigrationResult } from "./migrateUserData";
import { pushRouter, sendePushAnNutzer, sendeEreignis } from "../../../server/push-route";
import { benachrichtige, benachrichtigungsRouter } from "../../../server/benachrichtigungen";
import { ensureWidgetSchema, widgetRouter } from "../../../server/widget-route";
import {
  ADMIN_PASS,
  ADMIN_USER,
  APP_VERSION,
  GIT_SHA,
  JWT_SECRET,
  buildOffFoodResolverForIngredients,
  coachOutputLanguageForLocale,
  createAdminMigrationJob,
  exerciseNameLocalizationStore,
  getUserUiLocale,
  initDb,
  joinCoachList,
  mapMealTemplate,
  mapNutrition,
  mapPost,
  mapTemplate,
  mapUser,
  mapWorkout,
  maskSecret,
  parseCoachOnboarding,
  pool,
  requireAdmin,
  requireAuth,
  resolveCatalogFoodById,
  type AdminMigrationJob,
  type AuthRequest,
} from "./serverFoundation";

/**
 * Intervals.icu-Helfer: Einstellungen lesen/schreiben, Workout-Sync. Aus server.ts gehoben (Phase 0),
 * damit Routenmodule (Workouts) und verbleibende Serverrouten dieselben Funktionen nutzen.
 */
export const readIntervalsSettings = async (userId: number): Promise<IntervalsSettings> => {
  const r = await pool.query("SELECT profile_extras FROM users WHERE id=$1", [userId]);
  const extras = (r.rows[0]?.profile_extras || {}) as Record<string, unknown>;
  return (extras.intervals as IntervalsSettings) || {};
};

/**
 * Call-Wrapper für den Workout-Sync: nutzt denselben Basis-URL und dieselbe
 * Basic-Auth wie der Coach-Sync, wirft bei Fehlern aber den HTTP-Code im Text.
 */
export const intervalsCallFor = (apiKey: string): SyncCall => {
  return async (method, path, body) => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15000);
    try {
      const res = await fetch(`https://intervals.icu/api/v1${path}`, {
        method,
        headers: {
          Authorization: `Basic ${Buffer.from(`API_KEY:${apiKey}`).toString("base64")}`,
          Accept: "application/json",
          ...(body ? { "Content-Type": "application/json" } : {}),
        },
        body: body ? JSON.stringify(body) : undefined,
        signal: controller.signal,
      });
      if (!res.ok) throw new Error(`Intervals.icu antwortete mit HTTP ${res.status}.`);
      if (res.status === 204) return null;
      const text = await res.text();
      return text ? JSON.parse(text) : null;
    } finally {
      clearTimeout(timer);
    }
  };
};

/** Ein Workout nach Intervals übertragen (anlegen oder aktualisieren) und ID merken. */
export const pushWorkoutToIntervals = async (
  userId: number,
  workoutId: string,
  opts: { force?: boolean } = {},
): Promise<{ skipped: true; reason: string } | { action: "create" | "update"; eventId: string }> => {
  const settings = await readIntervalsSettings(userId);
  const apiKey = settings.apiKey?.trim();
  if (!apiKey) return { skipped: true, reason: "intervals-nicht-verbunden" };
  if (settings.syncWorkouts === false) return { skipped: true, reason: "sync-aus" };

  const row = await pool.query(
    `SELECT id, name, type, duration, calories_burned, date, notes, exercises,
            intervals_event_id, intervals_hash
       FROM workouts WHERE id=$1 AND user_id=$2`,
    [workoutId, userId],
  );
  if (!row.rows.length) return { skipped: true, reason: "workout-weg" };
  const w = row.rows[0];

  const workout = {
    id: w.id,
    name: w.name,
    type: w.type,
    duration: w.duration,
    caloriesBurned: w.calories_burned,
    date: w.date,
    notes: w.notes,
    exercises: w.exercises,
  };
  const result = await intervalsSyncWorkout(
    intervalsCallFor(apiKey),
    workout,
    settings.athleteId || "0",
    opts.force
      ? null
      : { intervalsEventId: w.intervals_event_id, intervalsHash: w.intervals_hash },
  );

  if (result.action === "skip") return { skipped: true, reason: result.reason ?? "unveraendert" };
  await pool.query(
    `UPDATE workouts SET intervals_event_id=$2, intervals_hash=$3, intervals_synced_at=NOW() WHERE id=$1`,
    [workoutId, result.eventId, result.hash],
  );
  return { action: result.action, eventId: result.eventId! };
};

/** Workout bei Intervals entfernen (der App-Eintrag bleibt unberührt). */
export const removeWorkoutFromIntervals = async (userId: number, eventId: string | null | undefined) => {
  if (!eventId) return;
  const settings = await readIntervalsSettings(userId);
  const apiKey = settings.apiKey?.trim();
  if (!apiKey) return;
  await intervalsDeleteEvent(intervalsCallFor(apiKey), settings.athleteId || "0", eventId);
};

export const writeIntervalsSettings = async (userId: number, next: IntervalsSettings) => {
  await pool.query(
    `UPDATE users
        SET profile_extras = COALESCE(profile_extras,'{}'::jsonb)
            || jsonb_build_object('intervals', $2::jsonb),
            updated_at = NOW()
      WHERE id=$1`,
    [userId, JSON.stringify(next)],
  );
};

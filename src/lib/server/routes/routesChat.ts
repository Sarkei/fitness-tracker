import "../../../../envBootstrap.ts";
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
} from "../../../../aiProviders";
import { reloadEnvFromFile, upsertEnvVar } from "../../envFileManager";
import {
  buildCoachChatSystemPrompt,
  parseCoachChatReply,
  applyCoachChatActions,
  sinnvollerPlanName,
} from "../../coachChat";
import {
  buildIntervalsContext,
  fetchAthlete,
  neuerStand,
  normalisiereIntervall,
  syncFaellig,
  syncIntervals,
  SYNC_INTERVAL_OPTIONS,
  type IntervalsSettings,
} from "../../intervals";
import { anmelden, bestaetigeMfa, entschluesseln, verschluesseln, tagVoll, historieVoll, koerperWerte, aktivitaeten as garminAktivitaetenLogin, schreibeGewicht, schreibeWasser, tokensGueltig, garminZeitreiheLogin, garminAktivitaetDetail, garminAktivitaetRoute, type LoginTag } from "../../garminLogin";
import {
  HEALTH_FELDER,
  HEALTH_FELD_LABEL,
  parseHealthNutzlast,
  tagVon as healthTagVon,
  zeit as healthZeit,
  type HealthFeld,
  type HealthQuelle,
  type TagesWerte,
} from "../../healthQuellen";
import { syncGarmin, syncGarminHeute, garminToken, syncGarminAktivitaeten, ladeEinheitZeitreihen, felderStand, type GarminCache, type GarminAktivitaet } from "../../garmin";
import {
  deleteEvent as intervalsDeleteEvent,
  syncWorkout as intervalsSyncWorkout,
  type SyncCall,
} from "../../intervalsWorkoutSync";
import {
  AI_MODEL_AREAS,
  AI_MODEL_AREA_LABELS,
  AI_MODEL_RECOMMENDATIONS,
  getAllAiModels,
  getModelSelectOptions,
  type AiModelArea,
  type AiProviderName,
} from "../../aiModelConfig";
import { addDaysYmd, calendarWeekMonday, coachWeekInclusiveEnd, parseLocalYmd, toLocalYmd } from "../../coachWeekWindow";
import { finalizeCoachWorkoutWeek } from "../../coachSchedulePostprocess";
import type { CoachWorkoutWeek } from "../../coachScheduleZod";
import {
  applyDbGermanNamesToCoachWorkoutWeek,
  applyGermanNamesToCoachWorkoutWeek,
  pickCoachExerciseNameAfterResolve,
} from "../../coachExerciseLocalization";
import { looksGermanExerciseName } from "../../coachExerciseDisplay";
import { createPgExerciseNameLocalizationStore } from "../../exerciseNameLocalizationDb";
import { workoutConstraintsFromOnboarding } from "../../coachConstraints";
import {
  resolveTrainingSlotPlanFromOnboarding,
  formatExtendedSlotPlanForPrompt,
} from "../../coachCustomWeekPlan";
import { formatSessionVolumeForPrompt, parseCoachSessionVolume } from "../../coachSessionVolume";
import {
  assessRecoverableSessionDraft,
  buildWorkoutFromRecoverableDraft,
} from "../../sessionDraftRecovery";
import { formatBenchmarksForCoachPrompt } from "../../coachBenchmarkProfile";
import { formatCoachEquipmentForPrompt } from "../../coachEquipment";
import { formatExerciseDbForCoachPrompt, formatExerciseDbForCoachPromptAsync } from "../../coachExercisePrompt";
import { isExerciseDbConfigured, isExerciseDbCatalogKey, testExerciseDbApiKey } from "../../exerciseDb";
import { getExerciseDbEnvDiagnostics } from "../exerciseDbEnv";
import {
  fetchExerciseDbById,
  fetchExerciseDbFilterLists,
  findSimilarExercises,
  fetchExerciseDbByBodyPart,
  searchExerciseDbByName,
  searchExerciseDbCatalog,
} from "../../exerciseDbFetch";
import { buildUserContextForCoach } from "../../buildUserContextForCoach";
import {
  DEFAULT_COACH_PLAN_STATE,
  loadCoachPlanState,
  saveCoachPlanState,
} from "../../coach/coachPlanState";
import { buildAdaptationBlockFromReport } from "../../coach/coachPromptBlocks";
import { generateCoachWeeklyReport } from "../../coach/coachWeeklyReportService";
import { buildUserWeekFacts } from "../../weeklyReport/buildUserWeekFacts";
import { generateUserWeeklyReport } from "../../weeklyReport/generateUserWeeklyReport";
import {
  canGenerateLastWeekReport,
  getCompletedWeekRangeAtOffset,
  getLastCompletedWeekRange,
} from "../../weeklyReport/weekWindow";
import { userWeeklyReportSchema } from "../../weeklyReport/userWeeklyReportSchema";
import { loadWeekFactsSnapshot } from "../../coach/coachWeekFactsService";
import { buildCoachDashboardSummary } from "../../coach/coachDashboardSummary";
import { queryCoachOpsMetrics } from "../../coach/coachOpsMetrics";
import {
  generateCoachWorkoutWeekWithPipeline,
  generateCoachNutritionWeekWithPipeline,
  CoachGenerationError,
  formatCoachGenerationErrorMessage,
} from "../../coachGeneratePipeline";
import { weeklyReportSchema } from "../../coachScheduleZod";
import { workoutTemplateAiSchema } from "../../coach/workoutTemplateZod";
import { parseJsonLoose } from "../../parseCoachJson";
import { logCoachAiRun, logMealAiRun } from "../../aiRunLogger";
import { mealRecipeAiSchema } from "../../mealRecipeZod";
import {
  formatMealScheduleForCoachPrompt,
  resolveNutritionMealSchedule,
} from "../../coachNutritionSchedule";
import { computeMealTemplateNutritionForRecipe } from "../../mealTemplateComputedNutrition";
import {
  ensureNutritionSchema,
  registerNutritionRoutes,
  resolveBarcodeForApi,
} from "../../nutrition/nutritionRoutes";
import { getNutritionV3StatsSnapshot } from "../../nutrition/pipeline/pipelineMetrics";
import {
  getNutritionV3DbStats,
  listNutritionV3Incidents,
} from "../../nutrition/pipeline/nutritionMetricsStore";
import { createHash, randomBytes } from "crypto";
import { sendPasswordResetEmail } from "../sendPasswordResetEmail.ts";
import {
  buildSuggestCustomFoodDraftPrompt,
  buildDailyNutritionReviewPrompt,
  buildMealRecipeDraftPrompt,
  buildMealRecipeRefinePrompt,
} from "../../aiPrompts/buildMealPrompts";
import {
  buildCoachWorkoutWeekPrompt,
  buildCoachNutritionWeekPrompt,
  buildCoachWeeklyReportPrompt,
  buildWorkoutTemplateGeneratePrompt,
} from "../../aiPrompts/buildWorkoutPrompts";
import { parseCustomFoodDraftFromAi } from "../../mealAiShared";
import { hasUsableNutrients, per100gIssues, validateLogEntry } from "../../nutrition/quality";
import type { Food } from "../../foodDatabase";
import { tierFoodsFromOffPool } from "../../catalogSearch";
import {
  fetchOpenFoodFactsByBarcode,
  fetchOffCatalogFoods,
  isOffSearchUnavailable,
  searchOpenFoodFactsProducts,
} from "../../openFoodFactsFetch";
import {
  getAppCustomFoodById,
  insertAppCustomFoodFromDraft,
  searchAppCustomFoods,
} from "../appCustomFoods";
import type { CustomFoodDraft } from "../../../types";
import path from "path";
import { fileURLToPath } from "url";
import pg from "pg";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import type { Ingredient, ProposedDbFood } from "../../../types";
import { buildDisplayName, resolveUserNameFields, splitNameParts, validateNameParts } from "../../userName";
import {
  runUserDataMigration,
  flagAllUsersForMigration,
  getDataMigrationStatus,
  runBatchDataMigrationForAllUsers,
} from "../migrateUserData";
import type { BatchMigrationResult } from "../migrateUserData";
import { pushRouter, sendePushAnNutzer, sendeEreignis } from "../../../../server/push-route";
import { benachrichtige, benachrichtigungsRouter } from "../../../../server/benachrichtigungen";
import { ensureWidgetSchema, widgetRouter } from "../../../../server/widget-route";
import {  asyncRoute,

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
} from "../serverFoundation";
import { leseQuellen } from "../serverGarminSettings";
import { readIntervalsSettings, writeIntervalsSettings } from "../serverIntervals";
import type { Express } from "express";

/**
 * Routen-Modul routesChat: aus server.ts extrahiert (Phase 0). Registrierungsreihenfolge bleibt in startServer erhalten.
 */
export function registerChatRoutes(app: Express): void {
  app.get("/api/coach/chat", requireAuth, async (req: AuthRequest, res) => {
    try {
      const limit = Math.min(200, Math.max(1, Number(req.query.limit) || 60));
      const result = await pool.query(
        `SELECT id, role, content, actions, created_at
           FROM coach_chat_messages
          WHERE user_id=$1
          ORDER BY id DESC
          LIMIT $2`,
        [req.userId, limit],
      );
      res.json(result.rows.reverse());
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : "load failed" });
    }
  });

  app.delete("/api/coach/chat", requireAuth, asyncRoute(async (req: AuthRequest, res) => {
    await pool.query("DELETE FROM coach_chat_messages WHERE user_id=$1", [req.userId]);
    res.json({ ok: true });
  }));

  app.post("/api/coach/chat", requireAuth, async (req: AuthRequest, res) => {
    try {
      if (!resolveAiCapabilities().enabled) {
        res.status(503).json({ error: "KI ist nicht konfiguriert (kein gültiger API-Key)." });
        return;
      }
      const message = String(req.body?.message ?? "").trim();
      if (!message) {
        res.status(400).json({ error: "Nachricht fehlt." });
        return;
      }
      if (message.length > 4000) {
        res.status(400).json({ error: "Nachricht ist zu lang (max. 4000 Zeichen)." });
        return;
      }

      const [profileRes, plansRes, workoutsRes, nutritionRes, historyRes] = await Promise.all([
        pool.query(
          `SELECT name, goals, measurements, coach_preferences, profile_extras,
                  weight_history, coaching_active, first_name
             FROM users WHERE id=$1`,
          [req.userId],
        ),
        pool.query(
          `SELECT id, type, discipline, status, current_week, plan_mode,
                  event_name, event_date, event_distance, onboarding_data
             FROM coach_plans
            WHERE user_id=$1
            ORDER BY created_at DESC
            LIMIT 5`,
          [req.userId],
        ),
        pool.query(
          `SELECT name, type, duration, date
             FROM workouts
            WHERE user_id=$1
            ORDER BY date DESC
            LIMIT 20`,
          [req.userId],
        ),
        pool.query(
          `SELECT date, SUM(calories)::int AS kcal, SUM(protein)::int AS protein,
                  SUM(carbs)::int AS carbs, SUM(fat)::int AS fat
             FROM nutrition
            WHERE user_id=$1 AND date >= CURRENT_DATE - INTERVAL '14 days'
            GROUP BY date
            ORDER BY date DESC`,
          [req.userId],
        ),
        pool.query(
          `SELECT role, content FROM coach_chat_messages
            WHERE user_id=$1
            ORDER BY id DESC
            LIMIT 20`,
          [req.userId],
        ),
      ]);

      const profile = profileRes.rows[0] ?? {};
      const latestPlan = plansRes.rows[0] ?? null;

      // Faelliger Auto-Sync: blockiert den Chat nicht, wenn er scheitert.
      const chatQuellen = await leseQuellen(req.userId!);
      let intervalsSettings = chatQuellen.intervals
        ? await readIntervalsSettings(req.userId!)
        : ({} as IntervalsSettings);
      if (intervalsSettings.apiKey && syncFaellig(intervalsSettings)) {
        try {
          const cache = await syncIntervals(
            intervalsSettings.apiKey!,
            intervalsSettings.athleteId ?? "0",
            30,
          );
          intervalsSettings = {
            ...intervalsSettings,
            cache,
            lastAutoSyncAt: new Date().toISOString(),
            lastError: undefined,
          };
          await writeIntervalsSettings(req.userId!, intervalsSettings);
        } catch (e) {
          intervalsSettings = {
            ...intervalsSettings,
            lastAutoSyncAt: new Date().toISOString(),
            lastError: e instanceof Error ? e.message : "Auto-Sync fehlgeschlagen.",
          };
          await writeIntervalsSettings(req.userId!, intervalsSettings).catch(() => {});
        }
      }
      const intervalsContext = buildIntervalsContext(intervalsSettings);
      const schedulesRes = await pool.query(
        "SELECT id, title, task, trigger, time_of_day FROM coach_schedules WHERE user_id=$1 AND active=true ORDER BY created_at DESC",
        [req.userId],
      );
      const systemPrompt =
        buildCoachChatSystemPrompt({
          profile,
          plans: plansRes.rows,
          workouts: workoutsRes.rows,
          nutrition: nutritionRes.rows,
          latestPlan,
          schedules: schedulesRes.rows,
        }) + (intervalsContext ? `\n\n${intervalsContext}` : "");

      const history = historyRes.rows.reverse().map((row) => ({
        role: row.role === "assistant" ? "assistant" : "user",
        content: String(row.content),
      }));

      const raw = await completeCoachChat([
        { role: "system", content: systemPrompt },
        ...history,
        { role: "user", content: message },
      ]);

      const { text, actions } = parseCoachChatReply(raw);

      await pool.query(
        "INSERT INTO coach_chat_messages (user_id, role, content, actions) VALUES ($1,'user',$2,'[]'::jsonb)",
        [req.userId, message],
      );

      const applied = await applyCoachChatActions(pool, req.userId!, actions);

      const insert = await pool.query(
        `INSERT INTO coach_chat_messages (user_id, role, content, actions)
         VALUES ($1,'assistant',$2,$3::jsonb)
         RETURNING id, role, content, actions, created_at`,
        [req.userId, text, JSON.stringify(applied)],
      );

      res.json({ message: insert.rows[0], applied });
    } catch (err) {
      console.error("coach/chat POST error:", err);
      res.status(502).json({ error: err instanceof Error ? err.message : "Chat fehlgeschlagen" });
    }
  });

  // ── Coach: All Historical Reports ─────────────────────────────────────────
  app.get("/api/coach/reports", requireAuth, async (req: AuthRequest, res) => {
    try {
      const result = await pool.query(
        `SELECT r.*, p.discipline, p.type AS plan_type, p.id AS plan_id
         FROM coach_weekly_reports r
         JOIN coach_plans p ON p.id = r.plan_id
         WHERE p.user_id=$1
         ORDER BY r.generated_at DESC`,
        [req.userId]
      );
      res.json(result.rows);
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  // ── Admin ─────────────────────────────────────────────────────────────────
  
}

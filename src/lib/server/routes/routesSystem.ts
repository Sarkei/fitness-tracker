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
import type { Express } from "express";

/**
 * Routen-Modul routesSystem: aus server.ts extrahiert (Phase 0). Ordnung der Registrierung bleibt in startServer erhalten.
 * Route-Gardist prueft diese Routen mit.
 */
export function registerSystemRoutes(app: Express): void {
  app.get("/api/ping", async (_req, res) => {
    try {
      await pool.query("SELECT 1");
      res.json({ status: "ok", version: APP_VERSION, sha: GIT_SHA });
    } catch (err: unknown) {
      res.status(503).json({
        status: "error",
        version: APP_VERSION,
        sha: GIT_SHA,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  });

  /* Welche Fassung läuft? Der Client vergleicht damit seine eigene Build-Version. */
  app.get("/api/version", (_req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.json({ version: APP_VERSION, sha: GIT_SHA });
  });

  app.get("/api/health", async (_req, res) => {
    try {
      const coachWindowHours = Math.max(
        1,
        Math.min(168, parseInt(process.env.COACH_OPS_WINDOW_HOURS || "24", 10) || 24),
      );
      const coach = await queryCoachOpsMetrics(pool, coachWindowHours);
      const ai = resolveAiCapabilities();
      const nutritionV3 = getNutritionV3StatsSnapshot();
      const nutritionAlerts: string[] = [];
      if ((nutritionV3.successRate ?? 100) < 95) nutritionAlerts.push("nutrition-v3-success-rate-below-95");
      if ((nutritionV3.avgDurationMs ?? 0) > 3000) nutritionAlerts.push("nutrition-v3-latency-above-3000ms");
      if ((nutritionV3.fallbackRate ?? 0) > 35) nutritionAlerts.push("nutrition-v3-fallback-rate-above-35");
      let nutritionPersisted: Awaited<ReturnType<typeof getNutritionV3DbStats>> | null = null;
      let openIncidents: Awaited<ReturnType<typeof listNutritionV3Incidents>> = [];
      try {
        nutritionPersisted = await getNutritionV3DbStats(pool, 24);
        if ((nutritionPersisted.successRate ?? 100) < 95) {
          nutritionAlerts.push("nutrition-v3-db-success-rate-below-95");
        }
        if ((nutritionPersisted.avgDurationMs ?? 0) > 3000) {
          nutritionAlerts.push("nutrition-v3-db-latency-above-3000ms");
        }
        if ((nutritionPersisted.fallbackRate ?? 0) > 35) {
          nutritionAlerts.push("nutrition-v3-db-fallback-rate-above-35");
        }
        openIncidents = await listNutritionV3Incidents(pool, { status: "open", limit: 10 });
        if (openIncidents.length > 0) {
          nutritionAlerts.push(`nutrition-v3-open-incidents-${openIncidents.length}`);
        }
      } catch {
        /* persisted metrics optional */
      }
      const nutritionDegraded = nutritionAlerts.length > 0;
      const overallDegraded = coach.status === "critical" || nutritionDegraded;
      res.json({
        status: overallDegraded ? "degraded" : "ok",
        coach,
        nutritionV3: {
          ...nutritionV3,
          persisted: nutritionPersisted,
          openIncidents,
          alerts: nutritionAlerts,
          status: nutritionDegraded ? "degraded" : "ok",
        },
        ai: {
          enabled: ai.enabled,
          provider: ai.provider,
        },
      });
    } catch (err: unknown) {
      console.error("health error:", err);
      res.status(503).json({
        status: "error",
        error: err instanceof Error ? err.message : String(err),
      });
    }
  });

  app.get("/api/admin/coach-ops", requireAdmin, async (req, res) => {
    try {
      const hours = Math.max(
        1,
        Math.min(168, parseInt(String(req.query.hours ?? process.env.COACH_OPS_WINDOW_HOURS ?? "24"), 10) || 24),
      );
      const metrics = await queryCoachOpsMetrics(pool, hours);
      res.json(metrics);
    } catch (err: unknown) {
      res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.get("/api/ai/status", (_req, res) => {
    const caps = resolveAiCapabilities();
    res.json({
      enabled: caps.enabled,
      provider: caps.provider,
      ollamaConfigured: caps.ollamaConfigured,
      deepseekConfigured: caps.deepseekConfigured,
      mistralConfigured: caps.mistralConfigured,
      geminiConfigured: caps.geminiConfigured,
      activeOverride: getActiveProviderOverride(),
      localModel: getLocalLlmModel(),
      e2eMock: process.env.COACH_E2E_MOCK === "1",
    });
  });

  app.get("/api/foods/barcode/:code", requireAuth, asyncRoute(async (req, res) => {
    const code = String(req.params.code ?? "").replace(/\D/g, "");
    if (code.length < 8 || code.length > 14) {
      res.status(400).json({ error: "invalid-barcode" });
      return;
    }
    try {
      const hit = await resolveBarcodeForApi(pool, code);
      if (hit) {
        /*
         * `issues` sagen der App, ob die Nährwerte überhaupt brauchbar sind.
         * Open Food Facts hat viele Produkte ohne gepflegtes Etikett; vorher
         * landeten die als 0-kcal-Eintrag in der Tagesliste.
         */
        const issues = per100gIssues(hit.food.nutrients);
        res.json({
          food: hit.food,
          source: hit.source,
          issues,
          usable: issues.every((i) => i.severity !== "error"),
        });
        return;
      }
      res.status(404).json({ error: "product-not-found", barcode: code });
    } catch (err) {
      console.error("OFF barcode:", err);
      const code =
        err && typeof err === "object" && "code" in err && (err as { code?: string }).code === "rate_limited"
          ? "off-rate-limited"
          : "off-fetch-failed";
      res.status(502).json({ error: code });
    }
  }));

}

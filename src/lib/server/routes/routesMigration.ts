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
 * Routen-Modul routesMigration: aus server.ts extrahiert (Phase 0). Ordnung der Registrierung bleibt in startServer erhalten.
 * Route-Gardist prueft diese Routen mit.
 */
let adminMigrationJob: AdminMigrationJob | null = null;

export function registerMigrationRoutes(app: Express): void {
  app.post("/api/migration/run", requireAuth, async (req: AuthRequest, res) => {
    try {
      const result = await runUserDataMigration(pool, req.userId!);
      const profileRow = await pool.query("SELECT * FROM users WHERE id=$1", [req.userId]);
      res.json({ ...result, profile: mapUser(profileRow.rows[0]) });
    } catch (err: unknown) {
      console.error("migration/run:", err);
      res.status(500).json({ error: err instanceof Error ? err.message : "migration-failed" });
    }
  });

  app.get("/api/admin/migration/status", requireAdmin, async (_req, res) => {
    try {
      const status = await getDataMigrationStatus(pool);
      res.json(status);
    } catch (err: unknown) {
      res.status(500).json({ error: err instanceof Error ? err.message : "migration-status-failed" });
    }
  });

  app.post("/api/admin/migration/run-all", requireAdmin, async (req, res) => {
    try {
      const force = !!(req.body as { force?: boolean })?.force;
      const result = await runBatchDataMigrationForAllUsers(pool, { force });
      res.json({ ...result, ok: result.ok });
    } catch (err: unknown) {
      console.error("admin/migration/run-all:", err);
      res.status(500).json({ error: err instanceof Error ? err.message : "migration-batch-failed" });
    }
  });

  app.post("/api/admin/migration/run-all-async", requireAdmin, async (req, res) => {
    try {
      if (adminMigrationJob && adminMigrationJob.status === "running") {
        res.status(409).json({
          error: "migration-already-running",
          jobId: adminMigrationJob.jobId,
        });
        return;
      }
      const force = !!(req.body as { force?: boolean })?.force;
      const countRow = await pool.query<{ n: string }>(`SELECT COUNT(*)::bigint AS n FROM users WHERE is_active=true`);
      const totalUsers = Number(countRow.rows[0]?.n || 0);
      const job = createAdminMigrationJob(force);
      job.totalUsers = totalUsers;
      adminMigrationJob = job;

      void (async () => {
        try {
          const result = await runBatchDataMigrationForAllUsers(pool, {
            force,
            onProgress: (event) => {
              if (!adminMigrationJob || adminMigrationJob.jobId !== job.jobId) return;
              adminMigrationJob.logs.push({
                ts: new Date().toISOString(),
                userId: event.userId,
                status: event.status,
                message: event.message.slice(0, 240),
              });
              if (event.status !== "started") {
                adminMigrationJob.processedUsers += 1;
              }
              if (adminMigrationJob.logs.length > 300) {
                adminMigrationJob.logs = adminMigrationJob.logs.slice(-300);
              }
            },
          });
          if (!adminMigrationJob || adminMigrationJob.jobId !== job.jobId) return;
          adminMigrationJob.result = result;
          adminMigrationJob.status = result.ok ? "completed" : "failed";
          adminMigrationJob.finishedAt = new Date().toISOString();
        } catch (err: unknown) {
          if (!adminMigrationJob || adminMigrationJob.jobId !== job.jobId) return;
          adminMigrationJob.status = "failed";
          adminMigrationJob.finishedAt = new Date().toISOString();
          adminMigrationJob.logs.push({
            ts: new Date().toISOString(),
            userId: -1,
            status: "failed",
            message: err instanceof Error ? err.message : String(err),
          });
        }
      })();

      res.json({
        ok: true,
        jobId: job.jobId,
        status: job.status,
        totalUsers: job.totalUsers,
      });
    } catch (err: unknown) {
      console.error("admin/migration/run-all-async:", err);
      res.status(500).json({ error: err instanceof Error ? err.message : "migration-batch-async-failed" });
    }
  });

  app.get("/api/admin/migration/job/:jobId", requireAdmin, asyncRoute(async (req, res) => {
    const jobId = String(req.params.jobId ?? "");
    if (!adminMigrationJob || adminMigrationJob.jobId !== jobId) {
      res.status(404).json({ error: "migration-job-not-found" });
      return;
    }
    res.json(adminMigrationJob);
  }));

  /** Legacy-Alias – nutze lieber POST /api/admin/migration/run-all im Dashboard */
  app.post("/api/admin/flag-migration-v2", requireAdmin, async (_req, res) => {
    try {
      const count = await flagAllUsersForMigration(pool);
      res.json({ ok: true, usersFlagged: count });
    } catch (err: unknown) {
      res.status(500).json({ error: err instanceof Error ? err.message : "flag-failed" });
    }
  });

  // ── Profile ───────────────────────────────────────────────────────────────
}

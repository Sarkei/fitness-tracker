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
 * Routen-Modul routesFoods: aus server.ts extrahiert (Phase 0). Ordnung der Registrierung bleibt in startServer erhalten.
 * Route-Gardist prueft diese Routen mit.
 */
export function registerFoodsRoutes(app: Express): void {
  app.get("/api/foods/openfoodfacts/search", requireAuth, asyncRoute(async (req, res) => {
    const q = String(req.query.q ?? "").trim();
    if (q.length < 2) {
      res.json({ foods: [] });
      return;
    }
    try {
      const pageSize = Math.min(50, Math.max(1, parseInt(String(req.query.page_size ?? "16"), 10) || 16));
      const { foods } = await fetchOffCatalogFoods(q, pageSize);
      res.json({ foods });
    } catch (err) {
      console.error("OFF search:", err, { query: q });
      const code =
        err && typeof err === "object" && "code" in err && (err as { code?: string }).code === "rate_limited"
          ? "off-rate-limited"
          : "off-fetch-failed";
      res.status(502).json({ error: code });
    }
  }));

  /** App-Lebensmittel speichern (KI/Manuell) — erscheint in der Suche für alle Nutzer. */
  app.get("/api/foods/catalog/:foodId", requireAuth, asyncRoute(async (req, res) => {
    const foodId = String(req.params.foodId ?? "").trim();
    if (!foodId) {
      res.status(400).json({ error: "invalid-id" });
      return;
    }
    try {
      const food = await resolveCatalogFoodById(foodId);
      if (!food) {
        res.status(404).json({ error: "food-not-found" });
        return;
      }
      res.json({ food });
    } catch (err) {
      console.error("catalog food by id:", err);
      res.status(502).json({ error: "food-fetch-failed" });
    }
  }));

  app.post("/api/foods/app-custom", requireAuth, asyncRoute(async (req: AuthRequest, res) => {
    const body = req.body as { draft?: CustomFoodDraft; barcode?: string };
    const draft = body.draft;
    if (!draft?.name?.trim() || !draft.nutrientsPer100g) {
      res.status(400).json({ error: "invalid-draft" });
      return;
    }
    /*
     * Ein selbst angelegtes Lebensmittel ist die Grundlage für alle künftigen
     * Einträge. 0 kcal oder 4 000 kcal je 100 g machen daraus eine Falle —
     * deshalb dieselbe Prüfung wie beim Etikett-Scan, hier für jedes eigene
     * Lebensmittel.
     */
    const draftIssues = per100gIssues(draft.nutrientsPer100g);
    if (draftIssues.some((i) => i.severity === "error")) {
      res.status(400).json({
        error: "implausible-nutrients",
        message: draftIssues.find((i) => i.severity === "error")?.message ?? "Nährwerte unplausibel.",
        issues: draftIssues,
      });
      return;
    }
    try {
      const food = await insertAppCustomFoodFromDraft(pool, draft, "user_confirmed");
      const barcode = String(body.barcode ?? "").replace(/\D/g, "");
      if (barcode.length >= 8) {
        await pool.query(`UPDATE user_custom_foods SET barcode = $1 WHERE id = $2::uuid`, [
          barcode,
          food.id.replace(/^ucf_/, ""),
        ]);
      }
      res.json({ food });
    } catch (err) {
      console.error("app-custom food insert:", err);
      res.status(500).json({ error: "app-custom-save-failed" });
    }
  }));

  /** Gestufte Lebensmittel-Suche (OFF + App-DB + Ranking) — eine Quelle für App und KI. */
  registerNutritionRoutes(app, pool, requireAuth);

  app.get("/api/foods/catalog-search", requireAuth, asyncRoute(async (req, res) => {
    const q = String(req.query.q ?? "").trim();
    if (q.length < 2) {
      res.json({ strong: [], similar: [] });
      return;
    }
    try {
      const maxStrong = Math.min(40, Math.max(1, parseInt(String(req.query.max_strong ?? "20"), 10) || 20));
      const maxSimilar = Math.min(48, Math.max(0, parseInt(String(req.query.max_similar ?? "32"), 10) || 32));
      const pageSize = Math.min(52, Math.max(maxStrong + maxSimilar, 24));
      const { searchGenericBaselines } = await import("../../nutrition/catalog/genericBaselineResolver");
      const [{ foods: offFoods, rawHitCount }, appFoods, genericFoods] = await Promise.all([
        fetchOffCatalogFoods(q, pageSize),
        searchAppCustomFoods(pool, q, 20),
        Promise.resolve(searchGenericBaselines(q, 12)),
      ]);
      /*
       * Nur Lebensmittel mit brauchbaren Nährwerten anbieten.
       *
       * Open Food Facts hat Produkte, bei denen nur der Name gepflegt ist —
       * die landeten als „0 kcal / 100 g" in den Treffern und ergaben beim
       * Erfassen einen Eintrag ohne Kalorien. Generische Grundwerte und eigene
       * Lebensmittel bleiben, weil sie geprüft sind.
       */
      const mergedPool = [...offFoods, ...appFoods, ...genericFoods].filter((f) =>
        hasUsableNutrients(f.nutrients),
      );
      const tiered = tierFoodsFromOffPool(q, mergedPool, maxStrong, maxSimilar);
      res.json({
        ...tiered,
        offMappingDroppedAll: rawHitCount > 0 && offFoods.length === 0 && appFoods.length === 0,
      });
    } catch (err) {
      console.error("catalog-search:", err, { query: q });
      const code =
        err && typeof err === "object" && "code" in err && (err as { code?: string }).code === "rate_limited"
          ? "off-rate-limited"
          : "off-fetch-failed";
      res.status(502).json({ error: code });
    }
  }));


}

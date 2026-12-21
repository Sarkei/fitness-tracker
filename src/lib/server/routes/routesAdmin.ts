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
  clearAdminSession,
  issueAdminSession,
  rateLimitFenster,
  requireAdmin,
  verifyTotp,
  requireAuth,
  resolveCatalogFoodById,
  type AdminMigrationJob,
  type AuthRequest,
} from "../serverFoundation";
import type { Express } from "express";

/**
 * Routen-Modul routesAdmin: aus server.ts extrahiert (Phase 0). Registrierungsreihenfolge bleibt in startServer erhalten.
 */
/** Basic-Login brute-force-schuetzen: 10 je 15 Minuten je IP. */
const adminLoginLimiter = rateLimitFenster({ fensterMs: 15 * 60 * 1000, limit: 10 });

export function registerAdminRoutes(app: Express): void {
  app.get("/api/admin/ai-config", requireAdmin, (_req, res) => {
    const caps = resolveAiCapabilities();
    const mistralMasked = maskSecret(process.env.MISTRAL_API_KEY);
    const geminiMasked = maskSecret(process.env.GEMINI_API_KEY);
    const deepseekMasked = maskSecret(process.env.DEEPSEEK_API_KEY);
    const models = getAllAiModels();
    res.json({
      active: caps.provider,
      ollamaConfigured: caps.ollamaConfigured,
      geminiConfigured: caps.geminiConfigured,
      mistralConfigured: caps.mistralConfigured,
      deepseekConfigured: caps.deepseekConfigured,
      ollama: {
        baseUrl: getOllamaBaseUrl(),
        model: getLocalLlmModel(),
        configured: caps.ollamaConfigured,
      },
      keys: {
        deepseek: { configured: caps.deepseekConfigured, masked: deepseekMasked },
        mistral: { configured: caps.mistralConfigured, masked: mistralMasked },
        gemini: { configured: caps.geminiConfigured, masked: geminiMasked },
      },
      models,
      recommendations: AI_MODEL_RECOMMENDATIONS,
      areas: AI_MODEL_AREAS.map((id) => {
        return {
          id,
          label: AI_MODEL_AREA_LABELS[id],
          recommended: {
            ollama: AI_MODEL_RECOMMENDATIONS.ollama[id],
            deepseek: AI_MODEL_RECOMMENDATIONS.deepseek[id],
            mistral: AI_MODEL_RECOMMENDATIONS.mistral[id],
            gemini: AI_MODEL_RECOMMENDATIONS.gemini[id],
          },
          options: {
            ollama: getModelSelectOptions("ollama", id, models.ollama[id]),
            deepseek: getModelSelectOptions("deepseek", id, models.deepseek[id]),
            mistral: getModelSelectOptions("mistral", id, models.mistral[id]),
            gemini: getModelSelectOptions("gemini", id, models.gemini[id]),
          },
        };
      }),
    });
  });

  app.get("/api/admin/ollama/test", requireAdmin, asyncRoute(async (_req, res) => {
    const result = await testOllamaConnection();
    if (result.ok) res.json(result);
    else res.status(400).json(result);
  }));

  app.post("/api/admin/ollama/pull", requireAdmin, asyncRoute(async (req, res) => {
    const { model } = req.body as { model?: string };
    const targetModel = model?.trim() || getLocalLlmModel();
    const result = await pullOllamaModel(targetModel);
    if (result.ok) res.json({ ok: true, model: targetModel });
    else res.status(400).json({ ok: false, error: result.error || "Pull fehlgeschlagen" });
  }));

  app.post("/api/admin/ai-config", requireAdmin, asyncRoute(async (req, res) => {
    const { provider } = req.body as { provider?: string };
    if (provider !== "ollama" && provider !== "deepseek" && provider !== "gemini" && provider !== "mistral") {
      res.status(400).json({ ok: false, error: "Ungültiger Provider (ollama|deepseek|mistral|gemini)" });
      return;
    }
    const capsBefore = resolveAiCapabilities();
    const previousOverride = getActiveProviderOverride();
    const previousActive: AiProviderName | null =
      previousOverride ?? (capsBefore.provider !== "none" ? capsBefore.provider : null);

    setActiveProviderOverride(provider);

    const test =
      provider === "ollama"
        ? await testOllamaConnection()
        : provider === "deepseek"
          ? await testDeepSeekApiKey(process.env.DEEPSEEK_API_KEY ?? "")
          : provider === "mistral"
            ? await testMistralApiKey(process.env.MISTRAL_API_KEY ?? "")
            : await testGeminiApiKey(process.env.GEMINI_API_KEY ?? "");

    if (!test.ok) {
      setActiveProviderOverride(previousOverride);
      const capsAfter = resolveAiCapabilities();
      res.status(400).json({
        ok: false,
        error: "error" in test ? test.error : "KI-Test fehlgeschlagen",
        active: capsAfter.provider !== "none" ? capsAfter.provider : previousActive,
        reverted: true,
      });
      return;
    }

    try {
      upsertEnvVar("AI_ACTIVE_PROVIDER", provider);
      reloadEnvFromFile();
      syncActiveProviderFromEnv();
    } catch (e) {
      setActiveProviderOverride(previousOverride);
      res.status(500).json({
        ok: false,
        error: e instanceof Error ? e.message : String(e),
        reverted: true,
      });
      return;
    }

    res.json({ ok: true, active: provider, tested: true });
  }));

  app.post("/api/admin/ai-keys/test", requireAdmin, asyncRoute(async (req, res) => {
    const { provider, apiKey } = req.body as { provider?: string; apiKey?: string };
    if (!apiKey?.trim() || (provider !== "deepseek" && provider !== "mistral" && provider !== "gemini")) {
      res.status(400).json({ ok: false, error: "provider (deepseek|mistral|gemini) und apiKey erforderlich" });
      return;
    }
    const result =
      provider === "deepseek"
        ? await testDeepSeekApiKey(apiKey)
        : provider === "mistral"
          ? await testMistralApiKey(apiKey)
          : await testGeminiApiKey(apiKey);
    if (result.ok) res.json({ ok: true, provider });
    else res.status(400).json({ ok: false, error: "error" in result ? result.error : "Unbekannter Fehler" });
  }));

  app.post("/api/admin/ai-keys", requireAdmin, asyncRoute(async (req, res) => {
    const { provider, apiKey } = req.body as { provider?: string; apiKey?: string };
    if (!apiKey?.trim() || (provider !== "deepseek" && provider !== "mistral" && provider !== "gemini")) {
      res.status(400).json({ ok: false, error: "provider (deepseek|mistral|gemini) und apiKey erforderlich" });
      return;
    }
    const test =
      provider === "deepseek"
        ? await testDeepSeekApiKey(apiKey)
        : provider === "mistral"
          ? await testMistralApiKey(apiKey)
          : await testGeminiApiKey(apiKey);
    if (!test.ok) {
      res.status(400).json({ ok: false, error: "error" in test ? test.error : "Unbekannter Fehler" });
      return;
    }
    const envKey =
      provider === "deepseek" ? "DEEPSEEK_API_KEY" : provider === "mistral" ? "MISTRAL_API_KEY" : "GEMINI_API_KEY";
    try {
      upsertEnvVar(envKey, apiKey.trim());
      reloadEnvFromFile();
      const caps = resolveAiCapabilities();
      res.json({
        ok: true,
        provider,
        deepseekConfigured: caps.deepseekConfigured,
        geminiConfigured: caps.geminiConfigured,
        mistralConfigured: caps.mistralConfigured,
      });
    } catch (e) {
      res.status(500).json({ ok: false, error: e instanceof Error ? e.message : String(e) });
    }
  }));

  app.get("/api/admin/exercisedb-key/status", requireAdmin, (_req, res) => {
    res.json(getExerciseDbEnvDiagnostics());
  });

  app.post("/api/admin/exercisedb-key/test", requireAdmin, asyncRoute(async (req, res) => {
    const { apiKey } = req.body as { apiKey?: string };
    if (!apiKey?.trim()) {
      res.status(400).json({ ok: false, error: "apiKey erforderlich" });
      return;
    }
    const result = await testExerciseDbApiKey(apiKey);
    if (result.ok) res.json({ ok: true });
    else res.status(400).json({ ok: false, error: result.error ?? "Test fehlgeschlagen" });
  }));

  app.post("/api/admin/exercisedb-key", requireAdmin, asyncRoute(async (req, res) => {
    const { apiKey } = req.body as { apiKey?: string };
    if (!apiKey?.trim()) {
      res.status(400).json({ ok: false, error: "apiKey erforderlich" });
      return;
    }
    const test = await testExerciseDbApiKey(apiKey);
    if (!test.ok) {
      res.status(400).json({ ok: false, error: test.error ?? "Test fehlgeschlagen" });
      return;
    }
    try {
      upsertEnvVar("EXERCISEDB_RAPIDAPI_KEY", apiKey.trim());
      res.json({ ok: true, ...getExerciseDbEnvDiagnostics() });
    } catch (e) {
      res.status(500).json({ ok: false, error: e instanceof Error ? e.message : String(e) });
    }
  }));

  app.put("/api/admin/ai-models", requireAdmin, (req, res) => {
    const { models } = req.body as {
      models?: Partial<Record<AiProviderName, Partial<Record<AiModelArea, string>>>>;
    };
    if (!models || typeof models !== "object") {
      res.status(400).json({ ok: false, error: "models object required" });
      return;
    }
    try {
      for (const provider of ["ollama", "deepseek", "mistral", "gemini"] as const) {
        const areaMap = models[provider];
        if (!areaMap) continue;
        for (const area of AI_MODEL_AREAS) {
          const value = areaMap[area]?.trim();
          if (value) upsertEnvVar(`AI_${provider.toUpperCase()}_MODEL_${area.toUpperCase()}`, value);
        }
      }
      res.json({ ok: true, models: getAllAiModels() });
    } catch (e) {
      res.status(500).json({ ok: false, error: e instanceof Error ? e.message : String(e) });
    }
  });

  app.post("/api/admin/login", adminLoginLimiter, (req, res) => {
    const { username, password, totp } = req.body as { username: string; password: string; totp?: string };
    if (username !== ADMIN_USER || password !== ADMIN_PASS) {
      res.status(401).json({ error: "Invalid credentials" });
      return;
    }
    // Zwei-Faktor-Pflicht, wenn ADMIN_TOTP_SECRET (Base32) gesetzt ist.
    const totpSecret = (process.env.ADMIN_TOTP_SECRET ?? "").trim();
    if (totpSecret) {
      if (!totp || !verifyTotp(totpSecret, String(totp).trim())) {
        res.status(401).json({ error: "totp-required" });
        return;
      }
    }
    issueAdminSession(res);
    res.json({ ok: true });
  });

  /** Admin-Sitzung beenden: Cookie laeuft erst nach 2h ab, Logout loescht sofort. */
  app.post("/api/admin/logout", (req, res) => {
    clearAdminSession(res);
    res.json({ ok: true });
  });

  app.get("/api/admin/users", requireAdmin, asyncRoute(async (_req, res) => {
    const result = await pool.query(
      `SELECT id, name, first_name, last_name, email,
              CASE WHEN password_hash IS NOT NULL THEN TRUE ELSE FALSE END AS has_password,
              is_active, created_at, updated_at
       FROM users ORDER BY created_at DESC`
    );
    res.json(result.rows);
  }));

  app.put("/api/admin/users/:id", requireAdmin, asyncRoute(async (req, res) => {
    const { firstName, lastName, email, password } = req.body as {
      firstName: string;
      lastName: string;
      email: string;
      password?: string;
    };
    const resolvedFirst = String(firstName ?? "").trim();
    const resolvedLast = String(lastName ?? "").trim();
    if (!validateNameParts(resolvedFirst, resolvedLast)) {
      res.status(400).json({ error: "Invalid name" });
      return;
    }
    const displayName = buildDisplayName(resolvedFirst, resolvedLast);
    if (password?.length) {
      const hash = await bcrypt.hash(password, 12);
      await pool.query(
        `UPDATE users SET name=$2, display_name=$2, first_name=$3, last_name=$4, email=$5,
         password_hash=$6, updated_at=NOW() WHERE id=$1`,
        [req.params.id, displayName, resolvedFirst, resolvedLast, email, hash],
      );
    } else {
      await pool.query(
        `UPDATE users SET name=$2, display_name=$2, first_name=$3, last_name=$4, email=$5, updated_at=NOW() WHERE id=$1`,
        [req.params.id, displayName, resolvedFirst, resolvedLast, email],
      );
    }
    res.json({ ok: true });
  }));

  app.delete("/api/admin/users/:id", requireAdmin, asyncRoute(async (req, res) => {
    await pool.query("DELETE FROM users WHERE id=$1", [req.params.id]);
    res.json({ ok: true });
  }));

  app.post("/api/admin/users/:id/suspend", requireAdmin, asyncRoute(async (req, res) => {
    const userId = Number(req.params.id);
    if (!Number.isFinite(userId) || userId <= 0) {
      res.status(400).json({ ok: false, error: "invalid-user-id" });
      return;
    }
    const now = Math.floor(Date.now() / 1000);
    const row = await pool.query(
      `UPDATE users
       SET is_active=false,
           profile_extras=COALESCE(profile_extras, '{}'::jsonb) || jsonb_build_object('authInvalidBefore', $2),
           updated_at=NOW()
       WHERE id=$1
       RETURNING id, is_active`,
      [userId, now],
    );
    if (!row.rows.length) {
      res.status(404).json({ ok: false, error: "not-found" });
      return;
    }
    res.json({ ok: true, id: row.rows[0].id, isActive: row.rows[0].is_active });
  }));

}

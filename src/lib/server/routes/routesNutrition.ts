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
 * Routen-Modul routesNutrition: aus server.ts extrahiert (Phase 0). Ordnung der Registrierung bleibt in startServer erhalten.
 * Route-Gardist prueft diese Routen mit.
 */
export function registerNutritionApiRoutes(app: Express): void {
  app.get("/api/nutrition", requireAuth, asyncRoute(async (req: AuthRequest, res) => {
    // Returns last 30 days by default; pass ?date=YYYY-MM-DD for a specific day
    const { date } = req.query as { date?: string };
    let query = "SELECT * FROM nutrition WHERE user_id=$1";
    const vals: unknown[] = [req.userId];
    if (date) {
      vals.push(date);
      query += ` AND date=$${vals.length}`;
    } else {
      query += " AND date >= CURRENT_DATE - INTERVAL '30 days'";
    }
    query += " ORDER BY created_at DESC";
    const result = await pool.query(query, vals);
    res.json(result.rows.map(mapNutrition));
  }));

  app.get("/api/nutrition/:id/components", requireAuth, asyncRoute(async (req: AuthRequest, res) => {
    const nutritionId = String(req.params.id || "").trim();
    if (!nutritionId) {
      res.status(400).json({ error: "invalid-id" });
      return;
    }
    const own = await pool.query(
      "SELECT id FROM nutrition WHERE id=$1 AND user_id=$2",
      [nutritionId, req.userId],
    );
    if (own.rowCount === 0) {
      res.status(404).json({ error: "not-found" });
      return;
    }
    const rows = await pool.query(
      `SELECT
         id, component_id, food_name, openfoodfacts_id, product_name, brand, grams, kcal,
         protein_g, carbs_g, fat_g, fiber_g, data_source, confidence_score, user_modified, created_at
       FROM nutrition_log_components
       WHERE nutrition_id=$1
       ORDER BY created_at ASC`,
      [nutritionId],
    );
    res.json({ components: rows.rows });
  }));

  app.post("/api/nutrition", requireAuth, asyncRoute(async (req: AuthRequest, res) => {
    const {
      meal,
      category,
      calories,
      protein,
      carbs,
      fat,
      date,
      ingredients,
      quantity,
      unit,
      inputType,
      originalInput,
      mealCategory,
      cuisine,
      totalFiber,
      aiModelUsed,
      pipelineVersion,
      userReviewed,
      nutritionLogComponents,
    } = req.body;
    /*
     * Prüfen statt durchreichen.
     *
     * Vorher ging jeder Body ungefiltert in die Datenbank. Ein Eintrag ohne
     * Namen (genau das lieferte der kaputte Barcode-Weg) verletzte die
     * NOT-NULL-Bedingung, die Ablehnung blieb unbehandelt und riss den ganzen
     * Server mit — die App war danach für alle weg. Negative Kalorien und
     * 12 000-kcal-Zeilen wurden dagegen klaglos gespeichert.
     */
    const geprueft = validateLogEntry({ meal, calories, protein, carbs, fat, quantity });
    if (geprueft.ok === false) {
      res.status(400).json({
        error: "invalid-entry",
        message: geprueft.issues.find((i) => i.severity === "error")?.message ?? "Eintrag unplausibel.",
        issues: geprueft.issues,
      });
      return;
    }
    const eintrag = geprueft.value;
    const dateVal =
      typeof date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(date.slice(0, 10))
        ? date.slice(0, 10)
        : new Date().toISOString().split("T")[0];
    try {
      const result = await pool.query(
        `INSERT INTO nutrition (
          user_id,meal,category,calories,protein,carbs,fat,date,ingredients,quantity,unit,
          input_type,original_input,meal_category,cuisine,total_fiber,ai_model_used,pipeline_version,user_reviewed
        )
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19) RETURNING id`,
        [req.userId, eintrag.meal, category || "snack", eintrag.calories, eintrag.protein,
         eintrag.carbs, eintrag.fat,
         dateVal, JSON.stringify(ingredients || []),
         eintrag.quantity, unit || null,
         inputType || null,
         originalInput != null ? String(originalInput).slice(0, 2000) : null,
         mealCategory || null,
         cuisine || null,
         Number(totalFiber) || 0,
         aiModelUsed || null,
         pipelineVersion || null,
         userReviewed === true]
      );
      const nutritionId = result.rows[0].id;
      if (Array.isArray(nutritionLogComponents) && nutritionLogComponents.length > 0) {
        for (const row of nutritionLogComponents) {
          const grams = Math.min(3000, Math.max(0, Number(row?.grams) || 0));
          if (grams <= 0) continue;
          await pool.query(
            `INSERT INTO nutrition_log_components (
              nutrition_id, component_id, food_name, openfoodfacts_id, product_name, brand,
              grams, kcal, protein_g, carbs_g, fat_g, fiber_g, data_source, confidence_score, user_modified
            ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)`,
            [
              nutritionId,
              row.component_id ?? null,
              row.food_name ?? row.product_name ?? eintrag.meal,
              row.openfoodfacts_id ?? null,
              row.product_name ?? row.food_name ?? eintrag.meal,
              row.brand ?? null,
              grams,
              Math.max(0, Number(row.kcal) || 0),
              Math.max(0, Number(row.protein_g) || 0),
              Math.max(0, Number(row.carbs_g) || 0),
              Math.max(0, Number(row.fat_g) || 0),
              row.fiber_g != null ? Math.max(0, Number(row.fiber_g) || 0) : null,
              row.data_source ?? 'openfoodfacts',
              Number(row.confidence_score) || 0,
              row.user_modified === true,
            ],
          );
        }
      }
      res.json({ id: nutritionId, issues: geprueft.issues });
    } catch (err) {
      console.error("nutrition POST:", err);
      res.status(500).json({ error: "save-failed" });
    }
  }));

  /**
   * Bestandteile einer Mahlzeit ändern: Mengen anpassen, Teile entfernen.
   *
   * Tims Vorgabe: Klick auf einen Eintrag öffnet die Bestandteile, dort lassen
   * sich Mengen ändern und einzelne Positionen löschen. Die Nährwerte werden
   * immer aus den Bestandteilen neu gerechnet — sonst zeigt die Liste weiter
   * die Summe von vor der Änderung.
   */
  app.patch("/api/nutrition/:id/components", requireAuth, asyncRoute(async (req: AuthRequest, res) => {
    const nutritionId = String(req.params.id || "").trim();
    if (!nutritionId) {
      res.status(400).json({ error: "invalid-id" });
      return;
    }
    const own = await pool.query("SELECT id FROM nutrition WHERE id=$1 AND user_id=$2", [
      nutritionId,
      req.userId,
    ]);
    if (own.rowCount === 0) {
      res.status(404).json({ error: "not-found" });
      return;
    }

    const aenderungen = Array.isArray(req.body?.components) ? req.body.components : [];
    const entfernt: string[] = Array.isArray(req.body?.entfernt) ? req.body.entfernt.map(String) : [];

    for (const id of entfernt) {
      await pool.query(
        "DELETE FROM nutrition_log_components WHERE nutrition_id=$1 AND id=$2",
        [nutritionId, id],
      );
    }

    /*
     * Mengenänderung skaliert linear.
     *
     * Die gespeicherten Werte gelten für `grams`. Bei einer neuen Menge wird
     * jede Nährwertangabe mit demselben Faktor verrechnet — so bleibt das
     * Verhältnis von kcal zu Makros erhalten.
     */
    for (const c of aenderungen) {
      if (!c?.id) continue;
      const roh = Number(c.grams);
      if (!Number.isFinite(roh) || roh <= 0) continue;
      const neu = Math.min(3000, roh);
      const row = await pool.query(
        "SELECT grams, kcal, protein_g, carbs_g, fat_g, fiber_g FROM nutrition_log_components WHERE id=$1 AND nutrition_id=$2",
        [String(c.id), nutritionId],
      );
      if (row.rowCount === 0) continue;
      const alt = row.rows[0];
      const altGrams = Number(alt.grams) || 0;
      if (altGrams <= 0) continue;
      const f = neu / altGrams;
      const runde = (v: unknown, stellen = 1) => {
        const n = Number(v);
        if (!Number.isFinite(n)) return 0;
        const p = Math.pow(10, stellen);
        return Math.round(n * f * p) / p;
      };
      await pool.query(
        `UPDATE nutrition_log_components
            SET grams=$1, kcal=$2, protein_g=$3, carbs_g=$4, fat_g=$5, fiber_g=$6, user_modified=true
          WHERE id=$7 AND nutrition_id=$8`,
        [
          Math.round(neu * 10) / 10,
          runde(alt.kcal, 0),
          runde(alt.protein_g),
          runde(alt.carbs_g),
          runde(alt.fat_g),
          alt.fiber_g != null ? runde(alt.fiber_g) : null,
          String(c.id),
          nutritionId,
        ],
      );
    }

    /* Gesamtwerte der Mahlzeit aus den verbliebenen Bestandteilen neu setzen. */
    const summe = await pool.query(
      `SELECT COALESCE(SUM(kcal),0) AS kcal, COALESCE(SUM(protein_g),0) AS protein,
              COALESCE(SUM(carbs_g),0) AS carbs, COALESCE(SUM(fat_g),0) AS fat,
              COALESCE(SUM(fiber_g),0) AS fiber, COALESCE(SUM(grams),0) AS grams, COUNT(*) AS anzahl
         FROM nutrition_log_components WHERE nutrition_id=$1`,
      [nutritionId],
    );
    const s = summe.rows[0] ?? {};
    const rest = Number(s.anzahl) || 0;

    if (rest === 0) {
      /* Alle Bestandteile entfernt: den Eintrag selbst löschen. */
      await pool.query("DELETE FROM nutrition WHERE id=$1 AND user_id=$2", [nutritionId, req.userId]);
      res.json({ ok: true, geloescht: true });
      return;
    }

    await pool.query(
      `UPDATE nutrition SET calories=$1, protein=$2, carbs=$3, fat=$4, total_fiber=$5, user_reviewed=true
        WHERE id=$6 AND user_id=$7`,
      [
        Math.round(Number(s.kcal) || 0),
        Math.round((Number(s.protein) || 0) * 10) / 10,
        Math.round((Number(s.carbs) || 0) * 10) / 10,
        Math.round((Number(s.fat) || 0) * 10) / 10,
        Math.round((Number(s.fiber) || 0) * 10) / 10,
        nutritionId,
        req.userId,
      ],
    );

    res.json({
      ok: true,
      gesamt: {
        kcal: Math.round(Number(s.kcal) || 0),
        protein: Math.round((Number(s.protein) || 0) * 10) / 10,
        carbs: Math.round((Number(s.carbs) || 0) * 10) / 10,
        fat: Math.round((Number(s.fat) || 0) * 10) / 10,
        grams: Math.round(Number(s.grams) || 0),
      },
      bestandteile: rest,
    });
  }));

  app.patch("/api/nutrition/:id", requireAuth, asyncRoute(async (req: AuthRequest, res) => {
    const { meal, category, calories, protein, carbs, fat, date, ingredients, quantity, unit } = req.body;
    const geprueft = validateLogEntry({ meal, calories, protein, carbs, fat, quantity });
    if (geprueft.ok === false) {
      res.status(400).json({
        error: "invalid-entry",
        message: geprueft.issues.find((i) => i.severity === "error")?.message ?? "Eintrag unplausibel.",
        issues: geprueft.issues,
      });
      return;
    }
    const eintrag = geprueft.value;
    const dateVal =
      typeof date === "string" ? (date.includes("T") ? date.split("T")[0] : date) : new Date().toISOString().split("T")[0];
    try {
      const result = await pool.query(
        `UPDATE nutrition SET
           meal=$1, category=$2, calories=$3, protein=$4, carbs=$5, fat=$6, date=$7,
           ingredients=$8::jsonb, quantity=$9, unit=$10
         WHERE id=$11 AND user_id=$12`,
        [
          eintrag.meal,
          category || "snack",
          eintrag.calories,
          eintrag.protein,
          eintrag.carbs,
          eintrag.fat,
          dateVal,
          JSON.stringify(ingredients ?? []),
          eintrag.quantity,
          unit ? String(unit) : null,
          req.params.id,
          req.userId,
        ],
      );
      if (result.rowCount === 0) return res.status(404).json({ error: "Not found" });
      res.json({ ok: true, issues: geprueft.issues });
    } catch (err) {
      console.error("nutrition PATCH:", err);
      res.status(500).json({ error: "update-failed" });
    }
  }));

  app.delete("/api/nutrition/:id", requireAuth, asyncRoute(async (req: AuthRequest, res) => {
    await pool.query("DELETE FROM nutrition WHERE id=$1 AND user_id=$2", [req.params.id, req.userId]);
    res.json({ ok: true });
  }));

  // ── Meal Templates ────────────────────────────────────────────────────────
  app.get("/api/meal-templates", requireAuth, asyncRoute(async (req: AuthRequest, res) => {
    const result = await pool.query(
      "SELECT * FROM meal_templates WHERE user_id=$1 ORDER BY created_at DESC",
      [req.userId]
    );
    res.json(result.rows.map(mapMealTemplate));
  }));

  app.post("/api/meal-templates", requireAuth, async (req: AuthRequest, res) => {
    /* Robustheits-Fix (Route-Smoke-Test): Fehler muessen antworten, nicht haengen. */
    try {
    const {
      name,
      category,
      ingredients,
      totalCalories,
      totalProtein,
      totalCarbs,
      totalFat,
      yieldsPortions,
      prepSteps,
      source,
      llmEstimateNutrients,
      nutrientsComputedCoverage,
    } = req.body as Record<string, any>;
    const yp = Math.max(1, Math.min(999, parseInt(String(yieldsPortions || 1), 10) || 1));
    const prepJson = JSON.stringify(Array.isArray(prepSteps) ? prepSteps : []);
    const llmEst =
      llmEstimateNutrients && typeof llmEstimateNutrients === "object"
        ? JSON.stringify(llmEstimateNutrients)
        : null;
    const cov =
      nutrientsComputedCoverage != null && nutrientsComputedCoverage !== ""
        ? Number(nutrientsComputedCoverage)
        : 0;
    const src = typeof source === "string" && source.trim() ? String(source).slice(0, 40) : "manual";
    await pool.query(
      `INSERT INTO meal_templates (
        user_id,name,category,ingredients,total_calories,total_protein,total_carbs,total_fat,yields_portions,
        prep_steps,llm_estimate_nutrients,nutrients_computed_coverage,source
      ) VALUES ($1,$2,$3,$4::jsonb,$5,$6,$7,$8,$9,$10::jsonb,$11::jsonb,$12,$13)`,
      [
        req.userId,
        name,
        category,
        JSON.stringify(ingredients || []),
        totalCalories || 0,
        totalProtein || 0,
        totalCarbs || 0,
        totalFat || 0,
        yp,
        prepJson,
        llmEst,
        cov,
        src,
      ],
    );
    res.json({ ok: true });
    } catch (err) {
      console.error("POST /api/meal-templates:", err);
      res.status(400).json({ error: "invalid-request" });
    }
  });

  app.patch("/api/meal-templates/:id", requireAuth, asyncRoute(async (req: AuthRequest, res) => {
    const body = req.body as Record<string, any>;
    const {
      name,
      category,
      ingredients,
      totalCalories,
      totalProtein,
      totalCarbs,
      totalFat,
      yieldsPortions,
      prepSteps,
      source,
      llmEstimateNutrients,
      nutrientsComputedCoverage,
    } = body;
    const yp = Math.max(1, Math.min(999, parseInt(String(yieldsPortions ?? 1), 10) || 1));
    const existing = await pool.query(
      "SELECT prep_steps, llm_estimate_nutrients, nutrients_computed_coverage, source FROM meal_templates WHERE id=$1 AND user_id=$2",
      [req.params.id, req.userId],
    );
    if (!existing.rows.length) return res.status(404).json({ error: "Template not found" });
    const row0 = existing.rows[0];
    const prepFinal = prepSteps != null ? JSON.stringify(prepSteps) : JSON.stringify(row0.prep_steps || []);
    const llmFinal =
      llmEstimateNutrients != null && typeof llmEstimateNutrients === "object"
        ? JSON.stringify(llmEstimateNutrients)
        : row0.llm_estimate_nutrients != null
          ? JSON.stringify(row0.llm_estimate_nutrients)
          : null;
    const covFinal =
      nutrientsComputedCoverage != null && nutrientsComputedCoverage !== ""
        ? Number(nutrientsComputedCoverage)
        : Number(row0.nutrients_computed_coverage ?? 0);
    const srcFinal =
      typeof source === "string" && source.trim()
        ? String(source).slice(0, 40)
        : String(row0.source || "manual");
    await pool.query(
      `UPDATE meal_templates SET
         name=$1, category=$2, ingredients=$3::jsonb,
         total_calories=$4, total_protein=$5, total_carbs=$6, total_fat=$7, yields_portions=$8,
         prep_steps=$9::jsonb, llm_estimate_nutrients=$10::jsonb, nutrients_computed_coverage=$11, source=$12
       WHERE id=$13 AND user_id=$14`,
      [
        name,
        category,
        JSON.stringify(ingredients || []),
        Number(totalCalories) || 0,
        Number(totalProtein) || 0,
        Number(totalCarbs) || 0,
        Number(totalFat) || 0,
        yp,
        prepFinal,
        llmFinal,
        covFinal,
        srcFinal,
        req.params.id,
        req.userId,
      ],
    );
    res.json({ ok: true });
  }));

  app.post("/api/meal-templates/ai-draft", requireAuth, asyncRoute(async (req: AuthRequest, res) => {
    const t0 = Date.now();
    let attempts = 0;
    let rawLast = "";
    try {
      if (!resolveAiCapabilities().enabled) {
        res.status(503).json({ error: "KI ist nicht konfiguriert (kein gültiger API-Key)." });
        return;
      }
      const { idea, allergies, yieldsPortions } = req.body as {
        idea?: string;
        allergies?: string;
        yieldsPortions?: number;
      };
      const ideaStr = String(idea || "").trim();
      if (!ideaStr) {
        res.status(400).json({ error: "idea required" });
        return;
      }
      const ypHint = yieldsPortions != null ? Number(yieldsPortions) : undefined;
      const ypHintNum = ypHint != null && Number.isFinite(ypHint) && ypHint > 0 ? ypHint : 4;
      const basePrompt = buildMealRecipeDraftPrompt(ideaStr, String(allergies || ""), ypHintNum);
      let repair = "";
      let parsed: import("../../mealRecipeZod").MealRecipeAiPayload | null = null;
      for (let attempt = 0; attempt < 3; attempt++) {
        attempts = attempt;
        const prompt = repair ? `${basePrompt}\n\nVALIDATOR REPAIR:\n${repair}` : basePrompt;
        rawLast = await completeMealAnalysis(prompt, undefined, { responseMode: "json_object", temperature: 0.35 });
        try {
          const j = parseJsonLoose(rawLast);
          const z = mealRecipeAiSchema.safeParse(j);
          if (!z.success) {
            repair = z.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ");
            continue;
          }
          parsed = z.data;
          repair = "";
          break;
        } catch (e: any) {
          repair = e?.message || String(e);
        }
      }
      if (!parsed) {
        await logMealAiRun(pool, {
          userId: req.userId!,
          endpoint: "POST /api/meal-templates/ai-draft",
          inputSummary: { idea: ideaStr },
          rawResponse: rawLast.slice(0, 120_000),
          zodOk: false,
          retries: attempts,
          latencyMs: Date.now() - t0,
          errorMessage: repair || "validation failed",
          refinementRound: 0,
        });
        res.status(500).json({ error: repair || "Meal AI validation failed" });
        return;
      }
      const yp = Math.max(1, Math.min(999, parsed.yields_portions ?? ypHint ?? 4));
      const ings = parsed.ingredients.map((i) => ({
        ...i,
        unresolved: i.unresolved ?? !i.foodId,
      }));
      const offResolver = await buildOffFoodResolverForIngredients(ings);
      const compute = computeMealTemplateNutritionForRecipe(ings, offResolver);
      const ins = await pool.query(
        `INSERT INTO meal_templates (
          user_id,name,category,ingredients,total_calories,total_protein,total_carbs,total_fat,yields_portions,
          prep_steps,llm_estimate_nutrients,nutrients_computed_coverage,source
        ) VALUES ($1,$2,$3,$4::jsonb,$5,$6,$7,$8,$9,$10::jsonb,$11::jsonb,$12,'ai_recipe') RETURNING *`,
        [
          req.userId,
          parsed.name,
          parsed.category || "meal",
          JSON.stringify(ings),
          compute.computed.calories,
          compute.computed.protein,
          compute.computed.carbs,
          compute.computed.fat,
          yp,
          JSON.stringify(parsed.prep_steps),
          parsed.llm_estimate_nutrients ? JSON.stringify(parsed.llm_estimate_nutrients) : null,
          compute.rowCoverage,
        ],
      );
      await logMealAiRun(pool, {
        userId: req.userId!,
        endpoint: "POST /api/meal-templates/ai-draft",
        inputSummary: { idea: ideaStr },
        rawResponse: rawLast.slice(0, 120_000),
        zodOk: true,
        retries: attempts,
        latencyMs: Date.now() - t0,
        errorMessage: null,
        refinementRound: 0,
      });
      res.json(mapMealTemplate(ins.rows[0]));
    } catch (e: any) {
      await logMealAiRun(pool, {
        userId: req.userId!,
        endpoint: "POST /api/meal-templates/ai-draft",
        inputSummary: { err: true },
        rawResponse: rawLast ? rawLast.slice(0, 120_000) : null,
        zodOk: false,
        retries: attempts,
        latencyMs: Date.now() - t0,
        errorMessage: e?.message ?? String(e),
        refinementRound: 0,
      });
      console.error("meal-templates ai-draft:", e);
      res.status(500).json({ error: e?.message || "AI draft failed" });
    }
  }));

  app.post("/api/meal-templates/ai-refine", requireAuth, asyncRoute(async (req: AuthRequest, res) => {
    const t0 = Date.now();
    let attempts = 0;
    let rawLast = "";
    try {
      if (!resolveAiCapabilities().enabled) {
        res.status(503).json({ error: "KI ist nicht konfiguriert (kein gültiger API-Key)." });
        return;
      }
      const { previousValid, userRefinement } = req.body as { previousValid?: unknown; userRefinement?: string };
      if (!previousValid || typeof userRefinement !== "string" || !userRefinement.trim()) {
        res.status(400).json({ error: "previousValid and userRefinement required" });
        return;
      }
      const base = buildMealRecipeRefinePrompt(
        userRefinement.trim(),
        JSON.stringify(previousValid, null, 2),
      );
      let repair = "";
      let parsed: import("../../mealRecipeZod").MealRecipeAiPayload | null = null;
      for (let attempt = 0; attempt < 3; attempt++) {
        attempts = attempt;
        const prompt = repair ? `${base}\nREPAIR: ${repair}` : base;
        rawLast = await completeMealAnalysis(prompt, undefined, { responseMode: "json_object", temperature: 0.35 });
        try {
          const j = parseJsonLoose(rawLast);
          const z = mealRecipeAiSchema.safeParse(j);
          if (!z.success) {
            repair = z.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ");
            continue;
          }
          parsed = z.data;
          repair = "";
          break;
        } catch (e: any) {
          repair = e?.message || String(e);
        }
      }
      if (!parsed) {
        await logMealAiRun(pool, {
          userId: req.userId!,
          endpoint: "POST /api/meal-templates/ai-refine",
          inputSummary: { userRefinement },
          rawResponse: rawLast.slice(0, 120_000),
          zodOk: false,
          retries: attempts,
          latencyMs: Date.now() - t0,
          errorMessage: repair || "validation failed",
          refinementRound: 1,
        });
        res.status(500).json({ error: repair || "Refine validation failed" });
        return;
      }
      const yp = Math.max(1, Math.min(999, parsed.yields_portions ?? 4));
      const ings = parsed.ingredients.map((i) => ({
        ...i,
        unresolved: i.unresolved ?? !i.foodId,
      }));
      const offResolver = await buildOffFoodResolverForIngredients(ings);
      const compute = computeMealTemplateNutritionForRecipe(ings, offResolver);
      const ins = await pool.query(
        `INSERT INTO meal_templates (
          user_id,name,category,ingredients,total_calories,total_protein,total_carbs,total_fat,yields_portions,
          prep_steps,llm_estimate_nutrients,nutrients_computed_coverage,source
        ) VALUES ($1,$2,$3,$4::jsonb,$5,$6,$7,$8,$9,$10::jsonb,$11::jsonb,$12,'ai_recipe') RETURNING *`,
        [
          req.userId,
          parsed.name,
          parsed.category || "meal",
          JSON.stringify(ings),
          compute.computed.calories,
          compute.computed.protein,
          compute.computed.carbs,
          compute.computed.fat,
          yp,
          JSON.stringify(parsed.prep_steps),
          parsed.llm_estimate_nutrients ? JSON.stringify(parsed.llm_estimate_nutrients) : null,
          compute.rowCoverage,
        ],
      );
      await logMealAiRun(pool, {
        userId: req.userId!,
        endpoint: "POST /api/meal-templates/ai-refine",
        inputSummary: { userRefinement },
        rawResponse: rawLast.slice(0, 120_000),
        zodOk: true,
        retries: attempts,
        latencyMs: Date.now() - t0,
        errorMessage: null,
        refinementRound: 1,
      });
      res.json(mapMealTemplate(ins.rows[0]));
    } catch (e: any) {
      await logMealAiRun(pool, {
        userId: req.userId!,
        endpoint: "POST /api/meal-templates/ai-refine",
        inputSummary: { err: true },
        rawResponse: rawLast ? rawLast.slice(0, 120_000) : null,
        zodOk: false,
        retries: attempts,
        latencyMs: Date.now() - t0,
        errorMessage: e?.message ?? String(e),
        refinementRound: 1,
      });
      console.error("meal-templates ai-refine:", e);
      res.status(500).json({ error: e?.message || "AI refine failed" });
    }
  }));

  app.delete("/api/meal-templates/:id", requireAuth, asyncRoute(async (req: AuthRequest, res) => {
    await pool.query("DELETE FROM meal_templates WHERE id=$1 AND user_id=$2", [req.params.id, req.userId]);
    res.json({ ok: true });
  }));

}

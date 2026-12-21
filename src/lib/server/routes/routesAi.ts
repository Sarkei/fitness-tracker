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
  rateLimitFenster,
  requireAdmin,
  requireAuth,
  resolveCatalogFoodById,
  type AdminMigrationJob,
  type AuthRequest,
} from "../serverFoundation";
import type { Express } from "express";

/**
 * Routen-Modul routesAi: aus server.ts extrahiert (Phase 0). Ordnung der Registrierung bleibt in startServer erhalten.
 * Route-Gardist prueft diese Routen mit.
 */
/** KI-Aufrufe kosten Geld und Zeit: 20 je 5 Minuten je IP. */
const aiLimiter = rateLimitFenster({ fensterMs: 5 * 60 * 1000, limit: 20 });

export function registerAiRoutes(app: Express): void {
  app.post("/api/ai/suggest-custom-food-draft", aiLimiter, requireAuth, asyncRoute(async (req: AuthRequest, res) => {
    const caps = resolveAiCapabilities();
    if (!caps.enabled) {
      res.status(503).json({ error: "KI ist nicht konfiguriert (kein gültiger API-Key)." });
      return;
    }
    const { query } = req.body as { query?: string };
    const q = (query ?? "").trim();
    if (!q || q.length > 240) {
      res.status(400).json({ error: "Produktname erforderlich (max. 240 Zeichen)." });
      return;
    }
    try {
      const prompt = buildSuggestCustomFoodDraftPrompt(q);
      const raw = await completeMealAnalysis(prompt, undefined, {
        temperature: 0.25,
        responseMode: "json_object",
      });
      const draft = parseCustomFoodDraftFromAi(raw, q);
      res.json({ draft });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "custom food draft failed";
      console.error("suggest-custom-food-draft:", err);
      res.status(500).json({ error: msg });
    }
  }));

  /** Tagesüberblick Ernährung — Freitext, keine Patient:innen-Diagnostik */
  app.post("/api/ai/daily-nutrition-review", aiLimiter, requireAuth, asyncRoute(async (req: AuthRequest, res) => {
    const caps = resolveAiCapabilities();
    if (!caps.enabled) {
      res.status(503).json({ error: "KI ist nicht konfiguriert (kein gültiger API-Key)." });
      return;
    }

    const fin = (x: unknown, fb = 0): number => {
      const n = typeof x === "number" ? x : parseFloat(String(x ?? ""));
      return Number.isFinite(n) ? n : fb;
    };

    const body = req.body as Record<string, unknown>;
    const locale = body.locale === "en" ? "en" : "de";
    const dateRaw = typeof body.date === "string" ? body.date.trim() : "";
    const date =
      /^\d{4}-\d{2}-\d{2}$/.test(dateRaw) ? dateRaw : new Date().toISOString().slice(0, 10);

    const adjustedCalorieTarget = Math.max(0, Math.round(fin(body.adjustedCalorieTarget, 0)));
    const baseCalorieTarget = Math.max(0, Math.round(fin(body.baseCalorieTarget, 0)));
    const activeBurnToday = Math.max(0, Math.round(fin(body.activeBurnToday, 0)));

    const tm = body.targetMacros as Record<string, unknown> | undefined;
    const targetMacros = {
      protein: Math.max(0, fin(tm?.protein, 0)),
      carbs: Math.max(0, fin(tm?.carbs, 0)),
      fat: Math.max(0, fin(tm?.fat, 0)),
    };

    const cons = body.consumed as Record<string, unknown> | undefined;
    const consumed = {
      calories: Math.max(0, Math.round(fin(cons?.calories, 0))),
      protein: Math.max(0, fin(cons?.protein, 0)),
      carbs: Math.max(0, fin(cons?.carbs, 0)),
      fat: Math.max(0, fin(cons?.fat, 0)),
    };

    const gt = body.goalType;
    const goalType =
      gt === "lose" || gt === "maintain" || gt === "gain" ? gt : "maintain";

    const mealsRaw = body.meals;
    type MealLine = {
      meal: string;
      category: string;
      calories: number;
      protein: number;
      carbs: number;
      fat: number;
    };
    const meals: MealLine[] = [];
    if (Array.isArray(mealsRaw)) {
      for (const row of mealsRaw.slice(0, 48)) {
        const o = row as Record<string, unknown>;
        const meal = String(o.meal ?? "").trim().slice(0, 220);
        if (!meal) continue;
        const cat = String(o.category ?? "snack").trim().slice(0, 24);
        meals.push({
          meal,
          category: cat,
          calories: Math.max(0, Math.round(fin(o.calories, 0))),
          protein: Math.round(fin(o.protein, 0) * 10) / 10,
          carbs: Math.round(fin(o.carbs, 0) * 10) / 10,
          fat: Math.round(fin(o.fat, 0) * 10) / 10,
        });
      }
    }

    if (meals.length === 0 && consumed.calories <= 0) {
      res.status(400).json({
        error: locale === "de" ? "Keine Einträge für diesen Tag." : "No entries for this day.",
      });
      return;
    }

    const macroKcal =
      4 * consumed.protein + 4 * consumed.carbs + 9 * consumed.fat;
    const pctP = macroKcal > 0 ? (4 * consumed.protein * 100) / macroKcal : 0;
    const pctC = macroKcal > 0 ? (4 * consumed.carbs * 100) / macroKcal : 0;
    const pctF = macroKcal > 0 ? (9 * consumed.fat * 100) / macroKcal : 0;

    const catDe: Record<string, string> = {
      breakfast: "Frühstück",
      lunch: "Mittagessen",
      dinner: "Abendessen",
      snack: "Snack",
    };
    const catEn: Record<string, string> = {
      breakfast: "Breakfast",
      lunch: "Lunch",
      dinner: "Dinner",
      snack: "Snack",
    };
    type CatAgg = {
      calories: number;
      protein: number;
      carbs: number;
      fat: number;
      count: number;
    };
    const byCategory = new Map<string, CatAgg>();
    for (const m of meals) {
      const key = String(m.category ?? "snack").toLowerCase().slice(0, 24) || "snack";
      const row = byCategory.get(key) ?? {
        calories: 0,
        protein: 0,
        carbs: 0,
        fat: 0,
        count: 0,
      };
      row.calories += m.calories;
      row.protein += m.protein;
      row.carbs += m.carbs;
      row.fat += m.fat;
      row.count += 1;
      byCategory.set(key, row);
    }
    const catOrder = ["breakfast", "lunch", "dinner", "snack"] as const;
    const restCats = [...byCategory.keys()].filter((c) => !catOrder.includes(c as (typeof catOrder)[number])).sort();
    const orderedCats = [
      ...catOrder.filter((c) => byCategory.has(c)),
      ...restCats,
    ];
    const fmtCatLines = (labels: Record<string, string>) =>
      orderedCats
        .map((c) => {
          const a = byCategory.get(c)!;
          const label = labels[c] ?? c;
          const p = Math.round(a.protein * 10) / 10;
          const cb = Math.round(a.carbs * 10) / 10;
          const f = Math.round(a.fat * 10) / 10;
          const n = a.count;
          return locale === "de"
            ? `- ${label}: ${a.calories} kcal; P ${p} g, KH ${cb} g, Fett ${f} g (${n} ${n === 1 ? "Eintrag" : "Einträge"})`
            : `- ${label}: ${a.calories} kcal; P ${p} g, C ${cb} g, F ${f} g (${n} ${n === 1 ? "entry" : "entries"})`;
        })
        .join("\n");
    const mealCategorySummary = fmtCatLines(locale === "de" ? catDe : catEn);

    const goalExplainDe =
      goalType === "lose"
        ? "Gewicht reduzieren / Defizit"
        : goalType === "gain"
          ? "Gewicht zunehmen / Aufbau"
          : "Gewicht halten / Erhalt";

    const goalExplainEn =
      goalType === "lose"
        ? "weight loss / caloric deficit"
        : goalType === "gain"
          ? "muscle gain / surplus"
          : "maintenance";

    const reviewVars = {
      goalExplain: locale === "de" ? goalExplainDe : goalExplainEn,
      date,
      adjustedCalorieTarget: String(adjustedCalorieTarget),
      baseCalorieTarget: String(baseCalorieTarget),
      activeBurnToday: String(activeBurnToday),
      targetProtein: String(targetMacros.protein),
      targetCarbs: String(targetMacros.carbs),
      targetFat: String(targetMacros.fat),
      consumedCalories: String(consumed.calories),
      consumedProtein: String(Math.round(consumed.protein * 10) / 10),
      consumedCarbs: String(Math.round(consumed.carbs * 10) / 10),
      consumedFat: String(Math.round(consumed.fat * 10) / 10),
      pctProtein: pctP.toFixed(0),
      pctCarbs: pctC.toFixed(0),
      pctFat: pctF.toFixed(0),
      mealCategorySummary:
        mealCategorySummary ||
        (locale === "de"
          ? "(noch keine Kategorie-Summen — nur Gesamtwerte oben)"
          : "(no per-category totals yet — use the day totals above)"),
    };
    const prompt = buildDailyNutritionReviewPrompt(locale, reviewVars);

    /** Entfernt Markdown-Reste (*, **, __, `, #), die Modelle oft einstreuen. */
    function stripMdNutAiText(t: string): string {
      return t
        .replace(/\r\n/g, "\n")
        .split("\n")
        .map((line) => {
          let s = line.trim();
          if (/^(Note|Hinweis|Disclaimer)\s*:/i.test(s)) return "";
          if (/^general information only/i.test(s)) return "";
          s = s.replace(/\*\*+/g, "");
          s = s.replace(/\*+/g, "");
          s = s.replace(/_+/g, "");
          s = s.replace(/`+/g, "");
          s = s.replace(/^#+\s*/, "");
          return s.trim();
        })
        .filter((l) => l.length > 0)
        .join("\n");
    }

    /** Tages-Feedback: Gut/Watch/Tipp + Stichpunkte; Disclaimer/Note entfernen; Länge begrenzen. */
    function normalizeDailyNutritionReviewText(raw: string, loc: "de" | "en"): string {
      let s = stripMdNutAiText(String(raw ?? "").trim());
      const linesIn = s.split("\n").map((l) => l.trim());
      const lines: string[] = [];
      let skipRest = false;
      for (const line of linesIn) {
        if (!line) continue;
        if (/^(Note|Hinweis|Disclaimer)\s*:/i.test(line)) {
          skipRest = true;
          continue;
        }
        if (/^general information only/i.test(line)) {
          skipRest = true;
          continue;
        }
        if (skipRest) continue;
        lines.push(line);
      }
      s = lines.join("\n").trim();
      const marker = loc === "de" ? "Gut:" : "Good:";
      const idx = s.indexOf(marker);
      if (idx > 0) s = s.slice(idx).trim();
      const maxChars = 900;
      if (s.length <= maxChars) return s;
      const cut = s.slice(0, maxChars);
      const lastNl = cut.lastIndexOf("\n");
      if (lastNl > maxChars * 0.35) return cut.slice(0, lastNl).trim();
      return `${cut.replace(/\s+\S*$/, "").trim()}…`;
    }

    try {
      const raw = await completeMealAnalysis(prompt, undefined, {
        temperature: 0.35,
        responseMode: "text",
      });
      const text = normalizeDailyNutritionReviewText(raw, locale);
      if (!text) {
        res.status(500).json({ error: "Leere KI-Antwort." });
        return;
      }
      res.json({ text });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "daily nutrition review failed";
      console.error("daily-nutrition-review:", err);
      const resourceExhausted =
        /resource_exhausted|spending cap|quota|429/i.test(msg);
      if (resourceExhausted) {
        res.status(503).json({
          error:
            locale === "de"
              ? "KI-Limit erreicht. Bitte später erneut versuchen oder in Admin auf Mistral umstellen."
              : "AI quota reached. Please try again later or switch to Mistral in admin.",
        });
        return;
      }
      res.status(500).json({ error: msg });
    }
  }));

  app.post("/api/ai/generate-workout-template", aiLimiter, requireAuth, asyncRoute(async (req: AuthRequest, res) => {
    const caps = resolveAiCapabilities();
    if (!caps.enabled) {
      res.status(503).json({ error: "KI ist nicht konfiguriert (kein gültiger API-Key)." });
      return;
    }
    const body = req.body as {
      equipment?: string[];
      duration?: number;
      type?: string;
      specialRequests?: string;
    };
    const equipment = Array.isArray(body.equipment) ? body.equipment : [];
    const duration = typeof body.duration === "number" ? body.duration : 60;
    const type = body.type === "Cardio" || body.type === "Hybrid" ? body.type : "Strength";
    const equipmentList = equipment.length > 0 ? equipment.join(", ") : "bodyweight only";
    const exerciseCatalog = await formatExerciseDbForCoachPromptAsync();
    const exerciseKeyBlock = exerciseCatalog.trim()
      ? `

ALLOWED exerciseKey values (prefer exact keys from this catalog; format edb_<id>):
${exerciseCatalog}
`
      : "";

    const prompt = buildWorkoutTemplateGeneratePrompt({
      workoutType: type,
      equipmentList,
      duration: String(duration),
      specialRequestsBlock: body.specialRequests
        ? `- Special requests: ${body.specialRequests}`
        : "",
      exerciseKeyBlock,
    });

    try {
      let rawLast = "";
      let parsed: import("../../coach/workoutTemplateZod").WorkoutTemplateAiPayload | null = null;
      let repair = "";
      for (let attempt = 0; attempt < 3; attempt++) {
        const p = repair ? `${prompt}\n\nJSON repair: ${repair}` : prompt;
        rawLast = await completeWorkoutTemplateJson(p);
        try {
          const j = parseJsonLoose(rawLast);
          const z = workoutTemplateAiSchema.safeParse(j);
          if (!z.success) {
            repair = z.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ");
            continue;
          }
          parsed = z.data;
          break;
        } catch (e: unknown) {
          repair = e instanceof Error ? e.message : String(e);
        }
      }
      if (!parsed) {
        res.status(500).json({ error: repair || "Could not parse AI workout response" });
        return;
      }
      res.json({
        name: parsed.name,
        type: parsed.type,
        description: parsed.description,
        exercises: parsed.exercises,
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Workout generation failed";
      console.error("generate-workout-template:", err);
      res.status(500).json({ error: msg });
    }
  }));

  // ── Auth ──────────────────────────────────────────────────────────────────
  /*
   * Brute-Force-Bremse für die Auth-Routen. Bewusst ohne Zusatzpaket: ein
   * Map-Zähler je IP und E-Mail reicht, läuft im Prozess und kostet nichts.
   * Für den Login zählt zusätzlich die E-Mail, damit verteilte Versuche gegen
   * dasselbe Konto nicht durchrutschen.
   */
}

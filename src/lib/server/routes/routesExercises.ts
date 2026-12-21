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
 * Routen-Modul routesExercises: aus server.ts extrahiert (Phase 0). Ordnung der Registrierung bleibt in startServer erhalten.
 * Route-Gardist prueft diese Routen mit.
 */
export function registerExercisesRoutes(app: Express): void {
  app.get("/api/exercises/status", requireAuth, (_req, res) => {
    const d = getExerciseDbEnvDiagnostics();
    res.json({
      configured: d.configured,
      source: d.source,
      host: d.host,
    });
  });

  app.get("/api/exercises/filters", requireAuth, async (_req, res) => {
    try {
      const lists = await fetchExerciseDbFilterLists();
      res.json(lists);
    } catch (err) {
      console.error("ExerciseDB filters:", err);
      res.status(502).json({ error: "exercisedb-fetch-failed" });
    }
  });

  app.get("/api/exercises/search", requireAuth, asyncRoute(async (req, res) => {
    if (!isExerciseDbConfigured()) {
      res.status(503).json({ error: "exercisedb-not-configured", exercises: [] });
      return;
    }
    const q = String(req.query.q ?? "").trim();
    const muscle = String(req.query.muscle ?? "all");
    const limit = Math.min(50, Math.max(1, parseInt(String(req.query.limit ?? "24"), 10) || 24));
    try {
      const exercises = await searchExerciseDbCatalog({
        query: q,
        muscle: muscle as import("../../exerciseLibrary").LibraryMuscleFilterId,
        limit,
      });
      res.json({ exercises });
    } catch (err) {
      console.error("ExerciseDB search:", err);
      const code =
        err && typeof err === "object" && "code" in err && (err as { code?: string }).code === "rate_limited"
          ? "exercisedb-rate-limited"
          : "exercisedb-fetch-failed";
      res.status(502).json({ error: code });
    }
  }));

  app.get("/api/exercises/similar", requireAuth, asyncRoute(async (req, res) => {
    if (!isExerciseDbConfigured()) {
      res.status(503).json({ error: "exercisedb-not-configured", exercises: [] });
      return;
    }
    const key = String(req.query.key ?? req.query.exerciseKey ?? "").trim();
    const limit = Math.min(20, Math.max(1, parseInt(String(req.query.limit ?? "12"), 10) || 12));
    if (!key) {
      res.status(400).json({ error: "missing-key" });
      return;
    }
    try {
      const exercises = await findSimilarExercises(key, limit);
      res.json({ exercises });
    } catch (err) {
      console.error("ExerciseDB similar:", err);
      res.status(502).json({ error: "exercisedb-fetch-failed" });
    }
  }));

  app.get("/api/exercises/media", requireAuth, asyncRoute(async (req, res) => {
    const raw = String(req.query.url ?? "").trim();
    if (!raw) {
      res.status(400).json({ error: "missing-url" });
      return;
    }
    let parsed: URL;
    try {
      parsed = new URL(raw);
    } catch {
      res.status(400).json({ error: "invalid-url" });
      return;
    }
    const hostOk =
      parsed.hostname === "cdn.exercisedb.dev" ||
      parsed.hostname.endsWith(".cdn.exercisedb.dev") ||
      parsed.hostname === "static.exercisedb.dev" ||
      parsed.hostname.endsWith(".static.exercisedb.dev");
    if (!hostOk || parsed.protocol !== "https:") {
      res.status(400).json({ error: "host-not-allowed" });
      return;
    }
    try {
      const upstream = await fetch(parsed.toString(), {
        headers: { Accept: "image/*,video/*,*/*" },
      });
      if (!upstream.ok) {
        res.status(upstream.status).end();
        return;
      }
      const ct = upstream.headers.get("content-type");
      if (ct) res.setHeader("Content-Type", ct);
      res.setHeader("Cache-Control", "public, max-age=86400");
      const buf = Buffer.from(await upstream.arrayBuffer());
      res.send(buf);
    } catch (err) {
      console.error("Exercise media proxy:", err);
      res.status(502).json({ error: "media-proxy-failed" });
    }
  }));

  /**
   * Übungs-Historie: frühere Sätze zu einer Übung.
   *
   * Grundlage ist das JSONB-Feld `workouts.exercises` — dort liegt je Übung
   * `exerciseKey` und ein `sets`-Array mit `reps`, `weight`, `completed`.
   * Damit lässt sich zeigen, mit wie viel Gewicht man zuletzt trainiert hat,
   * ohne eine eigene Tabelle zu brauchen.
   */
  app.get("/api/exercises/history", requireAuth, async (req: AuthRequest, res) => {
    try {
      const key = String(req.query.key ?? "").trim();
      const name = String(req.query.name ?? "").trim().toLowerCase();
      const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 12));
      if (!key && !name) {
        res.status(400).json({ error: "key oder name angeben." });
        return;
      }

      const r = await pool.query(
        `SELECT id, name AS workout_name, date, exercises
           FROM workouts
          WHERE user_id = $1
          ORDER BY date DESC, created_at DESC
          LIMIT 300`,
        [req.userId],
      );

      type Satz = { reps?: number | string; weight?: number | string; completed?: boolean };
      type Eintrag = {
        date: string;
        workout: string;
        workoutId: string;
        saetze: Array<{ reps: number | null; weight: number | null }>;
        bestesGewicht: number | null;
        volumen: number;
        estimiertesMax: number | null;
      };

      const verlauf: Eintrag[] = [];

      for (const row of r.rows as Array<{
        id: string;
        workout_name: string;
        date: string;
        exercises: unknown;
      }>) {
        const liste = Array.isArray(row.exercises) ? row.exercises : [];
        for (const roh of liste as Array<Record<string, unknown>>) {
          const eKey = String(roh.exerciseKey ?? "").trim();
          const eName = String(roh.name ?? "").trim().toLowerCase();
          const passt = key ? eKey === key : eName === name;
          if (!passt) continue;

          const sets = Array.isArray(roh.sets) ? (roh.sets as Satz[]) : [];
          const saetze = sets
            .map((s) => ({
              reps: s.reps != null ? Number(s.reps) : null,
              weight: s.weight != null ? Number(s.weight) : null,
            }))
            .filter((s) => Number.isFinite(s.reps) && (s.reps ?? 0) > 0);

          if (!saetze.length) continue;

          const gewichte = saetze.map((s) => s.weight ?? 0);
          const volumen = saetze.reduce((a, s) => a + (s.weight ?? 0) * (s.reps ?? 0), 0);
          // Epley-Formel als Vergleichswert: geschätztes Ein-Wiederholungs-Maximum.
          const bestes = saetze
            .map((s) => ((s.weight ?? 0) * (1 + (s.reps ?? 0) / 30)))
            .reduce((a, b) => Math.max(a, b), 0);

          // date kommt als JS-Date-String ("Fri Nov 20 2026…") — auf ISO kuerzen.
          const alsDatum = new Date(row.date);
          const isoDatum = Number.isNaN(alsDatum.getTime())
            ? String(row.date).slice(0, 10)
            : alsDatum.toISOString().slice(0, 10);

          verlauf.push({
            date: isoDatum,
            workout: row.workout_name,
            workoutId: row.id,
            saetze,
            bestesGewicht: Math.max(...gewichte) || null,
            volumen: Math.round(volumen * 10) / 10,
            estimiertesMax: bestes > 0 ? Math.round(bestes * 10) / 10 : null,
          });
          break; // pro Workout nur ein Eintrag je Übung
        }
        if (verlauf.length >= limit) break;
      }

      res.json({
        key: key || null,
        name: name || null,
        anzahl: verlauf.length,
        verlauf,
        /** Höchstes Gewicht über den ganzen Verlauf. */
        rekord: verlauf.reduce<number | null>(
          (a, e) => (e.bestesGewicht != null && (a == null || e.bestesGewicht > a) ? e.bestesGewicht : a),
          null,
        ),
        /** Bestes geschätztes Maximum. */
        rekordMax: verlauf.reduce<number | null>(
          (a, e) => (e.estimiertesMax != null && (a == null || e.estimiertesMax > a) ? e.estimiertesMax : a),
          null,
        ),
      });
    } catch (err: unknown) {
      res.status(500).json({ error: err instanceof Error ? err.message : "history failed" });
    }
  });

  app.get("/api/exercises/:id", requireAuth, asyncRoute(async (req, res) => {
    if (!isExerciseDbConfigured()) {
      res.status(503).json({ error: "exercisedb-not-configured" });
      return;
    }
    const id = String(req.params.id ?? "").replace(/^edb_/, "").trim();
    if (!id) {
      res.status(400).json({ error: "invalid-id" });
      return;
    }
    try {
      const exercise = await fetchExerciseDbById(id);
      if (!exercise) {
        res.status(404).json({ error: "exercise-not-found" });
        return;
      }
      res.json({ exercise });
    } catch (err) {
      console.error("ExerciseDB detail:", err);
      res.status(502).json({ error: "exercisedb-fetch-failed" });
    }
  }));

}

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
} from "../serverFoundation";
import type { Express } from "express";

/**
 * Routen-Modul routesTrainings: aus server.ts extrahiert (Phase 0). Registrierungsreihenfolge bleibt in startServer erhalten.
 */
export function registerTrainingsRoutes(app: Express): void {
  app.get("/api/trainings", requireAuth, async (req: AuthRequest, res) => {
    try {
      const r = await pool.query(
        `SELECT id, name, art, notiz, inhalt, dauer_min, created_at, updated_at
           FROM trainings WHERE user_id = $1 ORDER BY created_at DESC`,
        [req.userId!],
      );
      res.json({ trainings: r.rows });
    } catch (err: unknown) {
      res.status(500).json({ error: err instanceof Error ? err.message : "load failed" });
    }
  });

  app.post("/api/trainings", requireAuth, async (req: AuthRequest, res) => {
    try {
      const name = String(req.body?.name ?? "").trim();
      if (!name) {
        res.status(400).json({ error: "Name fehlt." });
        return;
      }
      const art = String(req.body?.art ?? "gym").slice(0, 24);
      const inhalt = req.body?.inhalt ?? {};
      const dauer = req.body?.dauerMin != null ? Number(req.body.dauerMin) : null;
      const r = await pool.query(
        `INSERT INTO trainings (user_id, name, art, notiz, inhalt, dauer_min)
         VALUES ($1,$2,$3,$4,$5,$6)
         RETURNING id, name, art, notiz, inhalt, dauer_min, created_at, updated_at`,
        [req.userId!, name, art, req.body?.notiz ?? null, inhalt, dauer],
      );
      res.status(201).json({ training: r.rows[0] });
    } catch (err: unknown) {
      res.status(500).json({ error: err instanceof Error ? err.message : "save failed" });
    }
  });

  app.put("/api/trainings/:id", requireAuth, async (req: AuthRequest, res) => {
    try {
      const r = await pool.query(
        `UPDATE trainings
            SET name = COALESCE($3, name),
                art = COALESCE($4, art),
                notiz = COALESCE($5, notiz),
                inhalt = COALESCE($6, inhalt),
                dauer_min = COALESCE($7, dauer_min),
                updated_at = NOW()
          WHERE id = $1 AND user_id = $2
          RETURNING id, name, art, notiz, inhalt, dauer_min, created_at, updated_at`,
        [
          req.params.id,
          req.userId!,
          req.body?.name ?? null,
          req.body?.art ?? null,
          req.body?.notiz ?? null,
          req.body?.inhalt ?? null,
          req.body?.dauerMin ?? null,
        ],
      );
      if (!r.rowCount) {
        res.status(404).json({ error: "Training nicht gefunden." });
        return;
      }
      res.json({ training: r.rows[0] });
    } catch (err: unknown) {
      res.status(500).json({ error: err instanceof Error ? err.message : "save failed" });
    }
  });

  app.delete("/api/trainings/:id", requireAuth, async (req: AuthRequest, res) => {
    try {
      await pool.query(`DELETE FROM trainings WHERE id = $1 AND user_id = $2`, [
        req.params.id,
        req.userId!,
      ]);
      res.json({ ok: true });
    } catch (err: unknown) {
      res.status(500).json({ error: err instanceof Error ? err.message : "delete failed" });
    }
  });

  /**
   * Wochenplan wiederholen.
   *
   * Der Plan ist ein Muster Montag–Sonntag: Sobald eine Woche leer ist, wird das
   * Muster der letzten gefüllten Woche auf denselben Wochentag der aktuellen
   * Woche kopiert. Damit muss niemand Wochen durchklicken oder kopieren — der
   * Plan läuft weiter, bis er geändert wird.
   */
  async function wiederholeWochenplan(userId: number, von: string, bis: string): Promise<void> {
    if (!von) return;
    const vorhanden = await pool.query(
      `SELECT 1 FROM trainings_plan WHERE user_id = $1 AND datum BETWEEN $2::date AND COALESCE($3::date, $2::date) LIMIT 1`,
      [userId, von, bis || von],
    );
    if (vorhanden.rowCount) return;

    /* Letzte gefüllte Woche vor dem Zeitraum — daraus wird das Muster geholt. */
    const quelle = await pool.query(
      `WITH letzte AS (
         SELECT date_trunc('week', max(datum))::date AS montag
           FROM trainings_plan
          WHERE user_id = $1 AND datum < $2::date
       )
       SELECT p.trainings_id, p.reihenfolge,
              (p.datum - letzte.montag) AS tag_offset
         FROM trainings_plan p, letzte
        WHERE p.user_id = $1
          AND letzte.montag IS NOT NULL
          AND p.datum >= letzte.montag
          AND p.datum < letzte.montag + 7`,
      [userId, von],
    );
    if (!quelle.rowCount) return;

    for (const z of quelle.rows as Array<{ trainings_id: string; reihenfolge: number; tag_offset: number }>) {
      await pool.query(
        `INSERT INTO trainings_plan (user_id, trainings_id, datum, reihenfolge)
         VALUES ($1, $2, date_trunc('week', $3::date)::date + $4::int, $5)
         ON CONFLICT (user_id, trainings_id, datum) DO NOTHING`,
        [userId, z.trainings_id, von, z.tag_offset, z.reihenfolge],
      );
    }
  }

  /** Plan-Eintraege eines Zeitraums (Standard: aktuelle Woche ab Montag). */
  app.get("/api/trainings/plan", requireAuth, async (req: AuthRequest, res) => {
    try {
      const von = String(req.query.von ?? "");
      const bis = String(req.query.bis ?? "");
      /* Woche leer? Dann das Wochenmuster übernehmen, damit der Plan weiterläuft. */
      await wiederholeWochenplan(req.userId!, von, bis);
      const r = await pool.query(
        `SELECT p.id, p.datum::text AS datum, p.reihenfolge,
                t.id AS trainings_id, t.name, t.art, t.inhalt, t.dauer_min
           FROM trainings_plan p
           JOIN trainings t ON t.id = p.trainings_id
          WHERE p.user_id = $1
            AND ($2::date IS NULL OR p.datum >= $2::date)
            AND ($3::date IS NULL OR p.datum <= $3::date)
          ORDER BY p.datum, p.reihenfolge`,
        [req.userId!, von || null, bis || null],
      );
      res.json({ eintraege: r.rows });
    } catch (err: unknown) {
      res.status(500).json({ error: err instanceof Error ? err.message : "load failed" });
    }
  });

  /** Workout auf einen Tag legen — auch mehrere. */
  app.post("/api/trainings/plan", requireAuth, async (req: AuthRequest, res) => {
    try {
      const trainingsId = String(req.body?.trainingsId ?? "");
      const datum = String(req.body?.datum ?? "");
      if (!trainingsId || !datum) {
        res.status(400).json({ error: "Training und Datum noetig." });
        return;
      }
      // Eigentuemer pruefen — fremde Vorlagen darf man nicht einplanen.
      const eigner = await pool.query(
        `SELECT 1 FROM trainings WHERE id = $1 AND user_id = $2`,
        [trainingsId, req.userId!],
      );
      if (!eigner.rowCount) {
        res.status(404).json({ error: "Training nicht gefunden." });
        return;
      }
      const r = await pool.query(
        `INSERT INTO trainings_plan (user_id, trainings_id, datum, reihenfolge)
         VALUES ($1,$2,$3::date,
                 COALESCE((SELECT MAX(reihenfolge)+1 FROM trainings_plan
                            WHERE user_id = $1 AND datum = $3::date), 0))
         ON CONFLICT (user_id, trainings_id, datum) DO NOTHING
         RETURNING id, datum::text AS datum, reihenfolge`,
        [req.userId!, trainingsId, datum],
      );
      res.status(201).json({ eintrag: r.rows[0] ?? null });
    } catch (err: unknown) {
      res.status(500).json({ error: err instanceof Error ? err.message : "save failed" });
    }
  });

  app.delete("/api/trainings/plan/:id", requireAuth, async (req: AuthRequest, res) => {
    try {
      await pool.query(`DELETE FROM trainings_plan WHERE id = $1 AND user_id = $2`, [
        req.params.id,
        req.userId!,
      ]);
      res.json({ ok: true });
    } catch (err: unknown) {
      res.status(500).json({ error: err instanceof Error ? err.message : "delete failed" });
    }
  });

  /**
   * Aktivitäten — ausschließlich aus der Datenbank.
   *
   * Tims Vorgabe: „über die garmin api soll quasi nur zusätzliche werte in die
   * Datenbank kommen aber alles in der app soll direkt auf die datenbankwerte
   * zugreifen … damit alle daten instant überall zu sehen sind und ich keine
   * lade screens habe."
   *
   * Vorher holte dieser Endpunkt bei veraltetem Stand selbst bei Garmin — das
   * dauerte Sekunden und die Liste war leer, solange es lief. Zusätzlich stand
   * in der Prüfung nur `apiKey`, im Login-Betrieb also immer „nicht verbunden":
   * Die Uhr-Einheiten fehlten auf der Trainingsseite komplett.
   *
   * Jetzt: nur `garmin_activities` lesen. Gefüllt wird die Tabelle vom
   * Hintergrund-Takt und vom Abgleich.
   */
}

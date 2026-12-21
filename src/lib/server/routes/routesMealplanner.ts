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
  rateLimitFenster,
  requireAuth,
  resolveCatalogFoodById,
  type AdminMigrationJob,
  type AuthRequest,
} from "../serverFoundation";
import type { Express } from "express";

/**
 * Routen-Modul routesMealplanner: aus server.ts extrahiert (Phase 0). Registrierungsreihenfolge bleibt in startServer erhalten.
 */
/** Oeffentlicher Mealplanner-Webhook: 60 je 5 Minuten je IP. */
const mealplannerWebhookLimiter = rateLimitFenster({ fensterMs: 5 * 60 * 1000, limit: 60 });

export function registerMealplannerRoutes(app: Express): void {
  app.get("/api/integrations/mealplanner", requireAuth, async (req: AuthRequest, res) => {
    try {
      const r = await pool.query("SELECT profile_extras FROM users WHERE id=$1", [req.userId]);
      const extras = (r.rows[0]?.profile_extras || {}) as Record<string, unknown>;
      const mp = (extras.mealplanner || {}) as {
        baseUrl?: string;
        code?: string;
        connectedAt?: string;
        householdName?: string;
        lastError?: string;
        lastSync?: string;
      };
      res.json({
        connected: Boolean(mp.code && mp.baseUrl),
        baseUrl: mp.baseUrl ?? "https://meal-planner.nas-timgreen.com",
        householdName: mp.householdName ?? null,
        connectedAt: mp.connectedAt ?? null,
        lastSync: mp.lastSync ?? null,
        lastError: mp.lastError ?? null,
        // Der Code selbst wird nie ausgeliefert — nur ob einer gesetzt ist.
        hasCode: Boolean(mp.code),
      });
    } catch (err: unknown) {
      res.status(500).json({ error: err instanceof Error ? err.message : "load failed" });
    }
  });

  app.post("/api/integrations/mealplanner/connect", requireAuth, async (req: AuthRequest, res) => {
    try {
      const code = String(req.body?.code ?? "").trim();
      const baseUrl = String(req.body?.baseUrl ?? "https://meal-planner.nas-timgreen.com")
        .trim()
        .replace(/\/$/, "");
      if (!code) {
        res.status(400).json({ error: "Kopplungscode fehlt." });
        return;
      }
      if (!/^https?:\/\//.test(baseUrl)) {
        res.status(400).json({ error: "Adresse muss mit http:// oder https:// beginnen." });
        return;
      }

      // Erst prüfen, dann speichern — ein falscher Code landet nicht in der DB.
      // Die eigene Adresse geht mit: der Mealplanner meldet Planänderungen dorthin.
      const callbackUrl = String(req.body?.callbackUrl ?? "").trim();
      const pruefUrl = new URL(`${baseUrl}/api/connect/${encodeURIComponent(code)}`);
      if (callbackUrl && /^https?:\/\//.test(callbackUrl)) {
        pruefUrl.searchParams.set("callback", callbackUrl);
        pruefUrl.searchParams.set("app", "Fitness-Tracker");
      }
      const pruefung = await fetch(pruefUrl, {
        headers: { Accept: "application/json" },
        signal: AbortSignal.timeout(15_000),
      });
      if (!pruefung.ok) {
        const text = await pruefung.text().catch(() => "");
        let meldung = `Mealplanner antwortete mit ${pruefung.status}.`;
        try {
          const j = JSON.parse(text) as { message?: string };
          if (j.message) meldung = j.message;
        } catch {
          /* Klartext-Antwort */
        }
        res.status(400).json({ error: meldung });
        return;
      }
      const daten = (await pruefung.json()) as { householdName?: string; code?: string };

      await pool.query(
        `UPDATE users
            SET profile_extras = COALESCE(profile_extras,'{}'::jsonb)
                || jsonb_build_object('mealplanner', $2::jsonb),
                updated_at = NOW()
          WHERE id=$1`,
        [
          req.userId,
          JSON.stringify({
            baseUrl,
            code,
            connectedAt: new Date().toISOString(),
            householdName: daten.householdName ?? null,
          }),
        ],
      );
      res.json({ ok: true, householdName: daten.householdName ?? null });
    } catch (err: unknown) {
      res.status(500).json({
        error:
          err instanceof Error && err.name === "TimeoutError"
            ? "Der Mealplanner hat nicht rechtzeitig geantwortet."
            : err instanceof Error
              ? err.message
              : "Verbindung fehlgeschlagen.",
      });
    }
  });

  app.delete("/api/integrations/mealplanner", requireAuth, async (req: AuthRequest, res) => {
    try {
      await pool.query(
        `UPDATE users SET profile_extras = profile_extras - 'mealplanner', updated_at=NOW() WHERE id=$1`,
        [req.userId],
      );
      res.json({ ok: true });
    } catch (err: unknown) {
      res.status(500).json({ error: err instanceof Error ? err.message : "disconnect failed" });
    }
  });

  /** Wochenplan aus dem Mealplanner für die Coach-Ansicht. */
  app.get("/api/integrations/mealplanner/week", requireAuth, async (req: AuthRequest, res) => {
    try {
      const r = await pool.query("SELECT profile_extras FROM users WHERE id=$1", [req.userId]);
      const extras = (r.rows[0]?.profile_extras || {}) as Record<string, unknown>;
      const mp = (extras.mealplanner || {}) as { baseUrl?: string; code?: string };
      if (!mp.code || !mp.baseUrl) {
        res.status(400).json({ error: "Mealplanner ist nicht verbunden." });
        return;
      }
      /*
       * Der Mealplanner stellt fuer Kopplungen den Endpunkt
       * /api/connect/<code>/week bereit — der Code ist der Schluessel,
       * kein JWT. `w` ist der Wochenstart (Montag), ohne Angabe nimmt der
       * Mealplanner die laufende Woche.
       */
      const code = encodeURIComponent(mp.code);
      const antwort = await fetch(`${mp.baseUrl}/api/connect/${code}/week`, {
        headers: { Accept: "application/json" },
        signal: AbortSignal.timeout(20_000),
      });
      if (!antwort.ok) {
        res.status(antwort.status).json({ error: "Mealplanner lieferte keine Wochendaten." });
        return;
      }
      res.json(await antwort.json());
    } catch (err: unknown) {
      res.status(500).json({ error: err instanceof Error ? err.message : "week failed" });
    }
  });

  /**
   * Rezeptdetails aus dem Mealplanner (Zutaten, Zubereitung) für die Detailkarte
   * in der Schnellerfassung.
   */
  app.get("/api/integrations/mealplanner/recipe/:id", requireAuth, async (req: AuthRequest, res) => {
    try {
      const r = await pool.query("SELECT profile_extras FROM users WHERE id=$1", [req.userId]);
      const extras = (r.rows[0]?.profile_extras || {}) as Record<string, unknown>;
      const mp = (extras.mealplanner || {}) as { baseUrl?: string; code?: string };
      if (!mp.code || !mp.baseUrl) {
        res.status(400).json({ error: "Mealplanner ist nicht verbunden." });
        return;
      }
      const antwort = await fetch(
        `${mp.baseUrl}/api/connect/${encodeURIComponent(mp.code)}/recipe/${encodeURIComponent(String(req.params.id))}`,
        { headers: { Accept: "application/json" }, signal: AbortSignal.timeout(15_000) },
      );
      if (!antwort.ok) {
        res.status(antwort.status).json({ error: "Rezept konnte nicht geladen werden." });
        return;
      }
      res.json(await antwort.json());
    } catch (err: unknown) {
      res.status(500).json({ error: err instanceof Error ? err.message : "recipe failed" });
    }
  });

  /**
   * Sofort-Abgleich: der Mealplanner ruft diesen Endpunkt bei jeder Planänderung.
   *
   * Öffentlich erreichbar, weil der Mealplanner kein Fitness-Tracker-Token hat.
   * Missbrauch ist begrenzt: die Antwort enthält keine Daten, es wird nur der
   * Wochenplan des betroffenen Codes neu geholt und zwischengespeichert.
   */
  app.post("/api/integrations/mealplanner/webhook", mealplannerWebhookLimiter, async (req, res) => {
    try {
      const code = String((req.body as { code?: string })?.code ?? "").trim();
      if (!code) {
        res.status(400).json({ error: "Code fehlt." });
        return;
      }
      const r = await pool.query(
        `SELECT id, profile_extras FROM users
          WHERE profile_extras->'mealplanner'->>'code' = $1 LIMIT 1`,
        [code],
      );
      if (!r.rows.length) {
        res.json({ ok: true, matched: false });
        return;
      }
      const userId = Number(r.rows[0].id);
      const mp = ((r.rows[0].profile_extras || {}) as Record<string, unknown>).mealplanner as {
        baseUrl?: string;
        code?: string;
      };
      if (mp?.baseUrl && mp?.code) {
        // Wochenplan vorwärmen: der nächste Aufruf in der App ist damit sofort da.
        try {
          const antwort = await fetch(
            `${mp.baseUrl}/api/connect/${encodeURIComponent(mp.code)}/week`,
            { headers: { Accept: "application/json" }, signal: AbortSignal.timeout(15_000) },
          );
          if (antwort.ok) {
            const daten = (await antwort.json()) as unknown;
            await pool.query(
              `UPDATE users SET profile_extras = jsonb_set(
                 COALESCE(profile_extras,'{}'::jsonb), '{mealplanner,cache}', $2::jsonb, true
               ), updated_at = NOW() WHERE id = $1`,
              [userId, JSON.stringify({ at: new Date().toISOString(), daten })],
            );
          }
        } catch {
          /* Vorwärmen ist optional. */
        }
      }
      res.json({ ok: true, matched: true });
    } catch (err: unknown) {
      res.status(500).json({ error: err instanceof Error ? err.message : "webhook failed" });
    }
  });

  /**
   * Echter Sync: prüft die Verbindung nach und liefert den aktuellen Wochenplan.
   * Wird vom „Synchronisieren"-Knopf im Profil aufgerufen.
   */
  app.post("/api/integrations/mealplanner/sync", requireAuth, async (req: AuthRequest, res) => {
    try {
      const r = await pool.query("SELECT profile_extras FROM users WHERE id=$1", [req.userId]);
      const extras = (r.rows[0]?.profile_extras || {}) as Record<string, unknown>;
      const mp = (extras.mealplanner || {}) as { baseUrl?: string; code?: string };
      if (!mp.code || !mp.baseUrl) {
        res.status(400).json({ error: "Mealplanner ist nicht verbunden." });
        return;
      }
      const t0 = Date.now();
      /*
       * Der Mealplanner stellt fuer Kopplungen den Endpunkt
       * /api/connect/<code>/week bereit — der Code ist der Schluessel,
       * kein JWT. `w` ist der Wochenstart (Montag), ohne Angabe nimmt der
       * Mealplanner die laufende Woche.
       */
      const code = encodeURIComponent(mp.code);
      const antwort = await fetch(`${mp.baseUrl}/api/connect/${code}/week`, {
        headers: { Accept: "application/json" },
        signal: AbortSignal.timeout(20_000),
      });
      if (!antwort.ok) {
        const meldung =
          antwort.status === 404
            ? "Der Kopplungscode ist ungültig oder wurde im Mealplanner widerrufen."
            : `Mealplanner antwortete mit ${antwort.status}.`;
        // Fehler am Profil festhalten, damit die Karte ihn zeigen kann.
        await pool.query(
          `UPDATE users SET profile_extras = jsonb_set(
             COALESCE(profile_extras,'{}'::jsonb), '{mealplanner,lastError}', to_jsonb($2::text), true
           ) WHERE id=$1`,
          [req.userId, meldung],
        );
        res.status(400).json({ error: meldung });
        return;
      }
      const daten = (await antwort.json()) as {
        woche?: string;
        anzahl?: number;
        kcalSumme?: number;
      };
      await pool.query(
        `UPDATE users
            SET profile_extras = jsonb_set(
                  jsonb_set(
                    COALESCE(profile_extras,'{}'::jsonb),
                    '{mealplanner,lastSync}', to_jsonb($2::text), true
                  ),
                  '{mealplanner,lastError}', 'null'::jsonb, true
                ),
                updated_at = NOW()
          WHERE id=$1`,
        [req.userId, new Date().toISOString()],
      );
      res.json({
        ok: true,
        ms: Date.now() - t0,
        woche: daten.woche ?? null,
        anzahl: daten.anzahl ?? 0,
        kcalSumme: daten.kcalSumme ?? 0,
      });
    } catch (err: unknown) {
      const meldung =
        err instanceof Error && err.name === "TimeoutError"
          ? "Der Mealplanner hat nicht rechtzeitig geantwortet."
          : err instanceof Error
            ? err.message
            : "Sync fehlgeschlagen.";
      res.status(500).json({ error: meldung });
    }
  });


  /** Status ohne den Key selbst - der bleibt im Server. */
  // ── Garmin Connect Personal API (nur lesend) ──────────────────────────────
  /**
   * Garmin-Direktanbindung.
   *
   * Tim erzeugt den Key selbst in Garmin Connect Web; er liegt in
   * `profile_extras.garmin.apiKey` und geht nie an den Browser. Abgerufen werden
   * Schlaf, HRV, Schritte, Stress, Body Battery, SpO₂ und Herzfrequenz — genau die
   * Werte, die Intervals.icu teils gar nicht oder verzögert liefert.
   *
   * Nicht möglich: Trainings auf die Uhr schreiben. Die Personal API hat
   * ausschließlich GET-Endpunkte; der Rückweg läuft über Intervals.icu.
   */
  /**
   * Laeuft gerade ein Abgleich? Dann zeigt das Profil „laeuft" statt
   * „abgeschlossen" — Tim will sehen, dass im Hintergrund noch Daten kommen.
   */
}

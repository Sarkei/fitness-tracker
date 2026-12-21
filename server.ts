import "./envBootstrap.ts";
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
} from "./aiProviders";
import { reloadEnvFromFile, upsertEnvVar } from "./src/lib/envFileManager";
import {
  buildCoachChatSystemPrompt,
  parseCoachChatReply,
  applyCoachChatActions,
  sinnvollerPlanName,
} from "./src/lib/coachChat";
import {
  buildIntervalsContext,
  fetchAthlete,
  neuerStand,
  normalisiereIntervall,
  syncFaellig,
  syncIntervals,
  SYNC_INTERVAL_OPTIONS,
  type IntervalsSettings,
} from "./src/lib/intervals";
import { anmelden, bestaetigeMfa, entschluesseln, verschluesseln, tagVoll, historieVoll, koerperWerte, aktivitaeten as garminAktivitaetenLogin, schreibeGewicht, schreibeWasser, tokensGueltig, garminZeitreiheLogin, garminAktivitaetDetail, garminAktivitaetRoute, type LoginTag } from "./src/lib/garminLogin";
import {
  HEALTH_FELDER,
  HEALTH_FELD_LABEL,
  parseHealthNutzlast,
  tagVon as healthTagVon,
  zeit as healthZeit,
  type HealthFeld,
  type HealthQuelle,
  type TagesWerte,
} from "./src/lib/healthQuellen";
import { syncGarmin, syncGarminHeute, garminToken, syncGarminAktivitaeten, ladeEinheitZeitreihen, felderStand, type GarminCache, type GarminAktivitaet } from "./src/lib/garmin";
import {
  deleteEvent as intervalsDeleteEvent,
  syncWorkout as intervalsSyncWorkout,
  type SyncCall,
} from "./src/lib/intervalsWorkoutSync";
import {
  AI_MODEL_AREAS,
  AI_MODEL_AREA_LABELS,
  AI_MODEL_RECOMMENDATIONS,
  getAllAiModels,
  getModelSelectOptions,
  type AiModelArea,
  type AiProviderName,
} from "./src/lib/aiModelConfig";
import { addDaysYmd, calendarWeekMonday, coachWeekInclusiveEnd, parseLocalYmd, toLocalYmd } from "./src/lib/coachWeekWindow";
import { finalizeCoachWorkoutWeek } from "./src/lib/coachSchedulePostprocess";
import type { CoachWorkoutWeek } from "./src/lib/coachScheduleZod";
import {
  applyDbGermanNamesToCoachWorkoutWeek,
  applyGermanNamesToCoachWorkoutWeek,
  pickCoachExerciseNameAfterResolve,
} from "./src/lib/coachExerciseLocalization";
import { looksGermanExerciseName } from "./src/lib/coachExerciseDisplay";
import { createPgExerciseNameLocalizationStore } from "./src/lib/exerciseNameLocalizationDb";
import { workoutConstraintsFromOnboarding } from "./src/lib/coachConstraints";
import {
  resolveTrainingSlotPlanFromOnboarding,
  formatExtendedSlotPlanForPrompt,
} from "./src/lib/coachCustomWeekPlan";
import { formatSessionVolumeForPrompt, parseCoachSessionVolume } from "./src/lib/coachSessionVolume";
import {
  assessRecoverableSessionDraft,
  buildWorkoutFromRecoverableDraft,
} from "./src/lib/sessionDraftRecovery";
import { formatBenchmarksForCoachPrompt } from "./src/lib/coachBenchmarkProfile";
import { formatCoachEquipmentForPrompt } from "./src/lib/coachEquipment";
import { formatExerciseDbForCoachPrompt, formatExerciseDbForCoachPromptAsync } from "./src/lib/coachExercisePrompt";
import { isExerciseDbConfigured, isExerciseDbCatalogKey, testExerciseDbApiKey } from "./src/lib/exerciseDb";
import { getExerciseDbEnvDiagnostics } from "./src/lib/server/exerciseDbEnv";
import {
  fetchExerciseDbById,
  fetchExerciseDbFilterLists,
  findSimilarExercises,
  fetchExerciseDbByBodyPart,
  searchExerciseDbByName,
  searchExerciseDbCatalog,
} from "./src/lib/exerciseDbFetch";
import { buildUserContextForCoach } from "./src/lib/buildUserContextForCoach";
import {
  DEFAULT_COACH_PLAN_STATE,
  loadCoachPlanState,
  saveCoachPlanState,
} from "./src/lib/coach/coachPlanState";
import { buildAdaptationBlockFromReport } from "./src/lib/coach/coachPromptBlocks";
import { generateCoachWeeklyReport } from "./src/lib/coach/coachWeeklyReportService";
import { buildUserWeekFacts } from "./src/lib/weeklyReport/buildUserWeekFacts";
import { generateUserWeeklyReport } from "./src/lib/weeklyReport/generateUserWeeklyReport";
import {
  canGenerateLastWeekReport,
  getCompletedWeekRangeAtOffset,
  getLastCompletedWeekRange,
} from "./src/lib/weeklyReport/weekWindow";
import { userWeeklyReportSchema } from "./src/lib/weeklyReport/userWeeklyReportSchema";
import { loadWeekFactsSnapshot } from "./src/lib/coach/coachWeekFactsService";
import { buildCoachDashboardSummary } from "./src/lib/coach/coachDashboardSummary";
import { queryCoachOpsMetrics } from "./src/lib/coach/coachOpsMetrics";
import {
  generateCoachWorkoutWeekWithPipeline,
  generateCoachNutritionWeekWithPipeline,
  CoachGenerationError,
  formatCoachGenerationErrorMessage,
} from "./src/lib/coachGeneratePipeline";
import { weeklyReportSchema } from "./src/lib/coachScheduleZod";
import { workoutTemplateAiSchema } from "./src/lib/coach/workoutTemplateZod";
import { parseJsonLoose } from "./src/lib/parseCoachJson";
import { logCoachAiRun, logMealAiRun } from "./src/lib/aiRunLogger";
import { mealRecipeAiSchema } from "./src/lib/mealRecipeZod";
import {
  formatMealScheduleForCoachPrompt,
  resolveNutritionMealSchedule,
} from "./src/lib/coachNutritionSchedule";
import { computeMealTemplateNutritionForRecipe } from "./src/lib/mealTemplateComputedNutrition";
import {
  ensureNutritionSchema,
  registerNutritionRoutes,
  resolveBarcodeForApi,
} from "./src/lib/nutrition/nutritionRoutes";
import { getNutritionV3StatsSnapshot } from "./src/lib/nutrition/pipeline/pipelineMetrics";
import {
  getNutritionV3DbStats,
  listNutritionV3Incidents,
} from "./src/lib/nutrition/pipeline/nutritionMetricsStore";
import { createHash, randomBytes } from "crypto";
import { sendPasswordResetEmail } from "./src/lib/server/sendPasswordResetEmail.ts";
import {
  buildSuggestCustomFoodDraftPrompt,
  buildDailyNutritionReviewPrompt,
  buildMealRecipeDraftPrompt,
  buildMealRecipeRefinePrompt,
} from "./src/lib/aiPrompts/buildMealPrompts";
import {
  buildCoachWorkoutWeekPrompt,
  buildCoachNutritionWeekPrompt,
  buildCoachWeeklyReportPrompt,
  buildWorkoutTemplateGeneratePrompt,
} from "./src/lib/aiPrompts/buildWorkoutPrompts";
import { parseCustomFoodDraftFromAi } from "./src/lib/mealAiShared";
import { hasUsableNutrients, per100gIssues, validateLogEntry } from "./src/lib/nutrition/quality";
import type { Food } from "./src/lib/foodDatabase";
import { tierFoodsFromOffPool } from "./src/lib/catalogSearch";
import {
  fetchOpenFoodFactsByBarcode,
  fetchOffCatalogFoods,
  isOffSearchUnavailable,
  searchOpenFoodFactsProducts,
} from "./src/lib/openFoodFactsFetch";
import {
  getAppCustomFoodById,
  insertAppCustomFoodFromDraft,
  searchAppCustomFoods,
} from "./src/lib/server/appCustomFoods";
import type { CustomFoodDraft } from "./src/types";
import path from "path";
import { fileURLToPath } from "url";
import pg from "pg";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import type { Ingredient, ProposedDbFood } from "./src/types";
import { buildDisplayName, resolveUserNameFields, splitNameParts, validateNameParts } from "./src/lib/userName";
import {
  runUserDataMigration,
  flagAllUsersForMigration,
  getDataMigrationStatus,
  runBatchDataMigrationForAllUsers,
} from "./src/lib/server/migrateUserData";
import type { BatchMigrationResult } from "./src/lib/server/migrateUserData";
import { pushRouter, sendePushAnNutzer, sendeEreignis } from "./server/push-route";
import { benachrichtige, benachrichtigungsRouter } from "./server/benachrichtigungen";
import { ensureWidgetSchema, widgetRouter } from "./server/widget-route";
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
} from "./src/lib/server/serverFoundation";
import { registerCoachRoutes } from "./src/lib/server/routes/routesCoach";
import { registerMealplannerRoutes } from "./src/lib/server/routes/routesMealplanner";
import { registerTrainingsRoutes } from "./src/lib/server/routes/routesTrainings";
import { registerChatRoutes } from "./src/lib/server/routes/routesChat";
import { registerAdminRoutes } from "./src/lib/server/routes/routesAdmin";

import { readIntervalsSettings, writeIntervalsSettings } from "./src/lib/server/serverIntervals";
import { leseQuellen, readGarminSettings, setzeQuellen, writeGarminSettings, type GarminSettings, type QuellenSettings } from "./src/lib/server/serverGarminSettings";
import { registerSystemRoutes } from "./src/lib/server/routes/routesSystem";
import { registerExercisesRoutes } from "./src/lib/server/routes/routesExercises";
import { registerFoodsRoutes } from "./src/lib/server/routes/routesFoods";
import { registerAiRoutes } from "./src/lib/server/routes/routesAi";
import { registerAuthRoutes } from "./src/lib/server/routes/routesAuth";
import { registerMigrationRoutes } from "./src/lib/server/routes/routesMigration";
import { registerSocialRoutes } from "./src/lib/server/routes/routesSocial";
import { registerWorkoutsRoutes } from "./src/lib/server/routes/routesWorkouts";
import { registerNutritionApiRoutes } from "./src/lib/server/routes/routesNutrition";
import { registerPostsRoutes } from "./src/lib/server/routes/routesPosts";



// ─── Server ───────────────────────────────────────────────────────────────────

async function startServer(): Promise<void> {
  const app = express();
  app.use(express.json({ limit: "10mb" }));

  /*
   * Sicherheits-Header. Die App lädt nur eigene Assets; Bilder kommen zusätzlich
   * als data:-URL (Barcode-Scans, Offline-Fotos) und von https-Quellen.
   * 'unsafe-inline' gilt nur für Styles, weil React und Leaflet style-Attribute setzen.
   */
  app.use((_req, res, next) => {
    res.setHeader(
      "Content-Security-Policy",
      [
        "default-src 'self'",
        "img-src 'self' data: blob: https:",
        "media-src 'self' blob:",
        "style-src 'self' 'unsafe-inline'",
        "script-src 'self'",
        "connect-src 'self' https:",
        "font-src 'self' data:",
        "frame-ancestors 'none'",
        "base-uri 'self'",
        "form-action 'self'",
      ].join("; "),
    );
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "same-origin");
    res.setHeader("X-Frame-Options", "DENY");
    next();
  });
  /*
   * Web Push: Gerät anmelden, abmelden, testen.
   * Einziger Benachrichtigungsweg — kein Drittanbieter dazwischen.
   */
  app.use(
    "/api/push",
    requireAuth,
    pushRouter(pool as never, (req: Request) => (req as AuthRequest).userId ?? null, "Fitness-Tracker"),
  );

  /* Kategorien, Ruhezeit und Verlauf — Einstellungen → Benachrichtigungen. */
  app.use(
    "/api/benachrichtigungen",
    requireAuth,
    benachrichtigungsRouter(pool as never, (req: Request) => (req as AuthRequest).userId ?? null),
  );

  /*
   * Widgets und dauerhafte Benachrichtigung auf Android.
   * Angemeldete Routen (Kopplungscode, Geräteliste) prüfen das JWT selbst,
   * die Widget-Routen prüfen stattdessen das Geräte-Token.
   */
  app.use(
    "/api/widget",
    widgetRouter(pool as never, requireAuth as never, (req: Request) => (req as AuthRequest).userId ?? null),
  );

  // ── Health ────────────────────────────────────────────────────────────────
  /*
   * Leichter Liveness-/Readiness-Endpunkt: nur ein SELECT 1 und die Version.
   * /api/health rechnet Coach- und Nutrition-Kennzahlen und ist für einen
   * Docker-Healthcheck zu teuer.
   */
  registerSystemRoutes(app);
  registerExercisesRoutes(app);
  registerFoodsRoutes(app);
  registerAiRoutes(app);
  registerAuthRoutes(app);
  registerMigrationRoutes(app);
  registerSocialRoutes(app);
  registerWorkoutsRoutes(app);
  registerNutritionApiRoutes(app);
  registerPostsRoutes(app);
  registerCoachRoutes(app);
  registerMealplannerRoutes(app);
  const garminSyncLaufend = new Map<number, { schritt: number; gesamt: number; seit: number }>();

  /**
   * Letzter Abgleich je Nutzer — der Zustand überlebt den Bereichswechsel.
   *
   * Tims Vorgabe: Wer im Profil auf „Aktualisieren" tippt, kurz woanders
   * hinsieht und zurückkommt, soll weiter den laufenden Fortschritt sehen
   * (z. B. „12 / 27 Felder"). Vorher war der Stand weg, sobald die Komponente
   * neu aufgebaut wurde, weil der Zähler nur im Browser-Speicher lag.
   *
   * Aufbewahrung bewusst kurz (10 Minuten): danach ist ein Lauf entweder
   * fertig oder abgebrochen — ein alter Stand würde nur verwirren.
   */
  type SyncLauf = {
    schritt: number;
    gesamt: number;
    seit: number;
    fertigAm?: number;
    ergebnis?: string;
    fehler?: string;
  };
  const letzteLaeufe = new Map<number, SyncLauf>();
  const LAUF_ERINNERUNG_MS = 10 * 60_000;

  const merkeLauf = (userId: number, lauf: SyncLauf): void => {
    letzteLaeufe.set(userId, lauf);
  };

  const letzterLaufVon = (userId: number): SyncLauf | null => {
    const l = letzteLaeufe.get(userId);
    if (!l) return null;
    const bezug = l.fertigAm ?? l.seit;
    if (Date.now() - bezug > LAUF_ERINNERUNG_MS) {
      letzteLaeufe.delete(userId);
      return null;
    }
    return l;
  };

  /** Fortschritt setzen — auch während eines laufenden Abgleichs. */
  const setzeLaufSchritt = (userId: number, schritt: number, gesamt: number): void => {
    const bisher = letzteLaeufe.get(userId);
    merkeLauf(userId, { schritt, gesamt, seit: bisher?.seit ?? Date.now() });
  };

  /**
   * Rückschreiben nach Garmin (Gewicht, Wasser).
   *
   * Tims Vorgabe: was in der App eingetragen wird, soll auch auf der Uhr
   * landen — aber ohne Kreislauf. Die Gefahr: App schreibt zu Garmin, der
   * nächste Abgleich liest denselben Wert zurück und schreibt ihn erneut,
   * endlos.
   *
   * Lösung: `garmin_schreibstand` merkt sich je Nutzer, Art und Tag den
   * zuletzt geschriebenen Wert. Geschrieben wird nur, wenn sich der Wert
   * wirklich unterscheidet. Ein erneuter Lauf mit gleichem Wert ist ein
   * Nichts-Tun — deshalb „idempotent".
   *
   * Abschaltbar über `quellen.schreiben` (Standard: an).
   */
  const schreibeNachGarmin = async (
    userId: number,
  ): Promise<{ gewicht: boolean; wasser: boolean; fehler?: string }> => {
    const ergebnis = { gewicht: false, wasser: false } as {
      gewicht: boolean;
      wasser: boolean;
      fehler?: string;
    };
    const g = await readGarminSettings(userId);
    if (!g.login?.tokens) return ergebnis;
    if (g.quellen?.schreiben === false) return ergebnis;

    const heute = new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' });

    /** Merker lesen: welcher Wert wurde zuletzt geschrieben? */
    const letzterStand = async (art: string, schluessel: string): Promise<string | null> => {
      const r = await pool.query(
        `SELECT wert FROM garmin_schreibstand WHERE user_id=$1 AND art=$2 AND schluessel=$3`,
        [userId, art, schluessel],
      );
      return r.rows[0]?.wert ?? null;
    };

    const merken = async (art: string, schluessel: string, wert: string): Promise<void> => {
      await pool.query(
        `INSERT INTO garmin_schreibstand (user_id, art, schluessel, wert, geschrieben_am)
         VALUES ($1,$2,$3,$4,NOW())
         ON CONFLICT (user_id, art, schluessel)
         DO UPDATE SET wert=$4, geschrieben_am=NOW()`,
        [userId, art, schluessel, wert],
      );
    };

    let tokens: string;
    try {
      tokens = entschluesseln(g.login.tokens);
    } catch (e) {
      ergebnis.fehler = e instanceof Error ? e.message : 'Tokens nicht lesbar.';
      return ergebnis;
    }

    /* ---------- Gewicht ---------- */
    try {
      const r = await pool.query(
        `SELECT measurements, profile_extras->'dailyWaterLog' AS wasser FROM users WHERE id=$1`,
        [userId],
      );
      const m = (r.rows[0]?.measurements || {}) as { weight?: number };
      const kg = Number(m.weight);
      if (Number.isFinite(kg) && kg > 20 && kg < 400) {
        const wert = String(Math.round(kg * 10) / 10);
        if ((await letzterStand('gewicht', heute)) !== wert) {
          const ok = await schreibeGewicht(tokens, heute, kg);
          if (ok) {
            await merken('gewicht', heute, wert);
            ergebnis.gewicht = true;
          }
        }
      }
    } catch (e) {
      console.warn('[garmin-schreiben] Gewicht:', e);
    }

    /* ---------- Wasser ---------- */
    try {
      const r = await pool.query(
        `SELECT profile_extras->'dailyWaterLog' AS wasser FROM users WHERE id=$1`,
        [userId],
      );
      const tage = (r.rows[0]?.wasser || {}) as Record<string, number>;
      const ml = Number(tage[heute]);
      if (Number.isFinite(ml) && ml > 0) {
        const wert = String(Math.round(ml));
        if ((await letzterStand('wasser', heute)) !== wert) {
          const ok = await schreibeWasser(tokens, heute, ml);
          if (ok) {
            await merken('wasser', heute, wert);
            ergebnis.wasser = true;
          }
        }
      } else {
        /*
         * In der App kein Wasser (mehr) eingetragen: Merker loeschen.
         * Sonst bliebe nach einem geloeschten Eintrag der alte Stand stehen,
         * und ein spaeter wieder eingegebener gleicher Wert wuerde nie
         * geschrieben, weil der Merker ihn fuer erledigt haelt.
         */
        await pool.query(
          `DELETE FROM garmin_schreibstand WHERE user_id=$1 AND art='wasser' AND schluessel=$2`,
          [userId, heute],
        );
      }
    } catch (e) {
      console.warn('[garmin-schreiben] Wasser:', e);
    }

    return ergebnis;
  };

  /**
   * Tageswerte dauerhaft ablegen.
   *
   * Der Cache in `profile_extras` ist nur der schnelle Zugriff; die Historie liegt in
   * `garmin_days`, damit Statistiken über Monate möglich sind, ohne jedes Mal die
   * ganze API abzufragen.
   */

  /**
   * Tage aus dem Login-Zugang speichern.
   *
   * Eigene Funktion statt `speichereGarminTage`, weil hier Felder dazukommen,
   * die es in der Personal API nicht gibt (Schlafphasen, Readiness).
   * Vorhandene Werte werden nie ueberschrieben, wenn der neue Wert fehlt —
   * sonst wuerde ein Tag ohne Uhr die Historie loeschen.
   */
  /** Garmins Textqualifier auf die Zahlenskala (Spalte sleep_quality ist INTEGER). */
  const SCHLAF_QUALITAET: Record<string, number> = {
    EXCELLENT: 5,
    VERY_GOOD: 4,
    GOOD: 4,
    FAIR: 3,
    POOR: 2,
    VERY_POOR: 1,
  };

  /**
   * Spalte je Health-Feld.
   *
   * Nur diese Felder laufen durch den Frische-Vergleich — sie können aus
   * Garmin ODER vom Handy kommen. Alles andere (Stress, Body Battery,
   * Readiness, HRV-Status, Schlafscore) liefert ausschließlich Garmin und wird
   * unverändert geschrieben.
   */
  const FELD_SPALTE: Record<HealthFeld, string> = {
    steps: "steps",
    distanceMeters: "distance_m",
    activeCalories: "active_kcal",
    totalCalories: "total_kcal",
    restingHr: "resting_hr",
    minHr: "min_hr",
    maxHr: "max_hr",
    sleepSecs: "sleep_secs",
    deepSecs: "deep_secs",
    lightSecs: "light_secs",
    remSecs: "rem_secs",
    awakeSecs: "awake_secs",
    spo2Avg: "spo2_avg",
    vo2max: "vo2max",
    weightKg: "weight_kg",
    bodyFat: "body_fat",
  };

  /**
   * Bestandszeilen ohne Marker nachziehen.
   *
   * Vor diesem Umbau gab es kein `feld_stand`. Ohne Marker gilt ein Tag als
   * „unbekannt" — dann würde der erste Handy-Upload einen beliebig alten Wert
   * über die vorhandenen Garmin-Zahlen schreiben. Beim Nachziehen bekommen
   * bestehende Werte den Tag ihres `daten_bis` (falls vorhanden) oder den
   * Zeitpunkt der letzten Änderung; damit liegt der Marker nie in der Zukunft
   * und ein echter neuer Wert kommt weiter durch.
   *
   * Läuft einmal je Start — idempotent, weil nur leere Marker gefüllt werden.
   */
  const migriereFeldStand = async (): Promise<void> => {
    const r = await pool.query(
      `SELECT user_id, date, daten_bis, updated_at, feld_stand,
              ${HEALTH_FELDER.map((f) => FELD_SPALTE[f]).join(", ")}
         FROM garmin_days
        WHERE feld_stand = '{}'::jsonb
        LIMIT 5000`,
    );
    for (const zeile of r.rows as Array<Record<string, unknown>>) {
      const stand =
        (typeof zeile.daten_bis === "string" ? healthZeit(zeile.daten_bis) : null) ??
        (zeile.updated_at ? new Date(String(zeile.updated_at)) : new Date());
      if (Number.isNaN(stand.getTime())) continue;
      const marker: Record<string, string> = {};
      for (const feld of HEALTH_FELDER) {
        const wert = zeile[FELD_SPALTE[feld]];
        if (wert != null) marker[feld] = stand.toISOString();
      }
      if (!Object.keys(marker).length) continue;
      await pool.query(
        `UPDATE garmin_days SET feld_stand = $3::jsonb
          WHERE user_id = $1 AND date = $2 AND feld_stand = '{}'::jsonb`,
        [zeile.user_id, zeile.date, JSON.stringify(marker)],
      );
    }
  };

  /**
   * Felder, deren Spalte INTEGER ist.
   *
   * Health Connect und Apple Health liefern Kommawerte (4455.2 Meter, 395.4
   * kcal). Postgres nimmt sie für eine INTEGER-Spalte nicht an — „invalid input
   * syntax for type integer" — und der ganze Webhook scheiterte mit HTTP 500.
   * Deshalb wird hier zentral gerundet, an einer Stelle, für alle Quellen.
   */
  const FELD_GANZZAHL = new Set<HealthFeld>([
    "steps", "distanceMeters", "activeCalories", "totalCalories",
    "restingHr", "minHr", "maxHr",
    "sleepSecs", "deepSecs", "lightSecs", "remSecs", "awakeSecs",
  ]);

  /** Wert passend zur Spalte aufbereiten. */
  const fuerSpalte = (feld: HealthFeld, wert: number): number =>
    FELD_GANZZAHL.has(feld) ? Math.round(wert) : wert;

  type SchreibTag = {
    date: string;
    /** Bis wann die Werte dieses Tages reichen. */
    stand: Date;
    werte: Partial<Record<HealthFeld, number>>;
    /** Felder, die nur Garmin kennt — ohne Frische-Vergleich. */
    nurGarmin?: Record<string, number | string | null>;
  };

  /**
   * Einen Tag schreiben — je Feld gewinnt der neuere Datenstand.
   *
   * Tims Vorgabe: „wenn man beides verbunden hat dann soll auch beides
   * hergenommen werden aber halt immer nur das aktuellere." Deshalb liegt in
   * `feld_stand` je Feld der Zeitpunkt, bis zu dem der gespeicherte Wert
   * reicht. Ein eintreffender Wert überschreibt nur, wenn er neuer ist —
   * unabhängig davon, ob er von der Uhr oder vom Handy kommt. Ältere
   * Nachzügler werden verworfen, nicht eingemischt.
   *
   * Garmin-exklusive Felder (Stress, Body Battery, Readiness, …) laufen
   * weiter wie bisher: neuer Wert überschreibt, fehlender lässt den alten
   * stehen.
   */
  const schreibeTageMitFrische = async (
    userId: number,
    quelle: HealthQuelle,
    tage: SchreibTag[],
  ): Promise<{ uebernommen: number; verworfen: number }> => {
    let uebernommen = 0;
    let verworfen = 0;

    for (const tag of tage) {
      if (!tag.date) continue;
      const r = await pool.query(
        `SELECT * FROM garmin_days WHERE user_id=$1 AND date=$2 LIMIT 1`,
        [userId, tag.date],
      );
      const alt = (r.rows[0] ?? null) as Record<string, unknown> | null;
      const altStand = ((alt?.feld_stand ?? {}) as Record<string, string>) || {};

      const neu: Record<string, unknown> = {};
      const standNeu: Record<string, string> = { ...altStand };

      for (const feld of HEALTH_FELDER) {
        const wert = tag.werte[feld];
        if (wert == null || !Number.isFinite(wert)) continue;
        const spalte = FELD_SPALTE[feld];
        const altWert = alt?.[spalte];
        const altZeit = altStand[feld] ? healthZeit(altStand[feld]) : null;

        /* Alter Wert mit gleichem oder neuerem Stand bleibt stehen. */
        if (altWert != null && altZeit && altZeit.getTime() >= tag.stand.getTime()) {
          verworfen += 1;
          continue;
        }
        neu[spalte] = fuerSpalte(feld, wert);
        standNeu[feld] = tag.stand.toISOString();
        uebernommen += 1;
      }

      /*
       * Garmin-exklusive Felder. Auch hier runden, wo die Spalte INTEGER ist —
       * Body Battery oder Etagen können als Kommazahl kommen.
       */
      const GANZZAHL_SPALTEN = new Set([
        "sleep_score", "sleep_quality", "floors", "stress_avg", "stress_max",
        "bb_min", "bb_max", "fitness_age", "sleep_stress", "sleep_hr",
        "readiness", "respiration",
      ]);
      for (const [spalte, wert] of Object.entries(tag.nurGarmin ?? {})) {
        if (wert == null) continue;
        neu[spalte] =
          typeof wert === "number" && GANZZAHL_SPALTEN.has(spalte) ? Math.round(wert) : wert;
      }

      const spalten = Object.keys(neu);
      if (!spalten.length) continue;

      if (!alt) {
        const cols = ["user_id", "date", "quelle", "feld_stand", ...spalten];
        const vals: unknown[] = [
          userId,
          tag.date,
          quelle,
          JSON.stringify(standNeu),
          ...spalten.map((s) => neu[s]),
        ];
        const ph = vals.map((_, i) => `$${i + 1}`).join(",");
        await pool.query(
          `INSERT INTO garmin_days (${cols.join(",")}) VALUES (${ph})`,
          vals,
        );
      } else {
        const sets = spalten.map((s, i) => `${s}=$${i + 1}`);
        const vals: unknown[] = spalten.map((s) => neu[s]);
        vals.push(quelle, JSON.stringify(standNeu));
        const iq = vals.length - 1;
        const ij = vals.length;
        vals.push(userId, tag.date);
        await pool.query(
          `UPDATE garmin_days SET ${sets.join(", ")},
                  quelle=$${iq}, feld_stand=$${ij}::jsonb, updated_at=NOW()
            WHERE user_id=$${ij + 1} AND date=$${ij + 2}`,
          vals,
        );
      }
    }

    return { uebernommen, verworfen };
  };

  const speichereLoginTage = async (userId: number, tage: LoginTag[]): Promise<void> => {
    if (!tage.length) return;

    for (const t of tage) {
      /*
       * Zeitpunkt, bis zu dem Garmin diesen Tag wirklich hat. Fehlt er,
       * nehmen wir den aktuellen Abruf — dann gilt der Wert als frisch.
       */
      const stand = (t.datenBis ? healthZeit(t.datenBis) : null) ?? new Date();

      await schreibeTageMitFrische(userId, "garmin", [
        {
          date: t.date,
          stand,
          werte: {
            sleepSecs: t.sleepSecs,
            deepSecs: t.deepSecs,
            lightSecs: t.lightSecs,
            remSecs: t.remSecs,
            awakeSecs: t.awakeSecs,
            restingHr: t.restingHr,
            minHr: t.minHr,
            maxHr: t.maxHr,
            steps: t.steps,
            distanceMeters: t.distanceMeters,
            activeCalories: t.activeCalories,
            totalCalories: t.totalCalories,
            // Tagwerte bevorzugen, sonst auf den Nachtwert zurueckfallen.
            spo2Avg: t.spo2Avg ?? t.spo2Night,
            vo2max: t.vo2max,
            weightKg: t.weightKg,
            bodyFat: t.bodyFat,
          },
          nurGarmin: {
            sleep_score: t.sleepScore ?? null,
            sleep_quality:
              t.sleepQuality != null ? (SCHLAF_QUALITAET[t.sleepQuality] ?? null) : null,
            hrv: t.hrv ?? null,
            hrv_status: t.hrvStatus ?? null,
            floors: t.floors ?? null,
            stress_avg: t.stressAvg ?? null,
            stress_max: t.stressMax ?? null,
            bb_min: t.bodyBatteryMin ?? null,
            bb_max: t.bodyBatteryMax ?? null,
            respiration: t.respiration ?? t.respirationNight ?? null,
            fitness_age: t.fitnessAge != null ? Math.round(t.fitnessAge) : null,
            sleep_stress: t.sleepStress ?? null,
            sleep_hr: t.sleepHr ?? null,
            spo2_night: t.spo2Night ?? null,
            respiration_night: t.respirationNight ?? null,
            readiness: t.readiness ?? null,
            readiness_level: t.readinessLevel ?? null,
            training_status: t.trainingStatus ?? null,
            daten_bis: t.datenBis ?? null,
          },
        },
      ]);
    }
  };

  /**
   * Tage aus der Personal API speichern.
   *
   * Läuft über dieselbe Frische-Logik wie der Login-Weg: Je Feld gewinnt der
   * neuere Datenstand. Sonst würden zwei Garmin-Wege und das Handy
   * gegeneinander schreiben und der zuletzt eintreffende — nicht der
   * aktuellste — Wert bliebe stehen.
   *
   * Die Personal API nennt das Feld `floorsClimbed` (nicht `floors`) und hat
   * keine Schlafphasen. Beides wird hier übersetzt.
   */
  const speichereGarminTage = async (userId: number, tage: GarminCache["tage"]): Promise<void> => {
    if (!tage.length) return;
    for (const t of tage) {
      const roh = t as unknown as Record<string, unknown>;
      const datenBis = typeof roh.datenBis === "string" ? healthZeit(roh.datenBis) : null;
      await schreibeTageMitFrische(userId, "garmin", [
        {
          date: t.date,
          /* Ohne Zeitstempel von Garmin gilt der Abruf als Stand. */
          stand: datenBis ?? new Date(),
          werte: {
            sleepSecs: t.sleepSecs,
            restingHr: t.restingHr,
            minHr: t.minHr,
            maxHr: t.maxHr,
            steps: t.steps,
            distanceMeters: t.distanceMeters,
            activeCalories: t.activeCalories,
            totalCalories: t.totalCalories,
            spo2Avg: t.spo2Avg,
            vo2max: t.vo2max,
            weightKg: t.weightKg,
            bodyFat: t.bodyFat,
          },
          nurGarmin: {
            sleep_score: t.sleepScore ?? null,
            sleep_quality: t.sleepQuality ?? null,
            hrv: t.hrv ?? null,
            hrv_status: t.hrvStatus ?? null,
            floors: t.floorsClimbed ?? null,
            stress_avg: t.stressAvg ?? null,
            stress_max: t.stressMax ?? null,
            bb_min: t.bodyBatteryMin ?? null,
            bb_max: t.bodyBatteryMax ?? null,
            respiration: t.respiration ?? null,
            fitness_age: t.fitnessAge != null ? Math.round(t.fitnessAge) : null,
            daten_bis: typeof roh.datenBis === "string" ? roh.datenBis : null,
          },
        },
      ]);
    }
  };

  /**
   * Garmin-Gewicht ins Profil übernehmen.
   *
   * Tims Befund: Das aktuelle Gewicht in den Einstellungen wurde von Garmin nie
   * aktualisiert. Ursache: die Wiegungen landeten zwar in `garmin_days`
   * (`weight_kg`), aber niemand schrieb sie nach `users.measurements.weight` —
   * und von dort liest das Profil. Der Schreibweg (App → Garmin) existierte,
   * der Leseweg fehlte.
   *
   * Regeln:
   *  - nur die jüngste Wiegung der letzten 14 Tage zählt
   *  - `measurements.weight` wird nur vorwärts gesetzt, wenn die Wiegung neuer
   *    ist als `weightSourceAt` — sonst würde ein alter Wert einen manuell
   *    eingetragenen überschreiben
   *  - der Verlauf (`weightHistory`) wird ergänzt, nicht ersetzt
   */
  const uebernehmeGarminGewicht = async (userId: number): Promise<void> => {
    try {
      const juengste = await pool.query(
        `SELECT date::text AS date, weight_kg
           FROM garmin_days
          WHERE user_id = $1 AND weight_kg IS NOT NULL AND weight_kg > 20 AND weight_kg < 400
            AND date >= CURRENT_DATE - 14
          ORDER BY date DESC
          LIMIT 1`,
        [userId],
      );
      const row = juengste.rows[0];
      if (!row) return;

      const kg = Math.round(Number(row.weight_kg) * 10) / 10;
      const datum = String(row.date);

      const u = await pool.query(
        "SELECT measurements, weight_history FROM users WHERE id=$1",
        [userId],
      );
      const messungen = (u.rows[0]?.measurements ?? {}) as Record<string, unknown>;
      const verlauf = Array.isArray(u.rows[0]?.weight_history)
        ? (u.rows[0].weight_history as Array<{ date?: string; value?: number }>)
        : [];

      const bisherigesGewicht = Number(messungen.weight);
      const quelleAm = String(messungen.weightSourceAt ?? "");

      /* Schon aktueller? Dann nichts tun. */
      if (quelleAm >= datum && Number.isFinite(bisherigesGewicht) && bisherigesGewicht > 0) return;
      /* Gleicher Wert, nur älteres Datum: auch nichts tun. */
      if (Math.abs(bisherigesGewicht - kg) < 0.05 && quelleAm === datum) return;

      const neueMessungen = {
        ...messungen,
        weight: kg,
        /* Merker, damit ein alter Garmin-Wert keinen neueren überschreibt. */
        weightSourceAt: datum,
        weightSource: "garmin",
      };

      /*
       * Verlauf ergänzen: pro Tag ein Eintrag. Ein vorhandener Eintrag desselben
       * Tages wird ersetzt, nicht verdoppelt.
       */
      const ohneTag = verlauf.filter((v) => String(v?.date ?? "").slice(0, 10) !== datum);
      const neuerVerlauf = [...ohneTag, { date: datum, value: kg }]
        .filter((v) => Number.isFinite(Number(v?.value)))
        .sort((a, b) => String(a.date).localeCompare(String(b.date)))
        .slice(-400);

      await pool.query(
        `UPDATE users
            SET measurements = $2::jsonb,
                weight_history = $3::jsonb,
                updated_at = NOW()
          WHERE id = $1`,
        [userId, JSON.stringify(neueMessungen), JSON.stringify(neuerVerlauf)],
      );
      console.log(`[garmin] Gewicht aus Profil uebernommen: ${kg} kg (${datum})`);
    } catch (e) {
      console.warn("[garmin] Gewicht uebernehmen:", e instanceof Error ? e.message : e);
    }
  };

  /**
   * Rohantwort von Garmin in das Format der Tabelle übersetzen.
   *
   * `aktivitaeten()` aus garminLogin liefert Garmins eigene Feldnamen
   * (`activityId`, `startTimeLocal`, `duration`). `speichereGarminAktivitaeten`
   * erwartet die internen (`date`, `durationSecs`). Wer die Rohliste direkt
   * übergibt, bekommt `date = undefined` — der Insert scheitert am
   * NOT-NULL-Feld und die Aktivität fehlt, obwohl sie abgerufen wurde.
   *
   * Genau das war der Fall beim Aktualisieren-Knopf und beim ersten Verbinden:
   * Nur der 30-Minuten-Takt übersetzte von Hand, deshalb kamen neue Einheiten
   * verzögert oder gar nicht an. Diese eine Funktion macht es für alle Wege.
   */
  const mappeGarminAktivitaeten = (
    roh: Array<Record<string, unknown>>,
  ): GarminAktivitaet[] =>
    roh
      .map((a): GarminAktivitaet | null => {
        const id = Number(a.activityId ?? 0);
        const date = String(a.startTimeLocal ?? a.startTimeGMT ?? "").slice(0, 10);
        /* Ohne ID und Datum ist der Datensatz nicht speicherbar — lieber auslassen. */
        if (!id || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
        const t = (a.activityType as { typeKey?: string } | undefined)?.typeKey;
        return {
          activityId: id,
          date,
          name: String(a.activityName ?? a.name ?? "Aktivität"),
          type: String(t ?? a.activityType ?? "other"),
          distanceM: Number(a.distance ?? 0) || undefined,
          durationSecs: Number(a.duration ?? a.movingDuration ?? 0) || undefined,
          movingSecs: Number(a.movingDuration ?? 0) || undefined,
          avgHr: Number(a.averageHR ?? 0) || undefined,
          maxHr: Number(a.maxHR ?? 0) || undefined,
          calories: Number(a.calories ?? 0) || undefined,
          elevationM: Number(a.elevationGain ?? 0) || undefined,
        };
      })
      .filter((a): a is GarminAktivitaet => a != null);

  /**
   * Aktivitaeten dauerhaft ablegen.
   *
   * Trainings, die Tim mit der Uhr aufzeichnet, kommen NICHT ueber die
   * Tageswerte — sie brauchen einen eigenen Abruf und eine eigene Tabelle.
   * Sonst fehlen sie in der App komplett.
   */
  const speichereGarminAktivitaeten = async (
    userId: number,
    liste: GarminAktivitaet[],
  ): Promise<void> => {
    if (!liste.length) return;
    /*
     * Garmin liefert Sekunden und Höhenmeter als Kommazahlen
     * (z. B. duration: 1796.916015625). duration_s, moving_s, avg_hr, max_hr und
     * calories sind in der DB integer — ein einziger solcher Wert kippt den
     * gesamten Batch-Insert (invalid input syntax for type integer), und damit
     * landete gar keine Aktivität mehr in der App. Deshalb hier hart runden.
     */
    const ganz = (v: number | undefined): number | null =>
      typeof v === 'number' && Number.isFinite(v) ? Math.round(v) : null;
    const werte: unknown[] = [];
    const platzhalter: string[] = [];
    let i = 0;
    for (const a of liste) {
      i += 1;
      const b = (i - 1) * 12;
      platzhalter.push(
        `($${b + 1},$${b + 2},$${b + 3},$${b + 4},$${b + 5},$${b + 6},$${b + 7},$${b + 8},$${b + 9},$${b + 10},$${b + 11},$${b + 12})`,
      );
      werte.push(
        userId, a.activityId, a.date, a.name, a.type,
        a.distanceM ?? null, ganz(a.durationSecs), ganz(a.movingSecs),
        ganz(a.avgHr), ganz(a.maxHr), ganz(a.calories), a.elevationM ?? null,
      );
    }
    await pool.query(
      `INSERT INTO garmin_activities (
         user_id, activity_id, date, name, type, distance_m, duration_s, moving_s,
         avg_hr, max_hr, calories, elevation_m
       ) VALUES ${platzhalter.join(",")}
       ON CONFLICT (user_id, activity_id) DO UPDATE SET
         name = EXCLUDED.name,
         type = EXCLUDED.type,
         distance_m = COALESCE(EXCLUDED.distance_m, garmin_activities.distance_m),
         duration_s = COALESCE(EXCLUDED.duration_s, garmin_activities.duration_s),
         avg_hr = COALESCE(EXCLUDED.avg_hr, garmin_activities.avg_hr),
         max_hr = COALESCE(EXCLUDED.max_hr, garmin_activities.max_hr),
         calories = COALESCE(EXCLUDED.calories, garmin_activities.calories),
         updated_at = NOW()`,
      werte,
    );
  };

  /** Alle Aktivitaeten des Nutzers, neueste zuerst. */
  const ladeGarminAktivitaeten = async (userId: number, limit = 60) => {
    const r = await pool.query(
      `SELECT activity_id, date, name, type, distance_m, duration_s, moving_s,
              avg_hr, max_hr, calories, elevation_m
         FROM garmin_activities
        WHERE user_id = $1
        ORDER BY date DESC, activity_id DESC
        LIMIT $2`,
      [userId, limit],
    );
    return r.rows.map((x) => {
      // date kommt als JS-Date-String — auf ISO kuerzen.
      const d = new Date(x.date);
      const iso = Number.isNaN(d.getTime()) ? String(x.date).slice(0, 10) : d.toISOString().slice(0, 10);
      /*
       * Feldnamen an Intervals angleichen (start_date_local, moving_time, avg_hr),
       * damit die Aktivitaeten-Ansicht beide Quellen ohne Sonderfall darstellt.
       */
      const distanz = x.distance_m != null ? Number(x.distance_m) : null;
      const bewegung = x.moving_s != null ? Number(x.moving_s) : x.duration_s != null ? Number(x.duration_s) : null;
      return {
        id: `garmin_${x.activity_id}`,
        name: x.name,
        type: x.type,
        start_date_local: `${iso}T12:00:00`,
        date: iso,
        distance: distanz,
        moving_time: bewegung,
        elapsed_time: x.duration_s != null ? Number(x.duration_s) : null,
        avg_hr: x.avg_hr != null ? Number(x.avg_hr) : null,
        average_hr: x.avg_hr != null ? Number(x.avg_hr) : null,
        max_hr: x.max_hr != null ? Number(x.max_hr) : null,
        calories: x.calories != null ? Number(x.calories) : null,
        total_elevation_gain: x.elevation_m != null ? Number(x.elevation_m) : null,
        average_speed: distanz && bewegung ? distanz / bewegung : null,
        source: 'garmin',
      };
    });
  };


  /*
   * Manuelle Trainings und Wochenplan.
   *
   * Ein `training` ist eine Vorlage (Gym, Laufen, EMOM, HIIT …). `trainings_plan`
   * ordnet Vorlagen Datumsangaben zu — dasselbe Workout an mehreren Tagen, mehrere
   * Workouts an einem Tag. Drag & Drop im Frontend ruft PUT /api/trainings/plan.
   */

  registerTrainingsRoutes(app);
  app.get("/api/integrations/garmin/activities", requireAuth, async (req: AuthRequest, res) => {
    try {
      const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 40));
      const aktivitaeten = await ladeGarminAktivitaeten(req.userId!, limit);
      res.json({ aktivitaeten });
    } catch (err: unknown) {
      res.status(500).json({ error: err instanceof Error ? err.message : "activities failed" });
    }
  });

  /**
   * Zeitreihen einer Einheit — aus der Datenbank.
   *
   * Tims Vorgabe: Alles, was die App zeigt, kommt aus der Datenbank. Die
   * Detailseite lädt damit sofort; fehlen die Werte noch, werden sie im
   * Hintergrund geholt und beim nächsten Öffnen angezeigt. Kein Warten.
   */
  app.get(
    "/api/integrations/garmin/activities/:id/timeseries",
    requireAuth,
    async (req: AuthRequest, res) => {
      try {
        // Nur Einheiten des angemeldeten Nutzers — keine fremden IDs abrufen.
        const id = String(req.params.id).replace(/^garmin_/, "");
        const gehoert = await pool.query(
          "SELECT 1 FROM garmin_activities WHERE user_id = $1 AND activity_id = $2 LIMIT 1",
          [req.userId, Number(id)],
        );
        if ((gehoert.rowCount ?? 0) === 0) {
          res.status(404).json({ error: "Einheit nicht gefunden." });
          return;
        }

        const gespeichert = await pool.query(
          "SELECT punkte FROM garmin_activity_timeseries WHERE user_id = $1 AND activity_id = $2",
          [req.userId, Number(id)],
        );

        if (gespeichert.rowCount) {
          res.json({ aktivitaetId: id, punkte: gespeichert.rows[0].punkte, quelle: "datenbank" });
          return;
        }

        /*
         * Noch nicht vorhanden: leere Antwort, dafür im Hintergrund holen.
         * Die Seite zeigt „wird geladen" — beim nächsten Aufruf stehen die
         * Werte bereit. Das ist die einzige Stelle, die noch nachladen muss,
         * weil Garmin die Zeitreihen nur je Einheit herausgibt.
         */
        res.json({ aktivitaetId: id, punkte: [], quelle: "wird_geladen" });

        const g = await readGarminSettings(req.userId!);
        if (!g.login?.tokens) return;

        void (async () => {
          try {
            const tokens = entschluesseln(g.login!.tokens!);
            const punkte = await garminZeitreiheLogin(tokens, Number(id));
            if (punkte.length) {
              await pool.query(
                `INSERT INTO garmin_activity_timeseries (user_id, activity_id, punkte)
                 VALUES ($1,$2,$3::jsonb)
                 ON CONFLICT (user_id, activity_id) DO UPDATE SET punkte = $3::jsonb`,
                [req.userId, Number(id), JSON.stringify(punkte)],
              );
            }
          } catch (e) {
            console.warn("[garmin] Zeitreihe:", e);
          }
        })();
      } catch (err: unknown) {
        res.status(500).json({ error: err instanceof Error ? err.message : "timeseries failed" });
      }
    },
  );

  /**
   * Fortschritt des laufenden Abgleichs — eigenständig abfragbar.
   *
   * Die Statusleiste im Profil fragt diesen Endpunkt im Sekundentakt und zeigt
   * ihn auch dann weiter, wenn der Nutzer zwischendurch woanders war. Bewusst
   * getrennt von `/api/integrations/garmin`, damit ein Takt von 1 s nicht die
   * ganze Garmin-Antwort samt Tagesreihe durch das Netz zieht.
   */
  /**
   * Ausführliche Auswertung einer Aktivität (Zonen, Effekt, Leistung, Höhen).
   *
   * Ergänzt den Zeitreihen-Endpunkt: der liefert Verläufe, dieser hier die
   * Kennzahlen, die Garmin Connect zusätzlich berechnet. Antwort wird 10 Minuten
   * gecacht — die Werte einer abgeschlossenen Einheit ändern sich nicht mehr.
   */
  app.get("/api/integrations/garmin/activities/:id/detail", requireAuth, async (req: AuthRequest, res) => {
    try {
      const id = String(req.params.id).replace(/^garmin[-_]/, '');
      const activityId = Number(id);
      if (!Number.isFinite(activityId) || activityId <= 0) {
        res.status(400).json({ error: "Ungültige Aktivität." });
        return;
      }
      const gehoert = await pool.query(
        "SELECT 1 FROM garmin_activities WHERE user_id = $1 AND activity_id = $2 LIMIT 1",
        [req.userId, activityId],
      );
      if ((gehoert.rowCount ?? 0) === 0) {
        res.status(404).json({ error: "Einheit nicht gefunden." });
        return;
      }
      const g = await readGarminSettings(req.userId!);
      if (!g.login?.tokens) {
        res.status(400).json({ error: "Garmin-Login ist nicht verbunden." });
        return;
      }
      const tokens = entschluesseln(g.login.tokens);
      const detail = await garminAktivitaetDetail(tokens, activityId);
      res.json({ aktivitaetId: String(activityId), ...detail });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Detail fehlgeschlagen.";
      console.error("[garmin] Aktivitaets-Detail:", msg);
      res.status(500).json({ error: msg });
    }
  });

  /**
   * GPS-Route einer Aktivität.
   *
   * Eigener Endpunkt, weil die Route groß ist (mehrere Hundert Punkte) und nur
   * auf der Detailseite gebraucht wird. `?max=Punkte` begrenzt die Ausdünnung.
   */
  app.get("/api/integrations/garmin/activities/:id/route", requireAuth, async (req: AuthRequest, res) => {
    try {
      const id = String(req.params.id).replace(/^garmin[-_]/, '');
      const activityId = Number(id);
      if (!Number.isFinite(activityId) || activityId <= 0) {
        res.status(400).json({ error: "Ungültige Aktivität." });
        return;
      }
      const gehoert = await pool.query(
        "SELECT 1 FROM garmin_activities WHERE user_id = $1 AND activity_id = $2 LIMIT 1",
        [req.userId, activityId],
      );
      if ((gehoert.rowCount ?? 0) === 0) {
        res.status(404).json({ error: "Einheit nicht gefunden." });
        return;
      }
      const g = await readGarminSettings(req.userId!);
      if (!g.login?.tokens) {
        res.status(400).json({ error: "Garmin-Login ist nicht verbunden." });
        return;
      }
      const max = Math.min(2000, Math.max(50, Number(req.query.max) || 800));
      const tokens = entschluesseln(g.login.tokens);
      const punkte = await garminAktivitaetRoute(tokens, activityId, max);
      res.json({ aktivitaetId: String(activityId), punkte, anzahl: punkte.length });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Route fehlgeschlagen.";
      console.error("[garmin] Route:", msg);
      res.status(500).json({ error: msg });
    }
  });

  app.get("/api/integrations/sync-status", requireAuth, async (req: AuthRequest, res) => {
    const laufend = garminSyncLaufend.get(req.userId!);
    const letzter = letzterLaufVon(req.userId!);
    res.json({
      laeuft: Boolean(laufend),
      schritt: laufend?.schritt ?? letzter?.schritt ?? 0,
      gesamt: laufend?.gesamt ?? letzter?.gesamt ?? 0,
      seit: laufend?.seit ?? letzter?.seit ?? null,
      fertigAm: letzter?.fertigAm ?? null,
      ergebnis: letzter?.ergebnis ?? null,
      fehler: letzter?.fehler ?? null,
    });
  });

  app.get("/api/integrations/garmin", requireAuth, async (req: AuthRequest, res) => {
    try {
      const g = await readGarminSettings(req.userId!);
      /*
       * Quelle ist die Tabelle, nicht der JSON-Cache.
       *
       * Der Login-Refresh schreibt nach `garmin_days`, laesst den Cache aber
       * stehen — der zeigte dann „2 Tage", obwohl 8 in der Tabelle liegen.
       * Der Cache bleibt Rueckfallebene fuer den Fall, dass die Tabelle leer ist.
       */
      const ausTabelle = await pool.query(
        `SELECT date::text AS date, sleep_secs, sleep_score, sleep_quality, hrv, hrv_status,
                resting_hr, min_hr, max_hr, steps, floors, distance_m, active_kcal, total_kcal,
                stress_avg, stress_max, bb_min, bb_max, spo2_avg, respiration, vo2max,
                fitness_age, weight_kg, body_fat, deep_secs, light_secs, rem_secs, awake_secs,
                readiness, readiness_level, training_status, daten_bis
           FROM garmin_days
          WHERE user_id = $1
          ORDER BY date ASC`,
        [req.userId],
      );
      const tage: GarminCache["tage"] = ausTabelle.rows.length
        ? (ausTabelle.rows.map((r) => ({
            date: r.date,
            sleepSecs: r.sleep_secs ?? undefined,
            sleepScore: r.sleep_score ?? undefined,
            sleepQuality: r.sleep_quality ?? undefined,
            hrv: r.hrv ?? undefined,
            hrvStatus: r.hrv_status ?? undefined,
            restingHr: r.resting_hr ?? undefined,
            minHr: r.min_hr ?? undefined,
            maxHr: r.max_hr ?? undefined,
            steps: r.steps ?? undefined,
            floors: r.floors ?? undefined,
            distanceMeters: r.distance_m ?? undefined,
            activeCalories: r.active_kcal ?? undefined,
            totalCalories: r.total_kcal ?? undefined,
            stressAvg: r.stress_avg ?? undefined,
            stressMax: r.stress_max ?? undefined,
            bodyBatteryMin: r.bb_min ?? undefined,
            bodyBatteryMax: r.bb_max ?? undefined,
            spo2Avg: r.spo2_avg != null ? Number(r.spo2_avg) : undefined,
            respiration: r.respiration != null ? Number(r.respiration) : undefined,
            vo2max: r.vo2max != null ? Number(r.vo2max) : undefined,
            fitnessAge: r.fitness_age ?? undefined,
            weightKg: r.weight_kg != null ? Number(r.weight_kg) : undefined,
            bodyFat: r.body_fat != null ? Number(r.body_fat) : undefined,
            deepSecs: r.deep_secs ?? undefined,
            lightSecs: r.light_secs ?? undefined,
            remSecs: r.rem_secs ?? undefined,
            awakeSecs: r.awake_secs ?? undefined,
            readiness: r.readiness ?? undefined,
            readinessLevel: r.readiness_level ?? undefined,
            trainingStatus: r.training_status ?? undefined,
            /* Bis wann Garmin Daten hat — für den ehrlichen „Stand". */
            datenBis: r.daten_bis ?? undefined,
          })) as GarminCache["tage"])
        : g.cache?.tage ?? [];
      const stand = felderStand(tage);
      const laufend = garminSyncLaufend.get(req.userId!);
      const quellen = await leseQuellen(req.userId!);
      res.json({
        /*
         * Verbunden ist, wer ENTWEDER einen Login-Zugang ODER einen
         * Personal-API-Key hat. Der Login ist der Hauptweg, deshalb darf
         * er hier nicht fehlen — sonst meldet die Oberflaeche "nicht
         * verbunden", obwohl der Login laeuft.
         */
        connected: Boolean(g.login?.tokens || g.apiKey),
        loginAktiv: Boolean(g.login?.tokens),
        connectedAt: g.connectedAt ?? null,
        displayName: g.displayName ?? null,
        lastSync: g.lastAutoSyncAt ?? g.cache?.fetchedAt ?? null,
        lastVollSync: g.lastVollSyncAt ?? null,
        lastError: g.lastError ?? null,
        /* Aus der Tabelle abgeleitet, damit die Anzeige zum echten Bestand passt. */
        nichtVerfuegbar: (() => {
          const hat = (f: string) => tage.some((t) => typeof (t as Record<string, unknown>)[f] === "number");
          const fehlt: string[] = [];
          if (!hat("stressAvg")) fehlt.push("Stress");
          if (!hat("bodyBatteryMax")) fehlt.push("Body Battery");
          if (!hat("spo2Avg")) fehlt.push("SpO2");
          if (!hat("respiration")) fehlt.push("Atemfrequenz");
          return fehlt;
        })(),
        /** Wie viele der gewuenschten Felder beim juengsten Tag gefuellt sind. */
        felder: stand,
        /** Laufender Abgleich: null wenn fertig, sonst Fortschritt. */
        laufend: laufend
          ? { schritt: laufend.schritt, gesamt: laufend.gesamt }
          : null,
        tage: tage.length,
        quellen,
        letzterLauf: letzterLaufVon(req.userId!) ?? null,
      });
    } catch (err: unknown) {
      res.status(500).json({ error: err instanceof Error ? err.message : "load failed" });
    }
  });

  /**
   * Statistik aus der Garmin-Historie.
   *
   * Liest aus `garmin_days` (nicht aus der API), damit auch ältere Zeiträume schnell
   * kommen und die Werte nach einem API-Ausfall erhalten bleiben.
   */

  /**
   * Kalorienverbrauch von heute — fuer das mitwachsende Tagesbudget.
   *
   * Garmin trennt in Grundumsatz (passiv) und Aktivkalorien; `total_kcal` ist die
   * Summe beider und waechst ueber den Tag. Tims Vorgabe: Das Kalorienziel soll
   * auf Start- und Essensseite mitwachsen, sobald Garmin verbunden ist — nicht
   * das fixe Profilziel zeigen.
   */
  app.get("/api/integrations/garmin/heute", requireAuth, async (req: AuthRequest, res) => {
    try {
      const heute = new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Berlin" });
      /*
       * Optionales Datum: Die Ernährungsseite kann auf vergangene Tage blättern.
       * Ohne diesen Parameter lieferte der Endpunkt immer den heutigen Tag —
       * beim Blättern auf gestern stand dort deshalb der halbe Verbrauch von
       * heute (z. B. Grundumsatz 836 statt 2.614 kcal) und das Budget rechnete
       * mit dem falschen Wert.
       */
      const rohDatum = String(req.query.date ?? "").slice(0, 10);
      const zielTag = /^\d{4}-\d{2}-\d{2}$/.test(rohDatum) ? rohDatum : heute;
      const istHeute = zielTag === heute;

      const r = await pool.query(
        `SELECT date::text AS date, total_kcal, active_kcal, steps,
                EXTRACT(EPOCH FROM updated_at)::int AS stand
           FROM garmin_days WHERE user_id = $1 AND date = $2 LIMIT 1`,
        [req.userId!, zielTag],
      );
      const g = await readGarminSettings(req.userId!);

      let zeile = r.rows[0] as
        | { date?: string; total_kcal?: number; active_kcal?: number; steps?: number; stand?: number }
        | undefined;
      let total = zeile?.total_kcal ?? null;
      let aktiv = zeile?.active_kcal ?? null;
      let schritte = zeile?.steps ?? null;

      /*
       * Antwort sofort — noch bevor Garmin gefragt wird.
       *
       * Tims Beobachtung: „wenn man die app lädt, steht erst 2.300 drin, obwohl
       * Garmin geladen ist". Ursache: Der Endpunkt holte bei altem Stand erst
       * live bei Garmin und antwortete dann — bis dahin zeigte die Seite das
       * Profilziel. Jetzt geht der gespeicherte Wert sofort raus, das
       * Nachholen passiert danach.
       */
      /*
       * Verlauf und Schnitt EINMAL laden, bevor geantwortet wird.
       *
       * Vorher hingen beide nur am Zweig „frisch genug". War der gespeicherte
       * Stand älter als zwei Minuten — der Normalfall —, antwortete der Server
       * ohne `verlauf`. Die Kalorienbilanz bekam damit für keinen Tag einen
       * Verbrauch und zeigte überall 0 kcal.
       */
      const [schnittR, verlaufR] = await Promise.all([
        pool.query(
          `SELECT AVG(total_kcal)::int AS total, AVG(active_kcal)::int AS aktiv, COUNT(*)::int AS tage
             FROM garmin_days
            WHERE user_id = $1 AND date < $2 AND total_kcal IS NOT NULL AND total_kcal > 0`,
          [req.userId!, heute],
        ),
        pool.query(
          `SELECT date::text AS date,
                  total_kcal::int AS total,
                  active_kcal::int AS aktiv,
                  GREATEST(0, COALESCE(total_kcal, 0) - COALESCE(active_kcal, 0))::int AS passiv
             FROM garmin_days
            WHERE user_id = $1 AND date >= ($2::date - INTERVAL '29 days')
              AND date <= $2::date AND total_kcal IS NOT NULL AND total_kcal > 0
            ORDER BY date`,
          [req.userId!, heute],
        ),
      ]);
      const verlauf = verlaufR.rows.map((v) => ({
        date: String(v.date),
        total: Number(v.total) || 0,
        aktiv: v.aktiv != null ? Number(v.aktiv) : null,
        passiv: v.passiv != null ? Number(v.passiv) : null,
      }));

      const antwortSenden = (nachgeholt: boolean) => {
        res.json({
          verbunden: Boolean(g.login?.tokens || g.apiKey),
          datum: zielTag,
          gesamt: total,
          aktiv,
          passiv: total != null && aktiv != null ? Math.max(0, total - aktiv) : null,
          schritte,
          /** Wurde für diese Antwort live bei Garmin nachgefragt? */
          nachgeholt,
          /** Zeitpunkt des gespeicherten Werts (Unix-Sekunden) — für „vor X Min". */
          standSek: zeile?.stand ?? null,
          /** Verbrauch je Tag (Gesamt, aktiv, passiv) — Grundlage der Bilanz. */
          verlauf,
          schnitt: schnittR.rows[0] ?? null,
        });
      };

      /*
       * Ist der gespeicherte Stand älter als zwei Minuten? Dann im Hintergrund
       * nachziehen und die Seite beim nächsten Abruf den frischeren Wert zeigen
       * lassen. Bewusst kein Warten: Die Anzeige soll sofort stehen.
       */
      const stand = zeile?.stand ? zeile.stand * 1000 : 0;
      const veraltet = !zeile || Date.now() - stand > 2 * 60_000;

      /*
       * Live nachholen nur für den laufenden Tag: Ein vergangener Tag wächst
       * nicht mehr, und ein Abruf würde nur die Historie unnötig belasten.
       */
      if (veraltet && istHeute && g.login?.tokens) {
        /* Antwort zuerst raus — dann in Ruhe nachholen. */
        antwortSenden(false);

        void (async () => {
          try {
            const frisch = await tagVoll(entschluesseln(g.login!.tokens!), heute, { leicht: true });
            if (frisch.totalCalories != null || frisch.activeCalories != null) {
              await speichereLoginTage(req.userId!, [frisch]);
            }
          } catch {
            /* Uhr nicht erreichbar — der gespeicherte Stand bleibt gültig. */
          }
        })();
        return;
      }

      /* Frisch genug: direkt antworten — Verlauf und Schnitt sind schon geladen. */
      res.json({
        verbunden: Boolean(g.login?.tokens || g.apiKey),
        datum: zielTag,
        verlauf,
        gesamt: total,
        aktiv,
        passiv: total != null && aktiv != null ? Math.max(0, total - aktiv) : null,
        schritte,
        nachgeholt: false,
        standSek: zeile?.stand ?? null,
        schnitt: {
          gesamt: schnittR.rows[0]?.total ?? null,
          aktiv: schnittR.rows[0]?.aktiv ?? null,
          tage: schnittR.rows[0]?.tage ?? 0,
        },
        stand: g.lastAutoSyncAt ?? g.cache?.fetchedAt ?? null,
      });
    } catch (err: unknown) {
      res.status(500).json({ error: err instanceof Error ? err.message : "load failed" });
    }
  });

  /**
   * Schlaf der letzten Nacht nachziehen — wenn er für den jüngsten Tag fehlt.
   *
   * Tims Beobachtung: morgens in die App, Abgleich gelaufen, die Tagesform-Karte
   * zeigt „—" für Schlaf; erst der Umweg über Health und zurück bringt den Wert.
   * Ursache: Der 5-Minuten-Takt schreibt den Tag, bevor Garmin den Schlaf der
   * Nacht hat — der leere Stand bleibt dann stehen, bis der nächste volle Lauf
   * kommt (30 Minuten). Hier wird der Schlaf einmal direkt nachgeholt, sobald
   * jemand die Startseite öffnet. Gedrosselt auf zwei Minuten je Nutzer, damit
   * nicht jeder Seitenaufruf eine Garmin-Anfrage kostet.
   */
  const schlafNachziehZuletzt = new Map<number, number>();

  /**
   * Gewichtsverlauf aus der Datenbank.
   *
   * Warum ein eigener Endpunkt: `uebernehmeGarminGewicht` schreibt nur den
   * JÜNGSTEN Garmin-Wert ins Profil (`LIMIT 1`). Die Fortschrittsseite liest
   * ausschließlich das Profil — deshalb stand dort „Noch kein Verlauf", obwohl
   * in `garmin_days` sechs Wiegungen liegen.
   *
   * Hier kommt die vollständige Reihe: Garmin-Messungen plus manuell im Profil
   * eingetragene Werte, pro Tag zusammengeführt (der Profilwert gewinnt, wenn
   * beide am selben Tag existieren — dort hat Tim bewusst eingetragen).
   */
  app.get("/api/weight/history", requireAuth, async (req: AuthRequest, res) => {
    try {
      const tage = Math.min(730, Math.max(7, Number(req.query.days) || 180));
      const [garmin, profil] = await Promise.all([
        pool.query(
          `SELECT date::text AS date, weight_kg
             FROM garmin_days
            WHERE user_id = $1 AND weight_kg IS NOT NULL AND weight_kg > 20 AND weight_kg < 400
              AND date >= CURRENT_DATE - ($2 || ' days')::interval
            ORDER BY date ASC`,
          [req.userId, tage],
        ),
        pool.query("SELECT weight_history FROM users WHERE id = $1", [req.userId]),
      ]);

      const proTag = new Map<string, { date: string; value: number; quelle: string }>();
      for (const r of garmin.rows) {
        const datum = String(r.date).slice(0, 10);
        proTag.set(datum, { date: datum, value: Math.round(Number(r.weight_kg) * 10) / 10, quelle: 'garmin' });
      }
      const verlauf = Array.isArray(profil.rows[0]?.weight_history)
        ? (profil.rows[0].weight_history as Array<{ date?: string; value?: number }>)
        : [];
      for (const v of verlauf) {
        const datum = String(v?.date ?? '').slice(0, 10);
        const wert = Number(v?.value);
        if (!/^\d{4}-\d{2}-\d{2}$/.test(datum) || !Number.isFinite(wert) || wert <= 0) continue;
        /* Profil-Eintrag überschreibt Garmin am selben Tag — bewusste Eingabe. */
        proTag.set(datum, { date: datum, value: Math.round(wert * 10) / 10, quelle: 'profil' });
      }

      res.json({
        punkte: [...proTag.values()].sort((a, b) => a.date.localeCompare(b.date)),
        zeitraum: tage,
      });
    } catch (err: unknown) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Gewicht konnte nicht geladen werden.' });
    }
  });

  app.get("/api/integrations/garmin/stats", requireAuth, async (req: AuthRequest, res) => {
    try {
      const tage = Math.min(365, Math.max(7, Number(req.query.days) || 30));
      const lade = async () =>
        (
          await pool.query(
            `SELECT * FROM garmin_days
              WHERE user_id = $1 AND date >= CURRENT_DATE - ($2 || ' days')::interval
              ORDER BY date ASC`,
            [req.userId, tage],
          )
        ).rows as Array<Record<string, unknown>>;

      let rows = await lade();

      /*
       * Fehlt die letzte Nacht, einmal live nachholen.
       *
       * Vorher stand hier `juengster.sleep_secs == null` — die Bedingung griff
       * nur, wenn der NEUESTE Tag gar keinen Schlaf hatte. Morgens liegt aber
       * oft noch eine Zeile von gestern in der Tabelle (die vom Abend davor,
       * mit Schlaf). Dann war der neueste Tag „in Ordnung", es wurde nichts
       * nachgezogen, und die Startseite zeigte keinen Schlaf — während
       * /health/schlaf über den anderen Endpunkt längst die Nacht hatte.
       *
       * Jetzt: fehlt für heute oder gestern der Schlaf, nachziehen.
       */
      const heuteYmdStat = new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Berlin" });
      const gesternYmdStat = new Date(Date.now() - 86_400_000).toLocaleDateString("sv-SE", {
        timeZone: "Europe/Berlin",
      });
      const schlafFehlt = (ymd: string) => {
        const zeile = rows.find((r) => String(r.date).slice(0, 10) === ymd);
        return !zeile || zeile.sleep_secs == null;
      };
      if (schlafFehlt(heuteYmdStat) || schlafFehlt(gesternYmdStat)) {
        const zuletzt = schlafNachziehZuletzt.get(req.userId!) ?? 0;
        if (Date.now() - zuletzt > 2 * 60_000) {
          schlafNachziehZuletzt.set(req.userId!, Date.now());
          try {
            const g = await readGarminSettings(req.userId!);
            if (g.login?.tokens) {
              /*
               * Höchstens acht Sekunden warten. Die Startseite soll nicht an
               * einer langsamen Garmin-Antwort hängen — lieber der gespeicherte
               * Stand als eine ewige Ladezeit.
               *
               * Beide Tage holen: den Schlaf von heute (Nacht auf heute) und
               * von gestern (falls die Uhr ihn erst spät hochgeladen hat).
               */
              const tokens = entschluesseln(g.login.tokens);
              const frisch = await Promise.race([
                Promise.all(
                  [heuteYmdStat, gesternYmdStat].map((datum) =>
                    tagVoll(tokens, datum, { leicht: true }).catch(() => null),
                  ),
                ),
                new Promise<null>((fertig) => setTimeout(() => fertig(null), 8000)),
              ]);
              const mitSchlaf = (frisch ?? []).filter(
                (t): t is NonNullable<typeof t> => t != null && t.sleepSecs != null,
              );
              if (mitSchlaf.length) {
                await speichereLoginTage(req.userId!, mitSchlaf);
                rows = await lade();
              }
            }
          } catch {
            /* Uhr nicht erreichbar — die gespeicherten Tage bleiben gültig. */
          }
        }
      }

      /** Durchschnitt über die vorhandenen Werte einer Spalte. */
      const mittel = (feld: string): number | null => {
        const werte = rows
          .map((x) => Number(x[feld]))
          .filter((v) => Number.isFinite(v) && v !== 0);
        if (!werte.length) return null;
        return Math.round((werte.reduce((a, b) => a + b, 0) / werte.length) * 10) / 10;
      };
      const summe = (feld: string): number =>
        rows.reduce((a, x) => a + (Number(x[feld]) || 0), 0);

      res.json({
        tage: rows.length,
        zeitraum: tage,
        reihe: rows.map((x) => ({
          date: x.date,
          schlafStunden: x.sleep_secs ? Math.round((Number(x.sleep_secs) / 3600) * 10) / 10 : null,
          schlafScore: x.sleep_score,
          hrv: x.hrv,
          ruhepuls: x.resting_hr,
          schritte: x.steps,
          etagen: x.floors,
          stress: x.stress_avg,
          bodyBatteryMin: x.bb_min,
          bodyBatteryMax: x.bb_max,
          spo2: x.spo2_avg,
          atemfrequenz: x.respiration,
          vo2max: x.vo2max,
          fitnessalter: x.fitness_age,
          gewicht: x.weight_kg,
          koerperfett: x.body_fat,
        })),
        schnitt: {
          schlafStunden: mittel("sleep_secs") ? Math.round((Number(mittel("sleep_secs")) / 3600) * 10) / 10 : null,
          schlafScore: mittel("sleep_score"),
          hrv: mittel("hrv"),
          ruhepuls: mittel("resting_hr"),
          schritte: mittel("steps"),
          etagen: mittel("floors"),
          stress: mittel("stress_avg"),
          bodyBatteryMin: mittel("bb_min"),
          bodyBatteryMax: mittel("bb_max"),
          spo2: mittel("spo2_avg"),
          atemfrequenz: mittel("respiration"),
          vo2max: mittel("vo2max"),
          fitnessalter: mittel("fitness_age"),
          gewicht: mittel("weight_kg"),
        },
        gesamt: {
          schritte: summe("steps"),
          etagen: summe("floors"),
          streckeKm: Math.round((summe("distance_m") / 1000) * 10) / 10,
          aktiveKcal: summe("active_kcal"),
        },
      });
    } catch (err: unknown) {
      res.status(500).json({ error: err instanceof Error ? err.message : "stats failed" });
    }
  });


  /*
   * Garmin-Login (inoffiziell) — zweiter Zugangsweg neben der Personal API.
   *
   * Vorteil: kein 100-Anfragen-Limit und Felder, die die offizielle API
   * vorenthält (Schlafphasen, naechtlicher SpO2, Atemfrequenz, Body Battery).
   *
   * Die Zugangsdaten werden mit AES-256-GCM verschluesselt gespeichert; der
   * Klartext liegt nur waehrend des Anmeldevorgangs im Speicher.
   */


  /**
   * Volle Historie ueber den Login-Zugang nachziehen.
   *
   * Einmalig (oder nach Bedarf) — holt jeden Tag einzeln und schreibt ihn in
   * `garmin_days`. Fortschritt laeuft ueber `garminSyncLaufend`, damit die
   * Oberflaeche einen Balken zeigen kann.
   */
  app.post("/api/integrations/garmin/login/historie", requireAuth, async (req: AuthRequest, res) => {
    try {
      const g = await readGarminSettings(req.userId!);
      if (!g.login?.tokens) {
        res.status(400).json({ error: "Garmin-Login ist nicht verbunden." });
        return;
      }
      const tage = Math.min(730, Math.max(7, Number(req.body?.tage) || 365));

      // Sofort antworten, im Hintergrund weiterlaufen: 365 Tage dauern Minuten.
      res.json({ ok: true, tage, gestartet: true });

      void (async () => {
        try {
          const tokens = entschluesseln(g.login!.tokens!);
          garminSyncLaufend.set(req.userId!, { schritt: 0, gesamt: tage, seit: Date.now() });
          const alle = await historieVoll(tokens, tage, (erledigt, gesamt) =>
            garminSyncLaufend.set(req.userId!, { schritt: erledigt, gesamt, seit: Date.now() }),
          );
          await speichereLoginTage(req.userId!, alle);

          const frisch = await readGarminSettings(req.userId!);
          await writeGarminSettings(req.userId!, {
            ...frisch,
            cache: {
              ...(frisch.cache ?? { fetchedAt: new Date().toISOString(), tage: [], nichtVerfuegbar: [] }),
              fetchedAt: new Date().toISOString(),
              tage: alle as unknown as GarminCache["tage"],
            },
            lastError: undefined,
            lastAutoSyncAt: new Date().toISOString(),
            lastVollSyncAt: new Date().toISOString(),
          });
          garminSyncLaufend.delete(req.userId!);
          console.log(`[garmin-login] Historie: ${alle.length} Tage uebernommen`);
        } catch (e) {
          garminSyncLaufend.delete(req.userId!);
          const frisch = await readGarminSettings(req.userId!).catch(() => ({} as GarminSettings));
          await writeGarminSettings(req.userId!, {
            ...frisch,
            lastError: e instanceof Error ? e.message : "Historie fehlgeschlagen.",
          }).catch(() => {});
          console.warn("[garmin-login] Historie:", e);
        }
      })();
    } catch (err: unknown) {
      res.status(500).json({ error: err instanceof Error ? err.message : "Historie fehlgeschlagen." });
    }
  });

  /** Status des Login-Zugangs (ohne Zugangsdaten zurueckzugeben). */
  app.get("/api/integrations/garmin/login", requireAuth, async (req: AuthRequest, res) => {
    try {
      const g = await readGarminSettings(req.userId!);
      const l = g.login;
      if (!l?.email) {
        res.json({ verbunden: false });
        return;
      }
      // E-Mail entschluesseln, aber nur maskiert zurueckgeben.
      let mail: string | null = null;
      try {
        const roh = entschluesseln(l.email);
        const [name, domain] = roh.split("@");
        mail = domain ? `${name.slice(0, 2)}***@${domain}` : null;
      } catch {
        mail = null;
      }
      res.json({
        verbunden: Boolean(l.tokens),
        email: mail,
        verbundenAm: l.verbundenAm ?? null,
        fehler: l.fehler ?? null,
      });
    } catch (err: unknown) {
      res.status(500).json({ error: err instanceof Error ? err.message : "Status fehlgeschlagen." });
    }
  });

  /** Schritt 1: E-Mail und Passwort. Antwortet ggf. mit "mfa". */
  app.post("/api/integrations/garmin/login", requireAuth, async (req: AuthRequest, res) => {
    try {
      const email = String(req.body?.email ?? "").trim();
      const passwort = String(req.body?.password ?? "");
      if (!email || !passwort) {
        res.status(400).json({ error: "E-Mail und Passwort sind nötig." });
        return;
      }

      const ergebnis = await anmelden(req.userId!, email, passwort);

      if (ergebnis.status === "fehler") {
        res.status(401).json({ error: ergebnis.meldung });
        return;
      }

      // Offene 2FA: Zugangsdaten trotzdem merken, aber noch keine Tokens.
      const g = await readGarminSettings(req.userId!);
      await writeGarminSettings(req.userId!, {
        ...g,
        login: {
          ...(g.login ?? {}),
          email: verschluesseln(email),
          passwort: verschluesseln(passwort),
          fehler: undefined,
        },
      });

      if (ergebnis.status === "mfa") {
        res.json({ ok: false, mfa: true, hinweis: ergebnis.hinweis });
        return;
      }

      await writeGarminSettings(req.userId!, {
        ...(await readGarminSettings(req.userId!)),
        login: {
          ...((await readGarminSettings(req.userId!)).login ?? {}),
          tokens: verschluesseln(ergebnis.tokens),
          verbundenAm: new Date().toISOString(),
          fehler: undefined,
        },
      });
      res.json({ ok: true, mfa: false });
    } catch (err: unknown) {
      res.status(500).json({ error: err instanceof Error ? err.message : "Anmeldung fehlgeschlagen." });
    }
  });

  /** Schritt 2: 2FA-Code einsenden. */
  app.post("/api/integrations/garmin/login/mfa", requireAuth, async (req: AuthRequest, res) => {
    try {
      const code = String(req.body?.code ?? "").trim();
      if (!/^\d{4,8}$/.test(code)) {
        res.status(400).json({ error: "Bitte den Code aus SMS oder App eingeben." });
        return;
      }

      const ergebnis = await bestaetigeMfa(req.userId!, code);
      if (ergebnis.status !== "ok") {
        res.status(401).json({ error: ergebnis.status === "fehler" ? ergebnis.meldung : "Unbekannt." });
        return;
      }

      const g = await readGarminSettings(req.userId!);
      await writeGarminSettings(req.userId!, {
        ...g,
        login: {
          ...(g.login ?? {}),
          tokens: verschluesseln(ergebnis.tokens),
          verbundenAm: new Date().toISOString(),
          fehler: undefined,
        },
      });
      res.json({ ok: true });
    } catch (err: unknown) {
      res.status(500).json({ error: err instanceof Error ? err.message : "Bestätigung fehlgeschlagen." });
    }
  });

  /** Login-Zugang trennen (Zugangsdaten und Tokens löschen). */
  app.delete("/api/integrations/garmin/login", requireAuth, async (req: AuthRequest, res) => {
    try {
      const g = await readGarminSettings(req.userId!);
      await writeGarminSettings(req.userId!, { ...g, login: undefined });
      res.json({ ok: true });
    } catch (err: unknown) {
      res.status(500).json({ error: err instanceof Error ? err.message : "Trennen fehlgeschlagen." });
    }
  });

  app.post("/api/integrations/garmin/connect", requireAuth, async (req: AuthRequest, res) => {
    try {
      // Eingabe säubern: Anführungszeichen, "ApiKey "-Vorsatz und Zeilenumbrüche
      // passieren beim Kopieren leicht — Garmin lehnt den Key dann mit 401 ab.
      const roh = String(req.body?.apiKey ?? "").trim();
      const apiKey = roh
        .replace(/^["']|["']$/g, "")
        .replace(/^ApiKey\s+/i, "")
        .replace(/\s+/g, "");
      if (!apiKey) {
        res.status(400).json({ error: "Garmin-API-Key fehlt." });
        return;
      }
      /*
       * Key zuerst auf Gültigkeit pruefen — dann speichern.
       *
       * Vorher wurde erst der volle Abgleich gefahren und der Key erst danach
       * gespeichert. Scheiterte irgendein Endpunkt, war der Key weg und man
       * musste ihn erneut erzeugen. Jetzt: gueltiger Key wird gespeichert, auch
       * wenn einzelne Endpunkte keine Daten liefern.
       */
      await garminToken(apiKey);
      await writeGarminSettings(req.userId!, {
        apiKey,
        connectedAt: new Date().toISOString(),
        lastError: undefined,
      });

      garminSyncLaufend.set(req.userId!, { schritt: 0, gesamt: 0, seit: Date.now() });
      const cache = await syncGarmin(apiKey, 30, (f) =>
        garminSyncLaufend.set(req.userId!, { ...f, seit: Date.now() }),
      );
      garminSyncLaufend.delete(req.userId!);
      await writeGarminSettings(req.userId!, {
        apiKey,
        connectedAt: new Date().toISOString(),
        displayName: cache.displayName,
        cache,
        lastAutoSyncAt: new Date().toISOString(),
      });
      await speichereGarminTage(req.userId!, cache.tage).catch((e) =>
        console.warn("[garmin] Historie:", e),
      );
      await uebernehmeGarminGewicht(req.userId!);
      const ersteAktivitaeten = await syncGarminAktivitaeten(apiKey, 40).catch(() => []);
      await speichereGarminAktivitaeten(req.userId!, ersteAktivitaeten).catch(() => {});
      res.json({
        ok: true,
        aktivitaeten: ersteAktivitaeten.length,
        displayName: cache.displayName ?? null,
        tage: cache.tage.length,
        nichtVerfuegbar: cache.nichtVerfuegbar,
      });
    } catch (err: unknown) {
      res.status(400).json({
        error:
          err instanceof Error && err.name === "TimeoutError"
            ? "Garmin hat nicht rechtzeitig geantwortet."
            : err instanceof Error
              ? err.message
              : "Verbindung fehlgeschlagen.",
      });
    }
  });

  app.post("/api/integrations/garmin/sync", requireAuth, async (req: AuthRequest, res) => {
    try {
      const g = await readGarminSettings(req.userId!);
      if (!g.apiKey) {
        res.status(400).json({ error: "Garmin ist nicht verbunden." });
        return;
      }
      /*
       * Vorab pruefen, ob der Key noch gilt. Ein abgelaufener Key fuehrte
       * frueher zu einem "erfolgreichen" Abgleich mit alten Cache-Werten -
       * die App zeigte dann ewig denselben Stand, ohne Fehlermeldung.
       */
      try {
        await garminToken(g.apiKey);
      } catch (e) {
        const meldung =
          e instanceof Error
            ? e.message
            : "Der Garmin-Zugang ist abgelaufen. Bitte einen neuen API-Key eintragen.";
        await writeGarminSettings(req.userId!, { ...g, lastError: meldung }).catch(() => {});
        res.status(401).json({ error: meldung, keyAbgelaufen: true });
        return;
      }
      const t0 = Date.now();
      garminSyncLaufend.set(req.userId!, { schritt: 0, gesamt: 0, seit: Date.now() });
      const cache = await syncGarmin(g.apiKey, 30, (f) =>
        garminSyncLaufend.set(req.userId!, { ...f, seit: Date.now() }),
      );
      await writeGarminSettings(req.userId!, {
        ...g,
        cache,
        displayName: cache.displayName ?? g.displayName,
        lastError: undefined,
        lastAutoSyncAt: new Date().toISOString(),
        // Manueller Sync ist immer ein VOLLER Lauf - sonst denkt der Takt,
        // es sei nur der leichte gewesen und holt die Historie nie.
        lastVollSyncAt: new Date().toISOString(),
      });
      await speichereGarminTage(req.userId!, cache.tage).catch((e) =>
        console.warn("[garmin] Historie:", e),
      );
      await uebernehmeGarminGewicht(req.userId!);
      garminSyncLaufend.delete(req.userId!);
      res.json({
        ok: true,
        ms: Date.now() - t0,
        tage: cache.tage.length,
        felder: felderStand(cache.tage),
        nichtVerfuegbar: cache.nichtVerfuegbar,
      });
    } catch (err: unknown) {
      garminSyncLaufend.delete(req.userId!);
      const meldung = err instanceof Error ? err.message : "Sync fehlgeschlagen.";
      const g = await readGarminSettings(req.userId!).catch(() => ({} as GarminSettings));
      await writeGarminSettings(req.userId!, { ...g, lastError: meldung }).catch(() => {});
      res.status(500).json({ error: meldung });
    }
  });

  /**
   * Personal API trennen.
   *
   * Wichtig: nur die Felder der Personal API entfernen (Key, Cache, Zähler).
   * Der Login-Zugang ist ein eigener Weg und bleibt bestehen — vorher wurde der
   * ganze `garmin`-Block gelöscht, womit auch die Anmeldedaten weg waren.
   */
  app.delete("/api/integrations/garmin", requireAuth, async (req: AuthRequest, res) => {
    try {
      await pool.query(
        `UPDATE users
            SET profile_extras = jsonb_set(
                  COALESCE(profile_extras,'{}'::jsonb),
                  '{garmin}',
                  COALESCE(profile_extras->'garmin','{}'::jsonb)
                    - 'apiKey' - 'cache' - 'connectedAt' - 'displayName'
                    - 'lastError' - 'lastAutoSyncAt' - 'lastVollSyncAt'
                ),
                updated_at = NOW()
          WHERE id = $1`,
        [req.userId],
      );
      res.json({ ok: true });
    } catch (err: unknown) {
      res.status(500).json({ error: err instanceof Error ? err.message : "disconnect failed" });
    }
  });

  /**
   * Datenquellen umschalten.
   *
   * Tim wollte Personal API und Intervals.icu VORÜBERGEHEND aus, um den
   * Garmin-Login allein zu beurteilen. Der Login selbst lässt sich hier nicht
   * abschalten — er ist die Quelle, die geprüft werden soll.
   */
  app.put("/api/integrations/quellen", requireAuth, async (req: AuthRequest, res) => {
    try {
      const personalApi =
        typeof req.body?.personalApi === "boolean" ? req.body.personalApi : undefined;
      const intervals = typeof req.body?.intervals === "boolean" ? req.body.intervals : undefined;
      if (personalApi === undefined && intervals === undefined) {
        res.status(400).json({ error: "Keine Quelle angegeben." });
        return;
      }
      const schreiben =
        typeof req.body?.schreiben === "boolean" ? req.body.schreiben : undefined;
      await setzeQuellen(req.userId!, { personalApi, intervals, schreiben });
      res.json({ ok: true, quellen: await leseQuellen(req.userId!) });
    } catch (err: unknown) {
      res.status(500).json({ error: err instanceof Error ? err.message : "Speichern fehlgeschlagen." });
    }
  });

  /**
   * Handy-Health als zweite Quelle: Einstellungen und Webhook.
   *
   * Hintergrund: Garmin liefert einen Tag erst, wenn die Uhr hochgeladen hat —
   * laut Geräteeinstellungen `autoSyncMinutesBeforeSync = 240`, also durchaus
   * erst nach vier Stunden. Health Connect (Android) bzw. Apple Health (iOS)
   * haben Schritte und Kalorien deutlich früher. Tim will deshalb beides, aber
   * ohne Doppelzählung: je Feld gilt der aktuellere Stand.
   *
   * Die Oberfläche zeigt nur die Quelle, die zum Gerät passt — Android Health
   * Connect, iPhone Apple Health, Desktop Garmin. Der Server entscheidet das
   * nicht, er nimmt jede Nutzlast an, die den Schlüssel kennt.
   */

  type HealthEinstellung = {
    /** Zufälliger Schlüssel, den die Exporter-App als `?key=` mitschickt. */
    token?: string;
    /** Zuletzt bestätigte Quelle und Zeitpunkt. */
    quelle?: string;
    letzterEmpfang?: string;
    aktiv?: boolean;
  };

  const leseHealthEinstellung = async (userId: number): Promise<HealthEinstellung> => {
    const r = await pool.query("SELECT profile_extras FROM users WHERE id=$1", [userId]);
    const extras = (r.rows[0]?.profile_extras || {}) as Record<string, unknown>;
    return ((extras.health as HealthEinstellung) || {}) as HealthEinstellung;
  };

  const schreibeHealthEinstellung = async (
    userId: number,
    naechste: HealthEinstellung,
  ): Promise<void> => {
    await pool.query(
      `UPDATE users
          SET profile_extras = jsonb_set(
                COALESCE(profile_extras,'{}'::jsonb), '{health}', $2::jsonb, true
              ),
              updated_at = NOW()
        WHERE id=$1`,
      [userId, JSON.stringify(naechste)],
    );
  };

  app.get("/api/integrations/health", requireAuth, async (req: AuthRequest, res) => {
    try {
      const h = await leseHealthEinstellung(req.userId!);
      const ereignisse = await pool.query(
        `SELECT empfangen_am, quelle, tage, felder, unbekannt, fehler
           FROM health_webhook_ereignisse WHERE user_id=$1
          ORDER BY empfangen_am DESC LIMIT 5`,
        [req.userId!],
      );
      /*
       * Der Schlüssel wird nur zurückgegeben, wenn es schon einen gibt — sonst
       * legt ihn `POST` an. So steht in der Oberfläche nie ein Schlüssel, der
       * gar nicht gilt.
       */
      res.json({
        verbunden: Boolean(h.token),
        token: h.token ?? null,
        letzterEmpfang: h.letzterEmpfang ?? null,
        quelle: h.quelle ?? null,
        aktiv: h.aktiv !== false,
        ereignisse: ereignisse.rows,
        felder: HEALTH_FELDER.map((f) => ({
          feld: f,
          label: HEALTH_FELD_LABEL[f],
          /** Kann diese Größe überhaupt vom Handy kommen? */
          vomHandy: true,
        })),
      });
    } catch (err: unknown) {
      res.status(500).json({ error: err instanceof Error ? err.message : "load failed" });
    }
  });

  /** Schlüssel anlegen — oder neu erzeugen, wenn der alte abhandenkam. */
  app.post("/api/integrations/health/token", requireAuth, async (req: AuthRequest, res) => {
    try {
      const h = await leseHealthEinstellung(req.userId!);
      const neu = String(req.body?.neu ?? "") === "true" || !h.token;
      const token = neu ? randomBytes(24).toString("hex") : h.token!;
      const naechste: HealthEinstellung = { ...h, token, aktiv: true };
      await schreibeHealthEinstellung(req.userId!, naechste);
      res.json({ ok: true, token });
    } catch (err: unknown) {
      res.status(500).json({ error: err instanceof Error ? err.message : "token failed" });
    }
  });

  /** Handy-Quelle abschalten — der Schlüssel bleibt, damit nichts neu muss. */
  app.delete("/api/integrations/health", requireAuth, async (req: AuthRequest, res) => {
    try {
      const h = await leseHealthEinstellung(req.userId!);
      await schreibeHealthEinstellung(req.userId!, { ...h, aktiv: false });
      res.json({ ok: true });
    } catch (err: unknown) {
      res.status(500).json({ error: err instanceof Error ? err.message : "disconnect failed" });
    }
  });

  /**
   * Der Webhook selbst.
   *
   * Bewusst außerhalb von `requireAuth`: Die Exporter-App kann keinen
   * Bearer-Token setzen, sondern nur eine URL aufrufen. Der zufällige
   * Schlüssel steht deshalb in der URL (`?key=`), alternativ im Header
   * `x-api-key`. Beides wird geprüft, ein Treffer genügt.
   *
   * Kein Rate-Limit pro IP: Unterwegs kommt der Upload über den Tunnel, da
   * teilen sich alle Nutzer eine Adresse. Stattdessen zählt die Trefferquote
   * des Schlüssels — er hat 48 Hex-Zeichen, ein Erraten ist praktisch aus.
   */
  app.post("/api/integrations/health/webhook", async (req, res) => {
    const start = Date.now();
    const key = String(
      (req.query.key as string | undefined) ??
        req.get("x-api-key") ??
        (req.body as { key?: string })?.key ??
        "",
    ).trim();

    if (!key) {
      res.status(401).json({ error: "key fehlt" });
      return;
    }

    try {
      const r = await pool.query(
        `SELECT id, profile_extras FROM users
          WHERE profile_extras->'health'->>'token' = $1 LIMIT 1`,
        [key],
      );
      if (!r.rows.length) {
        res.status(401).json({ error: "key unbekannt" });
        return;
      }
      const userId = Number(r.rows[0].id);
      const extras = (r.rows[0].profile_extras || {}) as Record<string, unknown>;
      const h = (extras.health || {}) as HealthEinstellung;
      if (h.aktiv === false) {
        res.status(403).json({ error: "Handy-Quelle ist abgeschaltet" });
        return;
      }

      const geparst = parseHealthNutzlast(req.body);

      /*
       * Test-Ping der Exporter-App: Adresse und Schlüssel stimmen, es sind aber
       * keine Daten dabei. Antworten, nichts speichern — sonst würde jeder
       * „Test"-Tippen einen leeren Tag anlegen.
       */
      if (geparst.test && !geparst.tage.length) {
        res.json({
          ok: true,
          test: true,
          quelle: geparst.quelle,
          message: "Schlüssel und Adresse stimmen.",
        });
        return;
      }

      const tage: SchreibTag[] = geparst.tage.map((t) => ({
        date: t.date,
        stand: t.stand,
        werte: t.werte,
      }));

      const ergebnis = tage.length
        ? await schreibeTageMitFrische(userId, geparst.quelle, tage)
        : { uebernommen: 0, verworfen: 0 };

      await pool.query(
        `INSERT INTO health_webhook_ereignisse
           (user_id, quelle, tage, felder, unbekannt)
         VALUES ($1,$2,$3,$4,$5)`,
        [userId, geparst.quelle, tage.length, geparst.felder, geparst.unbekannt],
      );
      await schreibeHealthEinstellung(userId, {
        ...h,
        aktiv: true,
        quelle: geparst.quelle,
        letzterEmpfang: new Date().toISOString(),
      });

      /*
       * Alte Ereignisse wegräumen: Die letzten 200 reichen für die Anzeige und
       * die Fehlersuche, alles darüber ist Ballast.
       */
      void pool
        .query(
          `DELETE FROM health_webhook_ereignisse
            WHERE user_id=$1 AND id NOT IN (
              SELECT id FROM health_webhook_ereignisse
               WHERE user_id=$1 ORDER BY empfangen_am DESC LIMIT 200
            )`,
          [userId],
        )
        .catch(() => undefined);

      res.json({
        ok: true,
        quelle: geparst.quelle,
        tage: tage.length,
        uebernommen: ergebnis.uebernommen,
        verworfen: ergebnis.verworfen,
        felder: geparst.felder,
        unbekannt: geparst.unbekannt,
        ms: Date.now() - start,
      });
    } catch (err: unknown) {
      const text = err instanceof Error ? err.message : "webhook failed";
      /* Sichtbar machen: Ohne Log steht im Betrieb nur ein nacktes 500. */
      console.error("[health-webhook]", text);
      try {
        const r = await pool.query(
          `SELECT id FROM users WHERE profile_extras->'health'->>'token' = $1 LIMIT 1`,
          [key],
        );
        if (r.rows.length) {
          await pool.query(
            `INSERT INTO health_webhook_ereignisse (user_id, quelle, tage, felder, unbekannt, fehler)
             VALUES ($1, 'unbekannt', 0, '{}', '{}', $2)`,
            [Number(r.rows[0].id), text.slice(0, 500)],
          );
        }
      } catch {
        /* Protokollieren darf den Fehlerpfad nicht kippen. */
      }
      res.status(500).json({ error: text });
    }
  });


  app.post("/api/integrations/garmin/schreiben", requireAuth, async (req: AuthRequest, res) => {
    try {
      const ergebnis = await schreibeNachGarmin(req.userId!);
      res.json({ ok: !ergebnis.fehler, ...ergebnis });
    } catch (err: unknown) {
      res.status(500).json({ error: err instanceof Error ? err.message : "Schreiben fehlgeschlagen." });
    }
  });

  app.get("/api/integrations/intervals", requireAuth, async (req: AuthRequest, res) => {
    try {
      const s = await readIntervalsSettings(req.userId!);
      const cache = s.cache;
      res.json({
        connected: Boolean(s.apiKey),
        athleteId: s.athleteId ?? "0",
        athleteName: s.athleteName ?? cache?.athlete?.name ?? null,
        connectedAt: s.connectedAt ?? null,
        lastError: s.lastError ?? null,
        lastSync: cache?.fetchedAt ?? null,
        syncIntervalHours: normalisiereIntervall(s.syncIntervalHours),
        syncIntervalOptions: SYNC_INTERVAL_OPTIONS,
        syncWorkouts: s.syncWorkouts !== false,
        activityCount: cache?.activities?.length ?? 0,
        latestActivity: cache?.activities?.[0]
          ? {
              date: String(cache.activities[0].start_date_local ?? "").slice(0, 10),
              type: cache.activities[0].type ?? null,
              name: cache.activities[0].name ?? null,
            }
          : null,
        fitness: cache?.wellness?.length
          ? {
              ctl: cache.wellness[cache.wellness.length - 1].ctl ?? null,
              atl: cache.wellness[cache.wellness.length - 1].atl ?? null,
              tsb: cache.wellness[cache.wellness.length - 1].tsb ?? null,
            }
          : null,
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : "Status konnte nicht geladen werden." });
    }
  });

  /** Verbinden: Key pruefen, Stammdaten holen, sofort einmal synchronisieren. */
  app.post("/api/integrations/intervals/connect", requireAuth, async (req: AuthRequest, res) => {
    try {
      const apiKey = String(req.body?.apiKey ?? "").trim();
      const athleteIdRaw = String(req.body?.athleteId ?? "0").trim();
      if (!apiKey) {
        res.status(400).json({ error: "API-Key fehlt." });
        return;
      }
      const athleteId = athleteIdRaw || "0";

      // Erst pruefen, dann speichern - so landet kein ungueltiger Key in der DB.
      const athlete = await fetchAthlete(apiKey, athleteId);
      const cache = await syncIntervals(apiKey, athleteId, 30);

      const settings: IntervalsSettings = {
        apiKey,
        athleteId,
        connectedAt: new Date().toISOString(),
        athleteName: typeof athlete.name === "string" ? athlete.name : undefined,
        lastError: undefined,
        cache,
      };
      await writeIntervalsSettings(req.userId!, settings);

      res.json({
        ok: true,
        athleteName: settings.athleteName ?? null,
        activityCount: cache.activities.length,
        lastSync: cache.fetchedAt,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Verbindung fehlgeschlagen.";
      const prev = await readIntervalsSettings(req.userId!).catch(() => ({} as IntervalsSettings));
      await writeIntervalsSettings(req.userId!, { ...prev, lastError: msg }).catch(() => {});
      res.status(400).json({ error: msg });
    }
  });

  /** Erneut synchronisieren (Coach sieht frische Daten). */
  /**
   * Alles neu ziehen — Garmin komplett plus die Trainingslast aus Intervals.
   *
   * Der Aktualisieren-Button in der Wellness-Ansicht rief bisher nur den
   * Intervals-Sync auf. Bei Garmin als Quelle passierte damit nichts: kein
   * Tageswert, keine Aktivität, keine Historie wurde neu geholt.
   *
   * Hier läuft stattdessen der vollständige Abgleich aller Kanäle:
   * Tageswerte (27 Felder), Aktivitäten, Historientabelle.
   */
  app.post("/api/integrations/refresh", requireAuth, async (req: AuthRequest, res) => {
    const t0 = Date.now();
    const tage = Math.min(120, Math.max(7, Number(req.body?.days) || 30));
    const bericht: Record<string, unknown> = {};

    try {
      const g = await readGarminSettings(req.userId!);
      const quellen = await leseQuellen(req.userId!);

      /* ---------- Weg 1: Login (bevorzugt, alle Felder) ---------- */
      if (g.login?.tokens) {
        garminSyncLaufend.set(req.userId!, { schritt: 0, gesamt: tage, seit: Date.now() });
        merkeLauf(req.userId!, { schritt: 0, gesamt: tage, seit: Date.now() });
        try {
          const tokens = entschluesseln(g.login.tokens);
          const heuteYmd = new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' });
          const sammlung: LoginTag[] = [];

          /*
           * Voller Lauf: jeder Tag einzeln mit allen Feldern. Bewusst nicht
           * `historieVoll`, weil der Refresh nur die letzten `tage` anfassen
           * soll — die Historie hat ihren eigenen Endpunkt.
           */
          let fertig = 0;
          for (let i = 0; i < tage; i++) {
            const d = new Date();
            d.setDate(d.getDate() - i);
            const ymd = d.toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' });
            try {
              /* Heute braucht alle Felder, aeltere Tage nur die Tageswerte. */
              sammlung.push(await tagVoll(tokens, ymd, { leicht: ymd !== heuteYmd }));
            } catch (e) {
              console.warn('[garmin-refresh] Tag', ymd, e);
            }
            fertig++;
            garminSyncLaufend.set(req.userId!, { schritt: fertig, gesamt: tage, seit: Date.now() });
            setzeLaufSchritt(req.userId!, fertig, tage);
          }

          await speichereLoginTage(req.userId!, sammlung);

          const anzahlAktivitaeten = await (async () => {
            try {
              const ak = await garminAktivitaetenLogin(tokens, 40);
              /*
               * Rohantwort übersetzen — sonst fehlt `date` und der Insert
               * scheitert stumm (genau daran kamen neue Einheiten hier nie an).
               */
              const gemappt = mappeGarminAktivitaeten(ak);
              await speichereGarminAktivitaeten(req.userId!, gemappt).catch((e) => {
                console.warn("[garmin-refresh] Aktivitäten speichern:", e);
              });
              return gemappt.length;
            } catch (e) {
              console.warn("[garmin-refresh] Aktivitäten abrufen:", e);
              return 0;
            }
          })();

          await writeGarminSettings(req.userId!, {
            ...g,
            lastAutoSyncAt: new Date().toISOString(),
            lastVollSyncAt: new Date().toISOString(),
            /*
             * Auch den Aktivitaets-Zeitstempel setzen: Dieser Lauf hat sie
             * gerade geholt. Ohne das würde der Hintergrund-Takt direkt danach
             * noch einmal fragen.
             */
            lastAktivitaetSyncAt: new Date().toISOString(),
            lastError: undefined,
          });

          bericht.garmin = {
            tage: sammlung.length,
            aktivitaeten: anzahlAktivitaeten,
            quelle: 'login',
          };
          merkeLauf(req.userId!, {
            schritt: sammlung.length,
            gesamt: tage,
            seit: letzterLaufVon(req.userId!)?.seit ?? Date.now(),
            fertigAm: Date.now(),
            ergebnis: `${sammlung.length} Tage · ${anzahlAktivitaeten} Einheiten`,
          });
        } catch (e) {
          bericht.garmin = { fehler: e instanceof Error ? e.message : 'Garmin-Abgleich fehlgeschlagen.' };
          merkeLauf(req.userId!, {
            schritt: letzterLaufVon(req.userId!)?.schritt ?? 0,
            gesamt: tage,
            seit: letzterLaufVon(req.userId!)?.seit ?? Date.now(),
            fertigAm: Date.now(),
            fehler: e instanceof Error ? e.message : 'Garmin-Abgleich fehlgeschlagen.',
          });
        } finally {
          garminSyncLaufend.delete(req.userId!);
        }
      } else if (g.apiKey && quellen.personalApi) {
        // Startwert 0/0 — syncGarmin meldet gleich danach die echte Gesamtzahl.
        garminSyncLaufend.set(req.userId!, { schritt: 0, gesamt: 0, seit: Date.now() });
        try {
          // Ein einziger vollständiger Durchlauf: alle 27 Felder, alle Aktivitäten.
          const cache = await syncGarmin(g.apiKey, tage, (f) =>
            garminSyncLaufend.set(req.userId!, { ...f, seit: Date.now() }),
          );
          await writeGarminSettings(req.userId!, {
            ...g,
            cache,
            displayName: cache.displayName ?? g.displayName,
            lastError: undefined,
            lastAutoSyncAt: new Date().toISOString(),
          });
          await speichereGarminTage(req.userId!, cache.tage).catch((e) =>
            console.warn("[garmin] Historie:", e),
          );
          const aktivitaeten = await syncGarminAktivitaeten(g.apiKey, 40).catch(() => []);
          await speichereGarminAktivitaeten(req.userId!, aktivitaeten).catch((e) =>
            console.warn("[garmin] Aktivitaeten:", e),
          );

          bericht.garmin = {
            tage: cache.tage.length,
            felder: felderStand(cache.tage),
            aktivitaeten: aktivitaeten.length,
            nichtVerfuegbar: cache.nichtVerfuegbar,
          };
        } catch (e) {
          bericht.garmin = { fehler: e instanceof Error ? e.message : "Garmin-Abgleich fehlgeschlagen." };
        } finally {
          // Immer aufraeumen, auch im Fehlerfall — sonst steht die App ewig auf "laeuft".
          garminSyncLaufend.delete(req.userId!);
        }
      } else {
        bericht.garmin = { nichtVerbunden: true };
      }

      /*
       * Werte aus der App zurueck auf die Uhr. Laeuft nach dem Lesen, damit
       * ein gerade eingetragenes Gewicht sofort bei Garmin steht. Der Merker
       * in `garmin_schreibstand` verhindert Wiederholungen.
       */
      if (quellen.schreiben && g.login?.tokens) {
        try {
          bericht.geschrieben = await schreibeNachGarmin(req.userId!);
        } catch (e) {
          bericht.geschrieben = { fehler: e instanceof Error ? e.message : 'Schreiben fehlgeschlagen.' };
        }
      }

      // Intervals zusaetzlich, falls verbunden und nicht abgeschaltet.
      const s = quellen.intervals ? await readIntervalsSettings(req.userId!) : ({} as IntervalsSettings);
      if (s.apiKey) {
        try {
          const cache = await syncIntervals(s.apiKey, s.athleteId ?? "0", tage);
          await writeIntervalsSettings(req.userId!, {
            ...s,
            cache,
            lastError: undefined,
            lastAutoSyncAt: new Date().toISOString(),
          });
          bericht.intervals = { tage: cache.wellness?.length ?? 0 };
        } catch (e) {
          bericht.intervals = { fehler: e instanceof Error ? e.message : "Intervals-Abgleich fehlgeschlagen." };
        }
      }

      res.json({ ok: true, ms: Date.now() - t0, ...bericht });
    } catch (err: unknown) {
      garminSyncLaufend.delete(req.userId!);
      res.status(500).json({ error: err instanceof Error ? err.message : "Aktualisieren fehlgeschlagen." });
    }
  });

  app.post("/api/integrations/intervals/sync", requireAuth, async (req: AuthRequest, res) => {
    try {
      const s = await readIntervalsSettings(req.userId!);
      if (!s.apiKey) {
        res.status(400).json({ error: "Intervals.icu ist nicht verbunden." });
        return;
      }
      const days = Math.min(120, Math.max(7, Number(req.body?.days) || 30));

      // Vorher/nachher vergleichen: so sieht man, ob wirklich Neues kam.
      const vorher = s.cache?.activities?.[0]?.start_date_local
        ? String(s.cache.activities[0].start_date_local).slice(0, 10)
        : null;

      const altHeute = s.cache?.wellness?.[s.cache.wellness.length - 1];

      const cache = await syncIntervals(s.apiKey, s.athleteId ?? "0", days);
      await writeIntervalsSettings(req.userId!, { ...s, cache, lastError: undefined, lastAutoSyncAt: new Date().toISOString() });

      // Wellness-Fortschritt des laufenden Tages mitmelden (Schritte, Puls, Schlaf).
      const neuHeute = cache.wellness?.[cache.wellness.length - 1];
      const wellnessNeu = (() => {
        if (!neuHeute) return null;
        if (!altHeute || altHeute.date !== neuHeute.date) return neuHeute.date;
        const gleich =
          altHeute.steps === neuHeute.steps &&
          altHeute.restingHr === neuHeute.restingHr &&
          altHeute.hrv === neuHeute.hrv &&
          altHeute.sleepSecs === neuHeute.sleepSecs;
        return gleich ? null : neuHeute.date;
      })();

      const nachher = cache.activities?.[0]?.start_date_local
        ? String(cache.activities[0].start_date_local).slice(0, 10)
        : null;
      const neu = Boolean(nachher && nachher !== vorher);

      res.json({
        ok: true,
        activityCount: cache.activities.length,
        lastSync: cache.fetchedAt,
        neuesteAktivitaet: nachher,
        neuSeitLetztemSync: neu,
        wellnessAktualisiert: wellnessNeu,
        todayWellness: neuHeute
          ? {
              date: neuHeute.date,
              schritte: neuHeute.steps ?? null,
              ruhepuls: neuHeute.restingHr ?? null,
              hrv: neuHeute.hrv ?? null,
              schlafStunden: neuHeute.sleepSecs ? Math.round((neuHeute.sleepSecs / 3600) * 10) / 10 : null,
            }
          : null,
        // Der Abgleich mit der Uhr laeuft bei Intervals automatisch. Keine neuen
        // Aktivitaeten heisst in der Regel: es wurde nicht trainiert, kein Fehler.
        hinweis: neu ? null : "Seit dem letzten Training ist keine neue Aktivität dazugekommen.",
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Sync fehlgeschlagen.";
      const s = await readIntervalsSettings(req.userId!).catch(() => ({} as IntervalsSettings));
      await writeIntervalsSettings(req.userId!, { ...s, lastError: msg }).catch(() => {});
      res.status(502).json({ error: msg });
    }
  });

  /** Wellness-/Garmin-Daten fuer die eigene Ansicht (Schlaf, Schritte, HRV, Form). */
  app.get("/api/integrations/intervals/wellness", requireAuth, async (req: AuthRequest, res) => {
    try {
      const tage = Math.min(180, Math.max(7, Number(req.query.days) || 60));

      /*
       * Datenquelle ist Garmin (direkt), nicht Intervals.
       *
       * Tims Vorgabe: „lesen nur aus der Garmin API, über Intervals nur schreiben".
       * Garmin liefert Schlaf, HRV, Stress, Body Battery, SpO₂ tagesaktuell;
       * Intervals trägt nur noch die Trainingslast (CTL/ATL/TSB) und die Einheiten
       * bei, weil die Personal API die nicht in dieser Form hergibt.
       */
      const g = await readGarminSettings(req.userId!);

      /*
       * Datenquelle ist die Tabelle `garmin_days`, nicht der JSON-Cache.
       *
       * Der Cache wird beim leichten 5-Minuten-Lauf nur mit den Feldern
       * gefuellt, die dieser Lauf holt — HRV, Stress, Body Battery und SpO2
       * fehlen dort also. Die Tabelle wird bei jedem Lauf vollstaendig
       * geschrieben und haelt die ganze Historie. Deshalb hier aus der
       * Tabelle lesen und den Cache nur als Rueckfallebene nehmen.
       */
      const tabellenTage = await pool.query(
        `SELECT date::text AS date, sleep_secs, sleep_score, sleep_quality, deep_secs, light_secs,
                rem_secs, awake_secs, sleep_stress, sleep_hr, spo2_night, respiration_night,
                hrv, hrv_status, resting_hr, min_hr, max_hr, steps, floors, distance_m,
                active_kcal, total_kcal, stress_avg, stress_max, bb_min, bb_max,
                spo2_avg, respiration, vo2max, fitness_age, weight_kg, body_fat,
                readiness, readiness_level, training_status, daten_bis
           FROM garmin_days
          WHERE user_id = $1 AND date >= CURRENT_DATE - ($2 || ' days')::interval
          ORDER BY date ASC`,
        [req.userId, tage],
      );

      const garminTage: GarminCache["tage"] = tabellenTage.rows.length
        ? (tabellenTage.rows.map((r) => ({
            date: r.date,
            sleepSecs: r.sleep_secs ?? undefined,
            sleepScore: r.sleep_score ?? undefined,
            sleepQuality: r.sleep_quality ?? undefined,
            deepSecs: r.deep_secs ?? undefined,
            lightSecs: r.light_secs ?? undefined,
            remSecs: r.rem_secs ?? undefined,
            awakeSecs: r.awake_secs ?? undefined,
            sleepStress: r.sleep_stress ?? undefined,
            sleepHr: r.sleep_hr ?? undefined,
            spo2Night: r.spo2_night != null ? Number(r.spo2_night) : undefined,
            respirationNight: r.respiration_night != null ? Number(r.respiration_night) : undefined,
            hrv: r.hrv ?? undefined,
            hrvStatus: r.hrv_status ?? undefined,
            restingHr: r.resting_hr ?? undefined,
            minHr: r.min_hr ?? undefined,
            maxHr: r.max_hr ?? undefined,
            steps: r.steps ?? undefined,
            floors: r.floors ?? undefined,
            distanceMeters: r.distance_m ?? undefined,
            activeCalories: r.active_kcal ?? undefined,
            totalCalories: r.total_kcal ?? undefined,
            stressAvg: r.stress_avg ?? undefined,
            stressMax: r.stress_max ?? undefined,
            bodyBatteryMin: r.bb_min ?? undefined,
            bodyBatteryMax: r.bb_max ?? undefined,
            spo2Avg: r.spo2_avg != null ? Number(r.spo2_avg) : undefined,
            respiration: r.respiration != null ? Number(r.respiration) : undefined,
            vo2max: r.vo2max != null ? Number(r.vo2max) : undefined,
            fitnessAge: r.fitness_age ?? undefined,
            weightKg: r.weight_kg != null ? Number(r.weight_kg) : undefined,
            bodyFat: r.body_fat != null ? Number(r.body_fat) : undefined,
            readiness: r.readiness ?? undefined,
            readinessLevel: r.readiness_level ?? undefined,
            trainingStatus: r.training_status ?? undefined,
            /* Bis wann Garmin Daten hat — für den ehrlichen „Stand". */
            datenBis: r.daten_bis ?? undefined,
          })) as GarminCache["tage"])
        : g.cache?.tage ?? [];

      let garminNichtVerfuegbar = g.cache?.nichtVerfuegbar ?? [];
      let garminFehler: string | null = g.lastError ?? null;

      /*
       * Kein eigener Sync mehr an dieser Stelle.
       *
       * Der Hintergrund-Takt (5 Min leicht / 30 Min voll) schreibt laufend in
       * `garmin_days`. Ein zweiter Sync hier brachte nur die Personal-API-Werte
       * (ohne Schlafphasen, Readiness, SpO2) und ueberschrieb den Cache mit
       * einem aelteren Stand. Die Tabelle oben ist immer die frischeste Quelle.
       */

      // Trainingslast aus Intervals — nur lesen, wenn verbunden und nicht abgeschaltet.
      const quellenWellness = await leseQuellen(req.userId!);
      let intervals = quellenWellness.intervals
        ? await readIntervalsSettings(req.userId!)
        : ({} as IntervalsSettings);
      if (intervals.apiKey && syncFaellig(intervals)) {
        try {
          const cache = await syncIntervals(intervals.apiKey, intervals.athleteId ?? "0", tage);
          intervals = { ...intervals, cache, lastAutoSyncAt: new Date().toISOString(), lastError: undefined };
          await writeIntervalsSettings(req.userId!, intervals);
        } catch (e) {
          intervals = {
            ...intervals,
            lastAutoSyncAt: new Date().toISOString(),
            lastError: e instanceof Error ? e.message : "Sync fehlgeschlagen.",
          };
          await writeIntervalsSettings(req.userId!, intervals).catch(() => {});
        }
      }

      /** Trainingslast je Datum (Intervals). Wird auf die Garmin-Tage gelegt. */
      const lastProTag = new Map<string, { ctl?: number; atl?: number; tsb?: number }>();
      for (const w of intervals.cache?.wellness ?? []) {
        lastProTag.set(String(w.date), { ctl: w.ctl, atl: w.atl, tsb: w.tsb });
      }

      // Beide Quellen zu einer Tagesreihe verbinden: Garmin führt, Intervals ergänzt.
      const proTag = new Map<string, Record<string, unknown>>();
      const eintrag = (datum: string): Record<string, unknown> => {
        const k = String(datum ?? "").slice(0, 10);
        if (!proTag.has(k)) {
          const last = lastProTag.get(k) ?? {};
          proTag.set(k, {
            date: k,
            ctl: last.ctl ?? null,
            atl: last.atl ?? null,
            tsb: last.tsb ?? null,
          });
        }
        return proTag.get(k)!;
      };

      // Auch reine Intervals-Tage anlegen (Trainingslast ohne Garmin-Werte).
      for (const datum of lastProTag.keys()) eintrag(datum);

      for (const t of garminTage) {
        const e = eintrag(t.date);
        if (t.sleepSecs != null) e.sleepSecs = t.sleepSecs;
        if (t.sleepScore != null) e.sleepScore = t.sleepScore;
        if (t.sleepQuality != null) e.sleepQuality = t.sleepQuality;
        if (t.hrv != null) e.hrv = t.hrv;
        if (t.hrvStatus != null) e.hrvStatus = t.hrvStatus;
        if (t.restingHr != null) e.restingHr = t.restingHr;
        if (t.minHr != null) e.minHr = t.minHr;
        if (t.maxHr != null) e.maxHr = t.maxHr;
        if (t.steps != null) e.steps = t.steps;
        if (t.floors != null) e.floors = t.floors;
        if (t.distanceMeters != null) e.distanceMeters = t.distanceMeters;
        if (t.vo2max != null) e.vo2max = t.vo2max;
        if (t.fitnessAge != null) e.fitnessAge = t.fitnessAge;
        if (t.weightKg != null) e.weight = t.weightKg;
        if (t.bodyFat != null) e.bodyFat = t.bodyFat;
        if (t.deepSecs != null) e.deepSecs = t.deepSecs;
        if (t.remSecs != null) e.remSecs = t.remSecs;
        if (t.lightSecs != null) e.lightSecs = t.lightSecs;
        if (t.awakeSecs != null) e.awakeSecs = t.awakeSecs;
        if (t.activeCalories != null) e.activeCalories = t.activeCalories;
        if (t.totalCalories != null) e.totalCalories = t.totalCalories;
        if (t.stressAvg != null) e.stress = t.stressAvg;
        if (t.stressMax != null) e.stressMax = t.stressMax;
        if (t.bodyBatteryMin != null) e.bodyBatteryMin = t.bodyBatteryMin;
        if (t.bodyBatteryMax != null) e.bodyBatteryMax = t.bodyBatteryMax;
        if (t.spo2Avg != null) e.spo2 = t.spo2Avg;
        if (t.respiration != null) e.respiration = t.respiration;
        /* Readiness und Trainingsstatus fehlten hier — deshalb kamen sie nie an. */
        if (t.readiness != null) e.readiness = t.readiness;
        if (t.readinessLevel != null) e.readinessLevel = t.readinessLevel;
        if (t.trainingStatus != null) e.trainingStatus = t.trainingStatus;
        /*
         * Bis wann Garmin Daten hat. Wird durchgereicht, damit die Anzeige den
         * echten Datenstand zeigen kann statt des Abrufzeitpunkts.
         */
        if (t.datenBis != null) e.datenBis = t.datenBis;
      }

      const alle = [...proTag.values()]
        .sort((a, b) => String(a.date).localeCompare(String(b.date)))
        .slice(-tage);

      const hat = (feld: string) => alle.some((w) => typeof w[feld] === "number");

      // Was fehlt, offen benennen — getrennt nach Quelle.
      const nichtVerfuegbar: string[] = [];
      if (!hat("stress")) nichtVerfuegbar.push("Stress");
      if (!hat("bodyBatteryMax")) nichtVerfuegbar.push("Body Battery");
      if (!hat("spo2")) nichtVerfuegbar.push("SpO2");
      if (!hat("respiration")) nichtVerfuegbar.push("Atemfrequenz");

      res.json({
        fetchedAt: g.cache?.fetchedAt ?? intervals.cache?.fetchedAt ?? null,
        tage: alle,
        // Garmin-Aktivitaeten zuerst — dort landen auch die spontanen Einheiten,
        // die Tim ohne geplantes Workout mit der Uhr aufzeichnet.
        aktivitaeten: [...(await ladeGarminAktivitaeten(req.userId!, 50)), ...(intervals.cache?.activities ?? [])]
          .slice(0, 50),
        verfuegbar: {
          schlaf: hat("sleepSecs"),
          schritte: hat("steps"),
          etagen: hat("floors"),
          hrv: hat("hrv"),
          ruhepuls: hat("restingHr"),
          fitness: hat("ctl"),
        },
        nichtVerfuegbar,
        garminNichtVerfuegbar,
        quelle: g.login?.tokens || g.apiKey ? "garmin" : "intervals",
        lastError: garminFehler ?? intervals.lastError ?? null,
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : "Wellness-Daten konnten nicht geladen werden." });
    }
  });

  /** Sync-Intervall einstellen (0 = nur manuell). */
  app.patch("/api/integrations/intervals/settings", requireAuth, async (req: AuthRequest, res) => {
    try {
      const s = await readIntervalsSettings(req.userId!);
      if (!s.apiKey) {
        res.status(400).json({ error: "Intervals.icu ist nicht verbunden." });
        return;
      }
      const stunden = normalisiereIntervall(req.body?.syncIntervalHours);
      const naechste = { ...s, syncIntervalHours: stunden } as IntervalsSettings;
      // Schalter "Trainings nach Intervals übertragen" mitschreiben (Standard: an)
      if (typeof req.body?.syncWorkouts === "boolean") naechste.syncWorkouts = req.body.syncWorkouts;
      await writeIntervalsSettings(req.userId!, naechste);
      res.json({ ok: true, syncIntervalHours: stunden, syncWorkouts: naechste.syncWorkouts !== false });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : "Speichern fehlgeschlagen." });
    }
  });

  /**
   * Hintergrund-Abgleich: haelt die Wellness-Daten aktuell, auch wenn die App
   * geschlossen ist. Laeuft im Server-Takt, nicht pro Nutzer-Anfrage.
   *
   * Warum hier und nicht per Cron: Der Server laeuft ohnehin, kennt bereits alle
   * Nutzer-Schluessel und muss nichts von aussen angestossen werden. Intervall
   * kommt aus den Nutzer-Einstellungen (5 Minuten bis 24 Stunden).
   */
  let hintergrundLaeuft = false;
  const hintergrundTick = async () => {
    if (hintergrundLaeuft) return;
    hintergrundLaeuft = true;
    try {
      const rows = await pool.query(
        `SELECT id, profile_extras->'intervals' AS iv,
                COALESCE((profile_extras->'garmin'->'quellen'->>'intervals')::boolean, true) AS intervals_an
           FROM users
          WHERE profile_extras ? 'intervals'
            AND profile_extras->'intervals'->>'apiKey' IS NOT NULL`,
      );
      for (const row of rows.rows) {
        /* Abgeschaltete Quelle: gar nicht erst abfragen. */
        if (row.intervals_an === false) continue;
        const s = (row.iv || {}) as IntervalsSettings;
        if (!s.apiKey) continue;
        if (!syncFaellig(s)) continue;
        try {
          const cache = await syncIntervals(s.apiKey, s.athleteId ?? "0", 30);
          await writeIntervalsSettings(row.id, {
            ...s,
            cache,
            lastAutoSyncAt: new Date().toISOString(),
            lastError: undefined,
          });
        } catch (e) {
          await writeIntervalsSettings(row.id, {
            ...s,
            lastAutoSyncAt: new Date().toISOString(),
            lastError: e instanceof Error ? e.message : "Hintergrund-Abgleich fehlgeschlagen.",
          }).catch(() => {});
        }
      }
    } catch (e) {
      console.warn("[intervals] Hintergrund-Abgleich:", e);
    } finally {
      hintergrundLaeuft = false;
    }
  };

  /**
   * Garmin-Hintergrundabgleich: alle 5 Minuten.
   *
   * Tim wollte „fast instant" — die Uhr synct selbst alle 15 Minuten in die
   * Garmin-Cloud, deshalb ist 5 Minuten der sinnvolle Takt: neue Daten sind
   * spätestens fünf Minuten nach dem Uhr-Sync in der App.
   */
  let garminLaeuft = false;

  /*
   * Taktung gegen Garmins Limit von 100 Anfragen pro Tag und Nutzer.
   *
   *  - leicht (nur heute): 1 Anfrage, Token aus dem Cache -> alle 20 min = 72
   *  - voll (Historie, Schlaf, HRV, Koerper): 37 Anfragen -> alle 48 h = 18
   *  Summe 90 von 100, Luft fuer manuelle Syncs.
   */
  /*
   * Takte.
   *
   * Der Login-Zugang hat kein Tageslimit wie die Personal API, deshalb sind
   * 5 Minuten für den Tagesstand vertretbar. Was häufiger abgefragt wird, sind
   * Schritte und Kalorien — die ändern sich laufend.
   *
   * Alle 30 Minuten kommt der volle Lauf dazu (Readiness, Trainingsstatus,
   * Koerperwerte, Aktivitaeten). Diese Werte ändern sich höchstens stündlich.
   */
  const GARMIN_LEICHT_MS = 5 * 60_000;
  const GARMIN_VOLL_MS = 30 * 60_000;
  /**
   * Aktivitaeten: eigener, kuerzerer Takt.
   *
   * Ein einzelner zusaetzlicher Aufruf je Lauf. Damit taucht eine frisch
   * hochgeladene Einheit nach spaetestens zehn Minuten auf, statt bis zum
   * naechsten vollen Lauf zu warten.
   */
  const GARMIN_AKTIVITAET_MS = 10 * 60_000;
  /**
   * Garmin-Abgleich.
   *
   * Reihenfolge:
   *  1. Login-Zugang, wenn verbunden — kein Tageslimit, alle Schlafwerte.
   *  2. Personal API als Rueckfallebene, falls der Login fehlt oder die Tokens
   *     abgelaufen sind.
   *
   * Der Login holt bei jedem Takt:
   *  - den heutigen Tag (Schritte, Kalorien, Puls, Stress, Body Battery)
   *  - den Schlaf der letzten Nacht (Phasen, Schlaf-Stress, SpO2)
   * Alle 30 Minuten zusaetzlich Readiness und Trainingsstatus.
   *
   * Fehler werden gespeichert (`lastError`) und in der Oberflaeche angezeigt —
   * ein stiller Ausfall soll nicht wieder monatelang unbemerkt bleiben.
   */
  const garminTick = async () => {
    if (garminLaeuft) return;
    garminLaeuft = true;
    try {
      const rows = await pool.query(
        `SELECT id, profile_extras->'garmin' AS g FROM users
          WHERE profile_extras->'garmin'->>'apiKey' IS NOT NULL
             OR profile_extras->'garmin'->'login'->>'tokens' IS NOT NULL`,
      );

      for (const row of rows.rows) {
        const userId = Number(row.id);
        const g = (row.g || {}) as GarminSettings;

        /* ---------- Weg 1: Login (bevorzugt) ---------- */
        if (g.login?.tokens) {
          const letzterLeicht = Date.parse(g.lastAutoSyncAt ?? '');
          const letzterVoll = Date.parse(g.lastVollSyncAt ?? '');
          const letzterAktivitaet = Date.parse(g.lastAktivitaetSyncAt ?? '');
          const leichtFaellig =
            !Number.isFinite(letzterLeicht) || Date.now() - letzterLeicht > GARMIN_LEICHT_MS;
          const vollFaellig =
            !Number.isFinite(letzterVoll) || Date.now() - letzterVoll > GARMIN_VOLL_MS;
          /*
           * Aktivitäten haben einen eigenen, kürzeren Takt.
           *
           * Vorher hingen sie am vollen Lauf (30 Min). Wer eine Einheit
           * aufzeichnet und die App öffnet, wartete also bis zu eine halbe
           * Stunde, bis sie auftauchte — obwohl ein einziger zusätzlicher
           * Garmin-Aufruf reicht. Der Login-Zugang hat kein Tageslimit wie die
           * Personal API, 10 Minuten sind deshalb vertretbar.
           */
          const aktivitaetFaellig =
            !Number.isFinite(letzterAktivitaet) ||
            Date.now() - letzterAktivitaet > GARMIN_AKTIVITAET_MS;
          if (!leichtFaellig && !vollFaellig && !aktivitaetFaellig) continue;

          try {
            const tokens = entschluesseln(g.login.tokens);
            const heute = new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' });

            /* Heute und gestern — gestern, damit die Nacht vollstaendig ist. */
            const tage: LoginTag[] = [];
            const gestern = new Date();
            gestern.setDate(gestern.getDate() - 1);
            const gesternYmd = gestern.toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' });

            tage.push(await tagVoll(tokens, heute, { leicht: !vollFaellig }));
            const gesternTag = await tagVoll(tokens, gesternYmd, { leicht: true });
            if (Object.keys(gesternTag).some((k) => k !== 'date')) tage.push(gesternTag);

            /* Koerperwerte nur im vollen Lauf — Wiegungen sind selten. */
            if (vollFaellig) {
              for (const d of [heute, gesternYmd]) {
                const koerper = await koerperWerte(tokens, d).catch(() => null);
                if (koerper) {
                  const ziel = tage.find((t) => t.date === d);
                  if (ziel) Object.assign(ziel, koerper);
                }
              }
            }

            await speichereLoginTage(userId, tage);
            /* Gewicht ins Profil nachziehen — sonst bleibt es auf dem alten Stand. */
            await uebernehmeGarminGewicht(userId);

            /* Cache fuer die Ansichten mitschreiben. */
            const cacheTage = [...(g.cache?.tage ?? [])];
            for (const t of tage) {
              const i = cacheTage.findIndex((x) => x.date === t.date);
              if (i >= 0) cacheTage[i] = { ...cacheTage[i], ...t } as GarminCache['tage'][number];
              else cacheTage.push(t as unknown as GarminCache['tage'][number]);
            }
            cacheTage.sort((a, b) => String(a.date).localeCompare(String(b.date)));

            await writeGarminSettings(userId, {
              ...g,
              cache: {
                ...(g.cache ?? { fetchedAt: new Date().toISOString(), tage: [], nichtVerfuegbar: [] }),
                fetchedAt: new Date().toISOString(),
                tage: cacheTage,
              },
              lastError: undefined,
              lastAutoSyncAt: new Date().toISOString(),
              ...(vollFaellig ? { lastVollSyncAt: new Date().toISOString() } : {}),
            });

            /* Aktivitaeten: eigener Takt, unabhaengig vom vollen Lauf. */
            let aktivitaetenGeholt = false;
            if (vollFaellig || aktivitaetFaellig) {
              const liste = await garminAktivitaetenLogin(tokens, 40).catch(() => []);
              if (liste.length) {
                await speichereGarminAktivitaeten(
                  userId,
                  mappeGarminAktivitaeten(liste),
                ).catch((e) => {
                  console.warn('[garmin-login] Aktivitaeten speichern:', e);
                });
                aktivitaetenGeholt = true;
              }
            }
            /* Zeitstempel setzen — sonst fragt der Takt bei jedem Lauf erneut. */
            if (aktivitaetenGeholt || (vollFaellig && !aktivitaetFaellig)) {
              await writeGarminSettings(userId, {
                ...(await readGarminSettings(userId)),
                lastAktivitaetSyncAt: new Date().toISOString(),
              }).catch(() => {});
            }

            continue; // Login hat geliefert — Personal API nicht mehr nötig.
          } catch (e) {
            /*
             * Login fehlgeschlagen: Zustand merken und auf die Personal API
             * ausweichen, sofern ein Key da ist. Kein automatischer Neu-Login —
             * sonst sperrt Garmin die IP.
             */
            const meldung = e instanceof Error ? e.message : 'Login-Abgleich fehlgeschlagen.';
            await writeGarminSettings(userId, { ...g, lastError: meldung }).catch(() => {});
            console.warn('[garmin-login]', userId, meldung);
            /* Personal API nur als Rueckfallebene, wenn sie nicht abgeschaltet ist. */
            const q = await leseQuellen(userId).catch(() => ({ personalApi: true, intervals: true }));
            if (!g.apiKey || !q.personalApi) continue;
          }
        }

        /* ---------- Weg 2: Personal API (Rueckfallebene) ---------- */
        if (!g.apiKey) continue;
        /* Abgeschaltet: kein einziger Aufruf an die Personal API. */
        if (!(await leseQuellen(userId).catch(() => ({ personalApi: true, intervals: true }))).personalApi) {
          continue;
        }
        const letzter = Date.parse(g.cache?.fetchedAt ?? g.lastAutoSyncAt ?? '');
        if (Number.isFinite(letzter) && Date.now() - letzter < GARMIN_LEICHT_MS) continue;
        try {
          const cache = await syncGarmin(g.apiKey, 30, (f) =>
            garminSyncLaufend.set(userId, { ...f, seit: Date.now() }),
          );
          garminSyncLaufend.delete(userId);
          await writeGarminSettings(userId, {
            ...g,
            cache,
            displayName: cache.displayName ?? g.displayName,
            lastError: undefined,
            lastAutoSyncAt: new Date().toISOString(),
            lastVollSyncAt: new Date().toISOString(),
          });
          await speichereGarminTage(userId, cache.tage).catch(() => {});
          await uebernehmeGarminGewicht(userId);
          const aktivitaetenBg = await syncGarminAktivitaeten(g.apiKey, 40).catch(() => []);
          await speichereGarminAktivitaeten(userId, aktivitaetenBg).catch((e) => {
            console.warn('[garmin] Aktivitaeten speichern:', e);
          });
        } catch (e) {
          garminSyncLaufend.delete(userId);
          await writeGarminSettings(userId, {
            ...g,
            lastError: e instanceof Error ? e.message : 'Garmin-Abgleich fehlgeschlagen.',
            lastAutoSyncAt: new Date().toISOString(),
          }).catch(() => {});
        }
      }
    } catch (e) {
      console.warn('[garmin] Hintergrund-Abgleich:', e);
    } finally {
      garminLaeuft = false;
    }
  };

  /*
   * Zwei Takte, gerechnet gegen Garmins Limit von 100 Anfragen pro Tag.
   *
   * Anfragen je Lauf:
   *  - leicht (nur heute): 1 — der Token kommt aus dem Cache (gilt 24 h)
   *  - voll (Historie, Schlaf, HRV, Koerper): 9 Sammel + 14 Tagesdetails
   *    + 7x2 Koerperwerte = 37
   *
   * Rechnung:
   *  - leicht alle 20 Minuten = 72 Anfragen
   *  - voll alle 48 Stunden   = 18 Anfragen (37 / 2)
   *  Summe: 90 von 100 — bleibt Luft fuer manuelle Syncs.
   *
   * Die Koerperwerte im vollen Lauf wurden von 30 auf 7 Tage reduziert: VO2max
   * und Fitnessalter aendern sich nicht taeglich, und der Tageswert kommt
   * ohnehin ueber den leichten Lauf.
   */
  const garminTimer = setInterval(() => void garminTick(), GARMIN_LEICHT_MS);
  garminTimer.unref?.();
  setTimeout(() => void garminTick(), 30_000).unref?.();

  // Takt: jede Minute pruefen, ob ein Nutzer faellig ist. Die teuren API-Aufrufe
  // passieren nur, wenn das eingestellte Intervall wirklich abgelaufen ist.
  const hintergrundTimer = setInterval(() => void hintergrundTick(), 60_000);
  hintergrundTimer.unref?.();
  // Einmal kurz nach dem Start, damit nach einem Neustart nichts alt bleibt.
  setTimeout(() => void hintergrundTick(), 20_000).unref?.();

  /**
   * Tägliche Erinnerung an eine offene Trainingseinheit.
   *
   * Läuft einmal pro Tag gegen 18 Uhr: Wer eine geplante Einheit heute noch
   * nicht absolviert hat, bekommt einen Hinweis. Kein Spam — pro Nutzer und Tag
   * höchstens eine Nachricht, gemerkt in `push_erinnert`.
   *
   * Der Hinweis kommt nur, wenn heute laut Plan überhaupt etwas vorgesehen ist
   * und weder eine eigene Einheit noch eine Garmin-Aktivität vorliegt.
   */

/*
 * Stunde und Uhrzeit in Europe/Berlin.
 *
 * `Intl.DateTimeFormat("de-DE", { hour: "numeric" })` liefert "09 Uhr" — nicht
 * "9". `Number("09 Uhr")` ist NaN, damit war jede Stundenpruefung falsch und
 * der Morgenbericht konnte nie ausloesen. Diese Helfer lesen die Teile direkt
 * aus den formatToParts() und liefern echte Zahlen.
 */
function berlinTeile(d: Date = new Date()): { stunde: number; minute: number; hhmm: string } {
  const teile = new Intl.DateTimeFormat("de-DE", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: "Europe/Berlin",
  }).formatToParts(d);
  const wert = (typ: string) => Number(teile.find((t) => t.type === typ)?.value ?? "0");
  const stunde = wert("hour");
  const minute = wert("minute");
  return {
    stunde,
    minute,
    hhmm: `${String(stunde).padStart(2, "0")}:${String(minute).padStart(2, "0")}`,
  };
}

  let erinnerungLaeuft = false;

  /** Versand an einen Nutzer in der Form, die `benachrichtige` erwartet. */
  const sendeAn =
    (nutzerId: number | string | null) =>
    (n: { titel: string; text: string; url?: string; tag?: string; dringend?: boolean }) =>
      sendePushAnNutzer(pool, nutzerId, n);
  const erinnerungTick = async () => {
    if (erinnerungLaeuft) return;
    const jetzt = new Date();
    // Nur in der 18-Uhr-Stunde (deutsche Zeit)
    const { stunde } = berlinTeile(jetzt);
    if (stunde !== 18) return;

    erinnerungLaeuft = true;
    try {
      await pool.query(`
        CREATE TABLE IF NOT EXISTS push_erinnert (
          user_id INTEGER NOT NULL,
          tag DATE NOT NULL,
          art TEXT NOT NULL,
          PRIMARY KEY (user_id, tag, art)
        )
      `);

      const heute = new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Berlin" });
      const wochentag = new Intl.DateTimeFormat("en-US", { weekday: "long", timeZone: "Europe/Berlin" }).format(jetzt);

      /*
       * Kandidaten: Nutzer mit aktivem Plan, deren heutiger Plantag keine Ruhetag
       * ist, und die heute noch nichts absolviert haben.
       */
      const kandidaten = await pool.query<{ user_id: number; plan_id: string }>(
        `SELECT DISTINCT p.user_id, p.id AS plan_id
           FROM coach_plans p
          WHERE p.status = 'active'`,
      );

      for (const k of kandidaten.rows) {
        try {
          // Heute schon trainiert?
          const eigene = await pool.query(
            "SELECT 1 FROM workouts WHERE user_id = $1 AND date = $2 LIMIT 1",
            [k.user_id, heute],
          );
          const garmin = await pool.query(
            "SELECT 1 FROM garmin_activities WHERE user_id = $1 AND date = $2 LIMIT 1",
            [k.user_id, heute],
          );
          if (eigene.rowCount || garmin.rowCount) continue;

          // Ist heute etwas geplant?
          /* Tabelle heisst coach_weekly_schedules (siehe Morgenbericht). */
          let woche: { rowCount: number | null; rows: Array<{ schedule: unknown }> };
          try {
            woche = await pool.query<{ schedule: unknown }>(
              `SELECT schedule FROM coach_weekly_schedules
                WHERE plan_id = $1 AND start_date <= $2::date
                  AND start_date + INTERVAL '6 days' >= $2::date
                ORDER BY start_date DESC
                LIMIT 1`,
              [k.plan_id, heute],
            );
          } catch (e) {
            console.error("[push] Trainingserinnerung: Abfrage fehlgeschlagen:", (e as Error).message);
            continue;
          }
          if (!woche.rowCount) continue;
          const schedule = (woche.rows[0].schedule as { schedule?: Array<{ day: string; isRest?: boolean }> })?.schedule ?? [];
          const tagPlan = schedule.find((d) => d.day === wochentag);
          if (!tagPlan || tagPlan.isRest) continue;

          // Heute schon erinnert?
          const schon = await pool.query(
            "SELECT 1 FROM push_erinnert WHERE user_id = $1 AND tag = $2 AND art = 'training'",
            [k.user_id, heute],
          );
          if (schon.rowCount) continue;

          await benachrichtige(pool as never, sendeAn(k.user_id), k.user_id, {
            kategorie: "training",
            ereignis: "training-ausstehend",
            schluessel: heute,
            titel: "Training steht noch aus",
            text: "Für heute ist eine Einheit geplant. Noch ist Zeit.",
            url: "https://fitness.nas-timgreen.com/",
            tag: "training-erinnerung",
            rhythmus: "abend",
          });

          await pool.query(
            "INSERT INTO push_erinnert (user_id, tag, art) VALUES ($1,$2,'training') ON CONFLICT DO NOTHING",
            [k.user_id, heute],
          );
        } catch (e) {
          // Bisher still verschluckt — dadurch war nicht zu sehen, warum eine
          // Meldung ausblieb.
          console.error("[push] Erinnerung fehlgeschlagen:", (e as Error).message);
        }
      }
    } catch {
      /* Tabelle fehlt oder Query-Fehler — beim nächsten Takt erneut */
    } finally {
      erinnerungLaeuft = false;
    }
  };

  /**
   * Morgenbericht, Fasten-Begleitung und Trainingsvorschau.
   *
   * Läuft alle 15 Minuten und prüft je Nutzer, welche Meldung faellig ist.
   * Doppelte werden über `push_ereignisse` verhindert (Ereignis + Datum).
   */
  let beobachtungLaeuft = false;
  const beobachtungTick = async () => {
    if (beobachtungLaeuft) return;
    beobachtungLaeuft = true;
    try {
      const jet = new Date();
      const { stunde, hhmm: uhr } = berlinTeile(jet);
      const heute = new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Berlin" });
      const wochentag = new Intl.DateTimeFormat("en-US", { weekday: "long", timeZone: "Europe/Berlin" }).format(jet);

      const nutzer = await pool.query<{ id: number; goals: unknown }>(
        "SELECT id, goals FROM users WHERE is_active IS NOT FALSE",
      );

      for (const u of nutzer.rows) {
        try {
          const goals = (u.goals ?? {}) as {
            fasting?: { fastHours?: number; eatHours?: number; startTime?: string; label?: string };
            dailyCalories?: number;
            dailySteps?: number;
          };

          /* ---- 1. Morgenbericht: Schlaf der letzten Nacht ---- */
          if (stunde >= 6 && stunde <= 9) {
            const g = await pool.query(
              `SELECT sleep_secs, sleep_score, hrv, resting_hr, hrv_status
                 FROM garmin_days WHERE user_id = $1 AND date = $2 LIMIT 1`,
              [u.id, heute],
            );
            if (g.rowCount) {
              const r = g.rows[0] as Record<string, unknown>;
              const std = r.sleep_secs ? Math.round((Number(r.sleep_secs) / 3600) * 10) / 10 : null;
              const score = r.sleep_score ? Number(r.sleep_score) : null;
              const hrv = r.hrv ? Math.round(Number(r.hrv)) : null;
              const ruhe = r.resting_hr ? Number(r.resting_hr) : null;

              if (std != null) {
                // Was steht heute an?
                /*
                 * Die Tabelle heisst coach_weekly_schedules, nicht coach_plan_weeks.
                 * Die alte Abfrage warf einen Fehler, der die ganze Meldung
                 * verschluckte - der Morgenbericht kam deshalb nie an.
                 */
                let woche: { rowCount: number | null; rows: Array<{ schedule: unknown }> };
                try {
                  woche = await pool.query<{ schedule: unknown }>(
                    `SELECT w.schedule FROM coach_weekly_schedules w
                       JOIN coach_plans p ON p.id = w.plan_id
                      WHERE p.user_id = $1 AND p.status = 'active'
                        AND w.start_date <= $2::date
                        AND w.start_date + INTERVAL '6 days' >= $2::date
                      ORDER BY w.start_date DESC
                      LIMIT 1`,
                    [u.id, heute],
                  );
                } catch (e) {
                  // Fehlt der Plan, darf der Schlafbericht trotzdem rausgehen.
                  console.error("[push] Plan-Abfrage fehlgeschlagen:", (e as Error).message);
                  woche = { rowCount: 0, rows: [] };
                }
                let planText = "";
                if (woche.rowCount) {
                  const plan = (woche.rows[0].schedule as { schedule?: Array<{ day: string; isRest?: boolean; label?: string; title?: string }> })?.schedule ?? [];
                  const tag = plan.find((d) => d.day === wochentag);
                  planText = tag && !tag.isRest
                    ? `Heute steht ${tag.title ?? tag.label ?? "eine Einheit"} an.`
                    : "Heute ist Ruhetag.";
                }

                // Einordnung des Schlafs
                const urteil =
                  score == null ? "" :
                  score >= 80 ? "Sehr gut geschlafen." :
                  score >= 60 ? "Ordentlich geschlafen." :
                  score >= 40 ? "Mässig geschlafen — heute lieber etwas ruhiger." :
                  "Schlecht geschlafen — heute kein hartes Training.";

                const teile = [`${std} Stunden Schlaf`];
                if (score != null) teile.push(`Score ${score}`);
                if (hrv != null) teile.push(`HRV ${hrv} ms`);
                if (ruhe != null) teile.push(`Ruhepuls ${ruhe}`);

                await benachrichtige(pool as never, sendeAn(u.id), u.id, {
                  kategorie: "tagesstart",
                  ereignis: "morgenbericht",
                  schluessel: heute,
                  titel: "Deine Nacht",
                  text: [teile.join(" · ") + ".", urteil, planText].filter(Boolean).join(" "),
                  url: "https://fitness.nas-timgreen.com/",
                  tag: "morgenbericht",
                  rhythmus: "morgen",
                });
              }
            }
          }

          /* ---- 2. Fasten: Start, Halbzeit, Ende ---- */
          const f = goals.fasting;
          if (f?.startTime && f.fastHours) {
            const [sh, sm] = f.startTime.split(":").map(Number);
            const startMin = sh * 60 + (sm || 0);
            const jetztMin = (() => {
              const [hh, mm] = uhr.split(":").map(Number);
              return hh * 60 + mm;
            })();
            const fastMin = f.fastHours * 60;
            const vergangen = (jetztMin - startMin + 1440) % 1440;

            // Start des Fastens
            if (vergangen >= 0 && vergangen <= 15) {
              await benachrichtige(pool as never, sendeAn(u.id), u.id, {
                kategorie: "ernaehrung",
                ereignis: "fasten-start",
                schluessel: heute,
                titel: "Fasten beginnt",
                text: `${f.label ?? `${f.fastHours}:${f.eatHours}`} läuft — nächste Mahlzeit ab ${endeZeit(startMin + fastMin)}.`,
                url: "https://fitness.nas-timgreen.com/",
                tag: "fasten",
              });
            }
            // Halbzeit
            const halb = Math.floor(fastMin / 2);
            if (vergangen >= halb && vergangen <= halb + 15) {
              await benachrichtige(pool as never, sendeAn(u.id), u.id, {
                kategorie: "ernaehrung",
                ereignis: "fasten-halbzeit",
                schluessel: heute,
                titel: "Halbzeit beim Fasten",
                text: `Die Hälfte ist geschafft — noch ${Math.round((fastMin - vergangen) / 60)} Stunden bis zum Essen.`,
                url: "https://fitness.nas-timgreen.com/",
                tag: "fasten",
              });
            }
            // Eine Stunde vor Ende
            if (vergangen >= fastMin - 60 && vergangen <= fastMin - 45) {
              await benachrichtige(pool as never, sendeAn(u.id), u.id, {
                kategorie: "ernaehrung",
                ereignis: "fasten-bald",
                schluessel: heute,
                titel: "Eine Stunde noch",
                text: `Dein Essensfenster öffnet um ${endeZeit(startMin + fastMin)}.`,
                url: "https://fitness.nas-timgreen.com/",
                tag: "fasten",
              });
            }
          }

          /* ---- 3. Training heute: Vorschau am Morgen ---- */
          if (stunde >= 6 && stunde <= 9) {
            let woche: { rowCount: number | null; rows: Array<{ schedule: unknown }> };
            try {
              woche = await pool.query<{ schedule: unknown }>(
                `SELECT w.schedule FROM coach_weekly_schedules w
                   JOIN coach_plans p ON p.id = w.plan_id
                  WHERE p.user_id = $1 AND p.status = 'active'
                    AND w.start_date <= $2::date
                    AND w.start_date + INTERVAL '6 days' >= $2::date
                  ORDER BY w.start_date DESC
                  LIMIT 1`,
                [u.id, heute],
              );
            } catch (e) {
              console.error("[push] Trainingsvorschau: Plan-Abfrage fehlgeschlagen:", (e as Error).message);
              woche = { rowCount: 0, rows: [] };
            }
            if (woche.rowCount) {
              const plan = (woche.rows[0].schedule as { schedule?: Array<{ day: string; isRest?: boolean; title?: string; label?: string; exercises?: unknown[] }> })?.schedule ?? [];
              const tag = plan.find((d) => d.day === wochentag);
              if (tag && !tag.isRest) {
                const anzahl = Array.isArray(tag.exercises) ? tag.exercises.length : null;
                await benachrichtige(pool as never, sendeAn(u.id), u.id, {
                  kategorie: "training",
                  ereignis: "training-heute",
                  schluessel: heute,
                  titel: "Dein Training heute",
                  text: `${tag.title ?? tag.label ?? "Einheit"}${anzahl ? ` · ${anzahl} Übungen` : ""}. Du schaffst das.`,
                  url: "https://fitness.nas-timgreen.com/",
                  tag: "training",
                  rhythmus: "morgen",
                });
              }
            }
          }
          /* ---- 4. Ernährungsstand am Nachmittag -------------------------- */
          /*
           * Bisher erfuhr Tim nur etwas, wenn eine Mahlzeit erfasst wurde —
           * nie, wie weit er am Tag steht. Diese Meldung schließt das Fenster
           * um 15 Uhr und nennt Kalorien, Eiweiß und was noch übrig ist.
           */
          if (stunde === 15) {
            const g = goals as { dailyCalories?: number; protein?: number };
            const heuteWerte = await pool.query<{ kcal: string; protein: string; mahlzeiten: string }>(
              `SELECT COALESCE(SUM(calories),0)::text AS kcal,
                      COALESCE(SUM(protein),0)::text AS protein,
                      COUNT(*)::text AS mahlzeiten
                 FROM nutrition WHERE user_id = $1 AND date = $2`,
              [u.id, heute],
            );
            const w = heuteWerte.rows[0];
            const kcal = Math.round(Number(w?.kcal ?? 0));
            const prot = Math.round(Number(w?.protein ?? 0));
            const zielKcal = g.dailyCalories ?? null;
            const zielProt = g.protein ?? null;
            if (kcal > 0 || prot > 0) {
              const teile: string[] = [`${kcal} kcal`];
              if (zielKcal) teile.push(`noch ${Math.max(zielKcal - kcal, 0)} von ${zielKcal}`);
              teile.push(`${prot} g Eiweiß`);
              if (zielProt) teile.push(`noch ${Math.round(Math.max(zielProt - prot, 0))} g`);
              await benachrichtige(pool as never, sendeAn(u.id), u.id, {
                kategorie: "ernaehrung",
                ereignis: "ernaehrung-nachmittag",
                schluessel: heute,
                titel: "Dein Stand heute",
                text: `${teile.join(" · ")}. ${Number(w?.mahlzeiten ?? 0)} Mahlzeiten erfasst.`,
                url: "https://fitness.nas-timgreen.com/#/nutrition",
                tag: "ernaehrung-stand",
                rhythmus: "nachmittag",
              });
            }
          }

          /* ---- 5. Auffälliger Schlaf und Erholung ----------------------- */
          /*
           * Der Morgenbericht sagt, wie es war. Diese Meldung kommt nur, wenn
           * zwei Werte zugleich aus dem eigenen Rahmen fallen — sonst wäre sie
           * Rauschen. Eigene Kategorie, damit sie getrennt schaltbar ist.
           */
          if (stunde >= 6 && stunde <= 10) {
            const g = await pool.query(
              `SELECT sleep_secs, sleep_score, hrv, resting_hr FROM garmin_days
                WHERE user_id = $1 AND date = $2 LIMIT 1`,
              [u.id, heute],
            );
            const r = g.rows[0] as Record<string, unknown> | undefined;
            const score = r?.sleep_score ? Number(r.sleep_score) : null;
            const std = r?.sleep_secs ? Math.round((Number(r.sleep_secs) / 3600) * 10) / 10 : null;
            const hrv = r?.hrv ? Math.round(Number(r.hrv)) : null;
            const ruhe = r?.resting_hr ? Number(r.resting_hr) : null;

            const schnitt = await pool.query<{ hrv: string | null; ruhe: string | null }>(
              `SELECT AVG(hrv)::text AS hrv, AVG(resting_hr)::text AS ruhe
                 FROM garmin_days
                WHERE user_id = $1 AND date < $2 AND date >= $2::date - INTERVAL '14 days'
                  AND (hrv IS NOT NULL OR resting_hr IS NOT NULL)`,
              [u.id, heute],
            );
            const hrvSchnitt = schnitt.rows[0]?.hrv ? Number(schnitt.rows[0].hrv) : null;
            const ruheSchnitt = schnitt.rows[0]?.ruhe ? Number(schnitt.rows[0].ruhe) : null;

            const gruende: string[] = [];
            if (std != null && std < 6) gruende.push(`nur ${String(std).replace(".", ",")} Stunden Schlaf`);
            if (score != null && score < 50) gruende.push(`Schlafscore ${score}`);
            if (hrv != null && hrvSchnitt != null && hrv < hrvSchnitt * 0.85) {
              gruende.push(`HRV ${hrv} ms (Schnitt ${Math.round(hrvSchnitt)})`);
            }
            if (ruhe != null && ruheSchnitt != null && ruhe > ruheSchnitt + 5) {
              gruende.push(`Ruhepuls ${ruhe} (Schnitt ${Math.round(ruheSchnitt)})`);
            }

            if (gruende.length >= 2) {
              await benachrichtige(pool as never, sendeAn(u.id), u.id, {
                kategorie: "gesundheit",
                ereignis: "gesundheit-auffaellig",
                schluessel: heute,
                titel: "Heute lieber ruhiger",
                text: `${gruende.join(", ")}. Ein lockerer Tag bringt mehr als ein harter.`,
                url: "https://fitness.nas-timgreen.com/#/wellness",
                tag: "gesundheit",
                rhythmus: "morgen",
              });
            }
          }

          /* ---- 6. Abendrückblick ---------------------------------------- */
          /*
           * Tagesbilanz um 20 Uhr: was gegessen, was verbraucht, was trainiert.
           * Genau das, was Tim abends wissen will, ohne die App zu öffnen.
           */
          if (stunde === 20) {
            const [ess, verbrannt, einheiten] = await Promise.all([
              pool.query<{ kcal: string; protein: string }>(
                `SELECT COALESCE(SUM(calories),0)::text AS kcal, COALESCE(SUM(protein),0)::text AS protein
                   FROM nutrition WHERE user_id = $1 AND date = $2`,
                [u.id, heute],
              ),
              pool.query<{ kcal: string; n: string }>(
                `SELECT COALESCE(SUM(calories_burned),0)::text AS kcal, COUNT(*)::text AS n
                   FROM workouts WHERE user_id = $1 AND date = $2`,
                [u.id, heute],
              ),
              pool.query<{ n: string }>(
                `SELECT COUNT(*)::text AS n FROM garmin_activities WHERE user_id = $1 AND date = $2`,
                [u.id, heute],
              ),
            ]);
            const gegessen = Math.round(Number(ess.rows[0]?.kcal ?? 0));
            const prot = Math.round(Number(ess.rows[0]?.protein ?? 0));
            const verbraucht = Math.round(Number(verbrannt.rows[0]?.kcal ?? 0));
            const anzahlEinheiten = Number(verbrannt.rows[0]?.n ?? 0) + Number(einheiten.rows[0]?.n ?? 0);
            const zielKcal = (goals as { dailyCalories?: number }).dailyCalories ?? null;

            if (gegessen > 0 || anzahlEinheiten > 0) {
              const teile: string[] = [`${gegessen} kcal gegessen`];
              if (verbraucht > 0) teile.push(`${verbraucht} kcal verbrannt`);
              if (prot > 0) teile.push(`${prot} g Eiweiß`);
              if (zielKcal) {
                const rest = zielKcal - gegessen;
                teile.push(rest >= 0 ? `${rest} kcal übrig` : `${Math.abs(rest)} kcal drüber`);
              }
              const bilanz = zielKcal ? gegessen - zielKcal : null;
              const urteil =
                bilanz == null ? "" :
                bilanz > 300 ? "Damit liegst du deutlich über dem Ziel." :
                bilanz > 0 ? "Knapp über dem Ziel — morgen wieder ausgleichen." :
                "Im Ziel — gut gelaufen.";

              await benachrichtige(pool as never, sendeAn(u.id), u.id, {
                kategorie: "rueckblick",
                ereignis: "abendrueckblick",
                schluessel: heute,
                titel: anzahlEinheiten > 0 ? "Dein Tag — mit Training" : "Dein Tag",
                text: [teile.join(" · ") + ".", anzahlEinheiten > 0 ? `${anzahlEinheiten} Einheit${anzahlEinheiten > 1 ? "en" : ""} absolviert.` : "Kein Training heute.", urteil]
                  .filter(Boolean)
                  .join(" "),
                url: "https://fitness.nas-timgreen.com/",
                tag: "abendrueckblick",
                rhythmus: "abend",
              });
            }
          }

          /* ---- 7. Wochenrückblick am Sonntag ---------------------------- */
          /*
           * Sonntags 18 Uhr: die Woche in Zahlen. Genau der Punkt, an dem Tim
           * sonst selbst zusammenzählt, wie oft er trainiert hat.
           */
          if (wochentag === "Sunday" && stunde === 18) {
            const woche = await pool.query<{
              einheiten: string;
              kcal_schnitt: string;
              schlaf_schnitt: string;
            }>(
              `SELECT (SELECT COUNT(*)::text FROM workouts w
                        WHERE w.user_id = $1 AND w.date >= $2::date - INTERVAL '6 days') AS einheiten,
                      (SELECT COALESCE(ROUND(AVG(t.kcal)),0)::text FROM (
                         SELECT SUM(calories) AS kcal FROM nutrition
                          WHERE user_id = $1 AND date >= $2::date - INTERVAL '6 days'
                          GROUP BY date) t) AS kcal_schnitt,
                      (SELECT COALESCE(ROUND(AVG(sleep_secs/3600.0)*10)/10,0)::text FROM garmin_days
                        WHERE user_id = $1 AND date >= $2::date - INTERVAL '6 days'
                          AND sleep_secs IS NOT NULL) AS schlaf_schnitt`,
              [u.id, heute],
            );
            const w = woche.rows[0];
            const einheiten = Number(w?.einheiten ?? 0);
            const kcalSchnitt = Number(w?.kcal_schnitt ?? 0);
            const schlaf = Number(w?.schlaf_schnitt ?? 0);

            if (einheiten > 0 || kcalSchnitt > 0) {
              const teile: string[] = [];
              if (einheiten > 0) teile.push(`${einheiten} Einheit${einheiten > 1 ? "en" : ""}`);
              if (kcalSchnitt > 0) teile.push(`Ø ${kcalSchnitt} kcal`);
              if (schlaf > 0) teile.push(`Ø ${String(schlaf).replace(".", ",")} h Schlaf`);
              const ziel = (goals as { trainingDaysPerWeek?: number }).trainingDaysPerWeek ?? null;
              const urteil =
                ziel == null ? "" :
                einheiten >= ziel ? `${einheiten} von ${ziel} geplanten Tagen — Woche erfüllt.` :
                `${einheiten} von ${ziel} geplanten Tagen.`;

              await benachrichtige(pool as never, sendeAn(u.id), u.id, {
                kategorie: "rueckblick",
                ereignis: "wochenrueckblick",
                schluessel: heute,
                titel: "Deine Woche",
                text: [teile.join(" · ") + ".", urteil].filter(Boolean).join(" "),
                url: "https://fitness.nas-timgreen.com/#/stats",
                tag: "wochenrueckblick",
                rhythmus: "abend",
              });
            }
          }
        } catch (e) {
          // Bisher still verschluckt — dadurch war nicht zu sehen, warum eine
          // Meldung ausblieb.
          console.error("[push] Erinnerung fehlgeschlagen:", (e as Error).message);
        }
      }
    } catch {
      /* Tabelle fehlt oder Query-Fehler — beim nächsten Takt erneut */
    } finally {
      beobachtungLaeuft = false;
    }
  };

  /** "HH:MM" aus Minuten seit Mitternacht. */
  function endeZeit(minuten: number): string {
    const m = ((minuten % 1440) + 1440) % 1440;
    return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
  }

  const beobachtungTimer = setInterval(() => void beobachtungTick(), 15 * 60_000);
  beobachtungTimer.unref?.();
  setTimeout(() => void beobachtungTick(), 45_000).unref?.();

  const erinnerungTimer = setInterval(() => void erinnerungTick(), 15 * 60_000);
  erinnerungTimer.unref?.();

  /**
   * Fuehrt die eigenen Zeitplaene des Coaches aus.
   *
   * Ein Zeitplan ist ein Auftrag in einem Satz ("Analysiere die letzte Einheit"),
   * den der Coach selbst angelegt hat. Der Nutzer sieht das Ergebnis im Chat.
   *
   * Ausloeser:
   *  - nach_training: sobald eine neue Aktivitaet importiert wurde. Erkannt an der
   *    neuesten Aktivitaets-ID - so feuert es genau einmal pro Training, nicht bei
   *    jedem Sync erneut.
   *  - taeglich/waechentlich/monatlich: Uhrzeit; laeuft nur, wenn seit dem letzten
   *    Lauf mindestens ein Tag vergangen ist (Schutz gegen Doppel-Ausfuehrung).
   */
  let zeitplanLaeuft = false;
  const coachZeitplanTick = async () => {
    if (zeitplanLaeuft) return;
    zeitplanLaeuft = true;
    try {
      const faellige = await pool.query(
        `SELECT s.*, u.profile_extras->'intervals' AS iv
           FROM coach_schedules s
           JOIN users u ON u.id = s.user_id
          WHERE s.active = TRUE`,
      );

      for (const row of faellige.rows) {
        const plan = row as Record<string, unknown> & {
          id: number;
          user_id: number;
          trigger: string;
          time_of_day: string | null;
          last_run_at: string | null;
          last_seen_activity: string | null;
          task: string;
          title: string;
          iv?: IntervalsSettings | null;
        };

        let ausloesen = false;
        let marke: string | null = null;

        if (plan.trigger === 'nach_training') {
          const neueste = plan.iv?.cache?.activities?.[0];
          const neuesteId = neueste ? String(neueste.id) : null;
          if (neuesteId && neuesteId !== plan.last_seen_activity) {
            ausloesen = true;
            marke = neuesteId;
          }
        } else {
          ausloesen = zeitpunktFaellig(plan);
        }

        if (!ausloesen) continue;

        try {
          const profil = await pool.query('SELECT * FROM users WHERE id=$1', [plan.user_id]);
          const user = profil.rows[0];
          if (!user) continue;

          const pl = await pool.query(
            'SELECT * FROM coach_plans WHERE user_id=$1 ORDER BY created_at DESC LIMIT 1',
            [plan.user_id],
          );
          const letzte = await pool.query(
            'SELECT * FROM coach_chat_messages WHERE user_id=$1 ORDER BY created_at DESC LIMIT 10',
            [plan.user_id],
          );

          const systemPrompt =
            buildCoachChatSystemPrompt({
              profile: user,
              plans: pl.rows,
              workouts: [],
              nutrition: [],
              latestPlan: pl.rows[0],
            }) +
            (plan.iv ? `\n\n${buildIntervalsContext(plan.iv)}` : '') +
            `\n\n=== EIGENER AUFTRAG ===\nDieser Auftrag wurde von dir selbst frueher eingerichtet.\n` +
            `Fuehre ihn jetzt aus und antworte in normalem Text. Kein actions-Block noetig.`;

          const raw = await completeCoachChat([
            { role: 'system', content: systemPrompt },
            {
              role: 'user',
              content: `Zeitplan "${plan.title}": ${plan.task}`,
            },
          ]);

          const { text: antwort } = parseCoachChatReply(raw);

          await pool.query(
            `INSERT INTO coach_chat_messages (user_id, role, content, actions)
             VALUES ($1,'assistant',$2,'[{"type":"zeitplan","ok":true}]'::jsonb)`,
            [plan.user_id, `**${plan.title}**\n\n${antwort}`],
          );

          await pool.query(
            `UPDATE coach_schedules
                SET last_run_at = NOW(),
                    last_seen_activity = COALESCE($2, last_seen_activity),
                    last_result = $3,
                    run_count = run_count + 1
              WHERE id = $1`,
            [plan.id, marke, antwort.slice(0, 2000)],
          );
        } catch (e) {
          await pool.query('UPDATE coach_schedules SET last_run_at = NOW() WHERE id=$1', [plan.id]).catch(
            () => {},
          );
          console.warn(`[coach] Zeitplan ${plan.id}:`, e);
        }
      }
    } catch (e) {
      console.warn('[coach] Zeitplaene:', e);
    } finally {
      zeitplanLaeuft = false;
    }
  };

  // Jede Minute pruefen - die Ausfuehrung selbst ist durch last_run_at gesperrt.
  const zeiplanTimer = setInterval(() => void coachZeitplanTick(), 60_000);
  zeiplanTimer.unref?.();

  /** Prueft, ob ein Zeit-Ausloeser jetzt faellig ist. */
  function zeitpunktFaellig(plan: {
    trigger: string;
    time_of_day: string | null;
    last_run_at: string | null;
  }): boolean {
    const jetzt = new Date();
    const [hh, mm] = String(plan.time_of_day ?? '08:00')
      .split(':')
      .map((n) => Number(n) || 0);

    // Erst ab der eingestellten Uhrzeit (lokale Zeit des Servers).
    if (jetzt.getHours() < hh || (jetzt.getHours() === hh && jetzt.getMinutes() < mm)) return false;

    if (!plan.last_run_at) return true;
    const letzter = new Date(plan.last_run_at);
    const stunden = (jetzt.getTime() - letzter.getTime()) / 3_600_000;

    if (plan.trigger === 'taeglich') return stunden >= 20;
    if (plan.trigger === 'waechentlich') return stunden >= 24 * 6;
    return stunden >= 24 * 27;
  }

  /** Zeitplaene des Nutzers auflisten. */
  app.get('/api/coach/schedules', requireAuth, async (req: AuthRequest, res) => {
    const rows = await pool.query(
      'SELECT * FROM coach_schedules WHERE user_id=$1 ORDER BY created_at DESC',
      [req.userId],
    );
    res.json(rows.rows);
  });

  /** Zeitplan pausieren/fortsetzen oder loeschen. */
  app.patch('/api/coach/schedules/:id', requireAuth, async (req: AuthRequest, res) => {
    const aktiv = req.body?.active;
    if (typeof aktiv !== 'boolean') {
      res.status(400).json({ error: 'Feld "active" (true/false) fehlt.' });
      return;
    }
    await pool.query('UPDATE coach_schedules SET active=$2 WHERE id=$1 AND user_id=$3', [
      Number(req.params.id),
      aktiv,
      req.userId,
    ]);
    res.json({ ok: true });
  });

  app.delete('/api/coach/schedules/:id', requireAuth, async (req: AuthRequest, res) => {
    await pool.query('DELETE FROM coach_schedules WHERE id=$1 AND user_id=$2', [
      Number(req.params.id),
      req.userId,
    ]);
    res.json({ ok: true });
  });

  /** Trennen: Key und Cache loeschen. */
  app.delete("/api/integrations/intervals", requireAuth, async (req: AuthRequest, res) => {
    await pool.query(
      `UPDATE users
          SET profile_extras = profile_extras - 'intervals',
              updated_at = NOW()
        WHERE id=$1`,
      [req.userId],
    );
    res.json({ ok: true });
  });

  // ── Coach-Chat: Freitext-Beratung + Aktionen ──────────────────────────────
  registerChatRoutes(app);
  registerAdminRoutes(app);
  // ── Frontend ──────────────────────────────────────────────────────────────
  if (process.env.NODE_ENV !== "production") {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({ server: { middlewareMode: true }, appType: "spa" });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");

    /*
     * Cache-Regeln.
     *
     * `express.static` schickte alle Dateien mit `max-age=14400` (4 Stunden) —
     * damit kamen Aenderungen erst Stunden spaeter an, auch nach einem Deploy.
     *
     * Jetzt:
     *  - `/assets/*` (gehashte Dateien): ein Jahr, sie aendern sich nie unter
     *    demselben Namen.
     *  - `index.html`, Service Worker und Manifest: immer neu pruefen, damit
     *    ein Deploy sofort greift.
     *  - alles andere (`/icon-*.png`, `/favicon*`, `/apple-touch-icon.png`):
     *    eine Stunde. Diese Namen sind NICHT gehasht, ein Jahr immutable hielt
     *    alte Symbole fest — auch hinter dem Cloudflare-Cache.
     */
    app.use(
      express.static(distPath, {
        setHeaders: (res, dateiPfad) => {
          const name = path.basename(dateiPfad);
          if (name === "index.html" || name === "sw.js" || name === "manifest.webmanifest") {
            res.setHeader("Cache-Control", "no-cache, must-revalidate");
            return;
          }
          if (dateiPfad.includes(`${path.sep}assets${path.sep}`)) {
            res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
            return;
          }
          /*
           * Schrift und Symbole tragen keinen Hash. Eine Stunde Laufzeit war zu
           * kurz: danach lud jeder Besuch die 82-KB-Schrift erneut. 30 Tage.
           */
          if (dateiPfad.includes(`${path.sep}fonts${path.sep}`) || /\.(png|webp|svg|ico)$/i.test(name)) {
            res.setHeader("Cache-Control", "public, max-age=2592000");
            return;
          }
          res.setHeader("Cache-Control", "public, max-age=3600, must-revalidate");
        },
      }),
    );
    /*
     * Domain-Verifikation fuer die Android-App (TWA).
     *
     * Chrome fragt https://<host>/.well-known/assetlinks.json ab. Die Datei liegt
     * in dist/, aber der SPA-Fallback unten haette sie mit index.html
     * ueberschrieben — die App haette dann die Adressleiste gezeigt. Deshalb hier
     * eine eigene Route VOR dem Catch-all, mit JSON-Typ und ohne Cache.
     */
    app.get("/.well-known/assetlinks.json", (_req, res) => {
      res.type("application/json");
      res.setHeader("Cache-Control", "no-cache, must-revalidate");
      res.sendFile(path.join(distPath, ".well-known", "assetlinks.json"));
    });

    app.get("*", (_req, res) => {
      // HTML nie cachen - sonst zeigt der Browser nach einem Deploy alte Bundles.
      res.setHeader("Cache-Control", "no-cache, must-revalidate");
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  const PORT = parseInt(process.env.PORT || "3000");
  await initDb();
  /*
   * Bestandszeilen ohne Frische-Marker nachziehen, bevor der Server Anfragen
   * annimmt. Sonst könnte der erste Handy-Upload einen alten Wert über
   * vorhandene Garmin-Zahlen schreiben. Ein Fehler hier darf den Start nicht
   * verhindern — die App läuft auch ohne Marker, nur eben ohne Vorrangschutz.
   */
  try {
    await migriereFeldStand();
  } catch (e) {
    console.warn("[health] Nachziehen der Feld-Marker fehlgeschlagen:", e);
  }
  app.listen(PORT, "0.0.0.0", () => {
    console.log(`🚀 VRTX server → http://localhost:${PORT}`);
    console.log(`🔐 Admin panel → http://localhost:${PORT}/admin`);
  });
}

/*
 * Letztes Netz.
 *
 * Express 4 reicht abgelehnte Zusagen aus `async`-Routen nicht an eine
 * Fehlerbehandlung weiter. Ohne diesen Zuhörer beendet Node den Prozess —
 * genau das passierte am 2026-12-10, als ein Ernährungs-Eintrag ohne Namen
 * die Datenbank-Bedingung verletzte und die Ablehnung niemand auffing. Jetzt
 * wird der Fehler protokolliert, und der Dienst bleibt erreichbar.
 */
process.on("unhandledRejection", (reason) => {
  console.error("[unhandledRejection]", reason);
});

startServer().catch(err => { console.error("Fatal:", err); process.exit(1); });




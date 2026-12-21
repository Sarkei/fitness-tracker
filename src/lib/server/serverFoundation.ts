/**
 * serverFoundation: Konfiguration, DB-Pool, Mapper und Auth-Middleware.
 * Aus der ehemaligen server.ts extrahiert (Phase 0); Route-Guard deckt die Routen ab.
 */
import "../../../envBootstrap.ts";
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
} from "../../../aiProviders";
import { reloadEnvFromFile, upsertEnvVar } from "../envFileManager";
import {
  buildCoachChatSystemPrompt,
  parseCoachChatReply,
  applyCoachChatActions,
  sinnvollerPlanName,
} from "../coachChat";
import {
  buildIntervalsContext,
  fetchAthlete,
  neuerStand,
  normalisiereIntervall,
  syncFaellig,
  syncIntervals,
  SYNC_INTERVAL_OPTIONS,
  type IntervalsSettings,
} from "../intervals";
import { anmelden, bestaetigeMfa, entschluesseln, verschluesseln, tagVoll, historieVoll, koerperWerte, aktivitaeten as garminAktivitaetenLogin, schreibeGewicht, schreibeWasser, tokensGueltig, garminZeitreiheLogin, garminAktivitaetDetail, garminAktivitaetRoute, type LoginTag } from "../garminLogin";
import {
  HEALTH_FELDER,
  HEALTH_FELD_LABEL,
  parseHealthNutzlast,
  tagVon as healthTagVon,
  zeit as healthZeit,
  type HealthFeld,
  type HealthQuelle,
  type TagesWerte,
} from "../healthQuellen";
import { syncGarmin, syncGarminHeute, garminToken, syncGarminAktivitaeten, ladeEinheitZeitreihen, felderStand, type GarminCache, type GarminAktivitaet } from "../garmin";
import {
  deleteEvent as intervalsDeleteEvent,
  syncWorkout as intervalsSyncWorkout,
  type SyncCall,
} from "../intervalsWorkoutSync";
import {
  AI_MODEL_AREAS,
  AI_MODEL_AREA_LABELS,
  AI_MODEL_RECOMMENDATIONS,
  getAllAiModels,
  getModelSelectOptions,
  type AiModelArea,
  type AiProviderName,
} from "../aiModelConfig";
import { addDaysYmd, calendarWeekMonday, coachWeekInclusiveEnd, parseLocalYmd, toLocalYmd } from "../coachWeekWindow";
import { finalizeCoachWorkoutWeek } from "../coachSchedulePostprocess";
import type { CoachWorkoutWeek } from "../coachScheduleZod";
import {
  applyDbGermanNamesToCoachWorkoutWeek,
  applyGermanNamesToCoachWorkoutWeek,
  pickCoachExerciseNameAfterResolve,
} from "../coachExerciseLocalization";
import { looksGermanExerciseName } from "../coachExerciseDisplay";
import { createPgExerciseNameLocalizationStore } from "../exerciseNameLocalizationDb";
import { workoutConstraintsFromOnboarding } from "../coachConstraints";
import {
  resolveTrainingSlotPlanFromOnboarding,
  formatExtendedSlotPlanForPrompt,
} from "../coachCustomWeekPlan";
import { formatSessionVolumeForPrompt, parseCoachSessionVolume } from "../coachSessionVolume";
import {
  assessRecoverableSessionDraft,
  buildWorkoutFromRecoverableDraft,
} from "../sessionDraftRecovery";
import { formatBenchmarksForCoachPrompt } from "../coachBenchmarkProfile";
import { formatCoachEquipmentForPrompt } from "../coachEquipment";
import { formatExerciseDbForCoachPrompt, formatExerciseDbForCoachPromptAsync } from "../coachExercisePrompt";
import { isExerciseDbConfigured, isExerciseDbCatalogKey, testExerciseDbApiKey } from "../exerciseDb";
import { getExerciseDbEnvDiagnostics } from "../server/exerciseDbEnv";
import {
  fetchExerciseDbById,
  fetchExerciseDbFilterLists,
  findSimilarExercises,
  fetchExerciseDbByBodyPart,
  searchExerciseDbByName,
  searchExerciseDbCatalog,
} from "../exerciseDbFetch";
import { buildUserContextForCoach } from "../buildUserContextForCoach";
import {
  DEFAULT_COACH_PLAN_STATE,
  loadCoachPlanState,
  saveCoachPlanState,
} from "../coach/coachPlanState";
import { buildAdaptationBlockFromReport } from "../coach/coachPromptBlocks";
import { generateCoachWeeklyReport } from "../coach/coachWeeklyReportService";
import { buildUserWeekFacts } from "../weeklyReport/buildUserWeekFacts";
import { generateUserWeeklyReport } from "../weeklyReport/generateUserWeeklyReport";
import {
  canGenerateLastWeekReport,
  getCompletedWeekRangeAtOffset,
  getLastCompletedWeekRange,
} from "../weeklyReport/weekWindow";
import { userWeeklyReportSchema } from "../weeklyReport/userWeeklyReportSchema";
import { loadWeekFactsSnapshot } from "../coach/coachWeekFactsService";
import { buildCoachDashboardSummary } from "../coach/coachDashboardSummary";
import { queryCoachOpsMetrics } from "../coach/coachOpsMetrics";
import {
  generateCoachWorkoutWeekWithPipeline,
  generateCoachNutritionWeekWithPipeline,
  CoachGenerationError,
  formatCoachGenerationErrorMessage,
} from "../coachGeneratePipeline";
import { weeklyReportSchema } from "../coachScheduleZod";
import { workoutTemplateAiSchema } from "../coach/workoutTemplateZod";
import { parseJsonLoose } from "../parseCoachJson";
import { logCoachAiRun, logMealAiRun } from "../aiRunLogger";
import { mealRecipeAiSchema } from "../mealRecipeZod";
import {
  formatMealScheduleForCoachPrompt,
  resolveNutritionMealSchedule,
} from "../coachNutritionSchedule";
import { computeMealTemplateNutritionForRecipe } from "../mealTemplateComputedNutrition";
import {
  ensureNutritionSchema,
  registerNutritionRoutes,
  resolveBarcodeForApi,
} from "../nutrition/nutritionRoutes";
import { getNutritionV3StatsSnapshot } from "../nutrition/pipeline/pipelineMetrics";
import {
  getNutritionV3DbStats,
  listNutritionV3Incidents,
} from "../nutrition/pipeline/nutritionMetricsStore";
import { createHash, randomBytes } from "crypto";
import { sendPasswordResetEmail } from "../server/sendPasswordResetEmail.ts";
import {
  buildSuggestCustomFoodDraftPrompt,
  buildDailyNutritionReviewPrompt,
  buildMealRecipeDraftPrompt,
  buildMealRecipeRefinePrompt,
} from "../aiPrompts/buildMealPrompts";
import {
  buildCoachWorkoutWeekPrompt,
  buildCoachNutritionWeekPrompt,
  buildCoachWeeklyReportPrompt,
  buildWorkoutTemplateGeneratePrompt,
} from "../aiPrompts/buildWorkoutPrompts";
import { parseCustomFoodDraftFromAi } from "../mealAiShared";
import { hasUsableNutrients, per100gIssues, validateLogEntry } from "../nutrition/quality";
import type { Food } from "../foodDatabase";
import { tierFoodsFromOffPool } from "../catalogSearch";
import {
  fetchOpenFoodFactsByBarcode,
  fetchOffCatalogFoods,
  isOffSearchUnavailable,
  searchOpenFoodFactsProducts,
} from "../openFoodFactsFetch";
import {
  getAppCustomFoodById,
  insertAppCustomFoodFromDraft,
  searchAppCustomFoods,
} from "../server/appCustomFoods";
import type { CustomFoodDraft } from "../../types";
import path from "path";
import { fileURLToPath } from "url";
import pg from "pg";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import type { Ingredient, ProposedDbFood } from "../../types";
import { buildDisplayName, resolveUserNameFields, splitNameParts, validateNameParts } from "../userName";
import {
  runUserDataMigration,
  flagAllUsersForMigration,
  getDataMigrationStatus,
  runBatchDataMigrationForAllUsers,
} from "../server/migrateUserData";
import type { BatchMigrationResult } from "../server/migrateUserData";
import { pushRouter, sendePushAnNutzer, sendeEreignis } from "../../../server/push-route";
import { benachrichtige, benachrichtigungsRouter } from "../../../server/benachrichtigungen";
import { ensureWidgetSchema, widgetRouter } from "../../../server/widget-route";

export function parseCoachOnboarding(raw: unknown): Record<string, unknown> {
  if (raw == null) return {};
  if (typeof raw === "string") {
    try {
      const p = JSON.parse(raw) as unknown;
      return typeof p === "object" && p !== null && !Array.isArray(p) ? (p as Record<string, unknown>) : {};
    } catch {
      return {};
    }
  }
  if (typeof raw === "object" && !Array.isArray(raw)) return raw as Record<string, unknown>;
  return {};
}

export function joinCoachList(value: unknown, fallback = "none"): string {
  if (Array.isArray(value)) {
    const s = value.map((x) => String(x)).filter(Boolean).join(", ");
    return s || fallback;
  }
  return fallback;
}

const { Pool } = pg;

// ─── Konfiguration ───────────────────────────────────────────────────────────

/**
 * Pflicht-Geheimnis aus der Umgebung. In Produktion bricht der Start ab, statt
 * still mit einem Repo-Default zu laufen — sonst könnte jeder mit Repo-Kenntnis
 * Tokens fälschen oder sich als Admin anmelden. Außerhalb von Produktion
 * (Dev, E2E, Selbsttests) greift ein sichtbarer Fallback, damit Testläufe ohne
 * .env laufen.
 */
export function requireEnv(name: string, minLen: number, devFallback?: string): string {
  const value = (process.env[name] ?? "").trim();
  if (value.length >= minLen) return value;
  if (devFallback && process.env.NODE_ENV !== "production") {
    console.warn(
      `[warn] ${name} fehlt oder ist kürzer als ${minLen} Zeichen — Entwicklungs-Fallback aktiv (NODE_ENV=${process.env.NODE_ENV ?? "unset"}).`,
    );
    return devFallback;
  }
  console.error(
    `[fatal] ${name} fehlt oder ist kürzer als ${minLen} Zeichen (${value.length}). Start abgebrochen.`,
  );
  process.exit(1);
}

export const APP_VERSION = process.env.APP_VERSION || "0.0.0";
export const GIT_SHA = process.env.GIT_SHA || "unknown";

// ─── Database ────────────────────────────────────────────────────────────────

export const pool = new Pool({
  host: process.env.POSTGRES_HOST || "localhost",
  port: parseInt(process.env.POSTGRES_PORT || "5432"),
  database: process.env.POSTGRES_DB || "fitness_tracker",
  user: process.env.POSTGRES_USER || "vrtx",
  password: requireEnv("POSTGRES_PASSWORD", 16),
});

export const exerciseNameLocalizationStore = createPgExerciseNameLocalizationStore(pool);

export async function initDb(): Promise<void> {
  // Base table – minimal columns guaranteed to exist from day one
  await pool.query(`
    CREATE TABLE IF NOT EXISTS users (
      id             SERIAL PRIMARY KEY,
      name           VARCHAR(100) NOT NULL DEFAULT '',
      email          VARCHAR(200) UNIQUE NOT NULL,
      password_hash  VARCHAR(256),
      is_active      BOOLEAN NOT NULL DEFAULT TRUE,
      created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);

  // Idempotent migrations – safe to run every startup
  const migrations = [
    /*
     * Tageswerte von Garmin und Handy.
     *
     * Bis 2.0 stand diese Tabelle nur in der Produktionsdatenbank — sie war
     * von Hand angelegt und tauchte in keiner Migration auf. Eine frische
     * Installation lief deshalb bei jedem ALTER TABLE darunter ins Leere.
     * Die Spaltenliste ist der Stand, den die App schreibt und liest; die
     * ALTER-Zeilen weiter unten bleiben als Nachzug fuer aeltere Staende.
     */
    `CREATE TABLE IF NOT EXISTS garmin_days (
       user_id           INTEGER NOT NULL,
       date              DATE    NOT NULL,
       steps             INTEGER,
       distance_m        DOUBLE PRECISION,
       active_kcal       INTEGER,
       total_kcal        INTEGER,
       resting_hr        INTEGER,
       min_hr            INTEGER,
       max_hr            INTEGER,
       sleep_secs        INTEGER,
       sleep_score       INTEGER,
       sleep_quality     INTEGER,
       hrv               INTEGER,
       hrv_status        TEXT,
       deep_secs         INTEGER,
       light_secs        INTEGER,
       rem_secs          INTEGER,
       awake_secs        INTEGER,
       sleep_stress      INTEGER,
       sleep_hr          INTEGER,
       spo2_avg          DOUBLE PRECISION,
       spo2_night        DOUBLE PRECISION,
       respiration       INTEGER,
       respiration_night DOUBLE PRECISION,
       readiness         INTEGER,
       readiness_level   TEXT,
       training_status   TEXT,
       floors            INTEGER,
       stress_avg        INTEGER,
       stress_max        INTEGER,
       bb_min            INTEGER,
       bb_max            INTEGER,
       vo2max            DOUBLE PRECISION,
       fitness_age       INTEGER,
       weight_kg         DOUBLE PRECISION,
       body_fat          DOUBLE PRECISION,
       daten_bis         TEXT,
       feld_stand        JSONB NOT NULL DEFAULT '{}'::jsonb,
       quelle            TEXT,
       updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
       PRIMARY KEY (user_id, date)
     )`,
    /*
     * Aktivitaeten von der Uhr. Gleiche Geschichte wie garmin_days: die Tabelle
     * wuchs in der Produktion, in den Migrationen fehlte sie. Jede frische
     * Installation bekam beim Wellness-Abruf einen 500er.
     */
    `CREATE TABLE IF NOT EXISTS garmin_activities (
       user_id     INTEGER NOT NULL,
       activity_id BIGINT  NOT NULL,
       date        DATE,
       name        TEXT,
       type        TEXT,
       distance_m  DOUBLE PRECISION,
       duration_s  INTEGER,
       moving_s    INTEGER,
       avg_hr      INTEGER,
       max_hr      INTEGER,
       calories    INTEGER,
       elevation_m DOUBLE PRECISION,
       updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
       PRIMARY KEY (user_id, activity_id)
     )`,
    /* Bestandteile einer Mahlzeit (Nutrition v3). */
    `CREATE TABLE IF NOT EXISTS nutrition_log_components (
       id               BIGSERIAL PRIMARY KEY,
       nutrition_id     UUID    NOT NULL,
       component_id     TEXT,
       food_name        TEXT,
       openfoodfacts_id TEXT,
       product_name     TEXT,
       brand            TEXT,
       grams            DOUBLE PRECISION NOT NULL DEFAULT 0,
       kcal             DOUBLE PRECISION NOT NULL DEFAULT 0,
       protein_g        DOUBLE PRECISION NOT NULL DEFAULT 0,
       carbs_g          DOUBLE PRECISION NOT NULL DEFAULT 0,
       fat_g            DOUBLE PRECISION NOT NULL DEFAULT 0,
       fiber_g          DOUBLE PRECISION,
       data_source      TEXT,
       confidence_score DOUBLE PRECISION NOT NULL DEFAULT 0,
       user_modified    BOOLEAN NOT NULL DEFAULT FALSE,
       created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
     )`,
    `CREATE INDEX IF NOT EXISTS nutrition_log_components_nutrition_idx
       ON nutrition_log_components (nutrition_id)`,
    `ALTER TABLE users ADD COLUMN IF NOT EXISTS display_name   VARCHAR(100)`,
    `ALTER TABLE users ADD COLUMN IF NOT EXISTS photo_url      TEXT`,
    `ALTER TABLE users ADD COLUMN IF NOT EXISTS bio            TEXT`,
    `ALTER TABLE users ADD COLUMN IF NOT EXISTS onboarded      BOOLEAN NOT NULL DEFAULT FALSE`,
    `ALTER TABLE users ADD COLUMN IF NOT EXISTS membership     VARCHAR(20) NOT NULL DEFAULT 'pro'`,
    `ALTER TABLE users ADD COLUMN IF NOT EXISTS theme_preference VARCHAR(10) NOT NULL DEFAULT 'light'`,
    `ALTER TABLE users ADD COLUMN IF NOT EXISTS goals          JSONB NOT NULL DEFAULT '{"type":"maintain","dailySteps":10000,"dailyCalories":2500}'::jsonb`,
    `ALTER TABLE users ADD COLUMN IF NOT EXISTS measurements   JSONB`,
    `ALTER TABLE users ADD COLUMN IF NOT EXISTS workout_plan   JSONB`,
    `ALTER TABLE users ADD COLUMN IF NOT EXISTS coach_preferences JSONB`,
    `ALTER TABLE users ADD COLUMN IF NOT EXISTS weight_history JSONB NOT NULL DEFAULT '[]'::jsonb`,
    `ALTER TABLE users ADD COLUMN IF NOT EXISTS coaching_active BOOLEAN NOT NULL DEFAULT FALSE`,
    `ALTER TABLE users ADD COLUMN IF NOT EXISTS profile_extras JSONB NOT NULL DEFAULT '{}'::jsonb`,
    `ALTER TABLE users ADD COLUMN IF NOT EXISTS first_name VARCHAR(100)`,
    `ALTER TABLE users ADD COLUMN IF NOT EXISTS last_name VARCHAR(100)`,
    /*
     * Zusatzfelder aus dem Garmin-Login: Schlafphasen, Schlaf-Stress,
     * naechtlicher SpO2/Atmung, Training Readiness und Trainingsstatus.
     * Die Personal API liefert diese Werte nicht.
     */
    `ALTER TABLE garmin_days ADD COLUMN IF NOT EXISTS deep_secs INTEGER`,
    `ALTER TABLE garmin_days ADD COLUMN IF NOT EXISTS light_secs INTEGER`,
    `ALTER TABLE garmin_days ADD COLUMN IF NOT EXISTS rem_secs INTEGER`,
    `ALTER TABLE garmin_days ADD COLUMN IF NOT EXISTS awake_secs INTEGER`,
    `ALTER TABLE garmin_days ADD COLUMN IF NOT EXISTS sleep_stress INTEGER`,
    `ALTER TABLE garmin_days ADD COLUMN IF NOT EXISTS sleep_hr INTEGER`,
    `ALTER TABLE garmin_days ADD COLUMN IF NOT EXISTS spo2_night REAL`,
    `ALTER TABLE garmin_days ADD COLUMN IF NOT EXISTS respiration_night REAL`,
    `ALTER TABLE garmin_days ADD COLUMN IF NOT EXISTS readiness INTEGER`,
    `ALTER TABLE garmin_days ADD COLUMN IF NOT EXISTS readiness_level TEXT`,
    /*
     * Bis wann Garmin für den Tag Daten hat.
     *
     * `updated_at` ist der Abrufzeitpunkt — der ist immer frisch und sagt
     * nichts darüber, wie alt die Daten sind. `daten_bis` kommt von Garmin
     * selbst (`wellnessEndTimeLocal`) und endet beim letzten Sync der Uhr.
     */
    `ALTER TABLE garmin_days ADD COLUMN IF NOT EXISTS daten_bis TEXT`,
    /*
     * Zeitreihen je Einheit (Puls, Pace, Höhe, Kadenz).
     *
     * Tims Vorgabe: Alles, was die App zeigt, soll aus der Datenbank kommen —
     * damit keine Seite auf Garmin warten muss. Die Detailseite einer Einheit
     * brauchte diese Werte bisher live; hier liegen sie jetzt einmal abgelegt
     * und werden beim Abgleich mitgeschrieben.
     */
    `CREATE TABLE IF NOT EXISTS garmin_activity_timeseries (
       user_id     INTEGER NOT NULL,
       activity_id BIGINT  NOT NULL,
       punkte      JSONB   NOT NULL,
       erstellt_am TIMESTAMPTZ NOT NULL DEFAULT NOW(),
       PRIMARY KEY (user_id, activity_id)
     )`,
    `ALTER TABLE garmin_days ADD COLUMN IF NOT EXISTS training_status TEXT`,
    /*
     * Zweite Datenquelle neben Garmin (Health Connect / Apple Health).
     *
     * Tims Vorgabe: Sind beide verbunden, gilt je Feld immer der aktuellere
     * Wert — nicht pauschal Garmin und nicht pauschal das Handy.
     *
     * Dafür braucht es pro Feld den Zeitpunkt, bis zu dem die dort stehende
     * Zahl reicht. `feld_stand` ist ein JSONB-Objekt der Form
     * `{"steps": "2026-11-26T06:29:00Z", "weightKg": "..."}`; `quelle` nennt
     * die Herkunft des zuletzt geschriebenen Felds (nur zur Anzeige).
     */
    `ALTER TABLE garmin_days ADD COLUMN IF NOT EXISTS feld_stand JSONB NOT NULL DEFAULT '{}'::jsonb`,
    `ALTER TABLE garmin_days ADD COLUMN IF NOT EXISTS quelle TEXT`,
    /*
     * Zeile ein Merker für Handy-Quellen, damit ein Gerät seine Verbindung
     * bestätigen kann, ohne dass Tim ein Passwort in eine Fremd-App tippt.
     * Der Schlüssel steht in `profile_extras.health.token` und ist zufällig.
     */
    `CREATE TABLE IF NOT EXISTS health_webhook_ereignisse (
       id          BIGSERIAL PRIMARY KEY,
       user_id     INTEGER NOT NULL,
       quelle      TEXT    NOT NULL,
       empfangen_am TIMESTAMPTZ NOT NULL DEFAULT NOW(),
       tage        INTEGER NOT NULL DEFAULT 0,
       felder      TEXT[]  NOT NULL DEFAULT '{}',
       unbekannt   TEXT[]  NOT NULL DEFAULT '{}',
       fehler      TEXT
     )`,
    `CREATE INDEX IF NOT EXISTS health_webhook_ereignisse_user_idx
       ON health_webhook_ereignisse (user_id, empfangen_am DESC)`,
    /* Merker fuer Rueckschreibvorgaenge — verhindert Endlosschleifen. */
    `CREATE TABLE IF NOT EXISTS garmin_schreibstand (
       user_id INTEGER NOT NULL,
       art TEXT NOT NULL,
       schluessel TEXT NOT NULL,
       wert TEXT NOT NULL,
       geschrieben_am TIMESTAMPTZ NOT NULL DEFAULT NOW(),
       PRIMARY KEY (user_id, art, schluessel)
     )`,
  ];
  /*
   * Einzelne Migrationen greifen auf Tabellen zu, die erst später angelegt
   * werden (z. B. ALTER TABLE garmin_days vor dem CREATE). Auf einer
   * bestehenden Datenbank faellt das nicht auf, auf einer frischen schon.
   * Deshalb: undefined_table merken und nach allen CREATEs erneut versuchen.
   */
  const spaeterNochmal: string[] = [];
  for (const sql of migrations) {
    try {
      await pool.query(sql);
    } catch (e) {
      if ((e as { code?: string }).code === '42P01') {
        spaeterNochmal.push(sql);
        continue;
      }
      throw e;
    }
  }

  const legacyNames = await pool.query(
    `SELECT id, name, display_name, first_name, last_name FROM users
     WHERE (first_name IS NULL OR TRIM(first_name) = '')
       AND (last_name IS NULL OR TRIM(last_name) = '')
       AND (COALESCE(NULLIF(TRIM(display_name), ''), NULLIF(TRIM(name), '')) IS NOT NULL)`,
  );
  for (const row of legacyNames.rows) {
    const legacy = String(row.display_name || row.name || "").trim();
    if (!legacy) continue;
    const { firstName, lastName } = splitNameParts(legacy);
    await pool.query(
      `UPDATE users SET first_name = $2, last_name = $3, updated_at = NOW() WHERE id = $1`,
      [row.id, firstName, lastName],
    );
  }

  await pool.query(`
    CREATE TABLE IF NOT EXISTS workouts (
      id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id        INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      name           VARCHAR(200) NOT NULL,
      type           VARCHAR(50),
      subtype        VARCHAR(50),
      duration       INTEGER NOT NULL DEFAULT 0,
      calories_burned INTEGER NOT NULL DEFAULT 0,
      date           DATE NOT NULL DEFAULT CURRENT_DATE,
      exercises      JSONB NOT NULL DEFAULT '[]'::jsonb,
      notes          TEXT,
      shared         BOOLEAN NOT NULL DEFAULT FALSE,
      session_rpe    SMALLINT,
      created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);
  await pool.query(`ALTER TABLE workouts ADD COLUMN IF NOT EXISTS session_rpe SMALLINT`);
  await pool.query(`ALTER TABLE workouts ADD COLUMN IF NOT EXISTS coach_session_meta JSONB`);
  await pool.query(`ALTER TABLE workouts ADD COLUMN IF NOT EXISTS coach_session_feedback VARCHAR(12)`);
  await pool.query(`ALTER TABLE workouts ADD COLUMN IF NOT EXISTS cardio_session_feedback JSONB`);
  /* Nach dem CREATE: auf einer frischen Datenbank gibt es die Tabelle vorher nicht. */
  await pool.query(`ALTER TABLE workouts ADD COLUMN IF NOT EXISTS intervals_event_id TEXT`);
  await pool.query(`ALTER TABLE workouts ADD COLUMN IF NOT EXISTS intervals_hash TEXT`);
  await pool.query(`ALTER TABLE workouts ADD COLUMN IF NOT EXISTS intervals_synced_at TIMESTAMPTZ`);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS workout_templates (
      id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id        INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      name           VARCHAR(200) NOT NULL,
      type           VARCHAR(50),
      template_mode  VARCHAR(20) NOT NULL DEFAULT 'workout',
      exercises      JSONB NOT NULL DEFAULT '[]'::jsonb,
      week_plan      JSONB,
      created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);
  await pool.query(`ALTER TABLE workout_templates ADD COLUMN IF NOT EXISTS template_mode VARCHAR(20) NOT NULL DEFAULT 'workout'`);
  await pool.query(`ALTER TABLE workout_templates ADD COLUMN IF NOT EXISTS week_plan JSONB`);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS nutrition (
      id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      meal       VARCHAR(200) NOT NULL,
      category   VARCHAR(30),
      calories   NUMERIC NOT NULL DEFAULT 0,
      protein    NUMERIC NOT NULL DEFAULT 0,
      carbs      NUMERIC NOT NULL DEFAULT 0,
      fat        NUMERIC NOT NULL DEFAULT 0,
      date       DATE NOT NULL DEFAULT CURRENT_DATE,
      ingredients JSONB NOT NULL DEFAULT '[]'::jsonb,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);
  await pool.query(`ALTER TABLE nutrition ADD COLUMN IF NOT EXISTS quantity NUMERIC`);
  await pool.query(`ALTER TABLE nutrition ADD COLUMN IF NOT EXISTS unit VARCHAR(20)`);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS meal_templates (
      id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id       INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      name          VARCHAR(200) NOT NULL,
      category      VARCHAR(30),
      ingredients   JSONB NOT NULL DEFAULT '[]'::jsonb,
      total_calories NUMERIC NOT NULL DEFAULT 0,
      total_protein  NUMERIC NOT NULL DEFAULT 0,
      total_carbs    NUMERIC NOT NULL DEFAULT 0,
      total_fat      NUMERIC NOT NULL DEFAULT 0,
      created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);
  await pool.query(`ALTER TABLE meal_templates ADD COLUMN IF NOT EXISTS yields_portions INTEGER NOT NULL DEFAULT 1`);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS user_custom_foods (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      name VARCHAR(320) NOT NULL,
      category VARCHAR(40) NOT NULL DEFAULT 'readymeal',
      nutrients JSONB NOT NULL,
      servings JSONB NOT NULL DEFAULT '[{"name":"100g","grams":100}]'::jsonb,
      source VARCHAR(40) NOT NULL DEFAULT 'user_confirmed_ai',
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);
  await pool.query(
    `CREATE INDEX IF NOT EXISTS idx_user_custom_foods_user ON user_custom_foods (user_id)`
  );
  await pool.query(`ALTER TABLE user_custom_foods ADD COLUMN IF NOT EXISTS composite_ingredients JSONB`);

  // App-weite Lebensmittel: user_id optional (NULL = für alle Nutzer sichtbar)
  await pool.query(`ALTER TABLE user_custom_foods DROP CONSTRAINT IF EXISTS user_custom_foods_user_id_fkey`);
  await pool.query(`ALTER TABLE user_custom_foods ALTER COLUMN user_id DROP NOT NULL`);
  await pool.query(`
    ALTER TABLE user_custom_foods
    ADD CONSTRAINT user_custom_foods_user_id_fkey
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
  `);
  await pool.query(`UPDATE user_custom_foods SET user_id = NULL WHERE user_id IS NOT NULL`);
  await pool.query(
    `CREATE INDEX IF NOT EXISTS idx_user_custom_foods_name_lower ON user_custom_foods (LOWER(name))`,
  );

  await pool.query(`
    CREATE TABLE IF NOT EXISTS posts (
      id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      content    TEXT NOT NULL,
      image_url  TEXT,
      likes      INTEGER[] NOT NULL DEFAULT ARRAY[]::INTEGER[],
      type       VARCHAR(20) NOT NULL DEFAULT 'manual',
      workout_id UUID,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS post_comments (
      id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      post_id    UUID NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
      user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      content    TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS user_follows (
      follower_id  INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      following_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      PRIMARY KEY (follower_id, following_id),
      CHECK (follower_id <> following_id)
    )
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS password_reset_tokens (
      id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      token_hash TEXT NOT NULL,
      expires_at TIMESTAMPTZ NOT NULL,
      used_at    TIMESTAMPTZ,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);
  await pool.query(
    `CREATE INDEX IF NOT EXISTS idx_password_reset_tokens_hash ON password_reset_tokens (token_hash)`,
  );

  await pool.query(`
    CREATE TABLE IF NOT EXISTS user_blocks (
      blocker_id  INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      blocked_id  INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      PRIMARY KEY (blocker_id, blocked_id),
      CHECK (blocker_id <> blocked_id)
    )
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS post_reports (
      id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      post_id     UUID NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
      reporter_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      reason      TEXT NOT NULL DEFAULT '',
      created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS direct_messages (
      id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      sender_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      recipient_id  INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      body          TEXT NOT NULL,
      read_at       TIMESTAMPTZ,
      created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);
  await pool.query(
    `CREATE INDEX IF NOT EXISTS idx_direct_messages_pair ON direct_messages (sender_id, recipient_id, created_at DESC)`
  );

  // ── Coach tables ──────────────────────────────────────────────────────────
  await pool.query(`
    CREATE TABLE IF NOT EXISTS coach_plans (
      id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id        INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      type           VARCHAR(20) NOT NULL,           -- 'workout' | 'nutrition'
      status         VARCHAR(20) NOT NULL DEFAULT 'active', -- 'active'|'paused'|'cancelled'|'completed'
      discipline     VARCHAR(60),                    -- workout discipline
      plan_mode      VARCHAR(20) NOT NULL,           -- 'ongoing' | 'event'
      event_name     VARCHAR(200),
      event_date     DATE,
      event_distance VARCHAR(100),
      current_week   INTEGER NOT NULL DEFAULT 1,
      onboarding_data JSONB NOT NULL DEFAULT '{}'::jsonb,
      created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);
  await pool.query(
    `ALTER TABLE coach_plans ADD COLUMN IF NOT EXISTS generation_status VARCHAR(24) NOT NULL DEFAULT 'ready'`,
  );
  await pool.query(`ALTER TABLE coach_plans ADD COLUMN IF NOT EXISTS generation_error TEXT`);
  await pool.query(`ALTER TABLE coach_plans ADD COLUMN IF NOT EXISTS generation_phase VARCHAR(40)`);
  await pool.query(`ALTER TABLE coach_plans ADD COLUMN IF NOT EXISTS coach_plan_state JSONB`);
  // Anzeigename des Plans (statt roher UUID im Chat und in Listen)
  await pool.query(`ALTER TABLE coach_plans ADD COLUMN IF NOT EXISTS name TEXT`);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS coach_weekly_schedules (
      id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      plan_id      UUID NOT NULL REFERENCES coach_plans(id) ON DELETE CASCADE,
      week_number  INTEGER NOT NULL,
      start_date   DATE,
      schedule     JSONB NOT NULL,
      generated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      UNIQUE (plan_id, week_number)
    )
  `);

  /*
   * Manuelle Trainingsplaene.
   *
   * Tims Vorgabe: Auch ohne Coach soll man einen Plan bauen koennen — Workouts
   * anlegen (Gym, Laufen, Rad, hybrid, Triathlon, EMOM, HIIT, Zirkel, frei) und
   * per Drag & Drop auf Wochentage legen, auch mehrfach.
   *
   * `workouts` haelt die Vorlagen (die Bausteine), `plan_slots` die Zuordnung
   * Vorlage -> Datum. So kann dasselbe Workout an mehreren Tagen haengen, und ein
   * Tag kann mehrere Workouts haben.
   */
  await pool.query(`
    CREATE TABLE IF NOT EXISTS trainings (
      id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id       INTEGER NOT NULL,
      name          TEXT NOT NULL,
      art           VARCHAR(24) NOT NULL DEFAULT 'gym',
      notiz         TEXT,
      /* Struktur: Uebungen mit Saetzen, Supersaetzen und Intervall-Vorgaben. */
      inhalt        JSONB NOT NULL DEFAULT '{}'::jsonb,
      dauer_min     INTEGER,
      created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS trainings_plan (
      id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id       INTEGER NOT NULL,
      trainings_id  UUID NOT NULL REFERENCES trainings(id) ON DELETE CASCADE,
      datum         DATE NOT NULL,
      reihenfolge   INTEGER NOT NULL DEFAULT 0,
      created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      /* Dasselbe Workout nur einmal je Tag — mehrfach ueber mehrere Tage ist ok. */
      UNIQUE (user_id, trainings_id, datum)
    )
  `);

  await pool.query(`
    CREATE INDEX IF NOT EXISTS trainings_plan_user_datum_idx
      ON trainings_plan (user_id, datum)
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS coach_weekly_reports (
      id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      plan_id      UUID NOT NULL REFERENCES coach_plans(id) ON DELETE CASCADE,
      week_number  INTEGER NOT NULL,
      report       JSONB NOT NULL,
      generated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      UNIQUE (plan_id, week_number)
    )
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS user_weekly_reports (
      id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id      INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      week_key     VARCHAR(16) NOT NULL,
      week_start   DATE NOT NULL,
      week_end     DATE NOT NULL,
      report       JSONB NOT NULL,
      facts        JSONB,
      source       VARCHAR(16) NOT NULL DEFAULT 'ai',
      generated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      UNIQUE (user_id, week_key)
    )
  `);
  await pool.query(
    `CREATE INDEX IF NOT EXISTS idx_user_weekly_reports_user ON user_weekly_reports (user_id, generated_at DESC)`,
  );

  await pool.query(`
    CREATE TABLE IF NOT EXISTS exercise_name_localizations (
      exercise_key VARCHAR(128) PRIMARY KEY,
      name_en      TEXT NOT NULL,
      name_de      TEXT NOT NULL,
      source       VARCHAR(16) NOT NULL DEFAULT 'ai',
      updated_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS coach_chat_messages (
      id SERIAL PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      role VARCHAR(16) NOT NULL,
      content TEXT NOT NULL,
      actions JSONB NOT NULL DEFAULT '[]'::jsonb,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);
  await pool.query(`
    CREATE INDEX IF NOT EXISTS coach_chat_messages_user_idx
      ON coach_chat_messages (user_id, created_at DESC)
  `);
  // Eigene Zeitplaene des Coaches ("nach jedem Training eine Analyse").
  await pool.query(`
    CREATE TABLE IF NOT EXISTS coach_schedules (
      id SERIAL PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      trigger VARCHAR(20) NOT NULL,           -- nach_training | taeglich | waechentlich | monatlich
      weekday SMALLINT,                        -- 1-7 (Mo-So), nur waechentlich
      day_of_month SMALLINT,                   -- 1-28, nur monatlich
      time_of_day VARCHAR(5),                  -- HH:MM, nur bei Zeit-Ausloesern
      title VARCHAR(120) NOT NULL,
      task TEXT NOT NULL,
      active BOOLEAN NOT NULL DEFAULT TRUE,
      last_run_at TIMESTAMPTZ,
      last_seen_activity TEXT,                 -- bei nach_training: zuletzt gesehene Aktivitaet
      last_result TEXT,
      run_count INTEGER NOT NULL DEFAULT 0,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);
  await pool.query(`
    CREATE INDEX IF NOT EXISTS coach_schedules_user_idx
      ON coach_schedules (user_id, active)
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS coach_ai_runs (
      id SERIAL PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      plan_id UUID REFERENCES coach_plans(id) ON DELETE SET NULL,
      week_number INTEGER,
      endpoint VARCHAR(160) NOT NULL,
      prompt_version VARCHAR(64) NOT NULL,
      model_id VARCHAR(120) NOT NULL,
      input_hash VARCHAR(64) NOT NULL,
      raw_response TEXT,
      zod_ok BOOLEAN NOT NULL DEFAULT FALSE,
      constraints_ok BOOLEAN NOT NULL DEFAULT FALSE,
      retries INTEGER NOT NULL DEFAULT 0,
      latency_ms INTEGER NOT NULL DEFAULT 0,
      final_schedule_hash VARCHAR(64),
      refinement_round INTEGER NOT NULL DEFAULT 0,
      error_message TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);
  await pool.query(`CREATE INDEX IF NOT EXISTS idx_coach_ai_runs_user ON coach_ai_runs (user_id, created_at DESC)`);
  await pool.query(
    `CREATE INDEX IF NOT EXISTS idx_coach_ai_runs_endpoint_time ON coach_ai_runs (endpoint, created_at DESC)`,
  );

  await pool.query(`
    CREATE TABLE IF NOT EXISTS meal_ai_runs (
      id SERIAL PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      endpoint VARCHAR(160) NOT NULL,
      prompt_version VARCHAR(64) NOT NULL,
      model_id VARCHAR(120) NOT NULL,
      input_hash VARCHAR(64) NOT NULL,
      raw_response TEXT,
      zod_ok BOOLEAN NOT NULL DEFAULT FALSE,
      retries INTEGER NOT NULL DEFAULT 0,
      latency_ms INTEGER NOT NULL DEFAULT 0,
      error_message TEXT,
      refinement_round INTEGER NOT NULL DEFAULT 0,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);
  await pool.query(`CREATE INDEX IF NOT EXISTS idx_meal_ai_runs_user ON meal_ai_runs (user_id, created_at DESC)`);

  await pool.query(`ALTER TABLE meal_templates ADD COLUMN IF NOT EXISTS prep_steps JSONB NOT NULL DEFAULT '[]'::jsonb`);
  await pool.query(`ALTER TABLE meal_templates ADD COLUMN IF NOT EXISTS llm_estimate_nutrients JSONB`);
  await pool.query(
    `ALTER TABLE meal_templates ADD COLUMN IF NOT EXISTS nutrients_computed_coverage NUMERIC NOT NULL DEFAULT 0`,
  );

  /*
   * Einmalig: Bis 1.1 war Dunkel der Standard und stand deshalb bei fast allen
   * Konten, ohne dass jemand ihn gewählt hat. 2.0 startet hell — die Umstellung
   * läuft genau einmal, danach zählt wieder die Wahl des Nutzers.
   */
  await pool.query(
    `CREATE TABLE IF NOT EXISTS app_migrationen (name TEXT PRIMARY KEY, ausgefuehrt_am TIMESTAMPTZ NOT NULL DEFAULT NOW())`,
  );
  const hellMigration = await pool.query(`SELECT 1 FROM app_migrationen WHERE name='theme-hell-2.0'`);
  if (hellMigration.rowCount === 0) {
    await pool.query(`UPDATE users SET theme_preference='light' WHERE theme_preference='dark' OR theme_preference IS NULL`);
    await pool.query(`INSERT INTO app_migrationen (name) VALUES ('theme-hell-2.0')`);
  }

  for (const sql of spaeterNochmal) {
    try {
      await pool.query(sql);
    } catch (e) {
      console.warn("[db] Migration übersprungen:", (e as Error).message);
    }
  }
  await pool.query(`ALTER TABLE meal_templates ADD COLUMN IF NOT EXISTS source VARCHAR(40) NOT NULL DEFAULT 'manual'`);

  await ensureNutritionSchema(pool);
  await ensureWidgetSchema(pool as never);

  console.log("✅ Database schema ready");
}

/** OFF (`off_*`) oder App-DB (`ucf_*`). */
export async function resolveCatalogFoodById(id: string | undefined | null): Promise<Food | null> {
  const raw = id?.trim() ?? "";
  if (raw.startsWith("off_")) {
    const code = raw.slice(4).replace(/\D/g, "");
    if (!code) return null;
    try {
      return await fetchOpenFoodFactsByBarcode(code);
    } catch {
      return null;
    }
  }
  if (raw.startsWith("ucf_")) {
    try {
      return await getAppCustomFoodById(pool, raw);
    } catch {
      return null;
    }
  }
  if (raw.startsWith("generic_")) {
    const { getGenericBaselineById } = await import("../nutrition/catalog/genericBaselineResolver");
    return getGenericBaselineById(raw);
  }
  return null;
}

export async function buildOffFoodResolverForIngredients(
  ingredients: Array<{ foodId?: string }>,
): Promise<(foodId: string) => Food | null> {
  const cache = new Map<string, Food>();
  for (const ing of ingredients) {
    const id = ing.foodId?.trim();
    if (!id || cache.has(id)) continue;
    if (!id.startsWith("off_") && !id.startsWith("ucf_")) continue;
    const hit = await resolveCatalogFoodById(id);
    if (hit) cache.set(id, hit);
  }
  return (foodId: string) => cache.get(foodId) ?? null;
}

// ─── Mappers ─────────────────────────────────────────────────────────────────

export function navigationFocusFrom(raw: unknown): "workout" | "nutrition" | "hybrid" {
  if (raw === "workout" || raw === "nutrition" || raw === "hybrid") return raw;
  return "hybrid";
}

export function mapUser(row: any) {
  const pe =
    typeof row.profile_extras === "string"
      ? JSON.parse(row.profile_extras || "{}")
      : row.profile_extras || {};
  const pref = row.theme_preference === "light" || row.theme_preference === "dark" ? row.theme_preference : "light";
  const names = resolveUserNameFields(row);
  return {
    uid: row.id.toString(),
    firstName: names.firstName,
    lastName: names.lastName,
    displayName: names.displayName,
    email: row.email,
    photoURL: row.photo_url || "",
    bio: row.bio || "",
    onboarded: row.onboarded ?? false,
    accountCreatedAt: row.created_at ? new Date(row.created_at).toISOString() : undefined,
    themePreference: pref,
    goals: row.goals || { type: "maintain", dailySteps: 10000, dailyCalories: 2500 },
    measurements: row.measurements || null,
    workoutPlan: row.workout_plan || null,
    coachPreferences: row.coach_preferences || null,
    weightHistory: row.weight_history || [],
    coachingActive: row.coaching_active || false,
    freeWorkoutSchedule: pe.freeWorkoutSchedule ?? undefined,
    manualPlanWeekOverrides:
      pe.manualPlanWeekOverrides && typeof pe.manualPlanWeekOverrides === "object"
        ? pe.manualPlanWeekOverrides
        : undefined,
    dailyWaterLog: pe.dailyWaterLog ?? undefined,
    dailyActivityLog: pe.dailyActivityLog ?? undefined,
    checkIns: pe.checkIns ?? undefined,
    favoriteMealTemplateIds: pe.favoriteMealTemplateIds ?? undefined,
    bodyMeasurements: pe.bodyMeasurements ?? undefined,
    navigationFocus: navigationFocusFrom(pe.navigationFocus),
    uiLocale: pe.uiLocale === "de" || pe.uiLocale === "en" ? pe.uiLocale : undefined,
    /** Opt-out über profile_extras — Standard: true (erweiterte Coach-Pipeline / Refine). */
    exerciseRestSeconds:
      pe.exerciseRestSeconds && typeof pe.exerciseRestSeconds === "object"
        ? pe.exerciseRestSeconds
        : undefined,
    /* Anordnung der Heute-Seite — nur die zwei Felder, alles andere ist Client-Sache. */
    dashboardLayout:
      pe.dashboardLayout &&
      typeof pe.dashboardLayout === "object" &&
      Array.isArray((pe.dashboardLayout as { reihenfolge?: unknown }).reihenfolge)
        ? {
            reihenfolge: (pe.dashboardLayout as { reihenfolge: unknown[] }).reihenfolge.filter(
              (x): x is string => typeof x === "string",
            ),
            aus: Array.isArray((pe.dashboardLayout as { aus?: unknown }).aus)
              ? ((pe.dashboardLayout as { aus: unknown[] }).aus.filter(
                  (x): x is string => typeof x === "string",
                ))
              : [],
          }
        : undefined,
    dataMigrationVersion:
      typeof pe.dataMigrationVersion === "number" ? pe.dataMigrationVersion : undefined,
    migrationRequired: pe.migrationRequired === true || pe.migrationV2Required === true,
  };
}

export async function getUserUiLocale(userId: number): Promise<"de" | "en"> {
  try {
    const r = await pool.query("SELECT profile_extras FROM users WHERE id=$1", [userId]);
    if (!r.rows.length) return "de";
    const raw = r.rows[0].profile_extras;
    const pe = typeof raw === "string" ? JSON.parse(raw || "{}") : raw || {};
    return pe.uiLocale === "en" ? "en" : "de";
  } catch {
    return "de";
  }
}

export function coachOutputLanguageForLocale(locale: "de" | "en"): string {
  return locale === "de" ? "German" : "English";
}

export function mapWorkout(row: any) {
  const metaRaw = row.coach_session_meta;
  const coachSessionMeta =
    metaRaw && typeof metaRaw === "object"
      ? metaRaw
      : typeof metaRaw === "string"
        ? (() => {
            try {
              return JSON.parse(metaRaw);
            } catch {
              return null;
            }
          })()
        : null;
  return {
    id: row.id,
    userId: row.user_id.toString(),
    name: row.name,
    type: row.type || "Other",
    subtype: row.subtype,
    duration: row.duration || 0,
    caloriesBurned: row.calories_burned || 0,
    date: row.date instanceof Date ? row.date.toISOString().split("T")[0] : String(row.date),
    exercises: row.exercises || [],
    notes: row.notes || "",
    shared: row.shared || false,
    sessionRpe:
      typeof row.session_rpe === "number" && Number.isFinite(row.session_rpe)
        ? row.session_rpe
        : undefined,
    coachSessionMeta: coachSessionMeta || undefined,
    feedback: row.coach_session_feedback || undefined,
    cardioSessionFeedback: parseJsonColumn(row.cardio_session_feedback) || undefined,
  };
}

export function parseJsonColumn(raw: unknown): Record<string, unknown> | null {
  if (!raw) return null;
  if (typeof raw === "object") return raw as Record<string, unknown>;
  if (typeof raw === "string") {
    try {
      return JSON.parse(raw) as Record<string, unknown>;
    } catch {
      return null;
    }
  }
  return null;
}

export function mapTemplate(row: any) {
  return {
    id: row.id,
    userId: row.user_id.toString(),
    name: row.name,
    type: row.type || "Strength",
    templateMode: row.template_mode || "workout",
    exercises: row.exercises || [],
    weekPlan: row.week_plan || null,
  };
}

export function mapNutrition(row: any) {
  return {
    id: row.id,
    userId: row.user_id.toString(),
    meal: row.meal,
    category: row.category || "snack",
    calories: Number(row.calories),
    protein: Number(row.protein),
    carbs: Number(row.carbs),
    fat: Number(row.fat),
    date: row.date instanceof Date ? row.date.toISOString().split("T")[0] : String(row.date),
    ingredients: row.ingredients || [],
    quantity: row.quantity != null ? Number(row.quantity) : undefined,
    unit: row.unit || undefined,
    inputType: row.input_type || undefined,
    originalInput: row.original_input || undefined,
    mealCategory: row.meal_category || undefined,
    cuisine: row.cuisine || undefined,
    totalFiber: row.total_fiber != null ? Number(row.total_fiber) : undefined,
    aiModelUsed: row.ai_model_used || undefined,
    pipelineVersion: row.pipeline_version || undefined,
    userReviewed: row.user_reviewed === true,
  };
}

export function mapMealTemplate(row: any) {
  return {
    id: row.id,
    userId: row.user_id.toString(),
    name: row.name,
    category: row.category || "snack",
    ingredients: row.ingredients || [],
    totalCalories: Number(row.total_calories),
    totalProtein: Number(row.total_protein),
    totalCarbs: Number(row.total_carbs),
    totalFat: Number(row.total_fat),
    yieldsPortions: Math.max(1, parseInt(String(row.yields_portions ?? 1), 10) || 1),
    prepSteps: row.prep_steps || [],
    llmEstimateNutrients: row.llm_estimate_nutrients ?? undefined,
    nutrientsComputedCoverage:
      row.nutrients_computed_coverage != null ? Number(row.nutrients_computed_coverage) : undefined,
    source: row.source || "manual",
  };
}

export function mapPost(row: any) {
  return {
    id: row.id,
    userId: row.user_id.toString(),
    userName: row.user_name || "",
    userPhoto: row.user_photo || "",
    content: row.content,
    imageUrl: row.image_url,
    likes: (row.likes || []).map(String),
    type: row.type || "manual",
    workoutId: row.workout_id,
    createdAt: row.created_at,
  };
}

// ─── Auth Middleware ──────────────────────────────────────────────────────────

import { createHmac } from "node:crypto";

export const JWT_SECRET = requireEnv("JWT_SECRET", 32);
export const ADMIN_USER = (process.env.ADMIN_USERNAME ?? "").trim() || "admin";
export const ADMIN_PASS = requireEnv("ADMIN_PASSWORD", 12);

export interface AuthRequest extends Request {
  userId?: number;
}

export function maskSecret(secret?: string | null): string | null {
  const s = String(secret ?? "").trim();
  if (!s) return null;
  if (s.length <= 8) return `${s.slice(0, 2)}******`;
  return `${s.slice(0, 6)}${"*".repeat(Math.max(6, s.length - 10))}${s.slice(-4)}`;
}

/** Name des Session-Cookies (httpOnly: das JWT bleibt fuer JavaScript unlesbar). */
export const SESSION_COOKIE = "vrtx_session";
export const SESSION_COOKIE_MAX_AGE_S = 7 * 24 * 60 * 60;

/** Cookie-Header minimal parsen; kein Zusatzpaket noetig. */
export function parseCookies(header?: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const part of String(header ?? "").split(";")) {
    const idx = part.indexOf("=");
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    if (!key) continue;
    let value = part.slice(idx + 1).trim();
    try {
      value = decodeURIComponent(value);
    } catch {
      /* Rohwert behalten */
    }
    out[key] = value;
  }
  return out;
}

/** Session-Token: Cookie zuerst, Bearer-Header als Rueckfallebene (Migration, Nicht-Browser-Clients). */
export function readSessionToken(req: Request): string | null {
  const fromCookie = parseCookies(req.headers.cookie)[SESSION_COOKIE];
  if (fromCookie) return fromCookie;
  const auth = req.headers.authorization;
  if (auth?.startsWith("Bearer ")) return auth.slice(7);
  return null;
}

function sessionCookieOptions() {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    // Ausnahme fuer lokale Tests ohne TLS: COOKIE_INSECURE=1
    secure: process.env.COOKIE_INSECURE !== "1",
    path: "/",
    maxAge: SESSION_COOKIE_MAX_AGE_S * 1000,
  };
}

/** JWT ausstellen und als httpOnly-Cookie setzen (7 Tage wie bisher). */
export function issueSessionCookie(res: Response, userId: number): string {
  const token = jwt.sign({ userId }, JWT_SECRET, { expiresIn: "7d" });
  res.cookie(SESSION_COOKIE, token, sessionCookieOptions());
  return token;
}

/** Session-Cookie entfernen (Abmelden, Accountloeschung). Ohne maxAge, sonst gewinnt maxAge ueber das Loesch-Datum. */
export function clearSessionCookie(res: Response): void {
  res.clearCookie(SESSION_COOKIE, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.COOKIE_INSECURE !== "1",
    path: "/",
  });
}

/**
 * Sicherer Rahmen fuer async-Route-Handler. Express 4 reicht abgelehnte Promises
 * nicht an die Fehlerbehandlung weiter; ohne Rahmen bleibt die Anfrage fuer den
 * Client haengen (im Route-Smoke beobachtet). Der Rahmen loggt und antwortet 500.
 */
export function asyncRoute(
  handler: (req: AuthRequest, res: Response) => Promise<unknown>
): (req: Request, res: Response, next: NextFunction) => void {
  return (req, res, _next) => {
    void handler(req as AuthRequest, res).catch((err: unknown) => {
      console.error("[async-route]", req.method, req.originalUrl, err);
      if (!res.headersSent) res.status(500).json({ error: "internal-error" });
    });
  };
}

/**
 * Einfacher In-Memory-Ratenbegrenzer, prozesslokal, Schluessel aus Pfad und IP.
 * Fuer eine Einzelinstanz ausreichend; fuer mehrere Instanzen spaeter Redis.
 */
export function rateLimitFenster(options: { fensterMs: number; limit: number }): (
  req: Request,
  res: Response,
  next: NextFunction
) => void {
  const buckets = new Map<string, { count: number; resetAt: number }>();
  return (req, res, next) => {
    const now = Date.now();
    const key = req.path + "|" + String(req.ip ?? "?");
    const bucket = buckets.get(key);
    if (!bucket || bucket.resetAt <= now) {
      if (buckets.size > 5000) {
        for (const [k, v] of buckets) {
          if (v.resetAt <= now) buckets.delete(k);
        }
      }
      buckets.set(key, { count: 1, resetAt: now + options.fensterMs });
      next();
      return;
    }
    bucket.count += 1;
    if (bucket.count > options.limit) {
      const retryAfter = Math.ceil((bucket.resetAt - now) / 1000);
      res.setHeader("Retry-After", String(retryAfter));
      res.status(429).json({
        error: "Zu viele Anfragen. Bitte später erneut versuchen.",
        retryAfterSeconds: retryAfter,
      });
      return;
    }
    next();
  };
}

/** CSRF-Schutz: schreibende Cookie-Anfragen muessen vom eigenen Host kommen. Fehlender Origin (Nicht-Browser-Client) ist erlaubt. */
export function originMatchesHost(req: Request): boolean {
  const origin = req.headers.origin;
  if (!origin) return true;
  const host = req.headers.host;
  if (!host) return false;
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

export function requireAuth(req: AuthRequest, res: Response, next: NextFunction): void {
  const cookieToken = parseCookies(req.headers.cookie)[SESSION_COOKIE];
  const auth = req.headers.authorization;
  const bearerToken = auth?.startsWith("Bearer ") ? auth.slice(7) : null;
  const token = cookieToken ?? bearerToken;
  if (!token) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }
  if (
    cookieToken &&
    req.method !== "GET" &&
    req.method !== "HEAD" &&
    req.method !== "OPTIONS" &&
    !originMatchesHost(req)
  ) {
    res.status(403).json({ error: "cross-origin-request" });
    return;
  }
  void (async () => {
    try {
      const payload = jwt.verify(token, JWT_SECRET) as { userId: number; iat?: number };
      const row = await pool.query(`SELECT profile_extras, is_active FROM users WHERE id=$1`, [payload.userId]);
      if (!row.rows.length) {
        res.status(401).json({ error: "Unauthorized" });
        return;
      }
      if (row.rows[0].is_active !== true) {
        res.status(401).json({ error: "account-inactive", code: "REAUTH_REQUIRED" });
        return;
      }
      const extras =
        typeof row.rows[0].profile_extras === "string"
          ? JSON.parse(row.rows[0].profile_extras || "{}")
          : row.rows[0].profile_extras || {};
      const inv = Number(extras.authInvalidBefore);
      if (Number.isFinite(inv) && inv > 0 && typeof payload.iat === "number" && payload.iat < inv) {
        res.status(401).json({ error: "session-expired", code: "REAUTH_REQUIRED" });
        return;
      }
      req.userId = payload.userId;
      next();
    } catch {
      res.status(401).json({ error: "Invalid token" });
    }
  })();
}

export const ADMIN_SESSION_COOKIE = "vrtx_admin";
export const ADMIN_SESSION_MAX_AGE_S = 2 * 60 * 60; // 2 Stunden, danach erneute Anmeldung

/** Kurzlebige Admin-Sitzung als httpOnly-Cookie (Admin-Haertung Phase 1). */
export function issueAdminSession(res: Response): string {
  const token = jwt.sign({ admin: true }, JWT_SECRET, { expiresIn: "2h" });
  res.cookie(ADMIN_SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.COOKIE_INSECURE !== "1",
    path: "/api/admin",
    maxAge: ADMIN_SESSION_MAX_AGE_S * 1000,
  });
  return token;
}

export function clearAdminSession(res: Response): void {
  res.clearCookie(ADMIN_SESSION_COOKIE, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.COOKIE_INSECURE !== "1",
    path: "/api/admin",
  });
}

/**
 * TOTP pruefen (RFC 6238, SHA-1, 6 Stellen, +/-1 Zeitfenster).
 * ADMIN_TOTP_SECRET als Base32; nicht gesetzt heisst keine Zwei-Faktor-Pflicht.
 */
export function verifyTotp(secretBase32: string, code: string): boolean {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  let bits = "";
  for (const zeichen of secretBase32.replace(/=+$/, "").replace(/\s+/g, "")) {
    const wert = alphabet.indexOf(zeichen.toUpperCase());
    if (wert < 0) return false;
    bits += wert.toString(2).padStart(5, "0");
  }
  const schluessel = Buffer.from((bits.match(/.{8}/g) ?? []).map((b) => parseInt(b, 2)));
  if (schluessel.length === 0) return false;
  const gegenwart = Math.floor(Date.now() / 1000 / 30);
  for (const delta of [-1, 0, 1]) {
    const zaehler = Buffer.alloc(8);
    zaehler.writeBigUInt64BE(BigInt(gegenwart + delta));
    const mac = createHmac("sha1", schluessel).update(zaehler).digest();
    const stelle = mac[mac.length - 1] & 0x0f;
    const zahl =
      ((mac[stelle] & 0x7f) << 24) | (mac[stelle + 1] << 16) | (mac[stelle + 2] << 8) | mac[stelle + 3];
    if (String(zahl % 1000000).padStart(6, "0") === code) return true;
  }
  return false;
}

export function requireAdmin(req: Request, res: Response, next: NextFunction): void {
  // Cookie-Sitzung (2 Stunden) zuerst; Basic bleibt als Rueckfallebene (Skripte, Migration).
  const cookieToken = parseCookies(req.headers.cookie)[ADMIN_SESSION_COOKIE];
  if (cookieToken) {
    try {
      const payload = jwt.verify(cookieToken, JWT_SECRET) as { admin?: boolean };
      if (payload?.admin === true) {
        if (
          req.method !== "GET" &&
          req.method !== "HEAD" &&
          req.method !== "OPTIONS" &&
          !originMatchesHost(req)
        ) {
          res.status(403).json({ error: "cross-origin-request" });
          return;
        }
        next();
        return;
      }
    } catch {
      /* ungueltige Sitzung: Basic-Pfad */
    }
  }
  const auth = req.headers.authorization;
  if (!auth?.startsWith("Basic ")) { res.status(401).json({ error: "Unauthorized" }); return; }
  const [user, ...rest] = Buffer.from(auth.slice(6), "base64").toString().split(":");
  if (user === ADMIN_USER && rest.join(":") === ADMIN_PASS) { next(); return; }
  res.status(401).json({ error: "Invalid credentials" });
}

export type AdminMigrationJobLog = {
  ts: string;
  userId: number;
  status: "started" | "skipped" | "success" | "failed";
  message: string;
};

export type AdminMigrationJob = {
  jobId: string;
  startedAt: string;
  finishedAt: string | null;
  status: "running" | "completed" | "failed";
  totalUsers: number;
  processedUsers: number;
  logs: AdminMigrationJobLog[];
  result: BatchMigrationResult | null;
  force: boolean;
};

export function createAdminMigrationJob(force: boolean): AdminMigrationJob {
  return {
    jobId: `mig-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
    startedAt: new Date().toISOString(),
    finishedAt: null,
    status: "running",
    totalUsers: 0,
    processedUsers: 0,
    logs: [],
    result: null,
    force,
  };
}

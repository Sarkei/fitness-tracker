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
  clearSessionCookie,
  issueSessionCookie,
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
 * Routen-Modul routesAuth: aus server.ts extrahiert (Phase 0). Ordnung der Registrierung bleibt in startServer erhalten.
 * Route-Gardist prueft diese Routen mit.
 */
/**
 * Zeile fuer den DSGVO-Export redigieren: Passwort-Hash nie ausgeben,
 * verschluesselte Drittzugangsdaten (Garmin) aus profile_extras entfernen.
 */
function redigiereZeile(tab: string, zeile: Record<string, unknown>): Record<string, unknown> {
  const kopie: Record<string, unknown> = { ...zeile };
  delete kopie.password_hash;
  if (tab === "users" && kopie.profile_extras && typeof kopie.profile_extras === "object") {
    const extras = kopie.profile_extras as Record<string, unknown>;
    const bereinigt: Record<string, unknown> = {};
    for (const [schluessel, wert] of Object.entries(extras)) {
      if (!/cred|pass|token|secret/i.test(schluessel)) bereinigt[schluessel] = wert;
    }
    kopie.profile_extras = bereinigt;
  }
  return kopie;
}

export function registerAuthRoutes(app: Express): void {
  const rateBuckets = new Map<string, { count: number; resetAt: number }>();

  function rateLimit(options: { windowMs: number; limit: number; byBody?: boolean }) {
    return (req: Request, res: Response, next: NextFunction): void => {
      const now = Date.now();
      const email = options.byBody ? String((req.body as { email?: unknown })?.email ?? "").toLowerCase() : "";
      const key = `${req.path}|${req.ip ?? "?"}|${email}`;
      const bucket = rateBuckets.get(key);
      if (!bucket || bucket.resetAt <= now) {
        if (rateBuckets.size > 5000) {
          for (const [k, v] of rateBuckets) if (v.resetAt <= now) rateBuckets.delete(k);
        }
        rateBuckets.set(key, { count: 1, resetAt: now + options.windowMs });
        next();
        return;
      }
      bucket.count += 1;
      if (bucket.count > options.limit) {
        const retryAfter = Math.ceil((bucket.resetAt - now) / 1000);
        res.setHeader("Retry-After", String(retryAfter));
        res.status(429).json({
          error: "Zu viele Versuche. Bitte später erneut versuchen.",
          retryAfterSeconds: retryAfter,
        });
        return;
      }
      next();
    };
  }

  const loginLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 8, byBody: true });
  const registerLimiter = rateLimit({ windowMs: 60 * 60 * 1000, limit: 5 });
  const forgotLimiter = rateLimit({ windowMs: 60 * 60 * 1000, limit: 3, byBody: true });
  const resetLimiter = rateLimit({ windowMs: 60 * 60 * 1000, limit: 10 });
  const demoLimiter = rateLimit({ windowMs: 60 * 60 * 1000, limit: 10 });
  const exportLimiter = rateLimit({ windowMs: 60 * 60 * 1000, limit: 5 });

  app.post("/api/auth/register", registerLimiter, async (req, res) => {
    try {
      const { name, firstName, lastName, email, password, age, gender, themePreference, healthDataConsent } = req.body as {
        name?: string;
        firstName?: string;
        lastName?: string;
        email: string;
        password: string;
        age?: number;
        gender?: string;
        themePreference?: string;
        healthDataConsent?: boolean;
      };
      const themePref =
        themePreference === "light" || themePreference === "dark" ? themePreference : "light";
      const first = String(firstName ?? "").trim();
      const last = String(lastName ?? "").trim();
      const displayName = (name?.trim() || `${first} ${last}`.trim()).trim();
      if (!displayName || displayName.length < 3 || !email || !password) {
        res.status(400).json({ error: "All fields required" });
        return;
      }
      if (firstName != null && first.length < 2) {
        res.status(400).json({ error: "Invalid first name" });
        return;
      }
      if (lastName != null && last.length < 2) {
        res.status(400).json({ error: "Invalid last name" });
        return;
      }
      const regFirst = first || splitNameParts(displayName).firstName;
      const regLast = last || splitNameParts(displayName).lastName;

      // DSGVO Art. 9: Gesundheitsdaten nur mit ausdruecklicher Einwilligung.
      if (healthDataConsent !== true) {
        res.status(400).json({ error: "consent-required" });
        return;
      }
      const existing = await pool.query("SELECT id FROM users WHERE email=$1", [email]);
      if (existing.rows.length) { res.status(409).json({ error: "auth/email-already-in-use" }); return; }

      const hash = await bcrypt.hash(password, 12);
      const result = await pool.query(
        `INSERT INTO users (name, email, password_hash, display_name, first_name, last_name, theme_preference)
         VALUES ($1,$2,$3,$1,$4,$5,$6) RETURNING *`,
        [displayName, email, hash, regFirst, regLast, themePref]
      );
      const user = result.rows[0];

      // DSGVO: Zeitpunkt und Version der Einwilligung protokollieren.
      const basisExtras =
        typeof user.profile_extras === "string"
          ? JSON.parse(user.profile_extras || "{}")
          : user.profile_extras ?? {};
      await pool.query("UPDATE users SET profile_extras=$2 WHERE id=$1", [
        user.id,
        JSON.stringify({ ...basisExtras, dsHealthConsentAt: new Date().toISOString(), dsHealthConsentVersion: 1 }),
      ]);

      // Store age + gender in measurements if provided at registration
      if (age || gender) {
        const initialMeasurements = { age: age || null, gender: gender || null };
        await pool.query(
          "UPDATE users SET measurements=$2, updated_at=NOW() WHERE id=$1",
          [user.id, JSON.stringify(initialMeasurements)]
        );
        user.measurements = initialMeasurements;
      }

      issueSessionCookie(res, user.id);
      res.json({ profile: mapUser(user) });
    } catch (err) {
      console.error("register error:", err);
      res.status(500).json({ error: "Registration failed" });
    }
  });

  app.post("/api/auth/forgot-password", forgotLimiter, async (req, res) => {
    try {
      const { email } = req.body as { email?: string };
      const normalized = String(email ?? "").trim().toLowerCase();
      if (!normalized) {
        res.status(400).json({ error: "email-required" });
        return;
      }
      const result = await pool.query("SELECT id FROM users WHERE email=$1 AND is_active=true", [normalized]);
      let devResetUrl: string | undefined;
      if (result.rows.length) {
        const userId = result.rows[0].id as number;
        const token = randomBytes(32).toString("hex");
        const tokenHash = createHash("sha256").update(token).digest("hex");
        await pool.query(
          `INSERT INTO password_reset_tokens (user_id, token_hash, expires_at) VALUES ($1,$2,NOW() + INTERVAL '1 hour')`,
          [userId, tokenHash],
        );
        /*
         * Basis-URL für den Reset-Link.
         *
         * `process.env.APP_PUBLIC_URL` kommt aus der docker-compose.yaml und
         * zeigt auf die interne NAS-Adresse (http://192.168.178.23:22222) — der
         * Link wäre damit nur im Heimnetz erreichbar. Die .env-Datei enthält die
         * öffentliche Domain, wird aber beim Start nicht angewandt, weil sie nur
         * leere Variablen füllt.
         *
         * Deshalb: Datei gewinnt, Prozess-Umgebung ist Rückfall.
         */
        const ausDatei = (() => {
          try {
            const p = String(process.env.ENV_FILE_PATH ?? "/app/.env");
            const txt = readFileSync(p, "utf8");
            for (const zeile of txt.split("\n")) {
              const m = zeile.match(/^APP_PUBLIC_URL\s*=\s*(.+)$/);
              if (m) return m[1].trim().replace(/^["']|["']$/g, "");
            }
          } catch {
            /* Datei fehlt oder nicht lesbar — dann gilt die Umgebung. */
          }
          return "";
        })();
        const base = String(ausDatei || process.env.APP_PUBLIC_URL || "").replace(/\/$/, "");
        if (base) {
          const resetUrl = `${base}/reset-password?token=${token}`;
          const emailed = await sendPasswordResetEmail(normalized, resetUrl);
          if (!emailed && process.env.ALLOW_DEV_RESET_LINK === "1") {
            devResetUrl = resetUrl;
          }
        }
      }
      res.json({ ok: true, ...(devResetUrl ? { devResetUrl } : {}) });
    } catch (err) {
      console.error("forgot-password error:", err);
      res.json({ ok: true });
    }
  });

  app.post("/api/auth/reset-password", resetLimiter, async (req, res) => {
    try {
      const { token, password } = req.body as { token?: string; password?: string };
      if (!token || typeof password !== "string" || password.length < 8) {
        res.status(400).json({ error: "password-too-weak" });
        return;
      }
      const tokenHash = createHash("sha256").update(token).digest("hex");
      const row = await pool.query(
        `SELECT user_id FROM password_reset_tokens
         WHERE token_hash=$1 AND used_at IS NULL AND expires_at > NOW()
         ORDER BY created_at DESC LIMIT 1`,
        [tokenHash],
      );
      if (!row.rows.length) {
        res.status(400).json({ error: "invalid-or-expired-token" });
        return;
      }
      const userId = row.rows[0].user_id as number;
      const hash = await bcrypt.hash(password, 12);
      await pool.query("UPDATE users SET password_hash=$2, updated_at=NOW() WHERE id=$1", [userId, hash]);
      await pool.query(
        "UPDATE password_reset_tokens SET used_at=NOW() WHERE token_hash=$1 AND used_at IS NULL",
        [tokenHash],
      );
      res.json({ ok: true });
    } catch (err) {
      console.error("reset-password error:", err);
      res.status(500).json({ error: "reset-failed" });
    }
  });

  app.post("/api/auth/change-password", requireAuth, async (req: AuthRequest, res) => {
    try {
      const { currentPassword, newPassword } = req.body as {
        currentPassword?: string;
        newPassword?: string;
      };
      if (!currentPassword || typeof newPassword !== "string" || newPassword.length < 8) {
        res.status(400).json({ error: "password-too-weak" });
        return;
      }
      const result = await pool.query("SELECT password_hash FROM users WHERE id=$1", [req.userId]);
      if (!result.rows.length) {
        res.status(404).json({ error: "not-found" });
        return;
      }
      const ph = result.rows[0].password_hash;
      if (!ph) {
        res.status(400).json({ error: "oauth-account-no-password" });
        return;
      }
      const valid = await bcrypt.compare(currentPassword, ph);
      if (!valid) {
        res.status(401).json({ error: "password-wrong" });
        return;
      }
      const hash = await bcrypt.hash(newPassword, 12);
      await pool.query("UPDATE users SET password_hash=$2, updated_at=NOW() WHERE id=$1", [req.userId, hash]);
      res.json({ ok: true });
    } catch (err) {
      console.error("change-password error:", err);
      res.status(500).json({ error: "change-failed" });
    }
  });

  app.post("/api/auth/login", loginLimiter, async (req, res) => {
    try {
      const { email, password } = req.body as { email: string; password: string };
      const result = await pool.query("SELECT * FROM users WHERE email=$1 AND is_active=true", [email]);
      if (!result.rows.length) { res.status(401).json({ error: "Invalid credentials" }); return; }
      const user = result.rows[0];
      if (!user.password_hash) { res.status(401).json({ error: "Use Google sign-in" }); return; }
      const valid = await bcrypt.compare(password, user.password_hash);
      if (!valid) { res.status(401).json({ error: "Invalid credentials" }); return; }
      issueSessionCookie(res, user.id);
      res.json({ profile: mapUser(user) });
    } catch (err) {
      console.error("login error:", err);
      res.status(500).json({ error: "Login failed" });
    }
  });

  /** Demo-Zugang für die Portfolio-Vorschau: nur über demo-*-Domains oder DEMO_LOGIN=1. */
  app.post("/api/auth/demo", demoLimiter, async (req, res) => {
    try {
      const host = String(req.headers.host ?? "").toLowerCase();
      if (!host.startsWith("demo-") && !host.startsWith("demo.") && process.env.DEMO_LOGIN !== "1") {
        res.status(404).json({ error: "Demo ist nicht verfügbar" });
        return;
      }
      const result = await pool.query(
        "SELECT * FROM users WHERE lower(email)='demo@example.com' AND is_active=true LIMIT 1"
      );
      if (!result.rows.length) { res.status(404).json({ error: "Demo ist nicht eingerichtet" }); return; }
      const user = result.rows[0];
      issueSessionCookie(res, user.id);
      res.json({ profile: mapUser(user) });
    } catch (err) {
      console.error("demo login error:", err);
      res.status(500).json({ error: "Demo konnte nicht geladen werden" });
    }
  });

  /** Registrierung abbrechen: nur solange Onboarding nicht abgeschlossen (kein Passwort nötig). */
  app.post("/api/auth/cancel-registration", requireAuth, async (req: AuthRequest, res) => {
    try {
      const row = await pool.query("SELECT onboarded FROM users WHERE id=$1", [req.userId]);
      if (!row.rows.length) {
        res.status(404).json({ error: "not-found" });
        return;
      }
      if (row.rows[0].onboarded === true) {
        res.status(403).json({ error: "onboarding-already-complete" });
        return;
      }
      await pool.query("DELETE FROM users WHERE id=$1", [req.userId]);
      clearSessionCookie(res);
      res.json({ ok: true });
    } catch (err) {
      console.error("cancel-registration:", err);
      res.status(500).json({ error: "cancel-failed" });
    }
  });

  app.post("/api/auth/delete-account", requireAuth, async (req: AuthRequest, res) => {
    try {
      const { password } = req.body as { password?: string };
      if (!password || typeof password !== "string") {
        res.status(400).json({ error: "password-required" });
        return;
      }
      const result = await pool.query("SELECT password_hash FROM users WHERE id=$1", [req.userId]);
      if (!result.rows.length) {
        res.status(404).json({ error: "not-found" });
        return;
      }
      const ph = result.rows[0].password_hash;
      if (!ph) {
        res.status(400).json({ error: "oauth-account-no-password" });
        return;
      }
      const valid = await bcrypt.compare(password, ph);
      if (!valid) {
        res.status(401).json({ error: "invalid-password" });
        return;
      }
      await pool.query("DELETE FROM users WHERE id=$1", [req.userId]);
      clearSessionCookie(res);
      res.json({ ok: true });
    } catch (err) {
      console.error("delete-account:", err);
      res.status(500).json({ error: "delete-failed" });
    }
  });

  /** Migration: altes Bearer-Token aus localStorage gegen httpOnly-Cookie tauschen. */
  app.post("/api/auth/swap", requireAuth, async (req: AuthRequest, res) => {
    try {
      if (!req.userId) {
        res.status(401).json({ error: "unauthorized" });
        return;
      }
      issueSessionCookie(res, req.userId);
      res.json({ ok: true });
    } catch (err) {
      console.error("swap error:", err);
      res.status(500).json({ error: "swap-failed" });
    }
  });

  /**
   * Vollstaendiger Datenexport (Art. 20 DSGVO): alle Tabellen mit user_id-Spalte,
   * automatisch ermittelt, damit der Export mit dem Schema mitwaechst.
   * Passwort-Hashes und verschluesselte Drittzugangsdaten werden redigiert.
   */
  app.get("/api/auth/export", exportLimiter, requireAuth, asyncRoute(async (req: AuthRequest, res) => {
    try {
      if (!req.userId) {
        res.status(401).json({ error: "unauthorized" });
        return;
      }
      const tabellen = await pool.query(
        "SELECT table_name FROM information_schema.columns WHERE table_schema='public' AND column_name='user_id' AND table_name <> 'password_reset_tokens' ORDER BY table_name"
      );
      const daten: Record<string, unknown[]> = {};
      for (const zeile of tabellen.rows) {
        const tab = String(zeile.table_name);
        if (!/^[a-z0-9_]+$/.test(tab)) continue;
        const ergebnis = await pool.query("SELECT * FROM " + tab + " WHERE user_id=$1", [req.userId]);
        if (ergebnis.rows.length > 0) {
          daten[tab] = ergebnis.rows.map((r: Record<string, unknown>) => redigiereZeile(tab, r));
        }
      }
      res.setHeader("Content-Disposition", 'attachment; filename="vrtx-datenexport.json"');
      res.json({
        exportiertAm: new Date().toISOString(),
        app: "VRTX Fitness-Tracker",
        version: 1,
        hinweis: "Vollstaendiger Datenexport gemaess Art. 20 DSGVO. Passwort-Hashes und verschluesselte Garmin-Zugangsdaten sind aus Sicherheitsgruenden nicht enthalten.",
        daten,
      });
    } catch (err) {
      console.error("export error:", err);
      res.status(500).json({ error: "export-failed" });
    }
  }));

  /** Abmelden: ein httpOnly-Cookie kann der Client nicht selbst loeschen. */
  app.post("/api/auth/logout", asyncRoute(async (req, res) => {
    clearSessionCookie(res);
    res.json({ ok: true });
  }));

}

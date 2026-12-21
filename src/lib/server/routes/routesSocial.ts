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
 * Routen-Modul routesSocial: aus server.ts extrahiert (Phase 0). Ordnung der Registrierung bleibt in startServer erhalten.
 * Route-Gardist prueft diese Routen mit.
 */
export function registerSocialRoutes(app: Express): void {
  app.get("/api/profile", requireAuth, asyncRoute(async (req: AuthRequest, res) => {
    const result = await pool.query("SELECT * FROM users WHERE id=$1", [req.userId]);
    if (!result.rows.length) { res.status(404).json({ error: "Not found" }); return; }
    res.json(mapUser(result.rows[0]));
  }));

  app.patch("/api/profile", requireAuth, asyncRoute(async (req: AuthRequest, res) => {
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const extrasKeys = [
        "freeWorkoutSchedule",
        "manualPlanWeekOverrides",
        "dailyWaterLog",
        "checkIns",
        "favoriteMealTemplateIds",
        "bodyMeasurements",
        "dailyActivityLog",
        "navigationFocus",
        "uiLocale",
        "exerciseRestSeconds",
        "dashboardLayout",
        "dataMigrationVersion",
        "migrationRequired",
      ] as const;
      const pePatch: Record<string, unknown> = {};
      for (const k of extrasKeys) {
        if (k in req.body) pePatch[k] = (req.body as any)[k];
      }
      if (Object.keys(pePatch).length > 0 || "themePreference" in req.body) {
        const cur = await client.query("SELECT profile_extras FROM users WHERE id=$1", [req.userId]);
        const prev =
          typeof cur.rows[0]?.profile_extras === "string"
            ? JSON.parse(cur.rows[0].profile_extras || "{}")
            : cur.rows[0]?.profile_extras || {};
        const merged = { ...prev, ...pePatch } as Record<string, unknown>;
        delete merged.themeVariant;
        await client.query("UPDATE users SET profile_extras=$2::jsonb,updated_at=NOW() WHERE id=$1", [
          req.userId,
          JSON.stringify(merged),
        ]);
      }

      /*
       * `goals` wird ZUSAMMENGEFÜHRT, nicht ersetzt.
       *
       * Vorfall: Ein Klick auf den Fasten-Umschalter schickte ein `goals`-Objekt,
       * in dem nur `fasting` stand (das Client-Profil war gerade nicht geladen).
       * Der Server schrieb es als Ganzes — damit waren Kalorienziel, Makros und
       * `fastingSince` weg und der Fastenplan leer.
       *
       * Bei einem Objekt mergen wir jetzt auf oberster Ebene: Was der Client
       * mitschickt, gewinnt; fehlende Schlüssel bleiben erhalten. Ein bewusstes
       * Entfernen einzelner Felder geht weiterhin, indem `null` gesendet wird.
       */
      if (req.body && typeof (req.body as { goals?: unknown }).goals === "object" && (req.body as { goals?: unknown }).goals !== null) {
        const vorhanden = await client.query("SELECT goals FROM users WHERE id=$1", [req.userId]);
        const altGoals = (vorhanden.rows[0]?.goals ?? {}) as Record<string, unknown>;
        const neuGoals = (req.body as { goals: Record<string, unknown> }).goals;
        const gemischt: Record<string, unknown> = { ...altGoals };
        for (const [k, v] of Object.entries(neuGoals)) {
          if (v === null) delete gemischt[k];
          else gemischt[k] = v;
        }
        (req.body as { goals: Record<string, unknown> }).goals = gemischt;
      }

      const allowed: Record<string, string> = {
        displayName: "display_name", photoURL: "photo_url", bio: "bio",
        onboarded: "onboarded", themePreference: "theme_preference",
        goals: "goals", measurements: "measurements", workoutPlan: "workout_plan",
        coachPreferences: "coach_preferences", weightHistory: "weight_history",
        coachingActive: "coaching_active",
      };
      const sets: string[] = [];
      const vals: unknown[] = [req.userId];
      for (const [key, col] of Object.entries(allowed)) {
        if (key in req.body) {
          const v = (req.body as any)[key];
          vals.push(typeof v === "object" && v !== null ? JSON.stringify(v) : v);
          sets.push(`${col}=$${vals.length}`);
        }
      }
      if (sets.length) {
        await client.query(`UPDATE users SET ${sets.join(",")},updated_at=NOW() WHERE id=$1`, vals);
      }

      const body = req.body as Record<string, unknown>;
      if ("firstName" in body || "lastName" in body) {
        const cur = await client.query("SELECT first_name, last_name, display_name, name FROM users WHERE id=$1", [
          req.userId,
        ]);
        const row = cur.rows[0] ?? {};
        const resolved = resolveUserNameFields(row);
        const nextFirst = "firstName" in body ? String(body.firstName ?? "").trim() : resolved.firstName;
        const nextLast = "lastName" in body ? String(body.lastName ?? "").trim() : resolved.lastName;
        if (!validateNameParts(nextFirst, nextLast)) {
          await client.query("ROLLBACK");
          res.status(400).json({ error: "Invalid name" });
          return;
        }
        const displayName = buildDisplayName(nextFirst, nextLast);
        await client.query(
          `UPDATE users SET first_name=$2, last_name=$3, name=$4, display_name=$4, updated_at=NOW() WHERE id=$1`,
          [req.userId, nextFirst, nextLast, displayName],
        );
      } else if ("displayName" in body) {
        const displayName = String(body.displayName ?? "").trim();
        if (displayName.length < 3) {
          await client.query("ROLLBACK");
          res.status(400).json({ error: "Invalid name" });
          return;
        }
        const { firstName, lastName } = splitNameParts(displayName);
        await client.query(
          `UPDATE users SET first_name=$2, last_name=$3, name=$4, display_name=$4, updated_at=NOW() WHERE id=$1`,
          [req.userId, firstName, lastName, displayName],
        );
      }

      await client.query("COMMIT");
      const result = await pool.query("SELECT * FROM users WHERE id=$1", [req.userId]);
      res.json(mapUser(result.rows[0]));
    } catch (err: unknown) {
      try {
        await client.query("ROLLBACK");
      } catch {
        /* ignore */
      }
      res.status(500).json({ error: err instanceof Error ? err.message : "profile-update-failed" });
    } finally {
      client.release();
    }
  }));

  // ── User lookup (for social) ───────────────────────────────────────────────
  app.get("/api/users/:id", requireAuth, asyncRoute(async (req, res) => {
    const result = await pool.query(
      "SELECT id, display_name, name, photo_url FROM users WHERE id=$1",
      [req.params.id]
    );
    if (!result.rows.length) { res.status(404).json({ error: "Not found" }); return; }
    const u = result.rows[0];
    res.json({ uid: u.id.toString(), displayName: u.display_name || u.name, photoURL: u.photo_url || "" });
  }));

  app.get("/api/users/:id/social", requireAuth, asyncRoute(async (req: AuthRequest, res) => {
    const uid = parseInt(req.params.id, 10);
    if (Number.isNaN(uid)) { res.status(400).json({ error: "invalid id" }); return; }
    const [followers, following, rel] = await Promise.all([
      pool.query(`SELECT COUNT(*)::int AS c FROM user_follows WHERE following_id=$1`, [uid]),
      pool.query(`SELECT COUNT(*)::int AS c FROM user_follows WHERE follower_id=$1`, [uid]),
      pool.query(`SELECT 1 FROM user_follows WHERE follower_id=$1 AND following_id=$2`, [req.userId, uid]),
    ]);
    res.json({
      followers: followers.rows[0]?.c ?? 0,
      following: following.rows[0]?.c ?? 0,
      youFollow: rel.rows.length > 0,
    });
  }));

  app.post("/api/users/:id/follow", requireAuth, asyncRoute(async (req: AuthRequest, res) => {
    const target = parseInt(req.params.id, 10);
    if (Number.isNaN(target) || target === req.userId) { res.status(400).json({ error: "invalid" }); return; }
    await pool.query(
      `INSERT INTO user_follows (follower_id, following_id) VALUES ($1,$2) ON CONFLICT DO NOTHING`,
      [req.userId, target]
    );
    res.json({ ok: true });
  }));

  app.delete("/api/users/:id/follow", requireAuth, asyncRoute(async (req: AuthRequest, res) => {
    const target = parseInt(req.params.id, 10);
    await pool.query(`DELETE FROM user_follows WHERE follower_id=$1 AND following_id=$2`, [req.userId, target]);
    res.json({ ok: true });
  }));

  app.post("/api/users/:id/block", requireAuth, asyncRoute(async (req: AuthRequest, res) => {
    const target = parseInt(req.params.id, 10);
    if (Number.isNaN(target) || target === req.userId) {
      res.status(400).json({ error: "invalid" });
      return;
    }
    await pool.query(
      `INSERT INTO user_blocks (blocker_id, blocked_id) VALUES ($1,$2) ON CONFLICT DO NOTHING`,
      [req.userId, target],
    );
    await pool.query(`DELETE FROM user_follows WHERE follower_id=$1 AND following_id=$2`, [req.userId, target]);
    await pool.query(`DELETE FROM user_follows WHERE follower_id=$1 AND following_id=$2`, [target, req.userId]);
    res.json({ ok: true });
  }));

  app.delete("/api/users/:id/block", requireAuth, asyncRoute(async (req: AuthRequest, res) => {
    const target = parseInt(req.params.id, 10);
    await pool.query(`DELETE FROM user_blocks WHERE blocker_id=$1 AND blocked_id=$2`, [req.userId, target]);
    res.json({ ok: true });
  }));

  app.get("/api/users/:id/block", requireAuth, asyncRoute(async (req: AuthRequest, res) => {
    const target = parseInt(req.params.id, 10);
    const row = await pool.query(
      `SELECT 1 FROM user_blocks WHERE blocker_id=$1 AND blocked_id=$2`,
      [req.userId, target],
    );
    res.json({ youBlocked: row.rows.length > 0 });
  }));

  app.get("/api/users/:id/posts", requireAuth, asyncRoute(async (req, res) => {
    const uid = parseInt(req.params.id, 10);
    const result = await pool.query(
      `SELECT p.*, u.display_name AS user_name, u.name AS user_name_fallback, u.photo_url AS user_photo
       FROM posts p JOIN users u ON u.id=p.user_id
       WHERE p.user_id=$1 ORDER BY p.created_at DESC LIMIT 80`,
      [uid]
    );
    res.json(result.rows.map((r) => ({ ...mapPost(r), userName: r.user_name || r.user_name_fallback || "" })));
  }));

  app.get("/api/posts/liked", requireAuth, asyncRoute(async (req: AuthRequest, res) => {
    const result = await pool.query(
      `SELECT p.*, u.display_name AS user_name, u.name AS user_name_fallback, u.photo_url AS user_photo
       FROM posts p JOIN users u ON u.id=p.user_id
       WHERE $1 = ANY(p.likes) ORDER BY p.created_at DESC LIMIT 80`,
      [req.userId]
    );
    res.json(result.rows.map((r) => ({ ...mapPost(r), userName: r.user_name || r.user_name_fallback || "" })));
  }));

  app.get("/api/messages/inbox", requireAuth, asyncRoute(async (req: AuthRequest, res) => {
    const result = await pool.query(
      `WITH partners AS (
         SELECT DISTINCT CASE WHEN sender_id=$1 THEN recipient_id ELSE sender_id END AS oid
         FROM direct_messages WHERE sender_id=$1 OR recipient_id=$1
       )
       SELECT u.id, u.display_name, u.name, u.photo_url,
         (SELECT body FROM direct_messages
          WHERE (sender_id=$1 AND recipient_id=u.id) OR (sender_id=u.id AND recipient_id=$1)
          ORDER BY created_at DESC LIMIT 1) AS last_body,
         (SELECT created_at FROM direct_messages
          WHERE (sender_id=$1 AND recipient_id=u.id) OR (sender_id=u.id AND recipient_id=$1)
          ORDER BY created_at DESC LIMIT 1) AS last_at
       FROM partners p JOIN users u ON u.id=p.oid
       ORDER BY last_at DESC NULLS LAST`,
      [req.userId]
    );
    res.json(
      result.rows.map((r) => ({
        userId: r.id.toString(),
        displayName: r.display_name || r.name || "",
        photoURL: r.photo_url || "",
        lastMessage: r.last_body || "",
        lastAt: r.last_at,
      }))
    );
  }));

  app.get("/api/messages/thread/:userId", requireAuth, asyncRoute(async (req: AuthRequest, res) => {
    const other = parseInt(req.params.userId, 10);
    const result = await pool.query(
      `SELECT id, sender_id, recipient_id, body, created_at FROM direct_messages
       WHERE (sender_id=$1 AND recipient_id=$2) OR (sender_id=$2 AND recipient_id=$1)
       ORDER BY created_at ASC LIMIT 300`,
      [req.userId, other]
    );
    res.json(
      result.rows.map((r) => ({
        id: r.id,
        senderId: r.sender_id.toString(),
        recipientId: r.recipient_id.toString(),
        body: r.body,
        createdAt: r.created_at,
      }))
    );
  }));

  app.post("/api/messages", requireAuth, asyncRoute(async (req: AuthRequest, res) => {
    const { recipientId, body } = req.body as { recipientId?: string; body?: string };
    const rid = parseInt(String(recipientId || ""), 10);
    const text = (body || "").trim().slice(0, 4000);
    if (!text || Number.isNaN(rid) || rid === req.userId) {
      res.status(400).json({ error: "invalid" });
      return;
    }
    const ins = await pool.query(
      `INSERT INTO direct_messages (sender_id, recipient_id, body) VALUES ($1,$2,$3) RETURNING id, created_at`,
      [req.userId, rid, text]
    );
    res.json({ id: ins.rows[0].id, createdAt: ins.rows[0].created_at });
  }));

  // ── Workouts ──────────────────────────────────────────────────────────────
}

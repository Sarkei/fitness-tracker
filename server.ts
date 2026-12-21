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
import { migriereFeldStand } from "./src/lib/server/serverGarmin";
import { registerGarminRoutes } from "./src/lib/server/routes/routesGarmin";
import { registerIntegrationsRoutes } from "./src/lib/server/routes/routesIntegrations";
import { starteHintergrundZeitplan } from "./src/lib/server/serverTimers";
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
  // Hinter Cloudflare/Nginx: req.ip auf die echte Client-IP legen (Rate-Limiter zaehlen sonst alle Nutzer zusammen).
  app.set("trust proxy", 1);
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



  /*
   * Manuelle Trainings und Wochenplan.
   *
   * Ein `training` ist eine Vorlage (Gym, Laufen, EMOM, HIIT …). `trainings_plan`
   * ordnet Vorlagen Datumsangaben zu — dasselbe Workout an mehreren Tagen, mehrere
   * Workouts an einem Tag. Drag & Drop im Frontend ruft PUT /api/trainings/plan.
   */

  registerTrainingsRoutes(app);
  registerGarminRoutes(app);
  registerIntegrationsRoutes(app);
  starteHintergrundZeitplan();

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




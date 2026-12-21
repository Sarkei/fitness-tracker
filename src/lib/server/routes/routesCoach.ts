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
 * Routen-Modul routesCoach: aus server.ts extrahiert (Phase 0). Registrierungsreihenfolge bleibt in startServer erhalten.
 */
export function registerCoachRoutes(app: Express): void {
  function callCoachAi(
    messages: Array<{ role: string; content: string }>,
    area: "coach_workout" | "coach_nutrition",
  ): Promise<string> {
    return completeCoachJson(messages, area);
  }

  function callCoachAiForPlan(
    plan: { type?: string },
    messages: Array<{ role: string; content: string }>,
  ): Promise<string> {
    return callCoachAi(messages, coachAreaForPlanType(plan.type));
  }

  function coachPayloadHash(obj: unknown): string | null {
    try {
      return createHash("sha256").update(JSON.stringify(obj ?? null)).digest("hex").slice(0, 32);
    } catch {
      return null;
    }
  }

  /** Stellt sicher, dass Cardio/Interval-Sessions nie mit leerem Hauptteil ausgeliefert werden. */
  function normalizeCoachWorkoutDay(d: any): any {
    if (!d || typeof d !== "object") return d;
    if (d.isRest) return d;
    const sessionType = String(d.sessionType || "");
    const title = String(d.title || "");
    const lower = `${sessionType} ${title}`.toLowerCase();
    const noLift = !Array.isArray(d.exercises) || d.exercises.length === 0;
    const looksCardio =
      /cardio|interval|\brun\b|\bride\b|bike|swim|row|aerobic|tempo|endurance|jog|\b5k\b|\b10k\b|track|hiit|time trial|lauf/.test(lower) ||
      (noLift && /assessment|trial|evaluation/.test(lower));

    let cardio = d.cardio;
    if (looksCardio || (cardio && typeof cardio === "object")) {
      const base = cardio && typeof cardio === "object" ? { ...cardio } : {};
      if (!base.type || !String(base.type).trim()) {
        if (/swim/.test(lower)) base.type = "swim";
        else if (/bike|cycl|ride|erg/.test(lower)) base.type = "bike";
        else if (/row/.test(lower)) base.type = "row";
        else base.type = "run";
      }
      const hasGrid =
        !!(base.duration && String(base.duration).trim()) ||
        !!(base.distance && String(base.distance).trim()) ||
        !!(base.pace && String(base.pace).trim()) ||
        !!(base.zones && String(base.zones).trim());
      const detail = typeof base.details === "string" ? base.details.trim() : "";
      if (!hasGrid && !detail) {
        const fromDesc = String(d.description || "").trim();
        const fromNotes = String(d.notes || "").trim();
        const warmup = String(d.warmup || "").trim();
        const cooldown = String(d.cooldown || "").trim();
        let fallback = [fromDesc, fromNotes].filter(Boolean).join("\n\n").trim();
        if (!fallback && warmup && cooldown) {
          fallback =
            `Ausführung: Hauptteil gemäß Session-Titel und Wochenfokus — Warm-up und Cool-down sind unten bereits detailliert; der **Block zwischen Warm-up und Cool-down** muss mit konkreten Intervallen/Zeiten/(Zonen) beschrieben sein.\n\nSession: ${title || sessionType || "Cardio"}.`.trim();
        }
        if (fallback) base.details = fallback;
        else if (looksCardio) {
          base.details =
            `Hauptteil (Cardio/Intervals): Konkrete Arbeit zwischen Warm-up und Cool-down — z. B. Zeitfahren, Intervall-Stufen, Wiederholungen, Erholung, Ziel-Zonen/RPE. Titel: ${title || sessionType || "Cardio"}.`.trim();
        }
      }
      cardio = base;
    }
    return { ...d, cardio };
  }

  function normalizeCoachWorkoutEnvelope(parsed: any): any {
    if (!parsed || typeof parsed !== "object") return parsed;
    const inner = parsed.schedule;
    if (!Array.isArray(inner)) return { ...parsed, schedule: inner };
    return { ...parsed, schedule: inner.map(normalizeCoachWorkoutDay) };
  }

  const coachExerciseKeyCache = new Map<string, { key: string; name: string } | null>();
  const COACH_EXERCISE_NAME_ALIASES: Record<string, string[]> = {
    kniebeugen: ["back squat", "barbell squat", "squat"],
    kniebeuge: ["back squat", "barbell squat", "squat"],
    ausfallschritte: ["lunge", "walking lunge"],
    rudern: ["row", "seated row"],
    bankdrucken: ["bench press", "barbell bench press", "dumbbell bench press"],
    schulterdrucken: ["shoulder press", "overhead press"],
    kreuzheben: ["deadlift", "romanian deadlift"],
    klimmzuge: ["pull up", "chin up"],
    liegestutze: ["push up"],
  };

  function normalizeCoachExerciseSearchText(v: string): string {
    return String(v || "")
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/["'`]/g, "")
      .replace(/\([^)]*\)/g, " ")
      .replace(/[^a-z0-9\s-]/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  }

  function isCoachMainExercise(row: Record<string, unknown>): boolean {
    const setType = String(row.setType || "").toLowerCase();
    if (setType === "warmup" || setType === "cooldown") return false;
    const text = normalizeCoachExerciseSearchText(`${row.name || ""} ${row.notes || ""}`);
    return !/(warm ?up|aufwarm|cool ?down|abwarm|mobility|stretch|activation)/.test(text);
  }

  function coachExerciseSearchCandidates(name: string): string[] {
    const clean = normalizeCoachExerciseSearchText(name);
    if (!clean) return [];
    const out: string[] = [];
    out.push(clean);
    const noSuffix = clean
      .replace(/\b(mit|with)\b.*$/, "")
      .replace(/\b(barbell|dumbbell|kettlebell)\b/g, "")
      .replace(/\s+/g, " ")
      .trim();
    if (noSuffix && noSuffix !== clean) out.push(noSuffix);
    const alias = COACH_EXERCISE_NAME_ALIASES[noSuffix] || COACH_EXERCISE_NAME_ALIASES[clean];
    if (alias?.length) out.push(...alias);
    return [...new Set(out)].filter(Boolean);
  }

  async function resolveCoachExerciseKey(name: string): Promise<{ key: string; name: string } | null> {
    const base = normalizeCoachExerciseSearchText(name);
    if (!base) return null;
    if (coachExerciseKeyCache.has(base)) return coachExerciseKeyCache.get(base) || null;
    const candidates = coachExerciseSearchCandidates(name);
    for (const q of candidates) {
      const hits = await searchExerciseDbCatalog({ query: q, limit: 8 });
      if (!hits.length) continue;
      const best =
        hits.find((h) => normalizeCoachExerciseSearchText(h.name) === normalizeCoachExerciseSearchText(q)) ||
        hits.find((h) => normalizeCoachExerciseSearchText(h.name).includes(normalizeCoachExerciseSearchText(q))) ||
        hits[0];
      const resolved = best ? { key: best.key, name: best.name } : null;
      if (resolved) {
        coachExerciseKeyCache.set(base, resolved);
        return resolved;
      }
    }
    coachExerciseKeyCache.set(base, null);
    return null;
  }

  async function fallbackCoachMainExercise(
    day: Record<string, unknown>,
    row: Record<string, unknown>,
  ): Promise<{ key: string; name: string } | null> {
    const sessionType = normalizeCoachExerciseSearchText(String(day.sessionType || ""));
    const title = normalizeCoachExerciseSearchText(String(day.title || ""));
    const rowName = normalizeCoachExerciseSearchText(String(row.name || ""));
    const hints = `${sessionType} ${title} ${rowName}`.trim();
    const queries = /(cardio|interval|run|bike|row|endurance)/.test(hints)
      ? ["treadmill run", "stationary bike", "rowing machine"]
      : ["back squat", "bench press", "lat pulldown", "dumbbell row", "plank"];
    for (const q of queries) {
      const hits = await searchExerciseDbCatalog({ query: q, limit: 5 });
      if (!hits.length) continue;
      return { key: hits[0].key, name: hits[0].name };
    }
    return null;
  }

  function mergeCoachTextSection(base: unknown, details: string[]): string {
    const parts: string[] = [];
    const baseText = String(base || "").trim();
    if (baseText) parts.push(baseText);
    for (const d of details) {
      const t = String(d || "").trim();
      if (t) parts.push(t);
    }
    return parts.join("\n\n").trim();
  }

  async function ensureCoachMainExercisesUseExerciseDb(week: CoachWorkoutWeek): Promise<CoachWorkoutWeek> {
    const next: CoachWorkoutWeek = { ...week, schedule: [] as any };
    let resolvedCount = 0;
    let fallbackCount = 0;
    let removedWarmupCooldownRows = 0;
    for (const day of week.schedule || []) {
      if (!Array.isArray(day.exercises) || day.isRest) {
        (next.schedule as any).push({ ...(day as any) });
        continue;
      }
      const nextDay: any = { ...day };
      // Strukturierte Warmups/Cooldowns behalten (Prompt + resolveCoachPhaseExerciseRows).
      // Nur Übungen ohne Katalog-Key, die fälschlich in exercises[] landeten, als Text-Hinweis mergen.
      const warmupText: string[] = [];
      const cooldownText: string[] = [];
      const mainExercises: Record<string, unknown>[] = [];
      for (const rowAny of day.exercises as any[]) {
        const row = { ...(rowAny as Record<string, unknown>) };
        const key = typeof row.exerciseKey === "string" ? row.exerciseKey.trim() : "";
        if (!isCoachMainExercise(row)) {
          const setType = String(row.setType || "").toLowerCase();
          const line = `- ${String(row.name || "Drill")} ${String(row.notes || "").trim()}`.trim();
          if (setType === "cooldown" || /cool ?down|abwarm|stretch/.test(normalizeCoachExerciseSearchText(line))) {
            cooldownText.push(line);
          } else {
            warmupText.push(line);
          }
          removedWarmupCooldownRows += 1;
          continue;
        }
        if (!key) {
          const aiName = String(row.name || "");
          const resolved = await resolveCoachExerciseKey(aiName);
          if (resolved) {
            row.exerciseKey = resolved.key;
            row.name = pickCoachExerciseNameAfterResolve(aiName, resolved.name);
            resolvedCount += 1;
          } else {
            const fb = await fallbackCoachMainExercise(day as Record<string, unknown>, row);
            if (fb) {
              row.exerciseKey = fb.key;
              row.name = pickCoachExerciseNameAfterResolve(aiName, fb.name);
              fallbackCount += 1;
            }
          }
        }
        // Übung immer behalten. Ohne Katalog-Key bleibt sie als reine Namenszeile stehen:
        // fehlt der ExerciseDB-Zugang (oder ist der Name nicht im Katalog), darf das
        // nicht die ganze Einheit leeren — sonst bekommt der Nutzer einen Plan ohne Inhalt.
        mainExercises.push(row);
      }
      nextDay.exercises = mainExercises;

      // Bestehende warmupExercises/cooldownExercises behalten; optional Keys resolven
      if (Array.isArray(nextDay.warmupExercises) && nextDay.warmupExercises.length) {
        nextDay.warmupExercises = nextDay.warmupExercises.map((ex: Record<string, unknown>) => ({
          ...ex,
          setType: ex.setType || "warmup",
        }));
      } else if (warmupText.length) {
        nextDay.warmup = mergeCoachTextSection(
          nextDay.warmup,
          [
            "Coach Warm-up Hinweise:",
            ...warmupText,
            "Fokus: kontrolliertes Tempo, saubere Technik, Atmung ruhig halten.",
          ],
        );
      }
      if (Array.isArray(nextDay.cooldownExercises) && nextDay.cooldownExercises.length) {
        nextDay.cooldownExercises = nextDay.cooldownExercises.map((ex: Record<string, unknown>) => ({
          ...ex,
          setType: ex.setType || "normal",
        }));
      } else if (cooldownText.length) {
        nextDay.cooldown = mergeCoachTextSection(
          nextDay.cooldown,
          [
            "Coach Cool-down Hinweise:",
            ...cooldownText,
            "Fokus: Puls langsam senken, entspannt atmen, Bewegungen ohne Schmerz.",
          ],
        );
      }
      (next.schedule as any).push(nextDay);
    }
    if (resolvedCount > 0 || fallbackCount > 0 || removedWarmupCooldownRows > 0) {
      next.applied_constraints = [
        ...(Array.isArray(next.applied_constraints) ? next.applied_constraints : []),
        `repaired:exercise_db_key_resolved_count=${resolvedCount}`,
        `repaired:exercise_db_fallback_count=${fallbackCount}`,
        `repaired:warmup_cooldown_text_only_rows=${removedWarmupCooldownRows}`,
      ].slice(0, 8);
    }
    return next;
  }

  async function finalizeCoachWeekWithExerciseDb(
    week: CoachWorkoutWeek,
    uiLocale: "de" | "en",
  ): Promise<CoachWorkoutWeek> {
    const keyed = await ensureCoachMainExercisesUseExerciseDb(week);
    return applyGermanNamesToCoachWorkoutWeek(
      keyed,
      uiLocale,
      (prompt) => callCoachAi([{ role: "user", content: prompt }], "coach_workout"),
      exerciseNameLocalizationStore,
    );
  }

  function coachWeekNeedsGermanLocalization(week: CoachWorkoutWeek): boolean {
    for (const day of week.schedule || []) {
      if (day.isRest || !Array.isArray(day.exercises)) continue;
      for (const ex of day.exercises) {
        if (!ex || typeof ex !== "object") continue;
        const row = ex as { exerciseKey?: string; name?: string };
        const key = typeof row.exerciseKey === "string" ? row.exerciseKey.trim() : "";
        const name = String(row.name || "").trim();
        if (key && name && !looksGermanExerciseName(name)) return true;
      }
    }
    return false;
  }

  async function hydrateCoachScheduleJsonForLocale(
    scheduleJson: unknown,
    uiLocale: "de" | "en",
    opts?: { planId?: string; weekNumber?: number; allowAiBackfill?: boolean },
  ): Promise<unknown> {
    if (uiLocale !== "de" || !scheduleJson || typeof scheduleJson !== "object") return scheduleJson;
    const week = scheduleJson as CoachWorkoutWeek;
    if (!Array.isArray(week.schedule)) return scheduleJson;

    const before = JSON.stringify(week.schedule);
    let out = await applyDbGermanNamesToCoachWorkoutWeek(week, exerciseNameLocalizationStore);

    if (opts?.allowAiBackfill && coachWeekNeedsGermanLocalization(out)) {
      out = await applyGermanNamesToCoachWorkoutWeek(
        out,
        "de",
        (prompt) => callCoachAi([{ role: "user", content: prompt }], "coach_workout"),
        exerciseNameLocalizationStore,
      );
    }

    const after = JSON.stringify(out.schedule);
    if (opts?.planId && opts.weekNumber != null && after !== before) {
      await pool.query(
        "UPDATE coach_weekly_schedules SET schedule=$3 WHERE plan_id=$1 AND week_number=$2",
        [opts.planId, opts.weekNumber, JSON.stringify(out)],
      );
    }
    return out;
  }

  function buildWorkoutPrompt(
    plan: any,
    weekNumber: number,
    lastReport?: any,
    startDayName?: string,
    userContext?: unknown,
    repairHint?: string,
    exerciseCatalogText?: string,
    uiLocale: "de" | "en" = "de",
  ): string {
    const ob = parseCoachOnboarding(plan.onboarding_data);
    const weeksUntilEvent = plan.event_date
      ? Math.round((new Date(plan.event_date).getTime() - Date.now()) / (7 * 24 * 3600 * 1000))
      : null;
    const isTaper = weeksUntilEvent !== null && weeksUntilEvent <= 2;

    const adaptationBlock = buildAdaptationBlockFromReport(lastReport, weekNumber);

    const avail = Array.isArray(ob.availableTrainingDays) && ob.availableTrainingDays.length
      ? ob.availableTrainingDays.join(", ")
      : "Monday, Tuesday, Wednesday, Thursday, Friday, Saturday, Sunday (no restriction — athlete did not specify)";
    const allowDoubles = ob.allowDoubleSessions !== false;
    const slotPlan = resolveTrainingSlotPlanFromOnboarding(ob, startDayName);
    const volumeText = formatSessionVolumeForPrompt(ob, slotPlan, {
      partialWeekStartDay: startDayName,
    });
    const slotBlock = slotPlan
      ? `\n- **Session distribution (MANDATORY):** ${formatExtendedSlotPlanForPrompt(slotPlan)}`
      : "";

    const volumeBlock = `\n${volumeText}${slotBlock}`;

    const ctxBlock =
      userContext != null
        ? `

USER_CONTEXT_JSON (machine-readable — honor constraints_input.available_weekdays_en / injuries_plain / rolling stats):
${JSON.stringify(userContext, null, 2)}
`
        : "";

    const repairBlock = repairHint
      ? `

VALIDATOR / SCHEMA REPAIR — address this precisely; output ONLY valid JSON:
${repairHint}
`
      : "";

    const exerciseDbBlock = `

ALLOWED EXERCISE KEYS (set exercises[].exerciseKey when possible — ONLY keys from this list, format edb_<id>):
${exerciseCatalogText ?? formatExerciseDbForCoachPrompt()}

STRICT FORMAT RULES:
- Main workout block (schedule[].exercises) MUST contain only ExerciseDB-backed exercises with valid exerciseKey.
- Prefer structured "warmupExercises" / "cooldownExercises" arrays (name, sets, reps, notes; exerciseKey when in catalog).
- Legacy plain-text warmup/cooldown strings are allowed only as short cues — do not dump mobility circuits as free prose only.
`;

    const equipmentList = Array.isArray(ob.equipment) ? (ob.equipment as string[]) : [];
    const benchmarkBlock = formatBenchmarksForCoachPrompt({
      benchmarks: (ob.benchmarks || {}) as Record<string, string>,
      equipment: equipmentList,
      trainingStyle: String(ob.trainingStyle || "hybrid"),
      fitnessLevel: String(ob.fitnessLevel || "intermediate"),
      weekNumber,
      locale: uiLocale,
    });

    const athleteProfile = `- Age: ${ob.age}, Gender: ${ob.gender}
- Fitness Level: ${ob.fitnessLevel || "intermediate"} (honor for exercise selection; loads must follow benchmarks when provided)
- Training style: ${ob.trainingStyle || "strength"}, Vibe: ${ob.workoutVibe || "classic_lifting"}
- Sports: ${joinCoachList(ob.sports, "n/a")}
${volumeBlock}
- **Available training weekdays** (sessions may ONLY fall on these days; all other calendar weekdays MUST be isRest=true): ${avail}
- **Two-a-days:** ${allowDoubles ? "ALLOWED — if the athlete needs slightly more weekly load but has few available days, you MAY output TWO separate sessions on the SAME weekday (two objects with the same \"day\"), e.g. \"Morning easy\" + \"Evening quality\". Keep recovery realistic." : "NOT allowed — at most ONE non-rest session per weekday."}
- Equipment (STRICT — never prescribe exercises needing gear not listed): ${formatCoachEquipmentForPrompt(equipmentList)}
- Injuries/limitations: ${ob.injuries || "none"}
- Benchmarks / performance data:
${benchmarkBlock}
- Extra wishes: ${ob.extraWishes || "none"}`;

    const planConfiguration = `- Discipline: ${plan.discipline}
- Mode: ${plan.plan_mode === "event" ? "Event-based" : "Ongoing"}
${plan.plan_mode === "event" ? `- Event: ${plan.event_name} | ${plan.event_distance || ""} | Date: ${plan.event_date} | Weeks remaining: ${weeksUntilEvent}` : ""}
${isTaper ? "⚠️ TAPER WEEK: Reduce volume by 40-50%, maintain intensity. Focus on recovery. Short, sharp sessions only." : ""}`;

    const stateBlock =
      userContext != null && typeof userContext === "object" && (userContext as any).coach_plan_state
        ? `\nPERIODIZATION STATE: ${JSON.stringify((userContext as any).coach_plan_state)}`
        : "";

    const weekBlock =
      weekNumber === 1
        ? `THIS IS WEEK 1 — BASELINE / DISCOVERY WEEK:
Primary goal: collect safe baseline data to calibrate week 2+, NOT to push maximal performance.
- Strength without benchmarks: RPE 6–8, conservative estimated loads (%BW or light DB/KB), clear logging fields — NO %1RM prescriptions.
- Cardio without run benchmarks: easy conversational runs (20–40 min), athlete logs time/distance/RPE — NO fixed race paces like 5:30/km.
- When benchmarks ARE provided above: use them directly for loads/paces (respect fitness level + bodyweight).
- Keep overall volume ~60–70% of a normal week; technique and repeatability over intensity.
- Title discovery sessions clearly (e.g. "Ausdauer-Check", "Kraft-Baseline").
${startDayName ? `TODAY IS ${startDayName.toUpperCase()}. This is a PARTIAL first week. Only schedule sessions from ${startDayName} onwards (do NOT create sessions for days before today in the calendar sense). Days before ${startDayName} in the same Mon–Sun list should be Rest. Still output the usual Mon–Sun ordering in the JSON array (or additional same-day sessions where allowed).` : ""}`
        : `This is Week ${weekNumber}. Apply progression and the adaptations above.${stateBlock}${
            userContext != null &&
            typeof userContext === "object" &&
            Array.isArray((userContext as any).prior_week_exercise_keys) &&
            (userContext as any).prior_week_exercise_keys.length
              ? `\nEXERCISE CONTINUITY (MANDATORY): Reuse these exerciseKeys from last week for primary lifts when equipment/injury still allow: ${((userContext as any).prior_week_exercise_keys as string[]).slice(0, 16).join(", ")}. Rotate accessories only.`
              : ""
          }`;

    return buildCoachWorkoutWeekPrompt({
      discipline: String(ob.discipline || plan.discipline),
      weekNumber: String(weekNumber),
      athleteProfile,
      adaptationBlock,
      planConfiguration,
      weekBlock,
      userContextBlock: ctxBlock,
      exerciseDbBlock,
      repairBlock,
      outputLanguage: coachOutputLanguageForLocale(uiLocale === "en" ? "en" : "de"),
    });
  }

  function buildNutritionPrompt(
    plan: any,
    weekNumber: number,
    lastReport?: any,
    userContext?: unknown,
    repairHint?: string,
  ): string {
    const ob = parseCoachOnboarding(plan.onboarding_data);
    const mealSchedule = resolveNutritionMealSchedule(ob);
    const mealScheduleBlock = formatMealScheduleForCoachPrompt(mealSchedule);
    const scheduledDays = new Set(mealSchedule.map((d) => d.day));

    const ctxBlock =
      userContext != null
        ? `

USER_CONTEXT_JSON:
${JSON.stringify(userContext, null, 2)}
`
        : "";

    const repairBlock = repairHint
      ? `

VALIDATOR / SCHEMA REPAIR — address precisely; output ONLY valid JSON:
${repairHint}
`
      : "";

    const adaptationBlock = lastReport
      ? `${buildAdaptationBlockFromReport(lastReport, weekNumber)}

→ ADJUST dailyTargets and meal portions using nutritionMacroMultiplier from USER_CONTEXT_JSON coach_plan_state if present.`
      : "";

    const athleteProfile = `- Age: ${ob.age}, Gender: ${ob.gender}, Weight: ${ob.weight}kg, Height: ${ob.height}cm
- Goal: ${ob.nutritionGoal}
- Activity level: ${ob.activityLevel}
- Dietary restrictions: ${joinCoachList(ob.restrictions)}
- Allergies: ${ob.allergies || "none"}
- Cooking time: ${ob.cookingTime}
- Food preferences: ${ob.foodPreferences || "varied"}
- Budget: ${ob.budget || "medium"}`;

    const weekIntro = `This is Week ${weekNumber}. ${weekNumber === 1 ? "Establish baseline targets." : "Adjust macros and meal structure based on feedback above."}`;

    return buildCoachNutritionWeekPrompt({
      weekNumber: String(weekNumber),
      athleteProfile,
      mealScheduleBlock,
      adaptationBlock,
      weekIntro,
      userContextBlock: ctxBlock,
      repairBlock,
      scheduledWeekdays: [...scheduledDays].join(", ") || "see schedule above",
    });
  }

  function buildReportPrompt(
    plan: any,
    schedule: any,
    completedWorkouts: any[],
    nutritionEntries: any[],
    prevReport?: any,
    uiLocale: "de" | "en" = "de",
  ): string {
    const ob = parseCoachOnboarding(plan.onboarding_data);
    const workoutSummary = completedWorkouts.length > 0
      ? completedWorkouts.map(w => `- ${w.date}: ${w.name} (${w.duration}min, ${w.calories_burned}kcal)`).join("\n")
      : "No workouts logged this week.";
    const nutritionSummary = nutritionEntries.length > 0
      ? `Total entries: ${nutritionEntries.length}, Avg calories: ${Math.round(nutritionEntries.reduce((s: number, e: any) => s + Number(e.calories), 0) / Math.max(1, nutritionEntries.length))}kcal`
      : "No nutrition logged this week.";

    const prevWeekComparison = prevReport ? `
COMPARISON WITH WEEK ${plan.current_week - 1}:
- Last week's rating: ${prevReport.overallRating}/10
- Last week's completion: ${prevReport.completionRate}%
- Last week's coach message: "${prevReport.coachMessage?.substring(0, 200)}..."
- What was planned to change: ${(prevReport.nextWeekChanges || []).join("; ")}
- Did those changes happen? Evaluate honestly in your report.` : "";

    return buildCoachWeeklyReportPrompt({
      athleteSummary: `${ob.age}y ${ob.gender}, Level: ${ob.fitnessLevel || ob.activityLevel}, Discipline: ${plan.discipline || ob.nutritionGoal}`,
      currentWeek: String(plan.current_week),
      planMode: String(plan.plan_mode),
      prevWeekComparison,
      plannedScheduleJson: JSON.stringify(
        schedule?.schedule?.map((d: any) => ({
          day: d.day,
          type: d.sessionType || d.meals?.length,
          title: d.title,
          duration: d.estimatedDuration,
        })),
        null,
        2,
      ),
      workoutSummary,
      nutritionSummary,
      outputLanguage: coachOutputLanguageForLocale(uiLocale === "en" ? "en" : "de"),
    });
  }

  // ── Coach: Plans ──────────────────────────────────────────────────────────

  /**
   * Wochenziele durch den Coach bewerten und anpassen.
   *
   * Nur aktiv, wenn der Nutzer im Profil `goals.coachAdjustsWeeklyGoals` gesetzt
   * hat. Dann schaut die KI auf die letzten vier Wochen (erledigt vs. geplant,
   * Erholung, Gewichtstrend) und schlägt neue Zahlen für Einheiten und Minuten
   * vor — mehr, wenn zuverlässig trainiert wurde, weniger, wenn Erholung oder
   * Zeit fehlen. Die Änderung ist auf ±50 % um den bisherigen Wert begrenzt,
   * damit kein Sprung entsteht.
   */
  app.post("/api/coach/weekly-goals/adjust", requireAuth, async (req: AuthRequest, res) => {
    try {
      const u = await pool.query("SELECT goals FROM users WHERE id=$1", [req.userId]);
      const goals = (u.rows[0]?.goals ?? {}) as Record<string, unknown>;
      if (!goals.coachAdjustsWeeklyGoals) {
        res.status(400).json({ error: "Coach-Anpassung ist im Profil nicht aktiviert.", code: "DISABLED" });
        return;
      }
      if (!resolveAiCapabilities().enabled) {
        res.status(503).json({ error: "KI ist nicht konfiguriert (kein gültiger API-Key)." });
        return;
      }

      const aktuellEinheiten = Number(goals.weeklySessions) || 3;
      const aktuellMinuten = Number(goals.weeklyMinutes) || 150;

      /* Letzte vier Wochen: was war geplant, was wurde gemacht? */
      const seit = new Date();
      seit.setDate(seit.getDate() - 28);
      const seitYmd = seit.toISOString().slice(0, 10);
      const erledigt = await pool.query(
        `SELECT COUNT(*)::int AS n,
                COALESCE(SUM(COALESCE(NULLIF(duration, 0), duration_min, 0)), 0)::int AS minuten
           FROM (
             SELECT duration, NULL::int AS duration_min, date::text AS d FROM workouts
              WHERE user_id=$1 AND date >= $2::date
             UNION ALL
             SELECT NULL::int, ROUND(duration_s / 60.0)::int, date::text FROM garmin_activities
              WHERE user_id=$1 AND date >= $2::date
           ) x`,
        [req.userId, seitYmd],
      );
      const ist = erledigt.rows[0] ?? { n: 0, minuten: 0 };

      /* Erholung: HRV und Ruhepuls der letzten 14 Tage gegen die 14 davor. */
      const erholung = await pool.query(
        `SELECT
           AVG(hrv) FILTER (WHERE date >= CURRENT_DATE - 13) AS hrv_neu,
           AVG(hrv) FILTER (WHERE date < CURRENT_DATE - 13) AS hrv_alt,
           AVG(resting_hr) FILTER (WHERE date >= CURRENT_DATE - 13) AS puls_neu,
           AVG(resting_hr) FILTER (WHERE date < CURRENT_DATE - 13) AS puls_alt
         FROM garmin_days WHERE user_id=$1 AND date >= CURRENT_DATE - 27`,
        [req.userId],
      );
      const e = erholung.rows[0] ?? {};

      const fakten = {
        zielEinheitenWoche: aktuellEinheiten,
        zielMinutenWoche: aktuellMinuten,
        erledigtLetzte4Wochen: { einheiten: Number(ist.n) || 0, minuten: Number(ist.minuten) || 0 },
        erholung: {
          hrvLetzte14: e.hrv_neu != null ? Math.round(Number(e.hrv_neu)) : null,
          hrvDavor14: e.hrv_alt != null ? Math.round(Number(e.hrv_alt)) : null,
          ruhepulsLetzte14: e.puls_neu != null ? Math.round(Number(e.puls_neu)) : null,
          ruhepulsDavor14: e.puls_alt != null ? Math.round(Number(e.puls_alt)) : null,
        },
        zielGewichtKg: goals.weight ?? null,
      };

      const antwort = await completeCoachJson(
        [
          {
            role: "system",
            content:
              "Du bist Trainingscoach. Passe das wöchentliche Trainingspensum an. " +
              "Antworte ausschließlich mit JSON der Form " +
              '{"weeklySessions": <int 1-7>, "weeklyMinutes": <int 30-900>, "begruendung": "<ein Satz, deutsch>"}. ' +
              "Regeln: Halte dich nah am bisherigen Ziel. Erhöhe nur, wenn mindestens 80 % des " +
              "Pensums der letzten Wochen erledigt wurde und die Erholung stabil ist (HRV nicht " +
              "deutlich gefallen, Ruhepuls nicht deutlich gestiegen). Senke, wenn weniger als die " +
              "Hälfte erledigt wurde oder die Erholung leidet. Sonst lass die Zahlen gleich. " +
              "Ändere pro Lauf höchstens um 50 Prozent.",
          },
          { role: "user", content: JSON.stringify(fakten) },
        ],
        "coach_workout",
      );

      let neu: { weeklySessions?: number; weeklyMinutes?: number; begruendung?: string };
      try {
        const roh = antwort.trim().replace(/^```(?:json)?/i, "").replace(/```$/, "").trim();
        neu = JSON.parse(roh);
      } catch {
        res.status(502).json({ error: "Antwort der KI war kein gültiges JSON." });
        return;
      }

      const begrenze = (wert: unknown, alt: number, min: number, max: number): number => {
        const n = Math.round(Number(wert));
        if (!Number.isFinite(n)) return alt;
        const unten = Math.max(min, Math.round(alt * 0.5));
        const oben = Math.min(max, Math.round(alt * 1.5));
        return Math.max(unten, Math.min(oben, n));
      };

      const naechsteEinheiten = begrenze(neu.weeklySessions, aktuellEinheiten, 1, 7);
      const naechsteMinuten = begrenze(neu.weeklyMinutes, aktuellMinuten, 30, 900);

      const zusammen = {
        ...goals,
        weeklySessions: naechsteEinheiten,
        weeklyMinutes: naechsteMinuten,
        weeklyGoalsAdjustedAt: new Date().toISOString(),
      };
      await pool.query("UPDATE users SET goals=$2::jsonb, updated_at=NOW() WHERE id=$1", [
        req.userId,
        JSON.stringify(zusammen),
      ]);

      res.json({
        ok: true,
        vorher: { weeklySessions: aktuellEinheiten, weeklyMinutes: aktuellMinuten },
        nachher: { weeklySessions: naechsteEinheiten, weeklyMinutes: naechsteMinuten },
        begruendung: String(neu.begruendung ?? "").slice(0, 400),
        fakten,
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Anpassung fehlgeschlagen.";
      console.error("coach/weekly-goals/adjust:", msg);
      res.status(500).json({ error: msg });
    }
  });

  app.get("/api/exercise-name-localizations", requireAuth, async (_req: AuthRequest, res) => {
    try {
      const r = await pool.query(
        "SELECT exercise_key, name_de FROM exercise_name_localizations ORDER BY updated_at DESC LIMIT 5000",
      );
      const names: Record<string, string> = {};
      for (const row of r.rows) {
        const key = String(row.exercise_key || "").trim();
        const de = String(row.name_de || "").trim();
        if (key && de) names[key] = de;
      }
      res.json({ names });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Failed to load localizations";
      res.status(500).json({ error: msg });
    }
  });

  app.get("/api/coach/plans", requireAuth, asyncRoute(async (req: AuthRequest, res) => {
    const uiLocale = await getUserUiLocale(req.userId!);
    const plans = await pool.query(
      `SELECT p.*,
              (SELECT row_to_json(s) FROM coach_weekly_schedules s WHERE s.plan_id=p.id AND s.week_number=p.current_week LIMIT 1) AS current_schedule,
              (SELECT row_to_json(r) FROM coach_weekly_reports r WHERE r.plan_id=p.id ORDER BY r.week_number DESC LIMIT 1) AS latest_report
       FROM coach_plans p WHERE p.user_id=$1 ORDER BY p.created_at DESC`,
      [req.userId]
    );
    const rows = await Promise.all(
      plans.rows.map(async (p) => {
        if (p.type !== "workout" || !p.current_schedule?.schedule) return p;
        const wn = Number(p.current_schedule.week_number ?? p.current_week ?? 1);
        const hydrated = await hydrateCoachScheduleJsonForLocale(p.current_schedule.schedule, uiLocale, {
          planId: p.id,
          weekNumber: wn,
          allowAiBackfill: p.status === "active",
        });
        return {
          ...p,
          current_schedule: {
            ...p.current_schedule,
            schedule: hydrated,
          },
        };
      }),
    );
    res.json(rows);
  }));

  app.get("/api/coach/plans/:id", requireAuth, asyncRoute(async (req: AuthRequest, res) => {
    const uiLocale = await getUserUiLocale(req.userId!);
    const plan = await pool.query("SELECT * FROM coach_plans WHERE id=$1 AND user_id=$2", [req.params.id, req.userId]);
    if (!plan.rows.length) { res.status(404).json({ error: "Not found" }); return; }
    const schedules = await pool.query("SELECT * FROM coach_weekly_schedules WHERE plan_id=$1 ORDER BY week_number", [req.params.id]);
    const reports = await pool.query("SELECT * FROM coach_weekly_reports WHERE plan_id=$1 ORDER BY week_number DESC", [req.params.id]);
    const hydratedSchedules =
      plan.rows[0].type === "workout"
        ? await Promise.all(
            schedules.rows.map(async (s) => ({
              ...s,
              schedule: await hydrateCoachScheduleJsonForLocale(s.schedule, uiLocale, {
                planId: req.params.id,
                weekNumber: Number(s.week_number),
                allowAiBackfill: true,
              }),
            })),
          )
        : schedules.rows;
    res.json({ ...plan.rows[0], schedules: hydratedSchedules, reports: reports.rows });
  }));

  const setCoachGenerationPhase = async (planId: string, phase: string) => {
    await pool.query(
      "UPDATE coach_plans SET generation_phase=$2, updated_at=NOW() WHERE id=$1",
      [planId, phase],
    );
  };

  app.get("/api/coach/plans/:id/generation", requireAuth, asyncRoute(async (req: AuthRequest, res) => {
    const plan = await pool.query(
      "SELECT generation_status, generation_error, generation_phase FROM coach_plans WHERE id=$1 AND user_id=$2",
      [req.params.id, req.userId],
    );
    if (!plan.rows.length) {
      res.status(404).json({ error: "Not found" });
      return;
    }
    const sched = await pool.query(
      "SELECT 1 FROM coach_weekly_schedules WHERE plan_id=$1 AND week_number=1 LIMIT 1",
      [req.params.id],
    );
    let status = String(plan.rows[0].generation_status || "ready");
    let phase = String(plan.rows[0].generation_phase || "queued");
    if (status === "generating" && sched.rows.length > 0) {
      status = "ready";
      phase = "ready";
      await pool.query(
        "UPDATE coach_plans SET generation_status='ready', generation_error=NULL, generation_phase='ready', updated_at=NOW() WHERE id=$1",
        [req.params.id],
      );
      // Nur ein aktiver Plan pro Typ: fruehere Plaene desselben Typs pausieren.
      await pool.query(
        `UPDATE coach_plans SET status='paused', updated_at=NOW()
          WHERE user_id=$1 AND type=(SELECT type FROM coach_plans WHERE id=$2)
            AND id<>$2 AND status='active'`,
        [req.userId, req.params.id],
      );
    }
    res.json({ status, phase, error: plan.rows[0].generation_error ?? null });
  }));

  app.post("/api/coach/plans/:id/cancel-generation", requireAuth, async (req: AuthRequest, res) => {
    try {
      const plan = await pool.query(
        "SELECT id, generation_status FROM coach_plans WHERE id=$1 AND user_id=$2",
        [req.params.id, req.userId],
      );
      if (!plan.rows.length) {
        res.status(404).json({ error: "Not found" });
        return;
      }
      const genStatus = String(plan.rows[0].generation_status || "");
      if (genStatus !== "generating" && genStatus !== "failed") {
        res.status(400).json({ error: "Plan is not being generated" });
        return;
      }
      await pool.query("DELETE FROM coach_weekly_schedules WHERE plan_id=$1", [req.params.id]);
      await pool.query("DELETE FROM coach_weekly_reports WHERE plan_id=$1", [req.params.id]);
      await pool.query("DELETE FROM coach_ai_runs WHERE plan_id=$1", [req.params.id]);
      await pool.query("DELETE FROM coach_plans WHERE id=$1 AND user_id=$2", [req.params.id, req.userId]);
      res.json({ ok: true });
    } catch (err: unknown) {
      res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  function extractPriorExerciseKeysFromScheduleJson(scheduleJson: unknown): string[] {
    const week = scheduleJson as { schedule?: Array<{ exercises?: Array<{ exerciseKey?: string }> }> } | null;
    if (!week || !Array.isArray(week.schedule)) return [];
    const keys: string[] = [];
    for (const day of week.schedule) {
      if (!Array.isArray(day.exercises)) continue;
      for (const ex of day.exercises) {
        const k = typeof ex?.exerciseKey === "string" ? ex.exerciseKey.trim() : "";
        if (k) keys.push(k);
      }
    }
    return [...new Set(keys)].slice(0, 24);
  }

  function coachPipelinePostArgs(
    userCtx: Record<string, unknown>,
    ob: Record<string, unknown>,
    priorExerciseKeys?: string[],
  ) {
    const rolling = (userCtx.rolling || {}) as Record<string, unknown>;
    const recentWorkouts = Array.isArray(rolling.strength_load_workouts)
      ? (rolling.strength_load_workouts as any[])
      : [];
    const directive = userCtx.latest_week_directive as { volumeMultiplier?: number } | null | undefined;
    const planState = userCtx.coach_plan_state as { volumeMultiplier?: number } | null | undefined;
    const volumeMultiplier =
      Number(directive?.volumeMultiplier) ||
      Number(planState?.volumeMultiplier) ||
      1;
    const sports = Array.isArray(ob.sports) ? (ob.sports as string[]) : [];
    return {
      recentWorkouts,
      volumeMultiplier,
      sports,
      priorExerciseKeys: priorExerciseKeys?.length ? priorExerciseKeys : undefined,
    };
  }

  const runCoachFirstWeekGeneration = async (args: {
    userId: number;
    plan: { id: string; onboarding_data: unknown };
    type: string;
    discipline: string;
    startDateStr: string;
    isPartialWeek: boolean;
    targetDayName: string;
  }) => {
    const t0 = Date.now();
    const { plan, type, userId, discipline, startDateStr, isPartialWeek, targetDayName } = args;
    const maxCoachWorkoutRetries = Math.min(
      5,
      Math.max(1, Number(process.env.COACH_WORKOUT_MAX_RETRIES) || 3),
    );
    try {
      await setCoachGenerationPhase(plan.id, "context");
      const tContext = Date.now();
      const uiLocale = await getUserUiLocale(userId);
      const [userCtx, exerciseCatalog] = await Promise.all([
        buildUserContextForCoach({
          pool,
          userId,
          plan: {
            id: plan.id,
            onboarding_data: parseCoachOnboarding(plan.onboarding_data) as Record<string, unknown>,
          },
          scheduleWindow: { startYmd: startDateStr },
          partialWeekStartDay: isPartialWeek ? targetDayName : undefined,
        }),
        type === "nutrition" ? Promise.resolve("") : formatExerciseDbForCoachPromptAsync(),
      ]);
      console.log(
        `[coach-gen] plan=${plan.id} context+catalog ms=${Date.now() - tContext} catalogChars=${exerciseCatalog.length}`,
      );

      const planOb = { ...plan, onboarding_data: parseCoachOnboarding(plan.onboarding_data) };
      const ob = planOb.onboarding_data as Record<string, unknown>;
      const constraints = workoutConstraintsFromOnboarding(ob, {
        partialWeekStartDay: isPartialWeek ? targetDayName : undefined,
        weekNumber: 1,
      });

      let schedule: unknown;
      let rawLast = "";
      let retries = 0;

      await setCoachGenerationPhase(plan.id, "ai");

      if (type === "nutrition") {
        const gen = await generateCoachNutritionWeekWithPipeline({
          buildPrompt: (hint) => buildNutritionPrompt(planOb, 1, undefined, userCtx, hint),
          callAi: (msgs) => callCoachAi(msgs, "coach_nutrition"),
        });
        schedule = gen.week;
        rawLast = gen.rawLast;
        retries = gen.retries;
      } else {
        let aiAttempt = 0;
        const gen = await generateCoachWorkoutWeekWithPipeline({
          buildPrompt: (hint) =>
            buildWorkoutPrompt(
              planOb,
              1,
              undefined,
              isPartialWeek ? targetDayName : undefined,
              userCtx,
              hint,
              exerciseCatalog,
              uiLocale,
            ),
          callAi: async (msgs) => {
            aiAttempt += 1;
            await setCoachGenerationPhase(
              plan.id,
              aiAttempt > 1 ? `ai:${aiAttempt}` : "ai",
            );
            const aiT = Date.now();
            const raw = await callCoachAi(msgs, "coach_workout");
            console.log(
              `[coach-gen] plan=${plan.id} ai attempt=${aiAttempt}/${maxCoachWorkoutRetries} ms=${Date.now() - aiT} rawChars=${raw.length}`,
            );
            return raw;
          },
          constraints,
          normalizeEnvelope: normalizeCoachWorkoutEnvelope,
          maxRetries: maxCoachWorkoutRetries,
          ...coachPipelinePostArgs(userCtx as Record<string, unknown>, ob),
        });
        const keyedWeek = await finalizeCoachWeekWithExerciseDb(gen.week as CoachWorkoutWeek, uiLocale);
        schedule = {
          ...finalizeCoachWorkoutWeek(keyedWeek, {
            partialFirstActiveDay: isPartialWeek ? targetDayName : undefined,
          }),
          contentLocale: uiLocale,
        };
        rawLast = gen.rawLast;
        retries = gen.retries;
      }

      await setCoachGenerationPhase(plan.id, "validation");
      await setCoachGenerationPhase(plan.id, "saving");

      await pool.query(
        "INSERT INTO coach_weekly_schedules (plan_id,week_number,start_date,schedule) VALUES ($1,1,$2,$3) ON CONFLICT (plan_id,week_number) DO UPDATE SET start_date=$2, schedule=$3",
        [plan.id, startDateStr, JSON.stringify(schedule)],
      );

      await logCoachAiRun(pool, {
        userId,
        planId: plan.id,
        weekNumber: 1,
        endpoint: "POST /api/coach/plans (async)",
        inputSummary: { type, discipline },
        rawResponse: rawLast.slice(0, 120_000),
        zodOk: true,
        constraintsOk: true,
        retries,
        latencyMs: Date.now() - t0,
        finalScheduleHash: coachPayloadHash(schedule),
        errorMessage: null,
      });

      await pool.query(
        "UPDATE coach_plans SET generation_status='ready', generation_error=NULL, generation_phase='ready', updated_at=NOW() WHERE id=$1",
        [plan.id],
      );
      console.log(
        `[coach-gen] plan=${plan.id} ready totalMs=${Date.now() - t0} aiRetries=${retries}`,
      );
    } catch (e: unknown) {
      const latencyMs = Date.now() - t0;
      const cErr = e instanceof CoachGenerationError ? e : null;
      const errMsg =
        cErr != null
          ? formatCoachGenerationErrorMessage(cErr)
          : e instanceof Error
            ? e.message
            : String(e);
      await logCoachAiRun(pool, {
        userId,
        planId: plan.id,
        weekNumber: 1,
        endpoint: "POST /api/coach/plans (async)",
        inputSummary: { type, discipline },
        rawResponse: cErr?.detail.lastRaw?.slice(0, 120_000) ?? null,
        zodOk: false,
        constraintsOk: cErr ? cErr.detail.constraintViolations.length === 0 : false,
        retries: 5,
        latencyMs,
        finalScheduleHash: null,
        errorMessage: errMsg,
      });
      await pool.query(
        "UPDATE coach_plans SET generation_status='failed', generation_error=$2, generation_phase='failed', updated_at=NOW() WHERE id=$1",
        [plan.id, errMsg.slice(0, 2000)],
      );
      console.error("coach/plans async generation failed:", e);
    }
  };

  app.post("/api/coach/plans", requireAuth, async (req: AuthRequest, res) => {
    try {
      if (!resolveAiCapabilities().enabled) {
        res.status(503).json({ error: "KI ist nicht konfiguriert (kein gültiger API-Key)." });
        return;
      }
      const { type, discipline, eventName, eventDate, eventDistance, onboardingData } = req.body;
      // planMode ist Pflicht in der DB: aus dem Onboarding uebernehmen, sonst "ongoing".
      const planMode = String(req.body?.planMode ?? onboardingData?.planMode ?? "ongoing");

      const planResult = await pool.query(
        `INSERT INTO coach_plans (user_id,type,discipline,plan_mode,event_name,event_date,event_distance,onboarding_data,generation_status,coach_plan_state,name,current_week)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'generating',$9,$10,1) RETURNING *`,
        [req.userId, type, discipline, planMode, eventName, eventDate || null, eventDistance, JSON.stringify(onboardingData),
         JSON.stringify(DEFAULT_COACH_PLAN_STATE), sinnvollerPlanName(type, discipline, { weeks: Number(onboardingData?.weeks) || undefined })],
      );
      const plan = planResult.rows[0];

      const today = new Date();
      let targetDate = new Date(today);
      if (onboardingData?.startDate === 'tomorrow') {
        targetDate.setDate(targetDate.getDate() + 1);
      } else if (onboardingData?.startDate === 'next_monday') {
        const daysUntilMonday = (8 - targetDate.getDay()) % 7;
        targetDate.setDate(targetDate.getDate() + (daysUntilMonday === 0 ? 7 : daysUntilMonday));
      }

      const DAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
      const targetDayName = DAY_NAMES[targetDate.getDay()];
      const actualWeekMonday = calendarWeekMonday(targetDate);
      const isPartialWeek = targetDayName !== "Monday";
      const startDateStr = toLocalYmd(actualWeekMonday);

      await pool.query(
        "UPDATE coach_plans SET generation_phase='queued', updated_at=NOW() WHERE id=$1",
        [plan.id],
      );

      void runCoachFirstWeekGeneration({
        userId: req.userId!,
        plan,
        type,
        discipline,
        startDateStr,
        isPartialWeek,
        targetDayName,
      });

      res.status(202).json({ planId: plan.id, status: "generating", phase: "queued" });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Failed to create plan";
      console.error("coach/plans POST error:", err);
      res.status(500).json({ error: msg });
    }
  });

  app.patch("/api/coach/plans/:id", requireAuth, asyncRoute(async (req: AuthRequest, res) => {
    const { status } = req.body as { status: string };
    await pool.query(
      "UPDATE coach_plans SET status=$2, updated_at=NOW() WHERE id=$1 AND user_id=$3",
      [req.params.id, status, req.userId]
    );
    res.json({ ok: true });
  }));

  app.delete("/api/coach/plans/:id", requireAuth, async (req: AuthRequest, res) => {
    try {
      // Löschbar sind Pläne, die nicht mehr laufen: pausiert oder abgebrochen.
      // Ein aktiver Plan muss vorher pausiert/beendet werden, damit niemand
      // versehentlich seinen laufenden Plan verliert.
      const check = await pool.query(
        "SELECT status FROM coach_plans WHERE id=$1 AND user_id=$2",
        [req.params.id, req.userId]
      );
      if (!check.rows.length) { res.status(404).json({ error: "Not found" }); return; }
      if (check.rows[0].status === 'active') {
        res.status(400).json({ error: "Aktive Pläne lassen sich nicht löschen. Pausiere den Plan zuerst." });
        return;
      }
      await pool.query("DELETE FROM coach_weekly_schedules WHERE plan_id=$1", [req.params.id]);
      await pool.query("DELETE FROM coach_weekly_reports WHERE plan_id=$1", [req.params.id]);
      await pool.query("DELETE FROM coach_plans WHERE id=$1 AND user_id=$2", [req.params.id, req.userId]);
      res.json({ ok: true });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  app.post("/api/coach/plans/:id/regenerate", requireAuth, async (req: AuthRequest, res) => {
    try {
      if (!resolveAiCapabilities().enabled) {
        res.status(503).json({ error: "KI ist nicht konfiguriert (kein gültiger API-Key)." });
        return;
      }
      const planResult = await pool.query(
        "SELECT * FROM coach_plans WHERE id=$1 AND user_id=$2",
        [req.params.id, req.userId],
      );
      if (!planResult.rows.length) {
        res.status(404).json({ error: "Not found" });
        return;
      }

      const plan = planResult.rows[0];
      const onboardingData = parseCoachOnboarding(plan.onboarding_data) as Record<string, unknown>;
      const type = String(plan.type || "workout");
      const discipline = String(plan.discipline || "strength");
      const requestedStartDate = req.body?.startDate;
      if (requestedStartDate === "today" || requestedStartDate === "tomorrow" || requestedStartDate === "next_monday") {
        onboardingData.startDate = requestedStartDate;
      }

      const today = new Date();
      const targetDate = new Date(today);
      if (onboardingData?.startDate === "tomorrow") {
        targetDate.setDate(targetDate.getDate() + 1);
      } else if (onboardingData?.startDate === "next_monday") {
        const daysUntilMonday = (8 - targetDate.getDay()) % 7;
        targetDate.setDate(targetDate.getDate() + (daysUntilMonday === 0 ? 7 : daysUntilMonday));
      }

      const DAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
      const targetDayName = DAY_NAMES[targetDate.getDay()];
      const actualWeekMonday = calendarWeekMonday(targetDate);
      const isPartialWeek = targetDayName !== "Monday";
      const startDateStr = toLocalYmd(actualWeekMonday);

      await pool.query("DELETE FROM coach_weekly_schedules WHERE plan_id=$1", [plan.id]);
      await pool.query("DELETE FROM coach_weekly_reports WHERE plan_id=$1", [plan.id]);

      await pool.query(
        "UPDATE coach_plans SET current_week=1, generation_status='generating', generation_error=NULL, generation_phase='queued', onboarding_data=$2, updated_at=NOW() WHERE id=$1",
        [plan.id, JSON.stringify(onboardingData)],
      );

      void runCoachFirstWeekGeneration({
        userId: req.userId!,
        plan: { ...plan, onboarding_data: onboardingData },
        type,
        discipline,
        startDateStr,
        isPartialWeek,
        targetDayName,
      });

      res.status(202).json({ planId: plan.id, status: "generating", phase: "queued" });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Failed to regenerate plan";
      console.error("coach/plans regenerate error:", err);
      res.status(500).json({ error: msg });
    }
  });

  app.post("/api/coach/plans/:id/next-week", requireAuth, asyncRoute(async (req: AuthRequest, res) => {
    const t0 = Date.now();
    try {
      if (!resolveAiCapabilities().enabled) {
        res.status(503).json({ error: "KI ist nicht konfiguriert (kein gültiger API-Key)." });
        return;
      }
      const planResult = await pool.query("SELECT * FROM coach_plans WHERE id=$1 AND user_id=$2", [req.params.id, req.userId]);
      if (!planResult.rows.length) { res.status(404).json({ error: "Not found" }); return; }
      const plan = planResult.rows[0];

      const nextWeek = plan.current_week + 1;
      const uiLocale = await getUserUiLocale(req.userId!);

      const prevSchedResult = await pool.query(
        "SELECT * FROM coach_weekly_schedules WHERE plan_id=$1 AND week_number=$2",
        [plan.id, plan.current_week],
      );
      const prevRow = prevSchedResult.rows[0];
      const prevStart =
        prevRow?.start_date != null
          ? String(
              prevRow.start_date instanceof Date
                ? prevRow.start_date.toISOString().split("T")[0]
                : prevRow.start_date,
            ).split("T")[0]
          : null;
      const nextStartYmd = prevStart ? addDaysYmd(prevStart, 7) : new Date().toISOString().split("T")[0];

      let lastReport: any = undefined;
      const rep = await pool.query(
        "SELECT report FROM coach_weekly_reports WHERE plan_id=$1 AND week_number=$2",
        [plan.id, plan.current_week],
      );
      if (rep.rows.length) lastReport = rep.rows[0].report;

      const userCtx = await buildUserContextForCoach({
        pool,
        userId: req.userId!,
        plan,
        scheduleWindow: { startYmd: nextStartYmd },
      });

      plan.onboarding_data = parseCoachOnboarding(plan.onboarding_data);
      const ob = plan.onboarding_data as Record<string, unknown>;
      const constraints = workoutConstraintsFromOnboarding(ob, { weekNumber: nextWeek });

      let schedule: any;
      let rawLast = "";
      let retries = 0;
      try {
        if (plan.type === "nutrition") {
          const gen = await generateCoachNutritionWeekWithPipeline({
            buildPrompt: (hint) => buildNutritionPrompt(plan, nextWeek, lastReport, userCtx, hint),
            callAi: (msgs) => callCoachAi(msgs, "coach_nutrition"),
          });
          schedule = gen.week;
          rawLast = gen.rawLast;
          retries = gen.retries;
        } else {
          const exerciseCatalog = await formatExerciseDbForCoachPromptAsync();
          const priorSched = await pool.query(
            `SELECT schedule FROM coach_weekly_schedules WHERE plan_id=$1 AND week_number=$2`,
            [plan.id, nextWeek - 1],
          );
          const priorKeys = extractPriorExerciseKeysFromScheduleJson(priorSched.rows[0]?.schedule);
          (userCtx as Record<string, unknown>).prior_week_exercise_keys = priorKeys;
          const gen = await generateCoachWorkoutWeekWithPipeline({
            buildPrompt: (hint) =>
              buildWorkoutPrompt(plan, nextWeek, lastReport, undefined, userCtx, hint, exerciseCatalog, uiLocale),
            callAi: (msgs) => callCoachAi(msgs, "coach_workout"),
            constraints,
            normalizeEnvelope: normalizeCoachWorkoutEnvelope,
            ...coachPipelinePostArgs(userCtx as Record<string, unknown>, ob, priorKeys),
          });
          const keyedWeek = await finalizeCoachWeekWithExerciseDb(gen.week as CoachWorkoutWeek, uiLocale);
          schedule = { ...finalizeCoachWorkoutWeek(keyedWeek), contentLocale: uiLocale };
          rawLast = gen.rawLast;
          retries = gen.retries;
        }
      } catch (e: any) {
        const cErr = e instanceof CoachGenerationError ? e : null;
        await logCoachAiRun(pool, {
          userId: req.userId!,
          planId: plan.id,
          weekNumber: nextWeek,
          endpoint: "POST /api/coach/plans/:id/next-week",
          inputSummary: { nextWeek, nextStartYmd },
          rawResponse: cErr?.detail.lastRaw?.slice(0, 120_000) ?? null,
          zodOk: false,
          constraintsOk: cErr ? cErr.detail.constraintViolations.length === 0 : false,
          retries: 3,
          latencyMs: Date.now() - t0,
          finalScheduleHash: null,
          errorMessage: e?.message ?? String(e),
        });
        console.error("next-week error:", e);
        res.status(500).json({ error: e.message || "Failed to generate next week" });
        return;
      }

      await pool.query(
        "INSERT INTO coach_weekly_schedules (plan_id,week_number,start_date,schedule) VALUES ($1,$2,$3,$4) ON CONFLICT (plan_id,week_number) DO UPDATE SET schedule=$4",
        [plan.id, nextWeek, nextStartYmd, JSON.stringify(schedule)],
      );
      await pool.query("UPDATE coach_plans SET current_week=$2, updated_at=NOW() WHERE id=$1", [plan.id, nextWeek]);

      await logCoachAiRun(pool, {
        userId: req.userId!,
        planId: plan.id,
        weekNumber: nextWeek,
        endpoint: "POST /api/coach/plans/:id/next-week",
        inputSummary: { nextWeek, nextStartYmd },
        rawResponse: rawLast.slice(0, 120_000),
        zodOk: true,
        constraintsOk: true,
        retries,
        latencyMs: Date.now() - t0,
        finalScheduleHash: coachPayloadHash(schedule),
        errorMessage: null,
      });

      res.json({ weekNumber: nextWeek, schedule });
    } catch (err: any) {
      console.error("next-week error:", err);
      res.status(500).json({ error: err.message || "Failed to generate next week" });
    }
  }));

  app.get("/api/coach/plans/:id/week-facts", requireAuth, async (req: AuthRequest, res) => {
    try {
      const planResult = await pool.query("SELECT * FROM coach_plans WHERE id=$1 AND user_id=$2", [
        req.params.id,
        req.userId,
      ]);
      if (!planResult.rows.length) {
        res.status(404).json({ error: "Not found" });
        return;
      }
      const plan = planResult.rows[0];
      const wk = Math.max(
        1,
        parseInt(String(req.query.weekNumber ?? plan.current_week), 10) || plan.current_week,
      );
      const userRow = await pool.query(
        "SELECT measurements, goals, profile_extras FROM users WHERE id=$1",
        [req.userId],
      );
      const u = userRow.rows[0] || {};
      const pe =
        typeof u.profile_extras === "string"
          ? JSON.parse(u.profile_extras || "{}")
          : u.profile_extras || {};
      const profile = {
        goals: u.goals || { dailyCalories: 2400 },
        measurements: u.measurements,
        dailyActivityLog: pe.dailyActivityLog,
      };
      const result = await loadWeekFactsSnapshot({
        pool,
        plan,
        weekNumber: wk,
        userId: req.userId!,
        profile: profile as any,
        onboarding: parseCoachOnboarding(plan.onboarding_data),
      });
      if (!result) {
        res.status(404).json({ error: "No schedule for week" });
        return;
      }
      res.json({ weekNumber: wk, ...result });
    } catch (err: any) {
      res.status(500).json({ error: err.message || "Failed to load week facts" });
    }
  });

  app.post("/api/coach/plans/:id/weekly-report", requireAuth, asyncRoute(async (req: AuthRequest, res) => {
    const t0 = Date.now();
    try {
      if (!resolveAiCapabilities().enabled) {
        res.status(503).json({ error: "KI ist nicht konfiguriert (kein gültiger API-Key)." });
        return;
      }
      const planResult = await pool.query("SELECT * FROM coach_plans WHERE id=$1 AND user_id=$2", [req.params.id, req.userId]);
      if (!planResult.rows.length) { res.status(404).json({ error: "Not found" }); return; }
      const plan = planResult.rows[0];
      const uiLocale = await getUserUiLocale(req.userId!);
      const reportWeek = Math.max(
        1,
        parseInt(String((req.body as { weekNumber?: number })?.weekNumber ?? plan.current_week), 10) ||
          plan.current_week,
      );

      const schedResult = await pool.query(
        "SELECT * FROM coach_weekly_schedules WHERE plan_id=$1 AND week_number=$2",
        [plan.id, reportWeek]
      );
      const schedule = schedResult.rows[0];
      if (!schedule) {
        res.status(400).json({ error: "No schedule for current week" });
        return;
      }

      const prevReportResult = await pool.query(
        "SELECT report FROM coach_weekly_reports WHERE plan_id=$1 AND week_number=$2",
        [plan.id, reportWeek - 1]
      );
      const prevReport = prevReportResult.rows[0]?.report ?? null;

      const userRow = await pool.query(
        "SELECT measurements, goals, profile_extras FROM users WHERE id=$1",
        [req.userId],
      );
      const u = userRow.rows[0] || {};
      const pe =
        typeof u.profile_extras === "string"
          ? JSON.parse(u.profile_extras || "{}")
          : u.profile_extras || {};
      const profile = {
        goals: u.goals || { dailyCalories: 2400 },
        measurements: u.measurements,
        dailyActivityLog: pe.dailyActivityLog,
      };

      const { report, rawLast, retries } = await generateCoachWeeklyReport({
        pool,
        plan,
        weekNumber: reportWeek,
        scheduleRow: {
          schedule: schedule.schedule as Record<string, unknown>,
          start_date: schedule.start_date,
        },
        userId: req.userId!,
        profile: profile as any,
        onboarding: parseCoachOnboarding(plan.onboarding_data),
        prevReport,
        uiLocale,
        callAi: (msgs) => callCoachAiForPlan(plan, msgs),
        outputLanguage: coachOutputLanguageForLocale(uiLocale === "en" ? "en" : "de"),
      });

      const z = weeklyReportSchema.safeParse(report);
      if (!z.success) {
        res.status(500).json({ error: "Report validation failed" });
        return;
      }

      await pool.query(
        "INSERT INTO coach_weekly_reports (plan_id,week_number,report) VALUES ($1,$2,$3) ON CONFLICT (plan_id,week_number) DO UPDATE SET report=$3, generated_at=NOW()",
        [plan.id, reportWeek, JSON.stringify(report)]
      );

      await logCoachAiRun(pool, {
        userId: req.userId!,
        planId: plan.id,
        weekNumber: reportWeek,
        endpoint: "POST /api/coach/plans/:id/weekly-report",
        inputSummary: { coachV2: true },
        rawResponse: rawLast.slice(0, 120_000),
        zodOk: true,
        constraintsOk: true,
        retries,
        latencyMs: Date.now() - t0,
        finalScheduleHash: coachPayloadHash(report),
        errorMessage: null,
      });

      res.json(report);
    } catch (err: any) {
      console.error("weekly-report error:", err);
      res.status(500).json({ error: err.message || "Failed to generate report" });
    }
  }));

  const coachE2eMockEnabled = () => process.env.COACH_E2E_MOCK === "1";

  app.post("/api/coach/plans/:id/refine-schedule", requireAuth, asyncRoute(async (req: AuthRequest, res) => {
    const t0 = Date.now();
    try {
      const { previousValid, userRefinement, weekNumber, refineScope, day } = req.body as {
        previousValid?: unknown;
        userRefinement?: string;
        weekNumber?: number;
        refineScope?: string;
        day?: string;
      };
      if (!previousValid || typeof userRefinement !== "string" || !userRefinement.trim()) {
        res.status(400).json({ error: "previousValid and userRefinement required" });
        return;
      }
      const planResult = await pool.query("SELECT * FROM coach_plans WHERE id=$1 AND user_id=$2", [
        req.params.id,
        req.userId,
      ]);
      if (!planResult.rows.length) {
        res.status(404).json({ error: "Not found" });
        return;
      }
      const plan = planResult.rows[0];
      const wk = Math.max(1, parseInt(String(weekNumber ?? plan.current_week), 10) || plan.current_week);

      const schedResult = await pool.query(
        "SELECT * FROM coach_weekly_schedules WHERE plan_id=$1 AND week_number=$2",
        [plan.id, wk],
      );
      const schedRow = schedResult.rows[0];
      const startYmd =
        schedRow?.start_date != null
          ? String(
              schedRow.start_date instanceof Date
                ? schedRow.start_date.toISOString().split("T")[0]
                : schedRow.start_date,
            ).split("T")[0]
          : new Date().toISOString().split("T")[0];

      if (coachE2eMockEnabled()) {
        const schedule: Record<string, unknown> =
          typeof previousValid === "object" && previousValid != null
            ? { ...(previousValid as Record<string, unknown>) }
            : { schedule: [] };
        const note = `[E2E refine] ${userRefinement.trim()}`;
        schedule.coachNotes = schedule.coachNotes
          ? `${String(schedule.coachNotes)}\n${note}`
          : note;
        await pool.query("UPDATE coach_weekly_schedules SET schedule=$3 WHERE plan_id=$1 AND week_number=$2", [
          req.params.id,
          wk,
          JSON.stringify(schedule),
        ]);
        await logCoachAiRun(pool, {
          userId: req.userId!,
          planId: plan.id,
          weekNumber: wk,
          endpoint: "POST /api/coach/plans/:id/refine-schedule",
          inputSummary: { userRefinement, e2eMock: true },
          rawResponse: null,
          zodOk: true,
          constraintsOk: true,
          retries: 0,
          latencyMs: Date.now() - t0,
          finalScheduleHash: coachPayloadHash(schedule),
          errorMessage: null,
          refinementRound: 1,
        });
        res.json({ weekNumber: wk, schedule, e2eMock: true });
        return;
      }

      if (!resolveAiCapabilities().enabled) {
        res.status(503).json({ error: "KI ist nicht konfiguriert (kein gültiger API-Key)." });
        return;
      }

      const userCtx = await buildUserContextForCoach({
        pool,
        userId: req.userId!,
        plan,
        scheduleWindow: { startYmd },
      });

      const uiLocale = await getUserUiLocale(req.userId!);
      const baseJson = JSON.stringify(previousValid, null, 2);
      const refinementIntro = `You are editing an ALREADY VALID ${plan.type} week JSON. Make the MINIMAL changes required to satisfy the athlete request. Keep the same top-level schema keys. Output ONLY valid JSON.

OUTPUT LANGUAGE (MANDATORY): ${coachOutputLanguageForLocale(uiLocale)}. Write all user-facing string values in this language. Keep structural enum tokens (day names, sessionType, setType, recommendation codes) in English as in the schema.

ATHLETE REQUEST:
${userRefinement.trim()}
${refineScope === "single_day" && day ? `\nSCOPE: Change ONLY the day "${day}" unless the request explicitly needs other days.` : ""}

CURRENT VALID JSON:
${baseJson}

USER_CONTEXT_JSON:
${JSON.stringify(userCtx, null, 2)}
`;

      plan.onboarding_data = parseCoachOnboarding(plan.onboarding_data);
      const ob = plan.onboarding_data as Record<string, unknown>;
      const constraints = workoutConstraintsFromOnboarding(ob, { weekNumber: wk });

      let schedule: any;
      let rawLast = "";
      let retries = 0;
      try {
        if (plan.type === "nutrition") {
          const gen = await generateCoachNutritionWeekWithPipeline({
            buildPrompt: (hint) => `${refinementIntro}\n${hint ? `REPAIR:\n${hint}` : ""}`,
            callAi: (msgs) => callCoachAi(msgs, "coach_nutrition"),
          });
          schedule = gen.week;
          rawLast = gen.rawLast;
          retries = gen.retries;
        } else {
          const gen = await generateCoachWorkoutWeekWithPipeline({
            buildPrompt: (hint) => `${refinementIntro}\n${hint ? `REPAIR:\n${hint}` : ""}`,
            callAi: (msgs) => callCoachAi(msgs, "coach_workout"),
            constraints,
            normalizeEnvelope: normalizeCoachWorkoutEnvelope,
            ...coachPipelinePostArgs(userCtx as Record<string, unknown>, ob),
          });
          schedule = await finalizeCoachWeekWithExerciseDb(gen.week as CoachWorkoutWeek, uiLocale);
          rawLast = gen.rawLast;
          retries = gen.retries;
        }
      } catch (e: any) {
        const cErr = e instanceof CoachGenerationError ? e : null;
        await logCoachAiRun(pool, {
          userId: req.userId!,
          planId: plan.id,
          weekNumber: wk,
          endpoint: "POST /api/coach/plans/:id/refine-schedule",
          inputSummary: { userRefinement },
          rawResponse: cErr?.detail.lastRaw?.slice(0, 120_000) ?? null,
          zodOk: false,
          constraintsOk: cErr ? cErr.detail.constraintViolations.length === 0 : false,
          retries: 3,
          latencyMs: Date.now() - t0,
          finalScheduleHash: null,
          errorMessage: e?.message ?? String(e),
          refinementRound: 1,
        });
        res.status(500).json({ error: e?.message || "Refine failed" });
        return;
      }

      await pool.query("UPDATE coach_weekly_schedules SET schedule=$3 WHERE plan_id=$1 AND week_number=$2", [
        req.params.id,
        wk,
        JSON.stringify(schedule),
      ]);

      await logCoachAiRun(pool, {
        userId: req.userId!,
        planId: plan.id,
        weekNumber: wk,
        endpoint: "POST /api/coach/plans/:id/refine-schedule",
        inputSummary: { userRefinement },
        rawResponse: rawLast.slice(0, 120_000),
        zodOk: true,
        constraintsOk: true,
        retries,
        latencyMs: Date.now() - t0,
        finalScheduleHash: coachPayloadHash(schedule),
        errorMessage: null,
        refinementRound: 1,
      });

      res.json({ weekNumber: wk, schedule });
    } catch (err: any) {
      console.error("refine-schedule error:", err);
      res.status(500).json({ error: err.message || "Failed to refine" });
    }
  }));

  app.patch("/api/coach/plans/:id/session-links", requireAuth, async (req: AuthRequest, res) => {
    try {
      const { links } = req.body as { links?: Array<{ sessionKey?: string; workoutId?: string }> };
      if (!Array.isArray(links) || links.length === 0) {
        res.status(400).json({ error: "links array required" });
        return;
      }
      const planResult = await pool.query("SELECT id FROM coach_plans WHERE id=$1 AND user_id=$2", [
        req.params.id,
        req.userId,
      ]);
      if (!planResult.rows.length) {
        res.status(404).json({ error: "Not found" });
        return;
      }
      const state = await loadCoachPlanState(pool, req.params.id);
      const overrides = { ...(state.sessionMatchOverrides ?? {}) };
      for (const link of links) {
        const sk = String(link.sessionKey ?? "").trim();
        const wid = String(link.workoutId ?? "").trim();
        if (!sk || !wid) continue;
        const owned = await pool.query(
          "SELECT id FROM workouts WHERE id=$1 AND user_id=$2",
          [wid, req.userId],
        );
        if (!owned.rows.length) continue;
        overrides[sk] = wid;
      }
      await saveCoachPlanState(pool, req.params.id, { ...state, sessionMatchOverrides: overrides });

      const planRow = await pool.query("SELECT * FROM coach_plans WHERE id=$1", [req.params.id]);
      const plan = planRow.rows[0];
      const wk = Math.max(1, parseInt(String((req.body as { weekNumber?: number })?.weekNumber ?? plan?.current_week ?? 1), 10) || 1);
      let snapshot = null;
      if (plan) {
        const userRow = await pool.query(
          "SELECT measurements, goals, profile_extras FROM users WHERE id=$1",
          [req.userId],
        );
        const u = userRow.rows[0] || {};
        const pe =
          typeof u.profile_extras === "string"
            ? JSON.parse(u.profile_extras || "{}")
            : u.profile_extras || {};
        const factsResult = await loadWeekFactsSnapshot({
          pool,
          plan,
          weekNumber: wk,
          userId: req.userId!,
          profile: { goals: u.goals || { dailyCalories: 2400 }, measurements: u.measurements, dailyActivityLog: pe.dailyActivityLog } as any,
          onboarding: parseCoachOnboarding(plan.onboarding_data),
        });
        snapshot = factsResult?.snapshot ?? null;
      }

      res.json({ ok: true, sessionMatchOverrides: overrides, factsSnapshot: snapshot, weekNumber: wk });
    } catch (err: any) {
      res.status(500).json({ error: err.message || "Failed to save session links" });
    }
  });

  app.post("/api/coach/plans/:id/session-feedback", requireAuth, async (req: AuthRequest, res) => {
    try {
      const { sessionKey, rating } = req.body as { sessionKey?: string; rating?: string };
      const sk = String(sessionKey ?? "").trim();
      const r = String(rating ?? "").toLowerCase();
      if (!sk || !["easy", "ok", "hard"].includes(r)) {
        res.status(400).json({ error: "sessionKey and rating (easy|ok|hard) required" });
        return;
      }
      const planResult = await pool.query("SELECT id FROM coach_plans WHERE id=$1 AND user_id=$2", [
        req.params.id,
        req.userId,
      ]);
      if (!planResult.rows.length) {
        res.status(404).json({ error: "Not found" });
        return;
      }
      const state = await loadCoachPlanState(pool, req.params.id);
      const entry = { sessionKey: sk, rating: r as "easy" | "ok" | "hard", at: new Date().toISOString() };
      const sessionFeedback = [...(state.sessionFeedback ?? []).slice(-24), entry];
      await saveCoachPlanState(pool, req.params.id, { ...state, sessionFeedback });

      const planRow = await pool.query("SELECT * FROM coach_plans WHERE id=$1", [req.params.id]);
      const plan = planRow.rows[0];
      const wk = plan?.current_week ?? 1;
      let factsSnapshot = null;
      if (plan) {
        const userRow = await pool.query(
          "SELECT measurements, goals, profile_extras FROM users WHERE id=$1",
          [req.userId],
        );
        const u = userRow.rows[0] || {};
        const pe =
          typeof u.profile_extras === "string"
            ? JSON.parse(u.profile_extras || "{}")
            : u.profile_extras || {};
        const factsResult = await loadWeekFactsSnapshot({
          pool,
          plan,
          weekNumber: wk,
          userId: req.userId!,
          profile: { goals: u.goals || { dailyCalories: 2400 }, measurements: u.measurements, dailyActivityLog: pe.dailyActivityLog } as any,
          onboarding: parseCoachOnboarding(plan.onboarding_data),
        });
        factsSnapshot = factsResult?.snapshot ?? null;
      }

      res.json({ ok: true, factsSnapshot, weekNumber: wk });
    } catch (err: any) {
      res.status(500).json({ error: err.message || "Failed to save feedback" });
    }
  });

  // ── Coach: Eine Übung in einem Trainingstag ersetzen ───────────────────────
  app.patch("/api/coach/plans/:id/schedules/:weekNum/swap-exercise", requireAuth, async (req: AuthRequest, res) => {
    try {
      const planCheck = await pool.query("SELECT id FROM coach_plans WHERE id=$1 AND user_id=$2", [
        req.params.id,
        req.userId,
      ]);
      if (!planCheck.rows.length) {
        res.status(404).json({ error: "Not found" });
        return;
      }

      const weekNum = parseInt(req.params.weekNum, 10);
      const { day, exerciseIndex, exerciseKey, name } = req.body as {
        day?: string;
        exerciseIndex?: number;
        exerciseKey?: string;
        name?: string;
      };
      if (!day?.trim() || typeof exerciseIndex !== "number" || exerciseIndex < 0) {
        res.status(400).json({ error: "day and exerciseIndex required" });
        return;
      }
      if (!exerciseKey?.trim() || !name?.trim()) {
        res.status(400).json({ error: "exerciseKey and name required" });
        return;
      }

      const schedResult = await pool.query(
        "SELECT schedule FROM coach_weekly_schedules WHERE plan_id=$1 AND week_number=$2",
        [req.params.id, weekNum],
      );
      if (!schedResult.rows.length) {
        res.status(404).json({ error: "Schedule not found" });
        return;
      }

      const existing = schedResult.rows[0].schedule as {
        schedule?: Array<{ day?: string; exercises?: Array<Record<string, unknown>> }>;
      };
      const days = Array.isArray(existing?.schedule) ? existing.schedule : [];
      const dayRow = days.find((d) => String(d.day || "") === day);
      if (!dayRow?.exercises?.length || exerciseIndex >= dayRow.exercises.length) {
        res.status(400).json({ error: "Exercise not found" });
        return;
      }

      const ex = dayRow.exercises[exerciseIndex] as Record<string, unknown>;
      dayRow.exercises[exerciseIndex] = {
        ...ex,
        exerciseKey: exerciseKey.trim(),
        name: name.trim(),
      };

      await pool.query(
        "UPDATE coach_weekly_schedules SET schedule=$3 WHERE plan_id=$1 AND week_number=$2",
        [req.params.id, weekNum, JSON.stringify(existing)],
      );
      res.json({ ok: true, schedule: existing });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Failed to swap exercise";
      res.status(500).json({ error: msg });
    }
  });

  // ── Coach: Reorder days in a schedule ────────────────────────────────────
  app.patch("/api/coach/plans/:id/schedules/:weekNum/reorder", requireAuth, async (req: AuthRequest, res) => {
    try {
      const planCheck = await pool.query("SELECT id FROM coach_plans WHERE id=$1 AND user_id=$2", [req.params.id, req.userId]);
      if (!planCheck.rows.length) { res.status(404).json({ error: "Not found" }); return; }

      const schedResult = await pool.query(
        "SELECT schedule FROM coach_weekly_schedules WHERE plan_id=$1 AND week_number=$2",
        [req.params.id, parseInt(req.params.weekNum)]
      );
      if (!schedResult.rows.length) { res.status(404).json({ error: "Schedule not found" }); return; }

      const { days } = req.body as { days: any[] };
      const existing = schedResult.rows[0].schedule;
      const updated = { ...existing, schedule: days };

      await pool.query(
        "UPDATE coach_weekly_schedules SET schedule=$3 WHERE plan_id=$1 AND week_number=$2",
        [req.params.id, parseInt(req.params.weekNum), JSON.stringify(updated)]
      );
      res.json({ ok: true });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  // ── Coach: Auto-advance (Wochenwechsel + Wochenbericht, ggf. mehrere Wochen Catch-up) ──
  app.post("/api/coach/plans/:id/auto-advance", requireAuth, async (req: AuthRequest, res) => {
    try {
      if (!resolveAiCapabilities().enabled) {
        res.status(503).json({ error: "KI ist nicht konfiguriert (kein gültiger API-Key)." });
        return;
      }
      const planId = String(req.params.id ?? "");
      const userId = req.userId!;
      const uiLocale = await getUserUiLocale(userId);

      let weeksAdvanced = 0;
      let weeklyReportGenerated = false;
      let lastReport: any = null;
      let finalNewWeek = 0;
      let stopReason: string | undefined;

      for (let guard = 0; guard < 12; guard++) {
        const planResult = await pool.query("SELECT * FROM coach_plans WHERE id=$1 AND user_id=$2", [planId, userId]);
        if (!planResult.rows.length) {
          if (weeksAdvanced === 0) res.status(404).json({ error: "Not found" });
          break;
        }
        const plan = planResult.rows[0];
        finalNewWeek = Number(plan.current_week) || 1;

        if (plan.status !== "active") {
          stopReason = "Plan not active";
          if (weeksAdvanced === 0) {
            res.json({ advanced: false, reason: stopReason });
            return;
          }
          break;
        }

        const schedResult = await pool.query(
          "SELECT * FROM coach_weekly_schedules WHERE plan_id=$1 AND week_number=$2",
          [planId, plan.current_week],
        );
        if (!schedResult.rows.length) {
          stopReason = "No current schedule";
          if (weeksAdvanced === 0) {
            res.json({ advanced: false, reason: stopReason });
            return;
          }
          break;
        }

        const currentSched = schedResult.rows[0];
        const startYmd =
          currentSched.start_date != null
            ? String(
                currentSched.start_date instanceof Date
                  ? currentSched.start_date.toISOString().split("T")[0]
                  : currentSched.start_date,
              ).split("T")[0]
            : toLocalYmd(new Date());
        const lastDayYmd = coachWeekInclusiveEnd(startYmd);
        const todayYmd = toLocalYmd(new Date());

        if (todayYmd <= lastDayYmd) {
          stopReason = "Current week still active";
          if (weeksAdvanced === 0) {
            const ms = parseLocalYmd(lastDayYmd).getTime() - parseLocalYmd(todayYmd).getTime();
            const daysLeft = Math.max(1, Math.ceil(ms / 86400000) + 1);
            res.json({ advanced: false, reason: stopReason, daysLeft });
            return;
          }
          break;
        }

        let report: any;
        const existingReport = await pool.query(
          "SELECT report FROM coach_weekly_reports WHERE plan_id=$1 AND week_number=$2",
          [planId, plan.current_week],
        );
        if (existingReport.rows.length) {
          report = existingReport.rows[0].report;
        } else {
          const endYmd = coachWeekInclusiveEnd(startYmd);

          const prevReportResult = await pool.query(
            "SELECT report FROM coach_weekly_reports WHERE plan_id=$1 AND week_number=$2",
            [planId, plan.current_week - 1],
          );
          const prevReport = prevReportResult.rows[0]?.report ?? null;

          const userRow = await pool.query(
            "SELECT measurements, goals, profile_extras FROM users WHERE id=$1",
            [userId],
          );
          const u = userRow.rows[0] || {};
          const pe =
            typeof u.profile_extras === "string"
              ? JSON.parse(u.profile_extras || "{}")
              : u.profile_extras || {};
          const profile = {
            goals: u.goals || { dailyCalories: 2400 },
            measurements: u.measurements,
            dailyActivityLog: pe.dailyActivityLog,
          };

          const gen = await generateCoachWeeklyReport({
            pool,
            plan,
            scheduleRow: {
              schedule: currentSched.schedule as Record<string, unknown>,
              start_date: currentSched.start_date,
            },
            userId,
            profile: profile as any,
            onboarding: parseCoachOnboarding(plan.onboarding_data),
            prevReport,
            uiLocale,
            callAi: (msgs) => callCoachAiForPlan(plan, msgs),
            outputLanguage: coachOutputLanguageForLocale(uiLocale === "en" ? "en" : "de"),
          });
          report = gen.report;

          await pool.query(
            "INSERT INTO coach_weekly_reports (plan_id,week_number,report) VALUES ($1,$2,$3) ON CONFLICT (plan_id,week_number) DO UPDATE SET report=$3, generated_at=NOW()",
            [planId, plan.current_week, JSON.stringify(report)],
          );
          weeklyReportGenerated = true;
        }

        const nextWeek = plan.current_week + 1;
        const existingNext = await pool.query(
          "SELECT week_number FROM coach_weekly_schedules WHERE plan_id=$1 AND week_number=$2",
          [planId, nextWeek],
        );

        if (!existingNext.rows.length) {
          const nextStartYmd = addDaysYmd(startYmd, 7);
          const userCtx = await buildUserContextForCoach({
            pool,
            userId,
            plan,
            scheduleWindow: { startYmd: nextStartYmd },
          });
          plan.onboarding_data = parseCoachOnboarding(plan.onboarding_data);
          const ob = plan.onboarding_data as Record<string, unknown>;
          const constraints = workoutConstraintsFromOnboarding(ob, { weekNumber: nextWeek });
          let nextSchedule: any;
          if (plan.type === "nutrition") {
            const gen = await generateCoachNutritionWeekWithPipeline({
              buildPrompt: (hint) => buildNutritionPrompt(plan, nextWeek, report, userCtx, hint),
              callAi: (msgs) => callCoachAi(msgs, "coach_nutrition"),
            });
            nextSchedule = gen.week;
          } else {
            const exerciseCatalog = await formatExerciseDbForCoachPromptAsync();
            const priorSched = await pool.query(
              `SELECT schedule FROM coach_weekly_schedules WHERE plan_id=$1 AND week_number=$2`,
              [planId, nextWeek - 1],
            );
            const priorKeys = extractPriorExerciseKeysFromScheduleJson(priorSched.rows[0]?.schedule);
            (userCtx as Record<string, unknown>).prior_week_exercise_keys = priorKeys;
            const gen = await generateCoachWorkoutWeekWithPipeline({
              buildPrompt: (hint) =>
                buildWorkoutPrompt(plan, nextWeek, report, undefined, userCtx, hint, exerciseCatalog, uiLocale),
              callAi: (msgs) => callCoachAi(msgs, "coach_workout"),
              constraints,
              normalizeEnvelope: normalizeCoachWorkoutEnvelope,
              ...coachPipelinePostArgs(userCtx as Record<string, unknown>, ob, priorKeys),
            });
            nextSchedule = await finalizeCoachWeekWithExerciseDb(gen.week as CoachWorkoutWeek, uiLocale);
          }

          await pool.query(
            "INSERT INTO coach_weekly_schedules (plan_id,week_number,start_date,schedule) VALUES ($1,$2,$3,$4) ON CONFLICT (plan_id,week_number) DO UPDATE SET start_date=$3, schedule=$4",
            [planId, nextWeek, nextStartYmd, JSON.stringify(nextSchedule)],
          );
        }

        await pool.query("UPDATE coach_plans SET current_week=$2, updated_at=NOW() WHERE id=$1", [planId, nextWeek]);

        weeksAdvanced += 1;
        lastReport = report;
        finalNewWeek = nextWeek;
      }

      if (weeksAdvanced === 0) {
        if (!stopReason) stopReason = "Current week still active";
        res.json({ advanced: false, reason: stopReason });
        return;
      }

      res.json({
        advanced: true,
        newWeek: finalNewWeek,
        report: lastReport,
        weeklyReportGenerated,
        weeksAdvanced,
      });
    } catch (err: any) {
      console.error("auto-advance error:", err);
      res.status(500).json({ error: err.message || "Failed to auto-advance" });
    }
  });

  // ── Coach: Latest report for dashboard ────────────────────────────────────
  app.get("/api/coach/latest-report", requireAuth, async (req: AuthRequest, res) => {
    try {
      const result = await pool.query(
        `SELECT r.*, p.discipline, p.type AS plan_type, p.id AS plan_id, p.current_week
         FROM coach_weekly_reports r
         JOIN coach_plans p ON p.id = r.plan_id
         WHERE p.user_id=$1 AND p.status='active'
         ORDER BY r.generated_at DESC LIMIT 1`,
        [req.userId]
      );
      if (!result.rows.length) { res.json(null); return; }
      res.json(result.rows[0]);
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  app.get("/api/coach/dashboard-summary", requireAuth, async (req: AuthRequest, res) => {
    try {
      const planResult = await pool.query(
        `SELECT * FROM coach_plans WHERE user_id=$1 AND status='active' ORDER BY updated_at DESC LIMIT 1`,
        [req.userId],
      );
      if (!planResult.rows.length) {
        res.json(null);
        return;
      }
      const plan = planResult.rows[0];
      const weekNumber = plan.current_week;

      const reportResult = await pool.query(
        `SELECT report FROM coach_weekly_reports WHERE plan_id=$1 AND week_number=$2`,
        [plan.id, weekNumber],
      );
      const report = (reportResult.rows[0]?.report as Record<string, unknown>) ?? null;

      const userRow = await pool.query(
        "SELECT measurements, goals, profile_extras FROM users WHERE id=$1",
        [req.userId],
      );
      const u = userRow.rows[0] || {};
      const pe =
        typeof u.profile_extras === "string"
          ? JSON.parse(u.profile_extras || "{}")
          : u.profile_extras || {};
      const profile = {
        goals: u.goals || { dailyCalories: 2400 },
        measurements: u.measurements,
        dailyActivityLog: pe.dailyActivityLog,
      };

      const factsResult = await loadWeekFactsSnapshot({
        pool,
        plan,
        weekNumber,
        userId: req.userId!,
        profile: profile as any,
        onboarding: parseCoachOnboarding(plan.onboarding_data),
      });

      const summary = buildCoachDashboardSummary({
        planId: plan.id,
        planType: plan.type,
        weekNumber,
        report,
        liveSnapshot: factsResult?.snapshot ?? null,
      });

      res.json(summary);
    } catch (err: any) {
      res.status(500).json({ error: err.message || "Failed to load dashboard summary" });
    }
  });

  // ── User weekly reports (alle Nutzer, unabhängig vom Coach-Plan) ───────────
  async function loadUserWeeklyReportRow(userId: number, weekKey: string) {
    const r = await pool.query(
      `SELECT * FROM user_weekly_reports WHERE user_id=$1 AND week_key=$2`,
      [userId, weekKey],
    );
    return r.rows[0] ?? null;
  }

  const USER_WEEKLY_REPORT_CATCHUP_WEEKS = 12;
  const USER_WEEKLY_REPORT_MAX_PER_ENSURE = 3;

  async function generateUserWeeklyReportForWeek(
    userId: number,
    weekStartYmd: string,
    weekEndYmd: string,
    weekKey: string,
    profile: ReturnType<typeof mapUser>,
    allWorkouts: ReturnType<typeof mapWorkout>[],
    allNutrition: ReturnType<typeof mapNutrition>[],
    coachPlans: { id: string; status: string; discipline: string; type: string }[],
    uiLocale: string,
  ) {
    const facts = buildUserWeekFacts({
      weekStartYmd,
      weekEndYmd,
      locale: uiLocale as "de" | "en",
      profile,
      allWorkouts,
      allNutrition,
      coachPlans,
    });
    const aiEnabled = resolveAiCapabilities().enabled;
    const gen = await generateUserWeeklyReport({
      facts,
      outputLanguage: coachOutputLanguageForLocale(uiLocale === "en" ? "en" : "de"),
      callAi: aiEnabled ? (msgs) => callCoachAi(msgs, "coach_workout") : undefined,
    });
    const z = userWeeklyReportSchema.safeParse(gen.report);
    if (!z.success) throw new Error("Report validation failed");
    const ins = await pool.query(
      `INSERT INTO user_weekly_reports (user_id, week_key, week_start, week_end, report, facts, source)
       VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
      [
        userId,
        weekKey,
        weekStartYmd,
        weekEndYmd,
        JSON.stringify(z.data),
        JSON.stringify(facts),
        gen.source,
      ],
    );
    return ins.rows[0];
  }

  app.post("/api/user-weekly-reports/ensure", requireAuth, async (req: AuthRequest, res) => {
    try {
      if (!canGenerateLastWeekReport()) {
        res.json({ ok: true, generated: false, generatedCount: 0, reason: "current_week_not_finished" });
        return;
      }

      const uiLocale = await getUserUiLocale(req.userId!);
      const [userRes, workoutsRes, nutritionRes, plansRes] = await Promise.all([
        pool.query("SELECT * FROM users WHERE id=$1", [req.userId]),
        pool.query("SELECT * FROM workouts WHERE user_id=$1", [req.userId]),
        pool.query("SELECT * FROM nutrition WHERE user_id=$1", [req.userId]),
        pool.query("SELECT id, status, discipline, type FROM coach_plans WHERE user_id=$1", [req.userId]),
      ]);
      if (!userRes.rows.length) {
        res.status(404).json({ error: "User not found" });
        return;
      }
      const profile = mapUser(userRes.rows[0]);
      const allWorkouts = workoutsRes.rows.map(mapWorkout);
      const allNutrition = nutritionRes.rows.map(mapNutrition);
      const coachPlans = plansRes.rows;

      let generatedCount = 0;
      let latestRow: Awaited<ReturnType<typeof loadUserWeeklyReportRow>> = null;

      for (let weeksAgo = 0; weeksAgo < USER_WEEKLY_REPORT_CATCHUP_WEEKS; weeksAgo++) {
        if (generatedCount >= USER_WEEKLY_REPORT_MAX_PER_ENSURE) break;
        const { weekStartYmd, weekEndYmd, weekKey } = getCompletedWeekRangeAtOffset(weeksAgo);
        const existing = await loadUserWeeklyReportRow(req.userId!, weekKey);
        if (existing) {
          if (weeksAgo === 0) latestRow = existing;
          continue;
        }
        const row = await generateUserWeeklyReportForWeek(
          req.userId!,
          weekStartYmd,
          weekEndYmd,
          weekKey,
          profile,
          allWorkouts,
          allNutrition,
          coachPlans,
          uiLocale,
        );
        generatedCount++;
        if (weeksAgo === 0) latestRow = row;
      }

      if (!latestRow) {
        const { weekKey } = getLastCompletedWeekRange();
        latestRow = await loadUserWeeklyReportRow(req.userId!, weekKey);
      }

      res.json({
        ok: true,
        generated: generatedCount > 0,
        generatedCount,
        report: latestRow ?? undefined,
      });
    } catch (err: unknown) {
      console.error("user-weekly-reports/ensure:", err);
      res.status(500).json({ error: err instanceof Error ? err.message : "ensure failed" });
    }
  });

  app.get("/api/user-weekly-reports/latest", requireAuth, async (req: AuthRequest, res) => {
    try {
      const result = await pool.query(
        `SELECT * FROM user_weekly_reports WHERE user_id=$1 ORDER BY week_start DESC LIMIT 1`,
        [req.userId],
      );
      if (!result.rows.length) {
        res.json(null);
        return;
      }
      res.json(result.rows[0]);
    } catch (err: unknown) {
      res.status(500).json({ error: err instanceof Error ? err.message : "load failed" });
    }
  });

  app.get("/api/user-weekly-reports", requireAuth, async (req: AuthRequest, res) => {
    try {
      const result = await pool.query(
        `SELECT * FROM user_weekly_reports WHERE user_id=$1 ORDER BY week_start DESC LIMIT 24`,
        [req.userId],
      );
      res.json(result.rows);
    } catch (err: unknown) {
      res.status(500).json({ error: err instanceof Error ? err.message : "load failed" });
    }
  });

  app.get("/api/user-weekly-reports/:id", requireAuth, async (req: AuthRequest, res) => {
    try {
      const result = await pool.query(
        `SELECT * FROM user_weekly_reports WHERE id=$1 AND user_id=$2`,
        [req.params.id, req.userId],
      );
      if (!result.rows.length) {
        res.status(404).json({ error: "Not found" });
        return;
      }
      res.json(result.rows[0]);
    } catch (err: unknown) {
      res.status(500).json({ error: err instanceof Error ? err.message : "load failed" });
    }
  });

  /** Zeitplaene des Nutzers auflisten. */
  app.get('/api/coach/schedules', requireAuth, asyncRoute(async (req: AuthRequest, res) => {
    const rows = await pool.query(
      'SELECT * FROM coach_schedules WHERE user_id=$1 ORDER BY created_at DESC',
      [req.userId],
    );
    res.json(rows.rows);
  }));

  /** Zeitplan pausieren/fortsetzen oder loeschen. */
  app.patch('/api/coach/schedules/:id', requireAuth, asyncRoute(async (req: AuthRequest, res) => {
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
  }));

  app.delete('/api/coach/schedules/:id', requireAuth, asyncRoute(async (req: AuthRequest, res) => {
    await pool.query('DELETE FROM coach_schedules WHERE id=$1 AND user_id=$2', [
      Number(req.params.id),
      req.userId,
    ]);
    res.json({ ok: true });
  }));


  // ── Intervals.icu: Garmin-Daten fuer den Coach ────────────────────────────
  /**
   * Mealplanner-Verbindung.
   *
   * Beide Apps haben getrennte Nutzerkonten. Statt fremder Zugangsdaten wird im
   * Mealplanner ein Kopplungscode erzeugt und hier eingetragen; der Server holt damit
   * Wochenplan und Rezepte über die Mealplanner-API. Der Code liegt in
   * `profile_extras.mealplanner` und geht nie an den Browser zurück.
   */
}

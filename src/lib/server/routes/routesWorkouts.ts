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
import { pushWorkoutToIntervals, removeWorkoutFromIntervals } from "../serverIntervals";

/**
 * Routen-Modul routesWorkouts: aus server.ts extrahiert (Phase 0). Ordnung der Registrierung bleibt in startServer erhalten.
 * Route-Gardist prueft diese Routen mit.
 */
export function registerWorkoutsRoutes(app: Express): void {
  app.get("/api/workouts", requireAuth, asyncRoute(async (req: AuthRequest, res) => {
    const result = await pool.query(
      "SELECT * FROM workouts WHERE user_id=$1 ORDER BY date DESC, created_at DESC",
      [req.userId]
    );
    const eigene = result.rows.map(mapWorkout);

    /*
     * Garmin-Aktivitäten mitgeben.
     *
     * Läufe und Fahrten, die von der Uhr kommen, stehen nicht in `workouts` —
     * sie liegen in `garmin_activities`. Ohne diesen Zusatz fehlten sie in der
     * Trainingsserie: Ein Lauf am Sonntag hätte die Serie nicht fortgeführt,
     * weil die Serie nur `workouts` kennt.
     *
     * Sie werden als Einträge mit `source: 'garmin'` geliefert. `id` ist die
     * Garmin-Activity-ID, damit sie sich von eigenen Einheiten unterscheiden
     * und nicht doppelt gezählt werden.
     */
    let garmin: Array<Record<string, unknown>> = [];
    try {
      const g = await pool.query(
        `SELECT activity_id, date, name, type, distance_m, duration_s, calories, avg_hr, max_hr
           FROM garmin_activities
          WHERE user_id = $1
          ORDER BY date DESC
          LIMIT 400`,
        [req.userId],
      );
      garmin = g.rows.map((r) => ({
        id: `garmin-${r.activity_id}`,
        date: r.date,
        name: String(r.name ?? '') || String(r.type ?? 'Aktivität'),
        type: String(r.type ?? 'other'),
        duration_min: r.duration_s ? Math.round(Number(r.duration_s) / 60) : null,
        distance_km: r.distance_m ? Math.round((Number(r.distance_m) / 1000) * 100) / 100 : null,
        calories: r.calories ?? null,
        avg_hr: r.avg_hr ?? null,
        max_hr: r.max_hr ?? null,
        /** Kennzeichnet die Herkunft — die Oberfläche kann das anzeigen. */
        source: 'garmin',
      }));
    } catch {
      /* Tabelle fehlt (Garmin nie verbunden) — dann bleibt es bei den eigenen. */
    }

    res.json([...eigene, ...garmin]);
  }));

  /**
   * Prüft, ob eine Übung in der ExerciseDB existiert.
   *
   * Tims Vorgabe: In ein Training dürfen nur Übungen, die auch in ExerciseDB zu
   * finden sind — sonst entstehen Einheiten mit Übungen, die es in der Datenbank
   * nicht gibt und für die es keine Erklärung, kein Video und keinen Verlauf gibt.
   *
   * Ist ExerciseDB nicht konfiguriert (kein Abo), wird NICHT blockiert: dann ist
   * der lokale Katalog die Quelle und die Prüfung würde jede Eingabe abweisen.
   */
  const exerciseExistiertInDb = async (
    name: string,
    key?: string,
  ): Promise<{ ok: boolean; treffer?: { id: string; name: string }; grund?: string }> => {
    if (!isExerciseDbConfigured()) return { ok: true };

    const suchbegriff = String(name ?? '').trim();
    if (!suchbegriff) return { ok: false, grund: 'Übung ohne Namen' };

    // Catalog-Key (edb_…) zuerst direkt auflösen — das ist der sichere Weg.
    if (key && isExerciseDbCatalogKey(key)) {
      try {
        const direkt = await fetchExerciseDbById(key.replace(/^edb_/, ''));
        if (direkt) return { ok: true, treffer: { id: direkt.exerciseId ?? '', name: direkt.name } };
      } catch {
        /* unten weiter mit der Namenssuche */
      }
    }

    try {
      const treffer = await searchExerciseDbByName(suchbegriff, 5);
      if (treffer.length > 0) {
        return {
          ok: true,
          treffer: { id: treffer[0].exerciseId ?? '', name: treffer[0].name },
        };
      }
      return {
        ok: false,
        grund: `„${suchbegriff}" ist in der ExerciseDB nicht zu finden.`,
      };
    } catch (e) {
      // Bei einem API-Fehler nicht blockieren — sonst kann Tim nichts speichern,
      // nur weil RapidAPI gerade nicht antwortet.
      console.warn('[exercises] DB-Pruefung fehlgeschlagen:', e);
      return { ok: true };
    }
  };

/**
 * Sucht eine Übung mit abnehmender Strenge, bis ein Treffer kommt.
 *
 * Reihenfolge (bewusst von genau nach grob):
 *   1. Exakter Name.
 *   2. Einzelne Wörter des Namens (das längste zuerst) — findet „Bankdrücken"
 *      über „drücken" oder „Bench Press" über „bench".
 *   3. Muskelgruppe aus dem Namen ableiten („Kniebeuge" → Beine) und dort suchen.
 *   4. Erster Buchstabe des Namens als letzter Ausweg.
 *
 * Ohne diese Kette würde ein vom Coach erfundener Name den ganzen Plan
 * blockieren, obwohl es fachlich eine passende Übung gibt.
 */
/**
 * Sucht eine Übung mit abnehmender Strenge — aber prüft jeden Treffer auf Relevanz.
 *
 * Der Fehler im ersten Anlauf: ohne Relevanzprüfung liefert die Namenssuche bei
 * einem unbekannten Begriff irgendetwas zurück. „Bankdrücken schräg" wurde so zu
 * „Step-up on Chair" — formal ein Treffer, fachlich Unsinn.
 *
 * Jetzt muss der Treffer mindestens ein bedeutungstragendes Wort mit der Suche
 * teilen (oder über die deutsche Übersetzungstabelle zustande kommen). Findet sich
 * nichts Passendes, kommt `null` zurück und die Übung wird ausgelassen.
 */
async function findeUebungMitFallback(
  name: string,
  koerperteil?: string,
): Promise<{ key: string; name: string } | null> {
  const roh = String(name ?? '').trim();
  if (!roh) return null;

  /** Wörter, die nichts unterscheiden. */
  const STOPP = new Set([
    'mit', 'und', 'oder', 'der', 'die', 'das', 'dem', 'den', 'ein', 'eine', 'einer',
    'auf', 'im', 'in', 'am', 'an', 'zu', 'von', 'fuer', 'für', 'the', 'with', 'and',
    'machine', 'maschine', 'gerät', 'geraet', 'übung', 'uebung', 'exercise',
  ]);
  const woerter = (t: string) =>
    t
      .toLowerCase()
      .split(/[^a-zäöüß0-9]+/)
      .filter((w) => w.length >= 4 && !STOPP.has(w));

  const suchWoerter = woerter(roh);
  const uebersetztFrueh = uebersetzeDeutschenNamen(roh);
  const uebersetzteWoerter = uebersetztFrueh ? woerter(uebersetztFrueh) : [];

  /**
   * Teilt der Kandidat ein bedeutungstragendes Wort mit der Suche?
   *
   * Verglichen wird gegen BEIDE Wortlisten — die deutsche und, falls vorhanden,
   * die englische Übersetzung. Sonst findet „Bankdrücken schräg" den Treffer
   * „Dumbbell Incline Bench Press" nicht: die eine Seite ist deutsch, die andere
   * englisch, und es gibt keine gemeinsame Zeichenkette.
   */
  const passt = (kandidat: string): boolean => {
    const kandidatWoerter = new Set(woerter(kandidat));
    return (
      suchWoerter.some((w) => kandidatWoerter.has(w)) ||
      uebersetzteWoerter.some((w) => kandidatWoerter.has(w))
    );
  };

  /*
   * Reihenfolge von genau nach grob. Wichtig: die deutsche Übersetzung kommt
   * VOR den Einzelwörtern, sonst gewinnt „schräg" gegen „Bankdrücken".
   */
  const versuche: Array<{ suche: string }> = [];
  versuche.push({ suche: roh });
  if (uebersetztFrueh) versuche.push({ suche: uebersetztFrueh });

  // Einzelne Wörter, längste zuerst.
  for (const wort of [...suchWoerter].sort((a, b) => b.length - a.length)) {
    versuche.push({ suche: wort });
  }

  for (const v of versuche) {
    try {
      const treffer = await searchExerciseDbByName(v.suche, 10);
      // Ersten Kandidaten nehmen, der die Relevanzprüfung besteht.
      for (const k of treffer) {
        if (passt(k.name)) return { key: k.key, name: k.name };
      }
    } catch {
      /* nächster Versuch */
    }
  }

  // Letzte Stufe: über den Körperteil, aber nur mit Relevanzprüfung.
  if (koerperteil) {
    try {
      const liste = await fetchExerciseDbByBodyPart(koerperteil, 20);
      for (const k of liste) {
        if (passt(k.name)) return { key: k.key, name: k.name };
      }
    } catch {
      /* aufgeben */
    }
  }

  return null;
}

/**
 * Deutsche Übungsnamen auf englische Katalogbegriffe abbilden.
 * Der Coach schreibt deutsch, die ExerciseDB ist englisch.
 */
const DEUTSCH_ENGLISCH: Array<[RegExp, string]> = [
  [/bankdr(ü|ue)cken/i, 'bench press'],
  [/schr(ä|ae)gbank/i, 'incline bench press'],
  [/kniebeuge|kniebeugen/i, 'squat'],
  [/kreuzheben/i, 'deadlift'],
  [/schulterdr(ü|ue)cken|(ü|ue)berkopfdr(ü|ue)cken/i, 'shoulder press'],
  [/rudern/i, 'row'],
  [/klimmzug|klimmz(ü|ue)ge/i, 'chin up'],
  [/liegest(ü|ue)tz/i, 'push up'],
  [/dips?$/i, 'dip'],
  [/latzug/i, 'pulldown'],
  [/seitheben/i, 'lateral raise'],
  [/beinpresse/i, 'leg press'],
  [/beinstrecker/i, 'leg extension'],
  [/beinbeuger|beincurl/i, 'leg curl'],
  [/wadenheben/i, 'calf raise'],
  [/bizeps/i, 'biceps curl'],
  [/trizeps/i, 'triceps'],
  [/ausfallschritt/i, 'lunge'],
  [/plank|unterarmst(ü|ue)tz/i, 'plank'],
  [/crunches?/i, 'crunch'],
  [/h(ü|ue)ftheben/i, 'hip thrust'],
  [/good ?morning/i, 'good morning'],
  [/shrug|schulterheben/i, 'shrug'],
  [/goblet/i, 'goblet squat'],
  [/bulgarian|bulgarisch/i, 'bulgarian split squat'],
];

function uebersetzeDeutschenNamen(name: string): string | null {
  for (const [muster, englisch] of DEUTSCH_ENGLISCH) {
    if (muster.test(name)) return englisch;
  }
  return null;
}

  app.post("/api/workouts", requireAuth, async (req: AuthRequest, res) => {
    /* Robustheits-Fix (Route-Smoke-Test): Fehler muessen antworten, nicht haengen. */
    try {
    const {
      name,
      type,
      subtype,
      duration,
      caloriesBurned,
      date,
      exercises,
      notes,
      shared,
      sessionRpe,
      coachSessionMeta,
      coachSessionFeedback,
      cardioSessionFeedback,
    } = req.body;

    // Muss veraenderbar sein: unbekannte Uebungen werden ersetzt bzw. entfernt.
    let uebungsEingabe = exercises;

    /*
     * Uebungen gegen die ExerciseDB pruefen — und unbekannte AUTOMATISCH ersetzen.
     *
     * Tims Vorgabe: nicht blockieren, sondern aehnliche Uebungen suchen, bis ein
     * Treffer da ist. Ein vom Coach erfundener Name soll den Plan nicht kippen:
     * die Uebung wird auf den naechstbesten echten Eintrag umgeschrieben und der
     * Austausch in der Antwort gemeldet, damit man sieht, was geaendert wurde.
     */
    const uebungsListe = Array.isArray(exercises) ? (exercises as Array<Record<string, unknown>>) : [];
    const ersetzt: Array<{ von: string; auf: string; key: string }> = [];
    if (uebungsListe.length > 0 && isExerciseDbConfigured()) {
      for (const ue of uebungsListe) {
        const ueName = String(ue.name ?? '');
        const ueKey = typeof ue.exerciseKey === 'string' ? ue.exerciseKey : undefined;
        const geprueft = await exerciseExistiertInDb(ueName, ueKey);
        if (geprueft.ok) {
          // Key nachziehen, falls nur der Name bekannt war — sonst kein Video/Verlauf.
          if (!ueKey && geprueft.treffer?.id) {
            ue.exerciseKey = geprueft.treffer.id.startsWith('edb_')
              ? geprueft.treffer.id
              : `edb_${geprueft.treffer.id}`;
          }
          continue;
        }

        // Kein Treffer: aehnliche Uebung suchen, bis eine existiert.
        const ersatz = await findeUebungMitFallback(
          ueName,
          typeof ue.bodyPart === 'string' ? ue.bodyPart : undefined,
        );
        if (ersatz) {
          ue.name = ersatz.name;
          ue.exerciseKey = ersatz.key;
          ersetzt.push({ von: ueName, auf: ersatz.name, key: ersatz.key });
          console.log(`[exercises] "${ueName}" ersetzt durch "${ersatz.name}"`);
        } else {
          // Wirklich nichts gefunden: Uebung entfernen statt den Plan zu blockieren.
          ue.__entfernen = true;
          ersetzt.push({ von: ueName, auf: '', key: '' });
          console.warn(`[exercises] "${ueName}" hat keinen Treffer — Uebung wird entfernt`);
        }
      }

      // Uebungen ohne Treffer aus der Liste nehmen (sonst steht eine leere Uebung drin).
      const bereinigt = uebungsListe.filter((ue) => !ue.__entfernen);
      for (const ue of bereinigt) delete ue.__entfernen;
      uebungsEingabe = bereinigt;
    }

    const result = await pool.query(
      `INSERT INTO workouts (user_id,name,type,subtype,duration,calories_burned,date,exercises,notes,shared,session_rpe,coach_session_meta,coach_session_feedback,cardio_session_feedback)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12::jsonb,$13,$14::jsonb) RETURNING id`,
      [
        req.userId,
        name,
        type,
        subtype,
        duration || 0,
        caloriesBurned || 0,
        date || new Date().toISOString().split("T")[0],
        JSON.stringify(uebungsEingabe || []),
        notes,
        shared || false,
        typeof sessionRpe === "number" ? Math.min(10, Math.max(1, Math.round(sessionRpe))) : null,
        coachSessionMeta ? JSON.stringify(coachSessionMeta) : null,
        coachSessionFeedback || null,
        cardioSessionFeedback ? JSON.stringify(cardioSessionFeedback) : null,
      ],
    );
    const newId = result.rows[0].id;
    // Direkt nach Intervals (Garmin) übertragen — Fehler dürfen das Speichern nicht kippen.
    let intervals: unknown = null;
    try {
      intervals = await pushWorkoutToIntervals(req.userId!, String(newId));
    } catch (e) {
      intervals = { error: e instanceof Error ? e.message : String(e) };
      console.warn("[intervals] Workout-Upload:", e);
    }
    res.json({ id: newId, intervals });
    } catch (err) {
      console.error("POST /api/workouts:", err);
      res.status(400).json({ error: "invalid-request" });
    }
  });

  app.put("/api/workouts/:id", requireAuth, asyncRoute(async (req: AuthRequest, res) => {
    const { name, duration, caloriesBurned, exercises, notes, shared, sessionRpe } = req.body;
    await pool.query(
      `UPDATE workouts SET name=$2,duration=$3,calories_burned=$4,exercises=$5,notes=$6,shared=$7,session_rpe=$8,updated_at=NOW()
       WHERE id=$1 AND user_id=$9`,
      [
        req.params.id,
        name,
        duration,
        caloriesBurned,
        JSON.stringify(exercises || []),
        notes,
        shared,
        typeof sessionRpe === "number" ? Math.min(10, Math.max(1, Math.round(sessionRpe))) : null,
        req.userId,
      ]
    );
    // Geänderte Einheit: gleichen Termin bei Intervals überschreiben (kein Duplikat).
    let intervals: unknown = null;
    try {
      intervals = await pushWorkoutToIntervals(req.userId!, String(req.params.id));
    } catch (e) {
      intervals = { error: e instanceof Error ? e.message : String(e) };
      console.warn("[intervals] Workout-Update:", e);
    }
    res.json({ ok: true, intervals });
  }));

  app.delete("/api/workouts/:id", requireAuth, asyncRoute(async (req: AuthRequest, res) => {
    // Vor dem Löschen den Intervals-Termin entfernen, sonst bleibt er auf der Uhr stehen.
    let intervals: unknown = null;
    try {
      const row = await pool.query(
        "SELECT intervals_event_id FROM workouts WHERE id=$1 AND user_id=$2",
        [req.params.id, req.userId],
      );
      await removeWorkoutFromIntervals(req.userId!, row.rows[0]?.intervals_event_id);
      intervals = { removed: Boolean(row.rows[0]?.intervals_event_id) };
    } catch (e) {
      intervals = { error: e instanceof Error ? e.message : String(e) };
      console.warn("[intervals] Workout-Delete:", e);
    }
    await pool.query("DELETE FROM workouts WHERE id=$1 AND user_id=$2", [req.params.id, req.userId]);
    res.json({ ok: true, intervals });
  }));

  app.get("/api/workout-session-draft", requireAuth, asyncRoute(async (req: AuthRequest, res) => {
    const cur = await pool.query("SELECT profile_extras FROM users WHERE id=$1", [req.userId]);
    const extras =
      typeof cur.rows[0]?.profile_extras === "string"
        ? JSON.parse(cur.rows[0].profile_extras || "{}")
        : cur.rows[0]?.profile_extras || {};
    res.json(extras.workoutSessionDraft ?? null);
  }));

  app.put("/api/workout-session-draft", requireAuth, asyncRoute(async (req: AuthRequest, res) => {
    const cur = await pool.query("SELECT profile_extras FROM users WHERE id=$1", [req.userId]);
    const prev =
      typeof cur.rows[0]?.profile_extras === "string"
        ? JSON.parse(cur.rows[0].profile_extras || "{}")
        : cur.rows[0]?.profile_extras || {};
    const merged = { ...prev, workoutSessionDraft: req.body };
    await pool.query("UPDATE users SET profile_extras=$2::jsonb,updated_at=NOW() WHERE id=$1", [
      req.userId,
      JSON.stringify(merged),
    ]);
    res.json({ ok: true });
  }));

  app.delete("/api/workout-session-draft", requireAuth, asyncRoute(async (req: AuthRequest, res) => {
    const cur = await pool.query("SELECT profile_extras FROM users WHERE id=$1", [req.userId]);
    const prev =
      typeof cur.rows[0]?.profile_extras === "string"
        ? JSON.parse(cur.rows[0].profile_extras || "{}")
        : cur.rows[0]?.profile_extras || {};
    const { workoutSessionDraft: _d, ...rest } = prev as Record<string, unknown>;
    await pool.query("UPDATE users SET profile_extras=$2::jsonb,updated_at=NOW() WHERE id=$1", [
      req.userId,
      JSON.stringify(rest),
    ]);
    res.json({ ok: true });
  }));

  app.get("/api/workout-session-draft/recoverable", requireAuth, asyncRoute(async (req: AuthRequest, res) => {
    const cur = await pool.query("SELECT profile_extras FROM users WHERE id=$1", [req.userId]);
    const extras =
      typeof cur.rows[0]?.profile_extras === "string"
        ? JSON.parse(cur.rows[0].profile_extras || "{}")
        : cur.rows[0]?.profile_extras || {};
    const draft = extras.workoutSessionDraft ?? null;
    const workoutsResult = await pool.query(
      "SELECT * FROM workouts WHERE user_id=$1 ORDER BY date DESC, created_at DESC",
      [req.userId],
    );
    const workouts = workoutsResult.rows.map(mapWorkout);
    const recovery = assessRecoverableSessionDraft(draft, workouts);
    if (!recovery) {
      res.json({ recoverable: false });
      return;
    }
    res.json({
      recoverable: true,
      label: recovery.label,
      dayKey: recovery.dayKey,
      durationMinutes: recovery.durationMinutes,
      completedSetCount: recovery.completedSetCount,
      isCoachSource: recovery.isCoachSource,
    });
  }));

  app.post("/api/workouts/recover-session-draft", requireAuth, asyncRoute(async (req: AuthRequest, res) => {
    const cur = await pool.query("SELECT profile_extras FROM users WHERE id=$1", [req.userId]);
    const prev =
      typeof cur.rows[0]?.profile_extras === "string"
        ? JSON.parse(cur.rows[0].profile_extras || "{}")
        : cur.rows[0]?.profile_extras || {};
    const draft = prev.workoutSessionDraft ?? null;
    const workoutsResult = await pool.query(
      "SELECT * FROM workouts WHERE user_id=$1 ORDER BY date DESC, created_at DESC",
      [req.userId],
    );
    const workouts = workoutsResult.rows.map(mapWorkout);
    const recovery = assessRecoverableSessionDraft(draft, workouts);
    if (!recovery) {
      res.status(404).json({ error: "not_recoverable" });
      return;
    }
    const coachPlanId =
      typeof req.body?.coachPlanId === "string" ? req.body.coachPlanId : undefined;
    const weekNumber =
      typeof req.body?.weekNumber === "number" ? req.body.weekNumber : undefined;
    const payload = buildWorkoutFromRecoverableDraft(recovery, String(req.userId), {
      coachPlanId,
      weekNumber,
    });
    const result = await pool.query(
      `INSERT INTO workouts (user_id,name,type,subtype,duration,calories_burned,date,exercises,notes,shared,session_rpe,coach_session_meta,coach_session_feedback,cardio_session_feedback)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12::jsonb,$13,$14::jsonb) RETURNING id`,
      [
        req.userId,
        payload.name,
        payload.type,
        payload.subtype ?? null,
        payload.duration || 0,
        payload.caloriesBurned || 0,
        payload.date || new Date().toISOString().split("T")[0],
        JSON.stringify(payload.exercises || []),
        payload.notes ?? null,
        false,
        typeof payload.sessionRpe === "number" ? Math.min(10, Math.max(1, Math.round(payload.sessionRpe))) : null,
        payload.coachSessionMeta ? JSON.stringify(payload.coachSessionMeta) : null,
        null,
        payload.cardioSessionFeedback ? JSON.stringify(payload.cardioSessionFeedback) : null,
      ],
    );
    const { workoutSessionDraft: _d, ...rest } = prev as Record<string, unknown>;
    await pool.query("UPDATE users SET profile_extras=$2::jsonb,updated_at=NOW() WHERE id=$1", [
      req.userId,
      JSON.stringify(rest),
    ]);
    res.json({ id: result.rows[0].id, recovered: true });
  }));

  // ── Workout Templates ─────────────────────────────────────────────────────
  app.get("/api/workout-templates", requireAuth, asyncRoute(async (req: AuthRequest, res) => {
    const result = await pool.query(
      "SELECT * FROM workout_templates WHERE user_id=$1 ORDER BY created_at DESC",
      [req.userId]
    );
    res.json(result.rows.map(mapTemplate));
  }));

  app.post("/api/workout-templates", requireAuth, async (req: AuthRequest, res) => {
    try {
      const { name, type, templateMode, exercises, weekPlan } = req.body;
      const result = await pool.query(
        "INSERT INTO workout_templates (user_id,name,type,template_mode,exercises,week_plan) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id",
        [req.userId, name, type, templateMode || 'workout', JSON.stringify(exercises || []), weekPlan ? JSON.stringify(weekPlan) : null]
      );
      res.json({ id: result.rows[0].id });
    } catch (err) {
      console.error("POST /api/workout-templates:", err);
      res.status(400).json({ error: "invalid-request" });
    }
  });

  app.put("/api/workout-templates/:id", requireAuth, asyncRoute(async (req: AuthRequest, res) => {
    const { name, type, templateMode, exercises, weekPlan } = req.body;
    await pool.query(
      "UPDATE workout_templates SET name=$2,type=$3,template_mode=$4,exercises=$5,week_plan=$6 WHERE id=$1 AND user_id=$7",
      [req.params.id, name, type, templateMode || 'workout', JSON.stringify(exercises || []), weekPlan ? JSON.stringify(weekPlan) : null, req.userId]
    );
    res.json({ ok: true });
  }));

  app.delete("/api/workout-templates/:id", requireAuth, asyncRoute(async (req: AuthRequest, res) => {
    await pool.query("DELETE FROM workout_templates WHERE id=$1 AND user_id=$2", [req.params.id, req.userId]);
    res.json({ ok: true });
  }));

  // ── Nutrition ─────────────────────────────────────────────────────────────
}

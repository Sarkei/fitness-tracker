/**
 * Widgets und dauerhafte Benachrichtigung auf Android.
 *
 * Die APK ist eine Trusted Web Activity: dort läuft kein eigener Code, also
 * kann ein Widget (AppWidgetProvider) nicht aus dem Web heraus entstehen. Das
 * Android-Modul in `twa/` liest deshalb direkt hier — ohne Sitzung, denn ein
 * Widget läuft, während niemand angemeldet ist.
 *
 * Auth-Weg: die App erzeugt einen sechsstelligen Kopplungscode, das Widget
 * tippt ihn einmal ein und bekommt dafür ein Geräte-Token. Das Token ist
 * widerrufbar, steht nur als SHA-256 in der Datenbank und hat kein Ablaufdatum,
 * weil ein Widget sonst irgendwann stillschweigend aufhört.
 *
 * Alle Zeitangaben sind Berliner Wandzeit. Der Server läuft in UTC; die
 * Fastenlogik in `src/lib/fasting.ts` rechnet aber mit Ortszeit des Geräts.
 * Deshalb wird jeder Zeitpunkt vor der Rechnung in die Berliner Wanduhr
 * verschoben (gleicher Anker-Tag für alle Werte, damit Differenzen stimmen).
 */

import { Router, type NextFunction, type Request, type Response } from "express";
import { createHash, randomBytes, randomInt } from "node:crypto";
import { completeMealAnalysis } from "../aiProviders";
import { fastingStatus, formatClock, isValidPlan, planLabel, type FastingPlan } from "../src/lib/fasting";
import { resolveBarcodeForApi } from "../src/lib/nutrition/nutritionRoutes";
import { kcalBudgetAus } from "../src/lib/widgetBudget";

type Abfrage = <T = Record<string, unknown>>(
  text: string,
  values?: unknown[],
) => Promise<{ rows: T[]; rowCount: number | null }>;

type Pool = { query: Abfrage };

/** Ziele, die die App auch benutzt (Heute-Seite). */
const ZIEL_KCAL = 2400;
const ZIEL_PROTEIN = 180;
const ZIEL_KARBEN = 240;
const ZIEL_FETT = 80;
const ZIEL_WASSER = 2000;
const ZIEL_SCHRITTE = 8000;

/** Obergrenze für ein Foto aus der Schnell-Erfassung (Base64, ~6 MB Bild). */
const BILD_MAX = 8_000_000;

const KODE_MINUTEN = 10;

/** Tabellen. Idempotent, wird beim Start von `initDb` aufgerufen. */
export async function ensureWidgetSchema(pool: Pool): Promise<void> {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS widget_geraete (
      id          SERIAL PRIMARY KEY,
      user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      token_hash  TEXT NOT NULL UNIQUE,
      name        TEXT NOT NULL DEFAULT 'Android',
      created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      last_seen   TIMESTAMPTZ,
      revoked_at  TIMESTAMPTZ
    )
  `);
  await pool.query(`CREATE INDEX IF NOT EXISTS idx_widget_geraete_user ON widget_geraete (user_id)`);
  await pool.query(`
    CREATE TABLE IF NOT EXISTS widget_kodes (
      code       TEXT PRIMARY KEY,
      user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      expires_at TIMESTAMPTZ NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);
}

/* ─── Zeit in Berliner Wandzeit ──────────────────────────────────────────── */

/**
 * Verschiebt einen echten Zeitpunkt so, dass `getHours()` die Berliner Uhrzeit
 * liefert. Der Tag ist für alle Werte derselbe Anker (2000-01-01), damit
 * Differenzen und Vergleiche in sich stimmen.
 */
function berlinWand(zeit: Date): Date {
  const teile = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/Berlin",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).formatToParts(zeit);
  const wert = (art: string) => Number(teile.find((t) => t.type === art)?.value ?? "0");
  return new Date(2000, 0, 1, wert("hour") % 24, wert("minute"), wert("second"));
}

/** Wandzeit als ISO-String ohne Zeitzone — `new Date(...)` liest ihn als Ortszeit. */
function wandIso(d: Date): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
}

/** Heutiges Datum in Berlin als `YYYY-MM-DD`. */
function berlinHeute(zeit: Date = new Date()): string {
  return zeit.toLocaleDateString("sv-SE", { timeZone: "Europe/Berlin" });
}

/** Ganze Tage zwischen zwei `YYYY-MM-DD` (b - a). */
function tageZwischen(a: string, b: string): number {
  const [ay, am, ad] = a.split("-").map(Number);
  const [by, bm, bd] = b.split("-").map(Number);
  const ms = Date.UTC(by, (bm ?? 1) - 1, bd ?? 1) - Date.UTC(ay, (am ?? 1) - 1, ad ?? 1);
  return Math.round(ms / 86400000);
}

/* ─── Zustand ────────────────────────────────────────────────────────────── */

type FastenBlock = {
  aktiv: boolean;
  label: string | null;
  phase: "fasting" | "eating" | null;
  phaseText: string | null;
  restSekunden: number;
  fortschritt: number;
  bisUhr: string | null;
  serie: number;
};

type ErholungBlock = {
  schlafMinuten: number;
  schlafScore: number;
  readiness: number;
  readinessText: string;
  hrv: number;
  ruhepuls: number;
  stand: string | null;
};

type StatusAntwort = {
  stand: string;
  fasten: FastenBlock;
  heute: {
    kcal: number;
    kcalZiel: number;
    /** Was als Budget gilt: Garmins Verbrauch, sonst das Profilziel (wie „Heute"). */
    kcalBudget: number;
    budgetQuelle: "garmin" | "ziel";
    protein: number;
    proteinZiel: number;
    carbs: number;
    carbsZiel: number;
    fat: number;
    fatZiel: number;
    schritte: number;
    schritteZiel: number;
  };
  wasser: { ml: number; ziel: number };
  erholung: ErholungBlock;
};

/** Eine geschätzte Mahlzeit, wie sie das Erfassungs-Fenster zeigt. */
export type EssensSchaetzung = {
  name: string;
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
  quelle: string;
  menge: string | null;
};

type ProfilZeile = {
  goals?: unknown;
  profile_extras?: unknown;
};

function alsObjekt(wert: unknown): Record<string, unknown> {
  if (!wert) return {};
  if (typeof wert === "string") {
    try {
      return JSON.parse(wert) as Record<string, unknown>;
    } catch {
      return {};
    }
  }
  return wert as Record<string, unknown>;
}

/** Fastenstand aus dem Plan am Profil — dieselbe Rechnung wie auf „Heute". */
export function fastenAusGoals(goals: Record<string, unknown>, jetzt: Date = new Date()): FastenBlock {
  const roh = goals.fasting as (Partial<FastingPlan> & { umschaltung?: { phase: "fasting" | "eating"; seit: string } | null }) | undefined;
  if (!roh || !isValidPlan(roh) || goals.fastingEnabled === false) {
    return {
      aktiv: false,
      label: null,
      phase: null,
      phaseText: null,
      restSekunden: 0,
      fortschritt: 0,
      bisUhr: null,
      serie: 0,
    };
  }

  const plan = roh as FastingPlan;
  const jetztWand = berlinWand(jetzt);
  const planWand: FastingPlan = {
    ...plan,
    umschaltung: plan.umschaltung?.seit
      ? { phase: plan.umschaltung.phase, seit: wandIso(berlinWand(new Date(plan.umschaltung.seit))) }
      : null,
  };

  const st = fastingStatus(planWand, jetztWand);
  const gespeichert = String(goals.fastingSince ?? "").slice(0, 10);
  const serie = /^\d{4}-\d{2}-\d{2}$/.test(gespeichert)
    ? Math.max(1, tageZwischen(gespeichert, berlinHeute(jetzt)) + 1)
    : 0;

  return {
    aktiv: true,
    label: planLabel(plan),
    phase: st.phase,
    phaseText: st.phase === "fasting" ? "Fastenzeit" : "Essensfenster",
    restSekunden: Math.max(0, Math.round(st.remainingMinutes * 60)),
    fortschritt: Math.round(Math.min(1, Math.max(0, st.progress)) * 1000) / 1000,
    bisUhr: formatClock(st.phaseEnd),
    serie,
  };
}

/** Garmins Stufen in knappe Worte — dieselbe Einordnung wie auf der Wellness-Seite. */
function readinessWort(level: string | null): string {
  const l = String(level ?? "").toUpperCase();
  if (l.includes("PRIME") || l.includes("HIGH")) return "bereit";
  if (l.includes("MODERATE")) return "normal";
  if (l.includes("LOW")) return "erholen";
  if (l.includes("POOR")) return "ruhen";
  return "";
}

type ErholungZeile = {
  date: string;
  sleep_secs: number | null;
  sleep_score: number | null;
  readiness: number | null;
  readiness_level: string | null;
  hrv: number | null;
  resting_hr: number | null;
};

/**
 * Schlaf und Readiness der letzten Nächte.
 *
 * Garmin legt die Nacht je nach Uhr auf den Vortag oder auf heute — deshalb
 * werden vier Tage gelesen und der jeweils jüngste Wert mit Daten genommen.
 * Fehlt die Tabelle (alte Installation), bleibt der Block leer.
 */
async function erholungLesen(pool: Pool, userId: number, heute: string): Promise<ErholungBlock> {
  const leer: ErholungBlock = {
    schlafMinuten: 0,
    schlafScore: 0,
    readiness: 0,
    readinessText: "",
    hrv: 0,
    ruhepuls: 0,
    stand: null,
  };
  let zeilen: ErholungZeile[] = [];
  try {
    const r = await pool.query<ErholungZeile>(
      `SELECT date::text AS date, sleep_secs, sleep_score, readiness, readiness_level, hrv, resting_hr
         FROM garmin_days
        WHERE user_id=$1 AND date >= $2::date - INTERVAL '4 days'
        ORDER BY date DESC
        LIMIT 5`,
      [userId, heute],
    );
    zeilen = r.rows;
  } catch {
    return leer;
  }
  if (zeilen.length === 0) return leer;

  const mitSchlaf = zeilen.find((z) => Number(z.sleep_secs ?? 0) > 0) ?? null;
  const mitReadiness = zeilen.find((z) => z.readiness != null) ?? null;
  const quelle = mitReadiness ?? mitSchlaf ?? zeilen[0];

  return {
    schlafMinuten: Math.round(Number(mitSchlaf?.sleep_secs ?? 0) / 60),
    schlafScore: Number(mitSchlaf?.sleep_score ?? 0) || 0,
    readiness: Number(mitReadiness?.readiness ?? 0) || 0,
    readinessText: readinessWort(mitReadiness?.readiness_level ?? null),
    hrv: Number(quelle.hrv ?? 0) || 0,
    ruhepuls: Number(quelle.resting_hr ?? 0) || 0,
    stand: quelle.date ? String(quelle.date).slice(0, 10) : null,
  };
}

/** Tageszeit → Mahlzeit, wie `mahlzeitJetzt` in der App (Berliner Uhr). */
function mahlzeitJetzt(zeit: Date = new Date()): string {
  const stunde = Number(
    new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Berlin", hour: "2-digit", hour12: false }).format(zeit),
  );
  if (stunde < 10) return "breakfast";
  if (stunde < 15) return "lunch";
  if (stunde < 21) return "dinner";
  return "snack";
}

/** Alles, was ein Widget ohne geöffnete App braucht. */
export async function widgetStatus(pool: Pool, userId: number): Promise<StatusAntwort> {
  const heute = berlinHeute();

  const profil = await pool.query<ProfilZeile>("SELECT goals, profile_extras FROM users WHERE id=$1", [userId]);
  const goals = alsObjekt(profil.rows[0]?.goals);
  const extras = alsObjekt(profil.rows[0]?.profile_extras);

  const fasten = fastenAusGoals(goals, new Date());

  const essen = await pool.query<{ kcal: number; protein: number; carbs: number; fat: number }>(
    `SELECT COALESCE(SUM(calories),0)::float AS kcal,
            COALESCE(SUM(protein),0)::float  AS protein,
            COALESCE(SUM(carbs),0)::float    AS carbs,
            COALESCE(SUM(fat),0)::float      AS fat
       FROM nutrition WHERE user_id=$1 AND date=$2`,
    [userId, heute],
  );

  let schritte = 0;
  let verbraucht = 0;
  try {
    const g = await pool.query<{ steps: number | null; total_kcal: number | null }>(
      `SELECT steps, total_kcal
         FROM garmin_days WHERE user_id=$1 AND date=$2 LIMIT 1`,
      [userId, heute],
    );
    schritte = Number(g.rows[0]?.steps ?? 0) || 0;
    verbraucht = Number(g.rows[0]?.total_kcal ?? 0) || 0;
  } catch {
    /* Garmin-Tabelle fehlt in alten Installationen — Schritte und Verbrauch bleiben 0. */
  }

  const wasserLog = alsObjekt(extras.dailyWaterLog);
  const wasserMl = Number(wasserLog[heute] ?? 0) || 0;

  const ziele = goals as {
    dailyCalories?: number;
    macros?: { protein?: number; carbs?: number; fat?: number };
    dailyWater?: number;
    dailySteps?: number;
  };

  const zielKcal = Number(ziele.dailyCalories) || ZIEL_KCAL;
  const budget = kcalBudgetAus(verbraucht, zielKcal);

  return {
    stand: new Date().toISOString(),
    fasten,
    heute: {
      kcal: Math.round(Number(essen.rows[0]?.kcal ?? 0)),
      kcalZiel: zielKcal,
      kcalBudget: budget.budget,
      budgetQuelle: budget.quelle,
      protein: Math.round(Number(essen.rows[0]?.protein ?? 0)),
      proteinZiel: Number(ziele.macros?.protein) || ZIEL_PROTEIN,
      carbs: Math.round(Number(essen.rows[0]?.carbs ?? 0)),
      carbsZiel: Number(ziele.macros?.carbs) || ZIEL_KARBEN,
      fat: Math.round(Number(essen.rows[0]?.fat ?? 0)),
      fatZiel: Number(ziele.macros?.fat) || ZIEL_FETT,
      schritte,
      schritteZiel: Number(ziele.dailySteps) || ZIEL_SCHRITTE,
    },
    wasser: { ml: Math.round(wasserMl), ziel: Number(ziele.dailyWater) || ZIEL_WASSER },
    erholung: await erholungLesen(pool, userId, heute),
  };
}

/* ─── Token ──────────────────────────────────────────────────────────────── */

function hashe(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

type TokenRequest = Request & { widgetUserId?: number; widgetGeraetId?: number };

/** Geräte-Token prüfen und den Nutzer an die Anfrage hängen. */
function tokenAuth(pool: Pool) {
  return (req: TokenRequest, res: Response, next: NextFunction): void => {
    const kopf = String(req.headers["x-widget-token"] ?? "").trim();
    if (!kopf) {
      res.status(401).json({ error: "widget-token-fehlt" });
      return;
    }
    void (async () => {
      try {
        const r = await pool.query<{ id: number; user_id: number }>(
          `SELECT id, user_id FROM widget_geraete
            WHERE token_hash=$1 AND revoked_at IS NULL LIMIT 1`,
          [hashe(kopf)],
        );
        if (!r.rowCount) {
          res.status(401).json({ error: "widget-token-ungueltig" });
          return;
        }
        req.widgetUserId = Number(r.rows[0].user_id);
        req.widgetGeraetId = Number(r.rows[0].id);
        next();
      } catch (e) {
        res.status(500).json({ error: e instanceof Error ? e.message : "token-pruefung" });
      }
    })();
  };
}

/* ─── Essen schätzen und speichern ───────────────────────────────────────── */

const SCHAETZ_PROMPT = `Du schätzt eine Mahlzeit für ein Ernährungsprotokoll.

Antworte ausschließlich mit JSON in genau dieser Form:
{"name":"kurzer Name des Gerichts","kcal":0,"protein":0,"carbs":0,"fat":0}

Regeln:
- Realistische Portion für einen Erwachsenen, keine Fantasiewerte.
- "name" höchstens 60 Zeichen, deutsch, ohne Anführungszeichen im Text.
- Alle Zahlen sind ganze Zahlen (kcal und Gramm).
- Nichts außerhalb des JSON.`;

type SchaetzRoh = { name?: unknown; kcal?: unknown; protein?: unknown; carbs?: unknown; fat?: unknown };

function zahl(wert: unknown, max: number): number {
  const n = Math.round(Number(wert));
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.min(max, n);
}

/** KI-Antwort in Anzeigeform bringen — kaputtes JSON ergibt `null`. */
function alsSchaetzung(roh: string, quelle: string, menge: string | null = null): EssensSchaetzung | null {
  const text = String(roh ?? "");
  const start = text.indexOf("{");
  const ende = text.lastIndexOf("}");
  if (start < 0 || ende <= start) return null;
  let daten: SchaetzRoh;
  try {
    daten = JSON.parse(text.slice(start, ende + 1)) as SchaetzRoh;
  } catch {
    return null;
  }
  const name = String(daten.name ?? "").trim().slice(0, 60) || "Mahlzeit";
  const kcal = zahl(daten.kcal, 3000);
  const protein = zahl(daten.protein, 300);
  const carbs = zahl(daten.carbs, 500);
  const fat = zahl(daten.fat, 300);
  if (kcal === 0 && protein === 0 && carbs === 0 && fat === 0) return null;
  return { name, kcal, protein, carbs, fat, quelle, menge };
}

/** Ein Eintrag im Tagesprotokoll — nur Spalten, die jede Installation hat. */
async function speichereMahlzeit(pool: Pool, userId: number, eintrag: EssensSchaetzung): Promise<void> {
  await pool.query(
    `INSERT INTO nutrition
       (user_id, meal, category, calories, protein, carbs, fat, date, ingredients, quantity, unit)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb,$10,$11)`,
    [
      userId,
      eintrag.name,
      mahlzeitJetzt(),
      eintrag.kcal,
      eintrag.protein,
      eintrag.carbs,
      eintrag.fat,
      berlinHeute(),
      JSON.stringify([]),
      null,
      eintrag.menge,
    ],
  );
}

/**
 * Router für `/api/widget`.
 *
 * `requireAuth` kommt von außen, damit JWT-Prüfung und Kontosperre genau wie im
 * Rest der App laufen. Die Token-Routen prüfen selbst.
 */
export function widgetRouter(
  pool: Pool,
  requireAuth: (req: Request, res: Response, next: NextFunction) => void,
  nutzerId: (req: Request) => number | null,
): Router {
  const router = Router();

  /* ── Code erzeugen (in der App, angemeldet) ───────────────────────────── */
  router.post("/kopplung", requireAuth, async (req: Request, res: Response) => {
    const userId = nutzerId(req);
    if (!userId) {
      res.status(401).json({ error: "Unauthorized" });
      return;
    }
    try {
      // Sechs Ziffern, bis zu fünf Versuche gegen Kollisionen.
      let code = "";
      for (let i = 0; i < 5; i += 1) {
        const kandidat = String(randomInt(100000, 1000000));
        const da = await pool.query("SELECT 1 FROM widget_kodes WHERE code=$1", [kandidat]);
        if (!da.rowCount) {
          code = kandidat;
          break;
        }
      }
      if (!code) {
        res.status(503).json({ error: "kein-code-frei" });
        return;
      }
      await pool.query(
        `INSERT INTO widget_kodes (code, user_id, expires_at)
         VALUES ($1,$2, NOW() + ($3 || ' minutes')::interval)`,
        [code, userId, KODE_MINUTEN],
      );
      res.json({ code, gueltigMinuten: KODE_MINUTEN });
    } catch (e) {
      res.status(500).json({ error: e instanceof Error ? e.message : "kopplung" });
    }
  });

  /* ── Code einlösen (im Widget, ohne Sitzung) ──────────────────────────── */
  router.post("/paar", async (req: Request, res: Response) => {
    const code = String((req.body as { code?: string })?.code ?? "").replace(/\D/g, "").slice(0, 6);
    const name = String((req.body as { geraet?: string })?.geraet ?? "Android").slice(0, 60);
    if (code.length !== 6) {
      res.status(400).json({ error: "code-ungueltig" });
      return;
    }
    try {
      const r = await pool.query<{ user_id: number }>(
        "SELECT user_id FROM widget_kodes WHERE code=$1 AND expires_at > NOW()",
        [code],
      );
      if (!r.rowCount) {
        res.status(404).json({ error: "code-unbekannt" });
        return;
      }
      const userId = Number(r.rows[0].user_id);
      // Einmalcode: erst löschen, dann Token ausgeben.
      await pool.query("DELETE FROM widget_kodes WHERE code=$1", [code]);

      const token = `wg_${randomBytes(24).toString("hex")}`;
      const geraet = await pool.query<{ id: number }>(
        "INSERT INTO widget_geraete (user_id, token_hash, name) VALUES ($1,$2,$3) RETURNING id",
        [userId, hashe(token), name],
      );
      res.json({ token, geraetId: Number(geraet.rows[0]?.id ?? 0), geraet: name });
    } catch (e) {
      res.status(500).json({ error: e instanceof Error ? e.message : "paarung" });
    }
  });

  /* ── Status (Widget, Benachrichtigung) ────────────────────────────────── */
  router.get("/status", tokenAuth(pool), async (req: TokenRequest, res: Response) => {
    try {
      const userId = req.widgetUserId as number;
      await pool.query("UPDATE widget_geraete SET last_seen=NOW() WHERE id=$1", [req.widgetGeraetId]);
      res.json(await widgetStatus(pool, userId));
    } catch (e) {
      res.status(500).json({ error: e instanceof Error ? e.message : "status" });
    }
  });

  /* ── Fasten umschalten ────────────────────────────────────────────────── */
  router.post("/fasten", tokenAuth(pool), async (req: TokenRequest, res: Response) => {
    const userId = req.widgetUserId as number;
    const gewuenscht = String((req.body as { phase?: string })?.phase ?? "umschalten");
    try {
      const r = await pool.query<{ goals: unknown }>("SELECT goals FROM users WHERE id=$1", [userId]);
      const goals = alsObjekt(r.rows[0]?.goals);
      const block = fastenAusGoals(goals, new Date());
      if (!block.aktiv) {
        res.status(409).json({ error: "kein-fastenplan" });
        return;
      }
      const ziel =
        gewuenscht === "fasting" || gewuenscht === "eating"
          ? (gewuenscht as "fasting" | "eating")
          : block.phase === "fasting"
            ? "eating"
            : "fasting";

      const plan = goals.fasting as Record<string, unknown>;
      const neuerPlan = { ...plan, umschaltung: { phase: ziel, seit: new Date().toISOString() } };
      const neueGoals = { ...goals, fasting: neuerPlan };
      await pool.query("UPDATE users SET goals=$2::jsonb, updated_at=NOW() WHERE id=$1", [
        userId,
        JSON.stringify(neueGoals),
      ]);
      res.json(await widgetStatus(pool, userId));
    } catch (e) {
      res.status(500).json({ error: e instanceof Error ? e.message : "fasten" });
    }
  });

  /* ── Wasser nachtragen ────────────────────────────────────────────────── */
  router.post("/wasser", tokenAuth(pool), async (req: TokenRequest, res: Response) => {
    const userId = req.widgetUserId as number;
    const ml = Math.round(Number((req.body as { ml?: number })?.ml ?? 250));
    if (!Number.isFinite(ml) || ml === 0 || Math.abs(ml) > 2000) {
      res.status(400).json({ error: "ml-ungueltig" });
      return;
    }
    try {
      const heute = berlinHeute();
      const r = await pool.query<{ profile_extras: unknown; goals: unknown }>(
        "SELECT profile_extras, goals FROM users WHERE id=$1",
        [userId],
      );
      const extras = alsObjekt(r.rows[0]?.profile_extras);
      const log = alsObjekt(extras.dailyWaterLog);
      const neu = Math.max(0, (Number(log[heute] ?? 0) || 0) + ml);
      const neueExtras = { ...extras, dailyWaterLog: { ...log, [heute]: neu } };
      await pool.query("UPDATE users SET profile_extras=$2::jsonb, updated_at=NOW() WHERE id=$1", [
        userId,
        JSON.stringify(neueExtras),
      ]);
      const ziel = Number((alsObjekt(r.rows[0]?.goals) as { dailyWater?: number }).dailyWater) || ZIEL_WASSER;
      res.json({ wasser: { ml: Math.round(neu), ziel } });
    } catch (e) {
      res.status(500).json({ error: e instanceof Error ? e.message : "wasser" });
    }
  });

  /* ── Essen: Barcode auflösen (ohne Speichern) ─────────────────────────── */
  router.post("/essen/barcode", tokenAuth(pool), async (req: TokenRequest, res: Response) => {
    const code = String((req.body as { code?: string })?.code ?? "").replace(/\D/g, "");
    if (code.length < 8) {
      res.status(400).json({ error: "barcode-ungueltig" });
      return;
    }
    try {
      const treffer = await resolveBarcodeForApi(pool as never, code);
      if (!treffer) {
        res.status(404).json({ error: "produkt-unbekannt" });
        return;
      }
      const food = treffer.food;
      const gramm = Math.min(1000, Math.max(1, Number((req.body as { gramm?: number })?.gramm) || 100));
      const faktor = gramm / 100;
      const schaetzung: EssensSchaetzung = {
        name: food.brand ? `${food.name} (${food.brand})`.slice(0, 60) : food.name.slice(0, 60),
        kcal: Math.round(Number(food.nutrients.calories) * faktor),
        protein: Math.round(Number(food.nutrients.protein) * faktor),
        carbs: Math.round(Number(food.nutrients.carbs) * faktor),
        fat: Math.round(Number(food.nutrients.fat) * faktor),
        quelle: treffer.source,
        menge: `${gramm} g`,
      };
      res.json({ schaetzung });
    } catch (e) {
      res.status(500).json({ error: e instanceof Error ? e.message : "barcode" });
    }
  });

  /* ── Essen: Text oder Foto schätzen (ohne Speichern) ──────────────────── */
  router.post("/essen/schaetzen", tokenAuth(pool), async (req: TokenRequest, res: Response) => {
    const body = req.body as { text?: string; imageDataUrl?: string };
    const text = String(body?.text ?? "").trim().slice(0, 400);
    const bild = String(body?.imageDataUrl ?? "").trim();
    if (!text && !bild) {
      res.status(400).json({ error: "nichts-angegeben" });
      return;
    }
    if (bild && bild.length > BILD_MAX) {
      res.status(413).json({ error: "bild-zu-gross" });
      return;
    }
    try {
      let image: { mimeType: string; data: string } | undefined;
      if (bild) {
        const m = bild.match(/^data:(image\/[a-z]+);base64,(.+)$/i);
        if (!m) {
          res.status(400).json({ error: "bild-ungueltig" });
          return;
        }
        image = { mimeType: m[1], data: m[2] };
      }
      const prompt = text ? `${SCHAETZ_PROMPT}\n\nMahlzeit: ${text}` : `${SCHAETZ_PROMPT}\n\nSchätze das Gericht auf dem Foto.`;
      const roh = await completeMealAnalysis(prompt, image, { responseMode: "json_object" });
      const schaetzung = alsSchaetzung(roh, bild ? "foto" : "text");
      if (!schaetzung) {
        res.status(502).json({ error: "schaetzung-fehlgeschlagen" });
        return;
      }
      res.json({ schaetzung });
    } catch (e) {
      res.status(500).json({ error: e instanceof Error ? e.message : "schaetzen" });
    }
  });

  /* ── Essen: Eintrag speichern ─────────────────────────────────────────── */
  router.post("/essen", tokenAuth(pool), async (req: TokenRequest, res: Response) => {
    const body = req.body as Partial<EssensSchaetzung>;
    const name = String(body?.name ?? "").trim().slice(0, 60);
    if (!name) {
      res.status(400).json({ error: "name-fehlt" });
      return;
    }
    const eintrag: EssensSchaetzung = {
      name,
      kcal: zahl(body?.kcal, 3000),
      protein: zahl(body?.protein, 300),
      carbs: zahl(body?.carbs, 500),
      fat: zahl(body?.fat, 300),
      quelle: String(body?.quelle ?? "widget").slice(0, 20),
      menge: body?.menge ? String(body.menge).slice(0, 20) : null,
    };
    try {
      await speichereMahlzeit(pool, req.widgetUserId as number, eintrag);
      res.json({ eintrag, status: await widgetStatus(pool, req.widgetUserId as number) });
    } catch (e) {
      res.status(500).json({ error: e instanceof Error ? e.message : "speichern" });
    }
  });

  /* ── Gekoppelte Geräte (in der App, angemeldet) ───────────────────────── */
  router.get("/geraete", requireAuth, async (req: Request, res: Response) => {
    const userId = nutzerId(req);
    if (!userId) {
      res.status(401).json({ error: "Unauthorized" });
      return;
    }
    try {
      const r = await pool.query(
        `SELECT id, name, created_at, last_seen FROM widget_geraete
          WHERE user_id=$1 AND revoked_at IS NULL ORDER BY created_at DESC`,
        [userId],
      );
      res.json({
        geraete: r.rows.map((z) => ({
          id: Number(z.id),
          name: String(z.name ?? "Android"),
          angelegt: z.created_at,
          zuletzt: z.last_seen,
        })),
      });
    } catch (e) {
      res.status(500).json({ error: e instanceof Error ? e.message : "geraete" });
    }
  });

  router.delete("/geraete/:id", requireAuth, async (req: Request, res: Response) => {
    const userId = nutzerId(req);
    if (!userId) {
      res.status(401).json({ error: "Unauthorized" });
      return;
    }
    try {
      const r = await pool.query(
        "UPDATE widget_geraete SET revoked_at=NOW() WHERE id=$1 AND user_id=$2 AND revoked_at IS NULL",
        [Number(req.params.id), userId],
      );
      res.json({ entfernt: Number(r.rowCount ?? 0) });
    } catch (e) {
      res.status(500).json({ error: e instanceof Error ? e.message : "entfernen" });
    }
  });

  return router;
}

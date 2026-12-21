import "../../../envBootstrap.ts";
import { GarminAktivitaet, GarminCache } from "../garmin";
import { LoginTag, entschluesseln, schreibeGewicht, schreibeWasser } from "../garminLogin";
import { HEALTH_FELDER, HealthFeld, HealthQuelle, zeit as healthZeit } from "../healthQuellen";
import { pool } from "./serverFoundation";
import { readGarminSettings } from "./serverGarminSettings";

/**
 * Garmin- und Health-Helfer: Sync-Stand, Rückschreiben nach Garmin, Tages-Speicherung,
 * Aktivitäten, Health-Einstellungen. Aus server.ts gehoben (Phase 0, Welle 3).
 */
export const garminSyncLaufend = new Map<number, { schritt: number; gesamt: number; seit: number }>();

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
export type SyncLauf = {
  schritt: number;
  gesamt: number;
  seit: number;
  fertigAm?: number;
  ergebnis?: string;
  fehler?: string;
};
export const letzteLaeufe = new Map<number, SyncLauf>();
export const LAUF_ERINNERUNG_MS = 10 * 60_000;

export const merkeLauf = (userId: number, lauf: SyncLauf): void => {
  letzteLaeufe.set(userId, lauf);
};

export const letzterLaufVon = (userId: number): SyncLauf | null => {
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
export const setzeLaufSchritt = (userId: number, schritt: number, gesamt: number): void => {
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
export const schreibeNachGarmin = async (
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
export const SCHLAF_QUALITAET: Record<string, number> = {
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
export const FELD_SPALTE: Record<HealthFeld, string> = {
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
export const migriereFeldStand = async (): Promise<void> => {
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
export const FELD_GANZZAHL = new Set<HealthFeld>([
  "steps", "distanceMeters", "activeCalories", "totalCalories",
  "restingHr", "minHr", "maxHr",
  "sleepSecs", "deepSecs", "lightSecs", "remSecs", "awakeSecs",
]);

/** Wert passend zur Spalte aufbereiten. */
export const fuerSpalte = (feld: HealthFeld, wert: number): number =>
  FELD_GANZZAHL.has(feld) ? Math.round(wert) : wert;

export type SchreibTag = {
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
export const schreibeTageMitFrische = async (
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

export const speichereLoginTage = async (userId: number, tage: LoginTag[]): Promise<void> => {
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
export const speichereGarminTage = async (userId: number, tage: GarminCache["tage"]): Promise<void> => {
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
export const uebernehmeGarminGewicht = async (userId: number): Promise<void> => {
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
export const mappeGarminAktivitaeten = (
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
export const speichereGarminAktivitaeten = async (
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
export const schlafNachziehZuletzt = new Map<number, number>();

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

export type HealthEinstellung = {
  /** Zufälliger Schlüssel, den die Exporter-App als `?key=` mitschickt. */
  token?: string;
  /** Zuletzt bestätigte Quelle und Zeitpunkt. */
  quelle?: string;
  letzterEmpfang?: string;
  aktiv?: boolean;
};

export const leseHealthEinstellung = async (userId: number): Promise<HealthEinstellung> => {
  const r = await pool.query("SELECT profile_extras FROM users WHERE id=$1", [userId]);
  const extras = (r.rows[0]?.profile_extras || {}) as Record<string, unknown>;
  return ((extras.health as HealthEinstellung) || {}) as HealthEinstellung;
};

export const schreibeHealthEinstellung = async (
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

/** Alle Aktivitaeten des Nutzers, neueste zuerst. */
export const ladeGarminAktivitaeten = async (userId: number, limit = 60) => {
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

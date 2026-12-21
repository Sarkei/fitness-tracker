import "../../../../envBootstrap.ts";
import type { Express } from "express";
import { randomBytes } from "crypto";
import { GarminCache, felderStand, garminToken, syncGarmin, syncGarminAktivitaeten } from "../../garmin";
import { anmelden, bestaetigeMfa, entschluesseln, garminAktivitaetDetail, garminAktivitaetRoute, garminZeitreiheLogin, historieVoll, tagVoll, verschluesseln } from "../../garminLogin";
import { HEALTH_FELDER, HEALTH_FELD_LABEL, parseHealthNutzlast } from "../../healthQuellen";
import {  asyncRoute,
 AuthRequest, pool, rateLimitFenster, requireAuth } from "../serverFoundation";
import { HealthEinstellung, SchreibTag, garminSyncLaufend, ladeGarminAktivitaeten, leseHealthEinstellung, letzterLaufVon, schlafNachziehZuletzt, schreibeHealthEinstellung, schreibeNachGarmin, schreibeTageMitFrische, speichereGarminAktivitaeten, speichereGarminTage, speichereLoginTage, uebernehmeGarminGewicht } from "../serverGarmin";
import { GarminSettings, leseQuellen, readGarminSettings, setzeQuellen, writeGarminSettings } from "../serverGarminSettings";

/**
 * Routen-Modul Garmin/Health: Aktivitäten, Login, Sync, Quellen, Health-Webhook.
 * Aus server.ts extrahiert (Phase 0, Welle 3).
 */
/** Garmin-Login betreibt Scraping: wenige Versuche, sonst sperrt Garmin die IP. */
const garminLoginLimiter = rateLimitFenster({ fensterMs: 15 * 60 * 1000, limit: 5 });
const garminSyncLimiter = rateLimitFenster({ fensterMs: 5 * 60 * 1000, limit: 10 });
/** Oeffentlicher Health-Webhook: 60 je 5 Minuten je IP. */
const healthWebhookLimiter = rateLimitFenster({ fensterMs: 5 * 60 * 1000, limit: 60 });

export function registerGarminRoutes(app: Express): void {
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

  app.get("/api/integrations/sync-status", requireAuth, asyncRoute(async (req: AuthRequest, res) => {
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
  }));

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
  app.post("/api/integrations/garmin/login/historie", garminLoginLimiter, requireAuth, async (req: AuthRequest, res) => {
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
  app.post("/api/integrations/garmin/login", garminLoginLimiter, requireAuth, async (req: AuthRequest, res) => {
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
  app.post("/api/integrations/garmin/login/mfa", garminLoginLimiter, requireAuth, async (req: AuthRequest, res) => {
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

  app.post("/api/integrations/garmin/connect", garminSyncLimiter, requireAuth, async (req: AuthRequest, res) => {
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

  app.post("/api/integrations/garmin/sync", garminSyncLimiter, requireAuth, async (req: AuthRequest, res) => {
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
  app.post("/api/integrations/health/webhook", healthWebhookLimiter, asyncRoute(async (req, res) => {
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
  }));


  app.post("/api/integrations/garmin/schreiben", garminSyncLimiter, requireAuth, async (req: AuthRequest, res) => {
    try {
      const ergebnis = await schreibeNachGarmin(req.userId!);
      res.json({ ok: !ergebnis.fehler, ...ergebnis });
    } catch (err: unknown) {
      res.status(500).json({ error: err instanceof Error ? err.message : "Schreiben fehlgeschlagen." });
    }
  });
}

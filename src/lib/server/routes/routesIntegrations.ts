import "../../../../envBootstrap.ts";
import type { Express } from "express";
import { GarminCache, felderStand, syncGarmin, syncGarminAktivitaeten } from "../../garmin";
import { LoginTag, entschluesseln, aktivitaeten as garminAktivitaetenLogin, historieVoll, tagVoll } from "../../garminLogin";
import { IntervalsSettings, SYNC_INTERVAL_OPTIONS, fetchAthlete, normalisiereIntervall, syncFaellig, syncIntervals } from "../../intervals";
import {  asyncRoute,
 AuthRequest, pool, requireAuth } from "../serverFoundation";
import { garminSyncLaufend, ladeGarminAktivitaeten, letzterLaufVon, mappeGarminAktivitaeten, merkeLauf, schreibeNachGarmin, setzeLaufSchritt, speichereGarminAktivitaeten, speichereGarminTage, speichereLoginTage } from "../serverGarmin";
import { leseQuellen, readGarminSettings, writeGarminSettings } from "../serverGarminSettings";
import { readIntervalsSettings, writeIntervalsSettings } from "../serverIntervals";

/**
 * Routen-Modul Integrationen: Intervals.icu-Anbindung und Refresh.
 * Aus server.ts extrahiert (Phase 0, Welle 3).
 */
export function registerIntegrationsRoutes(app: Express): void {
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
  app.post("/api/integrations/refresh", requireAuth, asyncRoute(async (req: AuthRequest, res) => {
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
  }));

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

  /** Trennen: Key und Cache loeschen. */
  app.delete("/api/integrations/intervals", requireAuth, asyncRoute(async (req: AuthRequest, res) => {
    await pool.query(
      `UPDATE users
          SET profile_extras = profile_extras - 'intervals',
              updated_at = NOW()
        WHERE id=$1`,
      [req.userId],
    );
    res.json({ ok: true });
  }));
}

import "../../../envBootstrap.ts";
import { completeCoachChat } from "../../../aiProviders";
import { benachrichtige } from "../../../server/benachrichtigungen";
import { sendePushAnNutzer } from "../../../server/push-route";
import { buildCoachChatSystemPrompt, parseCoachChatReply } from "../coachChat";
import { GarminCache, syncGarmin, syncGarminAktivitaeten } from "../garmin";
import { LoginTag, entschluesseln, aktivitaeten as garminAktivitaetenLogin, koerperWerte, tagVoll } from "../garminLogin";
import { IntervalsSettings, buildIntervalsContext, syncFaellig, syncIntervals } from "../intervals";
import { pool } from "./serverFoundation";
import { garminSyncLaufend, mappeGarminAktivitaeten, speichereGarminAktivitaeten, speichereGarminTage, speichereLoginTage, uebernehmeGarminGewicht } from "./serverGarmin";
import { GarminSettings, leseQuellen, readGarminSettings, writeGarminSettings } from "./serverGarminSettings";
import { writeIntervalsSettings } from "./serverIntervals";

/**
 * Hintergrund-Timer: Wellness-Abgleich, Garmin-Takt, Erinnerungen, Beobachtung, Coach-Zeitplan.
 * Aus server.ts gehoben (Phase 0, Welle 3); einmalig über starteHintergrundZeitplan() starten.
 */
export function starteHintergrundZeitplan(): void {
  /**
   * Hintergrund-Abgleich: haelt die Wellness-Daten aktuell, auch wenn die App
   * geschlossen ist. Laeuft im Server-Takt, nicht pro Nutzer-Anfrage.
   *
   * Warum hier und nicht per Cron: Der Server laeuft ohnehin, kennt bereits alle
   * Nutzer-Schluessel und muss nichts von aussen angestossen werden. Intervall
   * kommt aus den Nutzer-Einstellungen (5 Minuten bis 24 Stunden).
   */
  let hintergrundLaeuft = false;
  const hintergrundTick = async () => {
    if (hintergrundLaeuft) return;
    hintergrundLaeuft = true;
    try {
      const rows = await pool.query(
        `SELECT id, profile_extras->'intervals' AS iv,
                COALESCE((profile_extras->'garmin'->'quellen'->>'intervals')::boolean, true) AS intervals_an
           FROM users
          WHERE profile_extras ? 'intervals'
            AND profile_extras->'intervals'->>'apiKey' IS NOT NULL`,
      );
      for (const row of rows.rows) {
        /* Abgeschaltete Quelle: gar nicht erst abfragen. */
        if (row.intervals_an === false) continue;
        const s = (row.iv || {}) as IntervalsSettings;
        if (!s.apiKey) continue;
        if (!syncFaellig(s)) continue;
        try {
          const cache = await syncIntervals(s.apiKey, s.athleteId ?? "0", 30);
          await writeIntervalsSettings(row.id, {
            ...s,
            cache,
            lastAutoSyncAt: new Date().toISOString(),
            lastError: undefined,
          });
        } catch (e) {
          await writeIntervalsSettings(row.id, {
            ...s,
            lastAutoSyncAt: new Date().toISOString(),
            lastError: e instanceof Error ? e.message : "Hintergrund-Abgleich fehlgeschlagen.",
          }).catch(() => {});
        }
      }
    } catch (e) {
      console.warn("[intervals] Hintergrund-Abgleich:", e);
    } finally {
      hintergrundLaeuft = false;
    }
  };

  /**
   * Garmin-Hintergrundabgleich: alle 5 Minuten.
   *
   * Tim wollte „fast instant" — die Uhr synct selbst alle 15 Minuten in die
   * Garmin-Cloud, deshalb ist 5 Minuten der sinnvolle Takt: neue Daten sind
   * spätestens fünf Minuten nach dem Uhr-Sync in der App.
   */
  let garminLaeuft = false;

  /*
   * Taktung gegen Garmins Limit von 100 Anfragen pro Tag und Nutzer.
   *
   *  - leicht (nur heute): 1 Anfrage, Token aus dem Cache -> alle 20 min = 72
   *  - voll (Historie, Schlaf, HRV, Koerper): 37 Anfragen -> alle 48 h = 18
   *  Summe 90 von 100, Luft fuer manuelle Syncs.
   */
  /*
   * Takte.
   *
   * Der Login-Zugang hat kein Tageslimit wie die Personal API, deshalb sind
   * 5 Minuten für den Tagesstand vertretbar. Was häufiger abgefragt wird, sind
   * Schritte und Kalorien — die ändern sich laufend.
   *
   * Alle 30 Minuten kommt der volle Lauf dazu (Readiness, Trainingsstatus,
   * Koerperwerte, Aktivitaeten). Diese Werte ändern sich höchstens stündlich.
   */
  const GARMIN_LEICHT_MS = 5 * 60_000;
  const GARMIN_VOLL_MS = 30 * 60_000;
  /**
   * Aktivitaeten: eigener, kuerzerer Takt.
   *
   * Ein einzelner zusaetzlicher Aufruf je Lauf. Damit taucht eine frisch
   * hochgeladene Einheit nach spaetestens zehn Minuten auf, statt bis zum
   * naechsten vollen Lauf zu warten.
   */
  const GARMIN_AKTIVITAET_MS = 10 * 60_000;
  /**
   * Garmin-Abgleich.
   *
   * Reihenfolge:
   *  1. Login-Zugang, wenn verbunden — kein Tageslimit, alle Schlafwerte.
   *  2. Personal API als Rueckfallebene, falls der Login fehlt oder die Tokens
   *     abgelaufen sind.
   *
   * Der Login holt bei jedem Takt:
   *  - den heutigen Tag (Schritte, Kalorien, Puls, Stress, Body Battery)
   *  - den Schlaf der letzten Nacht (Phasen, Schlaf-Stress, SpO2)
   * Alle 30 Minuten zusaetzlich Readiness und Trainingsstatus.
   *
   * Fehler werden gespeichert (`lastError`) und in der Oberflaeche angezeigt —
   * ein stiller Ausfall soll nicht wieder monatelang unbemerkt bleiben.
   */
  const garminTick = async () => {
    if (garminLaeuft) return;
    garminLaeuft = true;
    try {
      const rows = await pool.query(
        `SELECT id, profile_extras->'garmin' AS g FROM users
          WHERE profile_extras->'garmin'->>'apiKey' IS NOT NULL
             OR profile_extras->'garmin'->'login'->>'tokens' IS NOT NULL`,
      );

      for (const row of rows.rows) {
        const userId = Number(row.id);
        const g = (row.g || {}) as GarminSettings;

        /* ---------- Weg 1: Login (bevorzugt) ---------- */
        if (g.login?.tokens) {
          const letzterLeicht = Date.parse(g.lastAutoSyncAt ?? '');
          const letzterVoll = Date.parse(g.lastVollSyncAt ?? '');
          const letzterAktivitaet = Date.parse(g.lastAktivitaetSyncAt ?? '');
          const leichtFaellig =
            !Number.isFinite(letzterLeicht) || Date.now() - letzterLeicht > GARMIN_LEICHT_MS;
          const vollFaellig =
            !Number.isFinite(letzterVoll) || Date.now() - letzterVoll > GARMIN_VOLL_MS;
          /*
           * Aktivitäten haben einen eigenen, kürzeren Takt.
           *
           * Vorher hingen sie am vollen Lauf (30 Min). Wer eine Einheit
           * aufzeichnet und die App öffnet, wartete also bis zu eine halbe
           * Stunde, bis sie auftauchte — obwohl ein einziger zusätzlicher
           * Garmin-Aufruf reicht. Der Login-Zugang hat kein Tageslimit wie die
           * Personal API, 10 Minuten sind deshalb vertretbar.
           */
          const aktivitaetFaellig =
            !Number.isFinite(letzterAktivitaet) ||
            Date.now() - letzterAktivitaet > GARMIN_AKTIVITAET_MS;
          if (!leichtFaellig && !vollFaellig && !aktivitaetFaellig) continue;

          try {
            const tokens = entschluesseln(g.login.tokens);
            const heute = new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' });

            /* Heute und gestern — gestern, damit die Nacht vollstaendig ist. */
            const tage: LoginTag[] = [];
            const gestern = new Date();
            gestern.setDate(gestern.getDate() - 1);
            const gesternYmd = gestern.toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' });

            tage.push(await tagVoll(tokens, heute, { leicht: !vollFaellig }));
            const gesternTag = await tagVoll(tokens, gesternYmd, { leicht: true });
            if (Object.keys(gesternTag).some((k) => k !== 'date')) tage.push(gesternTag);

            /* Koerperwerte nur im vollen Lauf — Wiegungen sind selten. */
            if (vollFaellig) {
              for (const d of [heute, gesternYmd]) {
                const koerper = await koerperWerte(tokens, d).catch(() => null);
                if (koerper) {
                  const ziel = tage.find((t) => t.date === d);
                  if (ziel) Object.assign(ziel, koerper);
                }
              }
            }

            await speichereLoginTage(userId, tage);
            /* Gewicht ins Profil nachziehen — sonst bleibt es auf dem alten Stand. */
            await uebernehmeGarminGewicht(userId);

            /* Cache fuer die Ansichten mitschreiben. */
            const cacheTage = [...(g.cache?.tage ?? [])];
            for (const t of tage) {
              const i = cacheTage.findIndex((x) => x.date === t.date);
              if (i >= 0) cacheTage[i] = { ...cacheTage[i], ...t } as GarminCache['tage'][number];
              else cacheTage.push(t as unknown as GarminCache['tage'][number]);
            }
            cacheTage.sort((a, b) => String(a.date).localeCompare(String(b.date)));

            await writeGarminSettings(userId, {
              ...g,
              cache: {
                ...(g.cache ?? { fetchedAt: new Date().toISOString(), tage: [], nichtVerfuegbar: [] }),
                fetchedAt: new Date().toISOString(),
                tage: cacheTage,
              },
              lastError: undefined,
              lastAutoSyncAt: new Date().toISOString(),
              ...(vollFaellig ? { lastVollSyncAt: new Date().toISOString() } : {}),
            });

            /* Aktivitaeten: eigener Takt, unabhaengig vom vollen Lauf. */
            let aktivitaetenGeholt = false;
            if (vollFaellig || aktivitaetFaellig) {
              const liste = await garminAktivitaetenLogin(tokens, 40).catch(() => []);
              if (liste.length) {
                await speichereGarminAktivitaeten(
                  userId,
                  mappeGarminAktivitaeten(liste),
                ).catch((e) => {
                  console.warn('[garmin-login] Aktivitaeten speichern:', e);
                });
                aktivitaetenGeholt = true;
              }
            }
            /* Zeitstempel setzen — sonst fragt der Takt bei jedem Lauf erneut. */
            if (aktivitaetenGeholt || (vollFaellig && !aktivitaetFaellig)) {
              await writeGarminSettings(userId, {
                ...(await readGarminSettings(userId)),
                lastAktivitaetSyncAt: new Date().toISOString(),
              }).catch(() => {});
            }

            continue; // Login hat geliefert — Personal API nicht mehr nötig.
          } catch (e) {
            /*
             * Login fehlgeschlagen: Zustand merken und auf die Personal API
             * ausweichen, sofern ein Key da ist. Kein automatischer Neu-Login —
             * sonst sperrt Garmin die IP.
             */
            const meldung = e instanceof Error ? e.message : 'Login-Abgleich fehlgeschlagen.';
            await writeGarminSettings(userId, { ...g, lastError: meldung }).catch(() => {});
            console.warn('[garmin-login]', userId, meldung);
            /* Personal API nur als Rueckfallebene, wenn sie nicht abgeschaltet ist. */
            const q = await leseQuellen(userId).catch(() => ({ personalApi: true, intervals: true }));
            if (!g.apiKey || !q.personalApi) continue;
          }
        }

        /* ---------- Weg 2: Personal API (Rueckfallebene) ---------- */
        if (!g.apiKey) continue;
        /* Abgeschaltet: kein einziger Aufruf an die Personal API. */
        if (!(await leseQuellen(userId).catch(() => ({ personalApi: true, intervals: true }))).personalApi) {
          continue;
        }
        const letzter = Date.parse(g.cache?.fetchedAt ?? g.lastAutoSyncAt ?? '');
        if (Number.isFinite(letzter) && Date.now() - letzter < GARMIN_LEICHT_MS) continue;
        try {
          const cache = await syncGarmin(g.apiKey, 30, (f) =>
            garminSyncLaufend.set(userId, { ...f, seit: Date.now() }),
          );
          garminSyncLaufend.delete(userId);
          await writeGarminSettings(userId, {
            ...g,
            cache,
            displayName: cache.displayName ?? g.displayName,
            lastError: undefined,
            lastAutoSyncAt: new Date().toISOString(),
            lastVollSyncAt: new Date().toISOString(),
          });
          await speichereGarminTage(userId, cache.tage).catch(() => {});
          await uebernehmeGarminGewicht(userId);
          const aktivitaetenBg = await syncGarminAktivitaeten(g.apiKey, 40).catch(() => []);
          await speichereGarminAktivitaeten(userId, aktivitaetenBg).catch((e) => {
            console.warn('[garmin] Aktivitaeten speichern:', e);
          });
        } catch (e) {
          garminSyncLaufend.delete(userId);
          await writeGarminSettings(userId, {
            ...g,
            lastError: e instanceof Error ? e.message : 'Garmin-Abgleich fehlgeschlagen.',
            lastAutoSyncAt: new Date().toISOString(),
          }).catch(() => {});
        }
      }
    } catch (e) {
      console.warn('[garmin] Hintergrund-Abgleich:', e);
    } finally {
      garminLaeuft = false;
    }
  };

  /*
   * Zwei Takte, gerechnet gegen Garmins Limit von 100 Anfragen pro Tag.
   *
   * Anfragen je Lauf:
   *  - leicht (nur heute): 1 — der Token kommt aus dem Cache (gilt 24 h)
   *  - voll (Historie, Schlaf, HRV, Koerper): 9 Sammel + 14 Tagesdetails
   *    + 7x2 Koerperwerte = 37
   *
   * Rechnung:
   *  - leicht alle 20 Minuten = 72 Anfragen
   *  - voll alle 48 Stunden   = 18 Anfragen (37 / 2)
   *  Summe: 90 von 100 — bleibt Luft fuer manuelle Syncs.
   *
   * Die Koerperwerte im vollen Lauf wurden von 30 auf 7 Tage reduziert: VO2max
   * und Fitnessalter aendern sich nicht taeglich, und der Tageswert kommt
   * ohnehin ueber den leichten Lauf.
   */
  const garminTimer = setInterval(() => void garminTick(), GARMIN_LEICHT_MS);
  garminTimer.unref?.();
  setTimeout(() => void garminTick(), 30_000).unref?.();

  // Takt: jede Minute pruefen, ob ein Nutzer faellig ist. Die teuren API-Aufrufe
  // passieren nur, wenn das eingestellte Intervall wirklich abgelaufen ist.
  const hintergrundTimer = setInterval(() => void hintergrundTick(), 60_000);
  hintergrundTimer.unref?.();
  // Einmal kurz nach dem Start, damit nach einem Neustart nichts alt bleibt.
  setTimeout(() => void hintergrundTick(), 20_000).unref?.();

  /**
   * Tägliche Erinnerung an eine offene Trainingseinheit.
   *
   * Läuft einmal pro Tag gegen 18 Uhr: Wer eine geplante Einheit heute noch
   * nicht absolviert hat, bekommt einen Hinweis. Kein Spam — pro Nutzer und Tag
   * höchstens eine Nachricht, gemerkt in `push_erinnert`.
   *
   * Der Hinweis kommt nur, wenn heute laut Plan überhaupt etwas vorgesehen ist
   * und weder eine eigene Einheit noch eine Garmin-Aktivität vorliegt.
   */

/*
 * Stunde und Uhrzeit in Europe/Berlin.
 *
 * `Intl.DateTimeFormat("de-DE", { hour: "numeric" })` liefert "09 Uhr" — nicht
 * "9". `Number("09 Uhr")` ist NaN, damit war jede Stundenpruefung falsch und
 * der Morgenbericht konnte nie ausloesen. Diese Helfer lesen die Teile direkt
 * aus den formatToParts() und liefern echte Zahlen.
 */
function berlinTeile(d: Date = new Date()): { stunde: number; minute: number; hhmm: string } {
  const teile = new Intl.DateTimeFormat("de-DE", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: "Europe/Berlin",
  }).formatToParts(d);
  const wert = (typ: string) => Number(teile.find((t) => t.type === typ)?.value ?? "0");
  const stunde = wert("hour");
  const minute = wert("minute");
  return {
    stunde,
    minute,
    hhmm: `${String(stunde).padStart(2, "0")}:${String(minute).padStart(2, "0")}`,
  };
}

  let erinnerungLaeuft = false;

  /** Versand an einen Nutzer in der Form, die `benachrichtige` erwartet. */
  const sendeAn =
    (nutzerId: number | string | null) =>
    (n: { titel: string; text: string; url?: string; tag?: string; dringend?: boolean }) =>
      sendePushAnNutzer(pool, nutzerId, n);
  const erinnerungTick = async () => {
    if (erinnerungLaeuft) return;
    const jetzt = new Date();
    // Nur in der 18-Uhr-Stunde (deutsche Zeit)
    const { stunde } = berlinTeile(jetzt);
    if (stunde !== 18) return;

    erinnerungLaeuft = true;
    try {
      await pool.query(`
        CREATE TABLE IF NOT EXISTS push_erinnert (
          user_id INTEGER NOT NULL,
          tag DATE NOT NULL,
          art TEXT NOT NULL,
          PRIMARY KEY (user_id, tag, art)
        )
      `);

      const heute = new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Berlin" });
      const wochentag = new Intl.DateTimeFormat("en-US", { weekday: "long", timeZone: "Europe/Berlin" }).format(jetzt);

      /*
       * Kandidaten: Nutzer mit aktivem Plan, deren heutiger Plantag keine Ruhetag
       * ist, und die heute noch nichts absolviert haben.
       */
      const kandidaten = await pool.query<{ user_id: number; plan_id: string }>(
        `SELECT DISTINCT p.user_id, p.id AS plan_id
           FROM coach_plans p
          WHERE p.status = 'active'`,
      );

      for (const k of kandidaten.rows) {
        try {
          // Heute schon trainiert?
          const eigene = await pool.query(
            "SELECT 1 FROM workouts WHERE user_id = $1 AND date = $2 LIMIT 1",
            [k.user_id, heute],
          );
          const garmin = await pool.query(
            "SELECT 1 FROM garmin_activities WHERE user_id = $1 AND date = $2 LIMIT 1",
            [k.user_id, heute],
          );
          if (eigene.rowCount || garmin.rowCount) continue;

          // Ist heute etwas geplant?
          /* Tabelle heisst coach_weekly_schedules (siehe Morgenbericht). */
          let woche: { rowCount: number | null; rows: Array<{ schedule: unknown }> };
          try {
            woche = await pool.query<{ schedule: unknown }>(
              `SELECT schedule FROM coach_weekly_schedules
                WHERE plan_id = $1 AND start_date <= $2::date
                  AND start_date + INTERVAL '6 days' >= $2::date
                ORDER BY start_date DESC
                LIMIT 1`,
              [k.plan_id, heute],
            );
          } catch (e) {
            console.error("[push] Trainingserinnerung: Abfrage fehlgeschlagen:", (e as Error).message);
            continue;
          }
          if (!woche.rowCount) continue;
          const schedule = (woche.rows[0].schedule as { schedule?: Array<{ day: string; isRest?: boolean }> })?.schedule ?? [];
          const tagPlan = schedule.find((d) => d.day === wochentag);
          if (!tagPlan || tagPlan.isRest) continue;

          // Heute schon erinnert?
          const schon = await pool.query(
            "SELECT 1 FROM push_erinnert WHERE user_id = $1 AND tag = $2 AND art = 'training'",
            [k.user_id, heute],
          );
          if (schon.rowCount) continue;

          await benachrichtige(pool as never, sendeAn(k.user_id), k.user_id, {
            kategorie: "training",
            ereignis: "training-ausstehend",
            schluessel: heute,
            titel: "Training steht noch aus",
            text: "Für heute ist eine Einheit geplant. Noch ist Zeit.",
            url: "https://fitness.nas-timgreen.com/",
            tag: "training-erinnerung",
            rhythmus: "abend",
          });

          await pool.query(
            "INSERT INTO push_erinnert (user_id, tag, art) VALUES ($1,$2,'training') ON CONFLICT DO NOTHING",
            [k.user_id, heute],
          );
        } catch (e) {
          // Bisher still verschluckt — dadurch war nicht zu sehen, warum eine
          // Meldung ausblieb.
          console.error("[push] Erinnerung fehlgeschlagen:", (e as Error).message);
        }
      }
    } catch {
      /* Tabelle fehlt oder Query-Fehler — beim nächsten Takt erneut */
    } finally {
      erinnerungLaeuft = false;
    }
  };

  /**
   * Morgenbericht, Fasten-Begleitung und Trainingsvorschau.
   *
   * Läuft alle 15 Minuten und prüft je Nutzer, welche Meldung faellig ist.
   * Doppelte werden über `push_ereignisse` verhindert (Ereignis + Datum).
   */
  let beobachtungLaeuft = false;
  const beobachtungTick = async () => {
    if (beobachtungLaeuft) return;
    beobachtungLaeuft = true;
    try {
      const jet = new Date();
      const { stunde, hhmm: uhr } = berlinTeile(jet);
      const heute = new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Berlin" });
      const wochentag = new Intl.DateTimeFormat("en-US", { weekday: "long", timeZone: "Europe/Berlin" }).format(jet);

      const nutzer = await pool.query<{ id: number; goals: unknown }>(
        "SELECT id, goals FROM users WHERE is_active IS NOT FALSE",
      );

      for (const u of nutzer.rows) {
        try {
          const goals = (u.goals ?? {}) as {
            fasting?: { fastHours?: number; eatHours?: number; startTime?: string; label?: string };
            dailyCalories?: number;
            dailySteps?: number;
          };

          /* ---- 1. Morgenbericht: Schlaf der letzten Nacht ---- */
          if (stunde >= 6 && stunde <= 9) {
            const g = await pool.query(
              `SELECT sleep_secs, sleep_score, hrv, resting_hr, hrv_status
                 FROM garmin_days WHERE user_id = $1 AND date = $2 LIMIT 1`,
              [u.id, heute],
            );
            if (g.rowCount) {
              const r = g.rows[0] as Record<string, unknown>;
              const std = r.sleep_secs ? Math.round((Number(r.sleep_secs) / 3600) * 10) / 10 : null;
              const score = r.sleep_score ? Number(r.sleep_score) : null;
              const hrv = r.hrv ? Math.round(Number(r.hrv)) : null;
              const ruhe = r.resting_hr ? Number(r.resting_hr) : null;

              if (std != null) {
                // Was steht heute an?
                /*
                 * Die Tabelle heisst coach_weekly_schedules, nicht coach_plan_weeks.
                 * Die alte Abfrage warf einen Fehler, der die ganze Meldung
                 * verschluckte - der Morgenbericht kam deshalb nie an.
                 */
                let woche: { rowCount: number | null; rows: Array<{ schedule: unknown }> };
                try {
                  woche = await pool.query<{ schedule: unknown }>(
                    `SELECT w.schedule FROM coach_weekly_schedules w
                       JOIN coach_plans p ON p.id = w.plan_id
                      WHERE p.user_id = $1 AND p.status = 'active'
                        AND w.start_date <= $2::date
                        AND w.start_date + INTERVAL '6 days' >= $2::date
                      ORDER BY w.start_date DESC
                      LIMIT 1`,
                    [u.id, heute],
                  );
                } catch (e) {
                  // Fehlt der Plan, darf der Schlafbericht trotzdem rausgehen.
                  console.error("[push] Plan-Abfrage fehlgeschlagen:", (e as Error).message);
                  woche = { rowCount: 0, rows: [] };
                }
                let planText = "";
                if (woche.rowCount) {
                  const plan = (woche.rows[0].schedule as { schedule?: Array<{ day: string; isRest?: boolean; label?: string; title?: string }> })?.schedule ?? [];
                  const tag = plan.find((d) => d.day === wochentag);
                  planText = tag && !tag.isRest
                    ? `Heute steht ${tag.title ?? tag.label ?? "eine Einheit"} an.`
                    : "Heute ist Ruhetag.";
                }

                // Einordnung des Schlafs
                const urteil =
                  score == null ? "" :
                  score >= 80 ? "Sehr gut geschlafen." :
                  score >= 60 ? "Ordentlich geschlafen." :
                  score >= 40 ? "Mässig geschlafen — heute lieber etwas ruhiger." :
                  "Schlecht geschlafen — heute kein hartes Training.";

                const teile = [`${std} Stunden Schlaf`];
                if (score != null) teile.push(`Score ${score}`);
                if (hrv != null) teile.push(`HRV ${hrv} ms`);
                if (ruhe != null) teile.push(`Ruhepuls ${ruhe}`);

                await benachrichtige(pool as never, sendeAn(u.id), u.id, {
                  kategorie: "tagesstart",
                  ereignis: "morgenbericht",
                  schluessel: heute,
                  titel: "Deine Nacht",
                  text: [teile.join(" · ") + ".", urteil, planText].filter(Boolean).join(" "),
                  url: "https://fitness.nas-timgreen.com/",
                  tag: "morgenbericht",
                  rhythmus: "morgen",
                });
              }
            }
          }

          /* ---- 2. Fasten: Start, Halbzeit, Ende ---- */
          const f = goals.fasting;
          if (f?.startTime && f.fastHours) {
            const [sh, sm] = f.startTime.split(":").map(Number);
            const startMin = sh * 60 + (sm || 0);
            const jetztMin = (() => {
              const [hh, mm] = uhr.split(":").map(Number);
              return hh * 60 + mm;
            })();
            const fastMin = f.fastHours * 60;
            const vergangen = (jetztMin - startMin + 1440) % 1440;

            // Start des Fastens
            if (vergangen >= 0 && vergangen <= 15) {
              await benachrichtige(pool as never, sendeAn(u.id), u.id, {
                kategorie: "ernaehrung",
                ereignis: "fasten-start",
                schluessel: heute,
                titel: "Fasten beginnt",
                text: `${f.label ?? `${f.fastHours}:${f.eatHours}`} läuft — nächste Mahlzeit ab ${endeZeit(startMin + fastMin)}.`,
                url: "https://fitness.nas-timgreen.com/",
                tag: "fasten",
              });
            }
            // Halbzeit
            const halb = Math.floor(fastMin / 2);
            if (vergangen >= halb && vergangen <= halb + 15) {
              await benachrichtige(pool as never, sendeAn(u.id), u.id, {
                kategorie: "ernaehrung",
                ereignis: "fasten-halbzeit",
                schluessel: heute,
                titel: "Halbzeit beim Fasten",
                text: `Die Hälfte ist geschafft — noch ${Math.round((fastMin - vergangen) / 60)} Stunden bis zum Essen.`,
                url: "https://fitness.nas-timgreen.com/",
                tag: "fasten",
              });
            }
            // Eine Stunde vor Ende
            if (vergangen >= fastMin - 60 && vergangen <= fastMin - 45) {
              await benachrichtige(pool as never, sendeAn(u.id), u.id, {
                kategorie: "ernaehrung",
                ereignis: "fasten-bald",
                schluessel: heute,
                titel: "Eine Stunde noch",
                text: `Dein Essensfenster öffnet um ${endeZeit(startMin + fastMin)}.`,
                url: "https://fitness.nas-timgreen.com/",
                tag: "fasten",
              });
            }
          }

          /* ---- 3. Training heute: Vorschau am Morgen ---- */
          if (stunde >= 6 && stunde <= 9) {
            let woche: { rowCount: number | null; rows: Array<{ schedule: unknown }> };
            try {
              woche = await pool.query<{ schedule: unknown }>(
                `SELECT w.schedule FROM coach_weekly_schedules w
                   JOIN coach_plans p ON p.id = w.plan_id
                  WHERE p.user_id = $1 AND p.status = 'active'
                    AND w.start_date <= $2::date
                    AND w.start_date + INTERVAL '6 days' >= $2::date
                  ORDER BY w.start_date DESC
                  LIMIT 1`,
                [u.id, heute],
              );
            } catch (e) {
              console.error("[push] Trainingsvorschau: Plan-Abfrage fehlgeschlagen:", (e as Error).message);
              woche = { rowCount: 0, rows: [] };
            }
            if (woche.rowCount) {
              const plan = (woche.rows[0].schedule as { schedule?: Array<{ day: string; isRest?: boolean; title?: string; label?: string; exercises?: unknown[] }> })?.schedule ?? [];
              const tag = plan.find((d) => d.day === wochentag);
              if (tag && !tag.isRest) {
                const anzahl = Array.isArray(tag.exercises) ? tag.exercises.length : null;
                await benachrichtige(pool as never, sendeAn(u.id), u.id, {
                  kategorie: "training",
                  ereignis: "training-heute",
                  schluessel: heute,
                  titel: "Dein Training heute",
                  text: `${tag.title ?? tag.label ?? "Einheit"}${anzahl ? ` · ${anzahl} Übungen` : ""}. Du schaffst das.`,
                  url: "https://fitness.nas-timgreen.com/",
                  tag: "training",
                  rhythmus: "morgen",
                });
              }
            }
          }
          /* ---- 4. Ernährungsstand am Nachmittag -------------------------- */
          /*
           * Bisher erfuhr Tim nur etwas, wenn eine Mahlzeit erfasst wurde —
           * nie, wie weit er am Tag steht. Diese Meldung schließt das Fenster
           * um 15 Uhr und nennt Kalorien, Eiweiß und was noch übrig ist.
           */
          if (stunde === 15) {
            const g = goals as { dailyCalories?: number; protein?: number };
            const heuteWerte = await pool.query<{ kcal: string; protein: string; mahlzeiten: string }>(
              `SELECT COALESCE(SUM(calories),0)::text AS kcal,
                      COALESCE(SUM(protein),0)::text AS protein,
                      COUNT(*)::text AS mahlzeiten
                 FROM nutrition WHERE user_id = $1 AND date = $2`,
              [u.id, heute],
            );
            const w = heuteWerte.rows[0];
            const kcal = Math.round(Number(w?.kcal ?? 0));
            const prot = Math.round(Number(w?.protein ?? 0));
            const zielKcal = g.dailyCalories ?? null;
            const zielProt = g.protein ?? null;
            if (kcal > 0 || prot > 0) {
              const teile: string[] = [`${kcal} kcal`];
              if (zielKcal) teile.push(`noch ${Math.max(zielKcal - kcal, 0)} von ${zielKcal}`);
              teile.push(`${prot} g Eiweiß`);
              if (zielProt) teile.push(`noch ${Math.round(Math.max(zielProt - prot, 0))} g`);
              await benachrichtige(pool as never, sendeAn(u.id), u.id, {
                kategorie: "ernaehrung",
                ereignis: "ernaehrung-nachmittag",
                schluessel: heute,
                titel: "Dein Stand heute",
                text: `${teile.join(" · ")}. ${Number(w?.mahlzeiten ?? 0)} Mahlzeiten erfasst.`,
                url: "https://fitness.nas-timgreen.com/#/nutrition",
                tag: "ernaehrung-stand",
                rhythmus: "nachmittag",
              });
            }
          }

          /* ---- 5. Auffälliger Schlaf und Erholung ----------------------- */
          /*
           * Der Morgenbericht sagt, wie es war. Diese Meldung kommt nur, wenn
           * zwei Werte zugleich aus dem eigenen Rahmen fallen — sonst wäre sie
           * Rauschen. Eigene Kategorie, damit sie getrennt schaltbar ist.
           */
          if (stunde >= 6 && stunde <= 10) {
            const g = await pool.query(
              `SELECT sleep_secs, sleep_score, hrv, resting_hr FROM garmin_days
                WHERE user_id = $1 AND date = $2 LIMIT 1`,
              [u.id, heute],
            );
            const r = g.rows[0] as Record<string, unknown> | undefined;
            const score = r?.sleep_score ? Number(r.sleep_score) : null;
            const std = r?.sleep_secs ? Math.round((Number(r.sleep_secs) / 3600) * 10) / 10 : null;
            const hrv = r?.hrv ? Math.round(Number(r.hrv)) : null;
            const ruhe = r?.resting_hr ? Number(r.resting_hr) : null;

            const schnitt = await pool.query<{ hrv: string | null; ruhe: string | null }>(
              `SELECT AVG(hrv)::text AS hrv, AVG(resting_hr)::text AS ruhe
                 FROM garmin_days
                WHERE user_id = $1 AND date < $2 AND date >= $2::date - INTERVAL '14 days'
                  AND (hrv IS NOT NULL OR resting_hr IS NOT NULL)`,
              [u.id, heute],
            );
            const hrvSchnitt = schnitt.rows[0]?.hrv ? Number(schnitt.rows[0].hrv) : null;
            const ruheSchnitt = schnitt.rows[0]?.ruhe ? Number(schnitt.rows[0].ruhe) : null;

            const gruende: string[] = [];
            if (std != null && std < 6) gruende.push(`nur ${String(std).replace(".", ",")} Stunden Schlaf`);
            if (score != null && score < 50) gruende.push(`Schlafscore ${score}`);
            if (hrv != null && hrvSchnitt != null && hrv < hrvSchnitt * 0.85) {
              gruende.push(`HRV ${hrv} ms (Schnitt ${Math.round(hrvSchnitt)})`);
            }
            if (ruhe != null && ruheSchnitt != null && ruhe > ruheSchnitt + 5) {
              gruende.push(`Ruhepuls ${ruhe} (Schnitt ${Math.round(ruheSchnitt)})`);
            }

            if (gruende.length >= 2) {
              await benachrichtige(pool as never, sendeAn(u.id), u.id, {
                kategorie: "gesundheit",
                ereignis: "gesundheit-auffaellig",
                schluessel: heute,
                titel: "Heute lieber ruhiger",
                text: `${gruende.join(", ")}. Ein lockerer Tag bringt mehr als ein harter.`,
                url: "https://fitness.nas-timgreen.com/#/wellness",
                tag: "gesundheit",
                rhythmus: "morgen",
              });
            }
          }

          /* ---- 6. Abendrückblick ---------------------------------------- */
          /*
           * Tagesbilanz um 20 Uhr: was gegessen, was verbraucht, was trainiert.
           * Genau das, was Tim abends wissen will, ohne die App zu öffnen.
           */
          if (stunde === 20) {
            const [ess, verbrannt, einheiten] = await Promise.all([
              pool.query<{ kcal: string; protein: string }>(
                `SELECT COALESCE(SUM(calories),0)::text AS kcal, COALESCE(SUM(protein),0)::text AS protein
                   FROM nutrition WHERE user_id = $1 AND date = $2`,
                [u.id, heute],
              ),
              pool.query<{ kcal: string; n: string }>(
                `SELECT COALESCE(SUM(calories_burned),0)::text AS kcal, COUNT(*)::text AS n
                   FROM workouts WHERE user_id = $1 AND date = $2`,
                [u.id, heute],
              ),
              pool.query<{ n: string }>(
                `SELECT COUNT(*)::text AS n FROM garmin_activities WHERE user_id = $1 AND date = $2`,
                [u.id, heute],
              ),
            ]);
            const gegessen = Math.round(Number(ess.rows[0]?.kcal ?? 0));
            const prot = Math.round(Number(ess.rows[0]?.protein ?? 0));
            const verbraucht = Math.round(Number(verbrannt.rows[0]?.kcal ?? 0));
            const anzahlEinheiten = Number(verbrannt.rows[0]?.n ?? 0) + Number(einheiten.rows[0]?.n ?? 0);
            const zielKcal = (goals as { dailyCalories?: number }).dailyCalories ?? null;

            if (gegessen > 0 || anzahlEinheiten > 0) {
              const teile: string[] = [`${gegessen} kcal gegessen`];
              if (verbraucht > 0) teile.push(`${verbraucht} kcal verbrannt`);
              if (prot > 0) teile.push(`${prot} g Eiweiß`);
              if (zielKcal) {
                const rest = zielKcal - gegessen;
                teile.push(rest >= 0 ? `${rest} kcal übrig` : `${Math.abs(rest)} kcal drüber`);
              }
              const bilanz = zielKcal ? gegessen - zielKcal : null;
              const urteil =
                bilanz == null ? "" :
                bilanz > 300 ? "Damit liegst du deutlich über dem Ziel." :
                bilanz > 0 ? "Knapp über dem Ziel — morgen wieder ausgleichen." :
                "Im Ziel — gut gelaufen.";

              await benachrichtige(pool as never, sendeAn(u.id), u.id, {
                kategorie: "rueckblick",
                ereignis: "abendrueckblick",
                schluessel: heute,
                titel: anzahlEinheiten > 0 ? "Dein Tag — mit Training" : "Dein Tag",
                text: [teile.join(" · ") + ".", anzahlEinheiten > 0 ? `${anzahlEinheiten} Einheit${anzahlEinheiten > 1 ? "en" : ""} absolviert.` : "Kein Training heute.", urteil]
                  .filter(Boolean)
                  .join(" "),
                url: "https://fitness.nas-timgreen.com/",
                tag: "abendrueckblick",
                rhythmus: "abend",
              });
            }
          }

          /* ---- 7. Wochenrückblick am Sonntag ---------------------------- */
          /*
           * Sonntags 18 Uhr: die Woche in Zahlen. Genau der Punkt, an dem Tim
           * sonst selbst zusammenzählt, wie oft er trainiert hat.
           */
          if (wochentag === "Sunday" && stunde === 18) {
            const woche = await pool.query<{
              einheiten: string;
              kcal_schnitt: string;
              schlaf_schnitt: string;
            }>(
              `SELECT (SELECT COUNT(*)::text FROM workouts w
                        WHERE w.user_id = $1 AND w.date >= $2::date - INTERVAL '6 days') AS einheiten,
                      (SELECT COALESCE(ROUND(AVG(t.kcal)),0)::text FROM (
                         SELECT SUM(calories) AS kcal FROM nutrition
                          WHERE user_id = $1 AND date >= $2::date - INTERVAL '6 days'
                          GROUP BY date) t) AS kcal_schnitt,
                      (SELECT COALESCE(ROUND(AVG(sleep_secs/3600.0)*10)/10,0)::text FROM garmin_days
                        WHERE user_id = $1 AND date >= $2::date - INTERVAL '6 days'
                          AND sleep_secs IS NOT NULL) AS schlaf_schnitt`,
              [u.id, heute],
            );
            const w = woche.rows[0];
            const einheiten = Number(w?.einheiten ?? 0);
            const kcalSchnitt = Number(w?.kcal_schnitt ?? 0);
            const schlaf = Number(w?.schlaf_schnitt ?? 0);

            if (einheiten > 0 || kcalSchnitt > 0) {
              const teile: string[] = [];
              if (einheiten > 0) teile.push(`${einheiten} Einheit${einheiten > 1 ? "en" : ""}`);
              if (kcalSchnitt > 0) teile.push(`Ø ${kcalSchnitt} kcal`);
              if (schlaf > 0) teile.push(`Ø ${String(schlaf).replace(".", ",")} h Schlaf`);
              const ziel = (goals as { trainingDaysPerWeek?: number }).trainingDaysPerWeek ?? null;
              const urteil =
                ziel == null ? "" :
                einheiten >= ziel ? `${einheiten} von ${ziel} geplanten Tagen — Woche erfüllt.` :
                `${einheiten} von ${ziel} geplanten Tagen.`;

              await benachrichtige(pool as never, sendeAn(u.id), u.id, {
                kategorie: "rueckblick",
                ereignis: "wochenrueckblick",
                schluessel: heute,
                titel: "Deine Woche",
                text: [teile.join(" · ") + ".", urteil].filter(Boolean).join(" "),
                url: "https://fitness.nas-timgreen.com/#/stats",
                tag: "wochenrueckblick",
                rhythmus: "abend",
              });
            }
          }
        } catch (e) {
          // Bisher still verschluckt — dadurch war nicht zu sehen, warum eine
          // Meldung ausblieb.
          console.error("[push] Erinnerung fehlgeschlagen:", (e as Error).message);
        }
      }
    } catch {
      /* Tabelle fehlt oder Query-Fehler — beim nächsten Takt erneut */
    } finally {
      beobachtungLaeuft = false;
    }
  };

  /** "HH:MM" aus Minuten seit Mitternacht. */
  function endeZeit(minuten: number): string {
    const m = ((minuten % 1440) + 1440) % 1440;
    return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
  }

  const beobachtungTimer = setInterval(() => void beobachtungTick(), 15 * 60_000);
  beobachtungTimer.unref?.();
  setTimeout(() => void beobachtungTick(), 45_000).unref?.();

  const erinnerungTimer = setInterval(() => void erinnerungTick(), 15 * 60_000);
  erinnerungTimer.unref?.();

  /**
   * Fuehrt die eigenen Zeitplaene des Coaches aus.
   *
   * Ein Zeitplan ist ein Auftrag in einem Satz ("Analysiere die letzte Einheit"),
   * den der Coach selbst angelegt hat. Der Nutzer sieht das Ergebnis im Chat.
   *
   * Ausloeser:
   *  - nach_training: sobald eine neue Aktivitaet importiert wurde. Erkannt an der
   *    neuesten Aktivitaets-ID - so feuert es genau einmal pro Training, nicht bei
   *    jedem Sync erneut.
   *  - taeglich/waechentlich/monatlich: Uhrzeit; laeuft nur, wenn seit dem letzten
   *    Lauf mindestens ein Tag vergangen ist (Schutz gegen Doppel-Ausfuehrung).
   */
  let zeitplanLaeuft = false;
  const coachZeitplanTick = async () => {
    if (zeitplanLaeuft) return;
    zeitplanLaeuft = true;
    try {
      const faellige = await pool.query(
        `SELECT s.*, u.profile_extras->'intervals' AS iv
           FROM coach_schedules s
           JOIN users u ON u.id = s.user_id
          WHERE s.active = TRUE`,
      );

      for (const row of faellige.rows) {
        const plan = row as Record<string, unknown> & {
          id: number;
          user_id: number;
          trigger: string;
          time_of_day: string | null;
          last_run_at: string | null;
          last_seen_activity: string | null;
          task: string;
          title: string;
          iv?: IntervalsSettings | null;
        };

        let ausloesen = false;
        let marke: string | null = null;

        if (plan.trigger === 'nach_training') {
          const neueste = plan.iv?.cache?.activities?.[0];
          const neuesteId = neueste ? String(neueste.id) : null;
          if (neuesteId && neuesteId !== plan.last_seen_activity) {
            ausloesen = true;
            marke = neuesteId;
          }
        } else {
          ausloesen = zeitpunktFaellig(plan);
        }

        if (!ausloesen) continue;

        try {
          const profil = await pool.query('SELECT * FROM users WHERE id=$1', [plan.user_id]);
          const user = profil.rows[0];
          if (!user) continue;

          const pl = await pool.query(
            'SELECT * FROM coach_plans WHERE user_id=$1 ORDER BY created_at DESC LIMIT 1',
            [plan.user_id],
          );
          const letzte = await pool.query(
            'SELECT * FROM coach_chat_messages WHERE user_id=$1 ORDER BY created_at DESC LIMIT 10',
            [plan.user_id],
          );

          const systemPrompt =
            buildCoachChatSystemPrompt({
              profile: user,
              plans: pl.rows,
              workouts: [],
              nutrition: [],
              latestPlan: pl.rows[0],
            }) +
            (plan.iv ? `\n\n${buildIntervalsContext(plan.iv)}` : '') +
            `\n\n=== EIGENER AUFTRAG ===\nDieser Auftrag wurde von dir selbst frueher eingerichtet.\n` +
            `Fuehre ihn jetzt aus und antworte in normalem Text. Kein actions-Block noetig.`;

          const raw = await completeCoachChat([
            { role: 'system', content: systemPrompt },
            {
              role: 'user',
              content: `Zeitplan "${plan.title}": ${plan.task}`,
            },
          ]);

          const { text: antwort } = parseCoachChatReply(raw);

          await pool.query(
            `INSERT INTO coach_chat_messages (user_id, role, content, actions)
             VALUES ($1,'assistant',$2,'[{"type":"zeitplan","ok":true}]'::jsonb)`,
            [plan.user_id, `**${plan.title}**\n\n${antwort}`],
          );

          await pool.query(
            `UPDATE coach_schedules
                SET last_run_at = NOW(),
                    last_seen_activity = COALESCE($2, last_seen_activity),
                    last_result = $3,
                    run_count = run_count + 1
              WHERE id = $1`,
            [plan.id, marke, antwort.slice(0, 2000)],
          );
        } catch (e) {
          await pool.query('UPDATE coach_schedules SET last_run_at = NOW() WHERE id=$1', [plan.id]).catch(
            () => {},
          );
          console.warn(`[coach] Zeitplan ${plan.id}:`, e);
        }
      }
    } catch (e) {
      console.warn('[coach] Zeitplaene:', e);
    } finally {
      zeitplanLaeuft = false;
    }
  };

  // Jede Minute pruefen - die Ausfuehrung selbst ist durch last_run_at gesperrt.
  const zeitplanTimer = setInterval(() => void coachZeitplanTick(), 60_000);
  zeitplanTimer.unref?.();

  /** Prueft, ob ein Zeit-Ausloeser jetzt faellig ist. */
  function zeitpunktFaellig(plan: {
    trigger: string;
    time_of_day: string | null;
    last_run_at: string | null;
  }): boolean {
    const jetzt = new Date();
    const [hh, mm] = String(plan.time_of_day ?? '08:00')
      .split(':')
      .map((n) => Number(n) || 0);

    // Erst ab der eingestellten Uhrzeit (lokale Zeit des Servers).
    if (jetzt.getHours() < hh || (jetzt.getHours() === hh && jetzt.getMinutes() < mm)) return false;

    if (!plan.last_run_at) return true;
    const letzter = new Date(plan.last_run_at);
    const stunden = (jetzt.getTime() - letzter.getTime()) / 3_600_000;

    if (plan.trigger === 'taeglich') return stunden >= 20;
    if (plan.trigger === 'waechentlich') return stunden >= 24 * 6;
    return stunden >= 24 * 27;
  }
}

import { pool } from "./serverFoundation";
import type { GarminCache } from "../garmin";

/**
 * Garmin-Einstellungen und Datenquellen-Schalter. Aus server.ts gehoben (Phase 0),
 * damit Routenmodule (z.B. Chat-Auto-Sync) und die verbleibenden Garmin-Routen
 * dieselben Helfer nutzen.
 */
export type GarminSettings = {
  apiKey?: string;
  connectedAt?: string;
  displayName?: string;
  lastError?: string;
  cache?: GarminCache;
  lastAutoSyncAt?: string;
  /** Zeitpunkt des letzten VOLLEN Abgleichs (Historie, Schlaf, Aktivitaeten). */
  lastVollSyncAt?: string;
  /**
   * Zeitpunkt des letzten Aktivitaeten-Abrufs.
   *
   * Eigenes Feld, weil Aktivitaeten kuerzer takten als der volle Lauf: Wer
   * eine Einheit aufzeichnet, soll sie nach Minuten sehen, nicht nach einer
   * halben Stunde.
   */
  lastAktivitaetSyncAt?: string;
  /** Zugang ueber Garmin-Login (inoffiziell, kein Tageslimit). */
  login?: {
    email?: string;
    passwort?: string;
    tokens?: string;
    verbundenAm?: string;
    fehler?: string;
  };
  /**
   * Welche Datenquellen benutzt werden. Der Login ist immer aktiv, sobald
   * Tokens da sind; Personal API und Intervals lassen sich getrennt
   * abschalten, um eine Quelle isoliert zu beurteilen.
   */
  quellen?: {
    personalApi?: boolean;
    intervals?: boolean;
    /** Werte aus der App nach Garmin schreiben (Gewicht, Wasser). */
    schreiben?: boolean;
  };
};

export const readGarminSettings = async (userId: number): Promise<GarminSettings> => {
  const r = await pool.query("SELECT profile_extras FROM users WHERE id=$1", [userId]);
  const extras = (r.rows[0]?.profile_extras || {}) as Record<string, unknown>;
  return (extras.garmin as GarminSettings) || {};
};

export const writeGarminSettings = async (userId: number, next: GarminSettings): Promise<void> => {
  await pool.query(
    `UPDATE users
        SET profile_extras = COALESCE(profile_extras,'{}'::jsonb)
            || jsonb_build_object('garmin', $2::jsonb),
            updated_at = NOW()
      WHERE id=$1`,
    [userId, JSON.stringify(next)],
  );
};

/**
 * Datenquellen-Schalter.
 *
 * Tim wollte Personal API und Intervals.icu VORÜBERGEHEND stilllegen, um zu
 * sehen, was der Garmin-Login allein liefert. Beide Wege sind deshalb
 * abschaltbar; Standard ist "an", damit sich nichts unbemerkt ändert.
 *
 * Ablage in `profile_extras.garmin.quellen`, nicht in den jeweiligen
 * Zugangsdaten — so bleibt der Schalter erhalten, wenn ein Key neu gesetzt
 * oder getrennt wird.
 */
export type QuellenSettings = {
  personalApi?: boolean;
  intervals?: boolean;
  schreiben?: boolean;
};

export const leseQuellen = async (
  userId: number,
): Promise<{ personalApi: boolean; intervals: boolean; schreiben: boolean }> => {
  const r = await pool.query("SELECT profile_extras FROM users WHERE id=$1", [userId]);
  const extras = (r.rows[0]?.profile_extras || {}) as Record<string, unknown>;
  const garmin = (extras.garmin || {}) as { quellen?: QuellenSettings };
  const q = garmin.quellen ?? {};
  return {
    // Nur ein ausdrückliches `false` schaltet ab — fehlende Werte bleiben an.
    personalApi: q.personalApi !== false,
    intervals: q.intervals !== false,
    schreiben: q.schreiben !== false,
  };
};

export const setzeQuellen = async (userId: number, naechste: QuellenSettings): Promise<void> => {
  const g = await readGarminSettings(userId);
  await writeGarminSettings(userId, { ...g, quellen: { ...(g.quellen ?? {}), ...naechste } });
};

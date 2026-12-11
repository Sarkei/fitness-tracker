package com.sarkei.fitness.widget;

import org.json.JSONException;
import org.json.JSONObject;

/**
 * Was ein Widget anzeigen darf — eine Antwort von `/api/widget/status`.
 *
 * Bewusst flach: RemoteViews kann nur Zahlen und Texte setzen, also wird hier
 * schon alles in Anzeigeform gebracht (Sekunden, Promille, fertige Etiketten).
 */
final class Stand {

    boolean verbunden;
    long standMillis;

    /* Fasten */
    boolean fastenAktiv;
    String label = "";
    String phaseText = "";
    boolean fastet;
    long restSekunden;
    int fortschrittPromille;
    String bisUhr = "";
    int serie;

    /* Heute */
    int kcal;
    int kcalZiel;
    /** Budget für Zahl und Balken: Garmin, sonst das Profilziel. */
    int kcalBudget;
    boolean budgetVonGarmin;
    int protein;
    int proteinZiel;
    int carbs;
    int carbsZiel;
    int fat;
    int fatZiel;
    int schritte;
    int schritteZiel;

    /* Wasser */
    int wasserMl;
    int wasserZiel = 2000;

    /* Erholung */
    int schlafMinuten;
    int schlafScore;
    int readiness;
    String readinessText = "";

    static Stand leer() {
        return new Stand();
    }

    /** Antwort des Servers einlesen. Fehlende Felder bleiben auf ihren Vorgaben. */
    static Stand ausJson(String json) {
        Stand s = new Stand();
        if (json == null || json.trim().isEmpty()) {
            return s;
        }
        try {
            JSONObject o = new JSONObject(json);
            JSONObject f = o.optJSONObject("fasten");
            if (f != null) {
                s.fastenAktiv = f.optBoolean("aktiv", false);
                s.label = f.optString("label", "");
                s.phaseText = f.optString("phaseText", "");
                s.fastet = "fasting".equals(f.optString("phase", ""));
                s.restSekunden = f.optLong("restSekunden", 0L);
                s.fortschrittPromille = (int) Math.round(f.optDouble("fortschritt", 0) * 1000);
                s.bisUhr = f.optString("bisUhr", "");
                s.serie = f.optInt("serie", 0);
            }
            JSONObject h = o.optJSONObject("heute");
            if (h != null) {
                s.kcal = h.optInt("kcal", 0);
                s.kcalZiel = h.optInt("kcalZiel", 0);
                /* Ältere Server kennen nur kcalZiel — dann bleibt das das Budget. */
                s.kcalBudget = h.optInt("kcalBudget", s.kcalZiel);
                s.budgetVonGarmin = "garmin".equals(h.optString("budgetQuelle", ""));
                s.protein = h.optInt("protein", 0);
                s.proteinZiel = h.optInt("proteinZiel", 0);
                s.carbs = h.optInt("carbs", 0);
                s.carbsZiel = h.optInt("carbsZiel", 0);
                s.fat = h.optInt("fat", 0);
                s.fatZiel = h.optInt("fatZiel", 0);
                s.schritte = h.optInt("schritte", 0);
                s.schritteZiel = h.optInt("schritteZiel", 0);
            }
            JSONObject w = o.optJSONObject("wasser");
            if (w != null) {
                s.wasserMl = w.optInt("ml", 0);
                s.wasserZiel = w.optInt("ziel", 2000);
            }
            JSONObject e = o.optJSONObject("erholung");
            if (e != null) {
                s.schlafMinuten = e.optInt("schlafMinuten", 0);
                s.schlafScore = e.optInt("schlafScore", 0);
                s.readiness = e.optInt("readiness", 0);
                s.readinessText = e.optString("readinessText", "");
            }
            s.verbunden = true;
        } catch (JSONException e) {
            return Stand.leer();
        }
        return s;
    }
}

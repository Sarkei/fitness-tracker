package com.sarkei.fitness.widget;

import org.json.JSONObject;

/**
 * Eine geschätzte Mahlzeit aus dem Schnell-Erfassungs-Fenster.
 *
 * Der Server liefert Name, Kalorien und Makros; gespeichert wird erst, wenn der
 * Nutzer im Fenster auf „Speichern" tippt. Damit landet keine Schätzung
 * ungesehen im Protokoll, und trotzdem braucht es keinen WebView.
 */
final class EssenSchaetzung {

    String name = "";
    int kcal;
    int protein;
    int carbs;
    int fat;
    String quelle = "";
    String menge = "";

    static EssenSchaetzung ausJson(String json) {
        if (json == null || json.trim().isEmpty()) {
            return null;
        }
        try {
            JSONObject o = new JSONObject(json).optJSONObject("schaetzung");
            if (o == null) {
                return null;
            }
            EssenSchaetzung s = new EssenSchaetzung();
            s.name = o.optString("name", "Mahlzeit");
            s.kcal = o.optInt("kcal", 0);
            s.protein = o.optInt("protein", 0);
            s.carbs = o.optInt("carbs", 0);
            s.fat = o.optInt("fat", 0);
            s.quelle = o.optString("quelle", "");
            s.menge = o.optString("menge", "");
            return s;
        } catch (Exception e) {
            return null;
        }
    }

    /** Kurzzeile für das Fenster nach der Schätzung. */
    String anzeige() {
        StringBuilder b = new StringBuilder();
        b.append(kcal).append(" kcal");
        b.append(" · P ").append(protein).append(" g");
        b.append(" · K ").append(carbs).append(" g");
        b.append(" · F ").append(fat).append(" g");
        if (!menge.isEmpty()) {
            b.append(" · ").append(menge);
        }
        return b.toString();
    }
}

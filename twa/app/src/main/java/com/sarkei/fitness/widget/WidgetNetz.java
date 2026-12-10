package com.sarkei.fitness.widget;

import android.content.Context;
import android.util.Log;

import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;

/**
 * Der Datenweg der Widgets: drei Aufrufe gegen `/api/widget`.
 *
 * Kein OkHttp, keine zusätzliche Abhängigkeit — HttpURLConnection reicht für
 * drei kleine JSON-Aufrufe und hält die APK klein. Alle Aufrufe laufen im
 * Hintergrundfaden; das Ergebnis ist `null`, wenn das Netz oder der Server
 * nicht mitspielt (Widgets zeigen dann den letzten bekannten Stand).
 */
final class WidgetNetz {

    private static final String TAG = "FitnessWidget";
    private static final int TIMEOUT_MS = 8000;

    private WidgetNetz() {
    }

    static Stand holeStatus(Context c) {
        String json = ruf(c, "GET", "/api/widget/status", null);
        if (json == null) {
            return null;
        }
        WidgetDaten.setzeStatusJson(c, json);
        WidgetDaten.setzeStand(c, System.currentTimeMillis());
        return Stand.ausJson(json);
    }

    /** Phase umschalten: `fasting`, `eating` oder `umschalten`. */
    static Stand schalteFasten(Context c, String phase) {
        String body = "{\"phase\":\"" + phase + "\"}";
        String json = ruf(c, "POST", "/api/widget/fasten", body);
        if (json == null) {
            return null;
        }
        WidgetDaten.setzeStatusJson(c, json);
        WidgetDaten.setzeStand(c, System.currentTimeMillis());
        return Stand.ausJson(json);
    }

    /** Wasser nachtragen. Liefert den neuen Tagesstand in ml oder -1. */
    static int addiereWasser(Context c, int ml) {
        String json = ruf(c, "POST", "/api/widget/wasser", "{\"ml\":" + ml + "}");
        if (json == null) {
            return -1;
        }
        try {
            int neu = new JSONObject(json).getJSONObject("wasser").optInt("ml", 0);
            WidgetDaten.setzeStand(c, System.currentTimeMillis());
            return neu;
        } catch (Exception e) {
            return -1;
        }
    }

    /** Kopplungscode gegen ein Geräte-Token tauschen. */
    static String paare(Context c, String code, String geraet) {
        String body = "{\"code\":\"" + code + "\",\"geraet\":\"" + geraet.replace("\"", "") + "\"}";
        String json = ruf(c, "POST", "/api/widget/paar", body, false);
        if (json == null) {
            return null;
        }
        try {
            return new JSONObject(json).optString("token", "");
        } catch (Exception e) {
            return null;
        }
    }

    private static String ruf(Context c, String methode, String pfad, String body) {
        return ruf(c, methode, pfad, body, true);
    }

    private static String ruf(Context c, String methode, String pfad, String body, boolean mitToken) {
        HttpURLConnection verbindung = null;
        try {
            URL url = new URL(WidgetDaten.BASIS + pfad);
            verbindung = (HttpURLConnection) url.openConnection();
            verbindung.setRequestMethod(methode);
            verbindung.setConnectTimeout(TIMEOUT_MS);
            verbindung.setReadTimeout(TIMEOUT_MS);
            verbindung.setRequestProperty("Accept", "application/json");
            verbindung.setRequestProperty("User-Agent", "FitnessWidget/1.0 (Android)");
            if (mitToken) {
                String token = WidgetDaten.token(c);
                if (token.isEmpty()) {
                    return null;
                }
                verbindung.setRequestProperty("X-Widget-Token", token);
            }
            if (body != null) {
                verbindung.setDoOutput(true);
                verbindung.setRequestProperty("Content-Type", "application/json; charset=utf-8");
                byte[] roh = body.getBytes(StandardCharsets.UTF_8);
                verbindung.setFixedLengthStreamingMode(roh.length);
                try (OutputStream aus = verbindung.getOutputStream()) {
                    aus.write(roh);
                }
            }
            int status = verbindung.getResponseCode();
            if (status < 200 || status >= 300) {
                Log.w(TAG, pfad + " -> HTTP " + status);
                return null;
            }
            try (InputStream ein = verbindung.getInputStream();
                 BufferedReader leser = new BufferedReader(new InputStreamReader(ein, StandardCharsets.UTF_8))) {
                StringBuilder text = new StringBuilder();
                String zeile;
                while ((zeile = leser.readLine()) != null) {
                    text.append(zeile);
                }
                return text.toString();
            }
        } catch (Exception e) {
            Log.w(TAG, pfad + " fehlgeschlagen: " + e.getMessage());
            return null;
        } finally {
            if (verbindung != null) {
                verbindung.disconnect();
            }
        }
    }
}

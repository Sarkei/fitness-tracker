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
 * Der Datenweg der Widgets: Aufrufe gegen `/api/widget`.
 *
 * Kein OkHttp, keine zusätzliche Abhängigkeit — HttpURLConnection reicht für
 * kleine JSON-Aufrufe und hält die APK klein. Alle Aufrufe laufen im
 * Hintergrundfaden; das Ergebnis ist `null`, wenn das Netz oder der Server
 * nicht mitspielt (Widgets zeigen dann den letzten bekannten Stand).
 */
final class WidgetNetz {

    private static final String TAG = "FitnessWidget";
    private static final int TIMEOUT_MS = 8000;
    /** KI-Schätzung dauert länger als ein Statusabruf — Foto erst recht. */
    private static final int TIMEOUT_KI_MS = 30000;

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
        String json = ruf(c, "POST", "/api/widget/paar", body, false, TIMEOUT_MS);
        if (json == null) {
            return null;
        }
        try {
            return new JSONObject(json).optString("token", "");
        } catch (Exception e) {
            return null;
        }
    }

    /** Barcode auflösen — noch ohne Speichern. */
    static EssenSchaetzung schaetzeBarcode(Context c, String code) {
        String body = "{\"code\":\"" + code.replaceAll("\\D", "") + "\"}";
        return schaetzungAus(ruf(c, "POST", "/api/widget/essen/barcode", body, true, TIMEOUT_KI_MS));
    }

    /** Beschreibung auswerten („Döner mit Salat"). */
    static EssenSchaetzung schaetzeText(Context c, String text) {
        String body = "{\"text\":\"" + jsonText(text) + "\"}";
        return schaetzungAus(ruf(c, "POST", "/api/widget/essen/schaetzen", body, true, TIMEOUT_KI_MS));
    }

    /** Foto auswerten; `dataUrl` ist ein vollständiges `data:image/jpeg;base64,…`. */
    static EssenSchaetzung schaetzeFoto(Context c, String dataUrl) {
        String body = "{\"imageDataUrl\":\"" + dataUrl + "\"}";
        return schaetzungAus(ruf(c, "POST", "/api/widget/essen/schaetzen", body, true, TIMEOUT_KI_MS));
    }

    /** Eintrag ins Tagesprotokoll schreiben. */
    static boolean speichereEssen(Context c, EssenSchaetzung s) {
        if (s == null) {
            return false;
        }
        String body = "{\"name\":\"" + jsonText(s.name) + "\""
                + ",\"kcal\":" + s.kcal
                + ",\"protein\":" + s.protein
                + ",\"carbs\":" + s.carbs
                + ",\"fat\":" + s.fat
                + ",\"quelle\":\"" + jsonText(s.quelle) + "\""
                + ",\"menge\":\"" + jsonText(s.menge) + "\"}";
        String json = ruf(c, "POST", "/api/widget/essen", body, true, TIMEOUT_KI_MS);
        if (json == null) {
            return false;
        }
        try {
            JSONObject o = new JSONObject(json).optJSONObject("status");
            if (o != null) {
                WidgetDaten.setzeStatusJson(c, o.toString());
                WidgetDaten.setzeStand(c, System.currentTimeMillis());
            }
            return true;
        } catch (Exception e) {
            return false;
        }
    }

    private static EssenSchaetzung schaetzungAus(String json) {
        if (json == null) {
            return null;
        }
        return EssenSchaetzung.ausJson(json);
    }

    /** Text für ein JSON-Feld maskieren (Anführungszeichen, Steuerzeichen). */
    private static String jsonText(String wert) {
        StringBuilder b = new StringBuilder();
        String roh = wert == null ? "" : wert;
        for (int i = 0; i < roh.length(); i += 1) {
            char z = roh.charAt(i);
            switch (z) {
                case '"':
                    b.append("\\\"");
                    break;
                case '\\':
                    b.append("\\\\");
                    break;
                case '\n':
                    b.append("\\n");
                    break;
                case '\r':
                    b.append("\\r");
                    break;
                case '\t':
                    b.append("\\t");
                    break;
                default:
                    if (z < 0x20) {
                        b.append(' ');
                    } else {
                        b.append(z);
                    }
            }
        }
        return b.toString();
    }

    private static String ruf(Context c, String methode, String pfad, String body) {
        return ruf(c, methode, pfad, body, true, TIMEOUT_MS);
    }

    private static String ruf(Context c, String methode, String pfad, String body, boolean mitToken) {
        return ruf(c, methode, pfad, body, mitToken, TIMEOUT_MS);
    }

    private static String ruf(
            Context c, String methode, String pfad, String body, boolean mitToken, int timeoutMs) {
        HttpURLConnection verbindung = null;
        try {
            URL url = new URL(WidgetDaten.BASIS + pfad);
            verbindung = (HttpURLConnection) url.openConnection();
            verbindung.setRequestMethod(methode);
            verbindung.setConnectTimeout(TIMEOUT_MS);
            verbindung.setReadTimeout(timeoutMs);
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

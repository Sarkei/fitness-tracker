package com.sarkei.fitness.widget;

import android.content.Context;
import android.content.SharedPreferences;

/**
 * Ablage für Geräte-Token, letzten Status und die Einstellung zum Dienst.
 *
 * Widgets und Vordergrunddienst laufen im selben Prozess wie die App, deshalb
 * reicht SharedPreferences. Der Token ist der einzige Weg an Daten, wenn
 * niemand angemeldet ist — genau deshalb liegt er hier und nicht im WebView.
 */
final class WidgetDaten {

    /** Adresse der App; ein Ort, damit ein Domainwechsel nicht drei Stellen braucht. */
    static final String BASIS = "https://fitness.nas-timgreen.com";

    private static final String DATEI = "fitness_widget";

    private WidgetDaten() {
    }

    private static SharedPreferences datei(Context c) {
        return c.getSharedPreferences(DATEI, Context.MODE_PRIVATE);
    }

    static boolean verbunden(Context c) {
        return !token(c).isEmpty();
    }

    static String token(Context c) {
        return datei(c).getString("token", "");
    }

    static void setzeToken(Context c, String token) {
        datei(c).edit().putString("token", token == null ? "" : token).apply();
    }

    static String geraet(Context c) {
        return datei(c).getString("geraet", "Android");
    }

    static void setzeGeraet(Context c, String name) {
        datei(c).edit().putString("geraet", name).apply();
    }

    /** Letzte Serverantwort als Rohtext — Anzeige, wenn das Netz fehlt. */
    static String statusJson(Context c) {
        return datei(c).getString("status", "");
    }

    static void setzeStatusJson(Context c, String json) {
        datei(c).edit().putString("status", json).apply();
    }

    static long stand(Context c) {
        return datei(c).getLong("stand", 0L);
    }

    static void setzeStand(Context c, long millis) {
        datei(c).edit().putLong("stand", millis).apply();
    }

    /** Dauerhafte Fasten-Benachrichtigung an oder aus. */
    static boolean dienstAn(Context c) {
        return datei(c).getBoolean("dienst", false);
    }

    static void setzeDienst(Context c, boolean an) {
        datei(c).edit().putBoolean("dienst", an).apply();
    }

    static void trennen(Context c) {
        datei(c).edit().clear().apply();
    }
}

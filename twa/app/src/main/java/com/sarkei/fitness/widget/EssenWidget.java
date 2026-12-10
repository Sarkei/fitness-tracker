package com.sarkei.fitness.widget;

import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;
import android.view.View;
import android.widget.RemoteViews;

import com.sarkei.fitness.R;

import java.text.NumberFormat;
import java.util.Locale;

/**
 * Essen-Widget: Kalorien und Makros des Tages, daneben drei Knöpfe.
 *
 * Die Knöpfe öffnen kein App-Fenster, sondern ein kleines Fenster über dem
 * Homescreen: Barcode scannen, Foto machen, Essen beschreiben. Gespeichert wird
 * über den Server, damit die App denselben Stand sieht.
 */
public class EssenWidget extends AppWidgetProvider {

    @Override
    public void onUpdate(Context context, AppWidgetManager manager, int[] ids) {
        WidgetAktualisierer.zeichne(context, Stand.ausJson(WidgetDaten.statusJson(context)));
        WidgetAktualisierer.alle(context);
    }

    private static String zahl(int wert) {
        return NumberFormat.getIntegerInstance(Locale.GERMANY).format(wert);
    }

    static RemoteViews baue(Context c, Stand s) {
        RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.widget_essen);
        v.setOnClickPendingIntent(R.id.w_essen_wurzel, WidgetAktualisierer.appIntent(c));

        if (!s.verbunden) {
            v.setTextViewText(R.id.w_essen_kcal, c.getString(R.string.widget_nicht_gekoppelt));
            v.setTextViewText(R.id.w_essen_ziel, "");
            v.setTextViewText(R.id.w_essen_makros, "");
            v.setViewVisibility(R.id.w_essen_scan, View.GONE);
            v.setViewVisibility(R.id.w_essen_foto, View.GONE);
            v.setViewVisibility(R.id.w_essen_text, View.GONE);
            v.setProgressBar(R.id.w_essen_balken, 1000, 0, false);
            return v;
        }

        v.setViewVisibility(R.id.w_essen_scan, View.VISIBLE);
        v.setViewVisibility(R.id.w_essen_foto, View.VISIBLE);
        v.setViewVisibility(R.id.w_essen_text, View.VISIBLE);

        v.setTextViewText(R.id.w_essen_kcal, zahl(s.kcal));
        v.setTextViewText(R.id.w_essen_ziel, "/ " + zahl(s.kcalZiel) + " kcal");
        v.setTextViewText(
                R.id.w_essen_makros,
                "P " + s.protein + " · K " + s.carbs + " · F " + s.fat + " g");

        v.setOnClickPendingIntent(
                R.id.w_essen_scan,
                WidgetAktualisierer.erfassungIntent(c, SchnellErfassung.MODUS_BARCODE, 111));
        v.setOnClickPendingIntent(
                R.id.w_essen_foto,
                WidgetAktualisierer.erfassungIntent(c, SchnellErfassung.MODUS_FOTO, 112));
        v.setOnClickPendingIntent(
                R.id.w_essen_text,
                WidgetAktualisierer.erfassungIntent(c, SchnellErfassung.MODUS_TEXT, 113));

        int promille = s.kcalZiel > 0 ? Math.min(1000, Math.round(s.kcal * 1000f / s.kcalZiel)) : 0;
        v.setProgressBar(R.id.w_essen_balken, 1000, promille, false);
        return v;
    }
}

package com.sarkei.fitness.widget;

import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;
import android.view.View;
import android.widget.RemoteViews;

import com.sarkei.fitness.R;

/**
 * Erholungs-Widget: Schlafdauer, Schlafscore und Trainingsbereitschaft.
 *
 * Die Daten kommen aus den Garmin-Tageswerten (Schlaf der letzten Nacht und
 * Garmins Readiness). Fehlt beides, sagt das Widget das offen statt Nullen zu
 * zeigen — Nullen lesen sich wie ein schlechter Tag.
 */
public class ErholungWidget extends AppWidgetProvider {

    @Override
    public void onUpdate(Context context, AppWidgetManager manager, int[] ids) {
        WidgetAktualisierer.zeichne(context, Stand.ausJson(WidgetDaten.statusJson(context)));
        WidgetAktualisierer.alle(context);
    }

    /** 432 → „7 h 12". */
    static String schlaf(int minuten) {
        if (minuten <= 0) {
            return "–";
        }
        int h = minuten / 60;
        int m = minuten % 60;
        return h + " h " + (m < 10 ? "0" + m : String.valueOf(m));
    }

    static RemoteViews baue(Context c, Stand s) {
        RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.widget_erholung);
        v.setOnClickPendingIntent(R.id.w_erholung_wurzel, WidgetAktualisierer.appIntent(c));

        if (!s.verbunden) {
            v.setTextViewText(R.id.w_erholung_schlaf, c.getString(R.string.widget_platzhalter));
            v.setTextViewText(R.id.w_erholung_hinweis, c.getString(R.string.widget_tippen_verbinden));
            v.setTextViewText(R.id.w_erholung_score, "");
            v.setTextViewText(R.id.w_erholung_bereit, "");
            v.setViewVisibility(R.id.w_erholung_bereit, View.GONE);
            v.setProgressBar(R.id.w_erholung_balken, 1000, 0, false);
            return v;
        }

        if (s.schlafMinuten <= 0 && s.schlafScore <= 0 && s.readiness <= 0) {
            v.setTextViewText(R.id.w_erholung_schlaf, c.getString(R.string.widget_platzhalter));
            v.setTextViewText(R.id.w_erholung_hinweis, c.getString(R.string.widget_erholung_leer));
            v.setTextViewText(R.id.w_erholung_score, "");
            v.setTextViewText(R.id.w_erholung_bereit, "");
            v.setViewVisibility(R.id.w_erholung_bereit, View.GONE);
            v.setProgressBar(R.id.w_erholung_balken, 1000, 0, false);
            return v;
        }

        v.setTextViewText(R.id.w_erholung_schlaf, schlaf(s.schlafMinuten));
        v.setTextViewText(R.id.w_erholung_hinweis, "");
        v.setTextViewText(
                R.id.w_erholung_score,
                s.schlafScore > 0 ? c.getString(R.string.widget_erholung_score, s.schlafScore) : "");

        String bereit = s.readinessText.isEmpty()
                ? (s.readiness > 0 ? c.getString(R.string.widget_erholung_bereit, s.readiness) : "")
                : c.getString(R.string.widget_erholung_bereit_wort, s.readinessText);
        v.setTextViewText(R.id.w_erholung_bereit, bereit);
        v.setViewVisibility(R.id.w_erholung_bereit, bereit.isEmpty() ? View.GONE : View.VISIBLE);

        int promille = Math.min(1000, Math.max(0, s.readiness * 10));
        v.setProgressBar(R.id.w_erholung_balken, 1000, promille, false);
        return v;
    }
}

package com.sarkei.fitness.widget;

import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;
import android.os.SystemClock;
import android.view.View;
import android.widget.RemoteViews;
import com.sarkei.fitness.R;

/**
 * Fasten-Widget: eine Zeile hoch, vier bis fünf breit.
 *
 * Zeigt Phase, Restzeit als laufenden Countdown und einen Knopf, der die Phase
 * vorzeitig umschaltet (wie der Knopf auf „Heute"). Der Countdown ist ein
 * Chronometer — Android rechnet ihn selbst, das Widget muss nicht sekündlich
 * neu gezeichnet werden.
 */
public class FastenWidget extends AppWidgetProvider {

    @Override
    public void onUpdate(Context context, AppWidgetManager manager, int[] ids) {
        WidgetAktualisierer.zeichne(context, Stand.ausJson(WidgetDaten.statusJson(context)));
        WidgetAktualisierer.alle(context);
    }

    static RemoteViews baue(Context c, Stand s) {
        RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.widget_fasten);
        v.setOnClickPendingIntent(R.id.w_fasten_wurzel, WidgetAktualisierer.appIntent(c));

        if (!s.verbunden) {
            v.setTextViewText(R.id.w_fasten_kopf, c.getString(R.string.widget_nicht_gekoppelt));
            v.setViewVisibility(R.id.w_fasten_uhr, View.GONE);
            v.setViewVisibility(R.id.w_fasten_balken_fast, View.GONE);
            v.setViewVisibility(R.id.w_fasten_balken_essen, View.GONE);
            v.setTextViewText(R.id.w_fasten_knopf, c.getString(R.string.konfig_verbinden));
            v.setOnClickPendingIntent(R.id.w_fasten_knopf, WidgetAktualisierer.appIntent(c));
            return v;
        }

        if (!s.fastenAktiv) {
            v.setTextViewText(R.id.w_fasten_kopf, c.getString(R.string.widget_fasten_leer));
            v.setViewVisibility(R.id.w_fasten_uhr, View.GONE);
            v.setViewVisibility(R.id.w_fasten_balken_fast, View.GONE);
            v.setViewVisibility(R.id.w_fasten_balken_essen, View.GONE);
            v.setTextViewText(R.id.w_fasten_knopf, c.getString(R.string.widget_fasten_einrichten));
            v.setOnClickPendingIntent(R.id.w_fasten_knopf, WidgetAktualisierer.appIntent(c));
            return v;
        }

        String kopf = s.phaseText;
        if (!s.bisUhr.isEmpty()) {
            kopf = kopf + " · " + c.getString(R.string.benachrichtigung_bis, s.bisUhr);
        }
        v.setTextViewText(R.id.w_fasten_kopf, kopf);
        v.setViewVisibility(R.id.w_fasten_uhr, View.VISIBLE);
        long basis = SystemClock.elapsedRealtime() + Math.max(0L, s.restSekunden) * 1000L;
        v.setChronometer(R.id.w_fasten_uhr, basis, null, true);

        v.setTextViewText(
                R.id.w_fasten_knopf,
                c.getString(s.fastet ? R.string.widget_fasten_umschalten : R.string.widget_fasten_starten));
        v.setOnClickPendingIntent(
                R.id.w_fasten_knopf,
                WidgetAktualisierer.knopfIntent(
                        c, WidgetAktualisierer.AKTION_FASTEN, 11, s.fastet ? "eating" : "fasting", 0));

        int balken = s.fastet ? R.id.w_fasten_balken_fast : R.id.w_fasten_balken_essen;
        int still = s.fastet ? R.id.w_fasten_balken_essen : R.id.w_fasten_balken_fast;
        v.setViewVisibility(balken, View.VISIBLE);
        v.setViewVisibility(still, View.GONE);
        v.setProgressBar(balken, 1000, s.fortschrittPromille, false);
        return v;
    }
}

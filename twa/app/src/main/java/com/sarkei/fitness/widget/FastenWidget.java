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
 * Zeigt die Phase als Etikett, die Restzeit als laufenden Countdown und einen
 * Knopf, der die Phase vorzeitig umschaltet (wie der Knopf auf „Heute"). Der
 * Countdown ist ein Chronometer — Android rechnet ihn selbst, das Widget muss
 * nicht sekündlich neu gezeichnet werden.
 *
 * Seit 4.5.0 eine Akzentfarbe für beide Phasen. Das Essensfenster zeigt sich
 * nur noch an Text und einer kleinen Plakette „ERLAUBT" (Lagune) — vorher
 * wechselten Karte und Balken die Farbe, was im Wechsel unruhig wirkte.
 */
public class FastenWidget extends AppWidgetProvider {

    @Override
    public void onUpdate(Context context, AppWidgetManager manager, int[] ids) {
        WidgetAktualisierer.zeichne(context, Stand.ausJson(WidgetDaten.statusJson(context)));
        WidgetAktualisierer.alle(context);
    }

    /** Etikett oben: Phase, dazu der Plan („FASTEN · 16:8"). */
    private static String etikett(Context c, Stand s) {
        String phase = c.getString(s.fastet ? R.string.widget_kicker_fastend : R.string.widget_kicker_essensfenster);
        return s.label.isEmpty() ? phase : phase + " · " + s.label;
    }

    static RemoteViews baue(Context c, Stand s) {
        RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.widget_fasten);
        v.setOnClickPendingIntent(R.id.w_fasten_wurzel, WidgetAktualisierer.appIntent(c));

        if (!s.verbunden) {
            v.setTextViewText(R.id.w_fasten_kicker, c.getString(R.string.widget_kicker_fastend));
            v.setTextViewText(R.id.w_fasten_serie, "");
            v.setViewVisibility(R.id.w_fasten_serie, View.GONE);
            v.setTextViewText(R.id.w_fasten_bis, c.getString(R.string.widget_nicht_gekoppelt));
            v.setViewVisibility(R.id.w_fasten_uhr, View.GONE);
            v.setViewVisibility(R.id.w_fasten_patch, View.GONE);
            v.setViewVisibility(R.id.w_fasten_balken, View.GONE);
            v.setTextViewText(R.id.w_fasten_knopf, c.getString(R.string.konfig_verbinden));
            v.setOnClickPendingIntent(R.id.w_fasten_knopf, WidgetAktualisierer.appIntent(c));
            return v;
        }

        if (!s.fastenAktiv) {
            v.setTextViewText(R.id.w_fasten_kicker, c.getString(R.string.widget_kicker_fastend));
            v.setTextViewText(R.id.w_fasten_serie, "");
            v.setViewVisibility(R.id.w_fasten_serie, View.GONE);
            v.setTextViewText(R.id.w_fasten_bis, c.getString(R.string.widget_fasten_leer));
            v.setViewVisibility(R.id.w_fasten_uhr, View.GONE);
            v.setViewVisibility(R.id.w_fasten_patch, View.GONE);
            v.setViewVisibility(R.id.w_fasten_balken, View.GONE);
            v.setTextViewText(R.id.w_fasten_knopf, c.getString(R.string.widget_fasten_einrichten));
            v.setOnClickPendingIntent(R.id.w_fasten_knopf, WidgetAktualisierer.appIntent(c));
            return v;
        }

        v.setTextViewText(R.id.w_fasten_kicker, etikett(c, s));
        /*
         * Ohne Serie kein Etikett: ein Chip mit leerem Text blieb als leerer
         * Kreis neben dem Etikett stehen (im Emulator gesehen, 4.5.1).
         */
        v.setViewVisibility(R.id.w_fasten_serie, s.serie > 0 ? View.VISIBLE : View.GONE);
        v.setTextViewText(
                R.id.w_fasten_serie,
                s.serie > 0 ? c.getString(R.string.widget_serie_tag, s.serie) : "");
        v.setTextViewText(
                R.id.w_fasten_bis,
                s.bisUhr.isEmpty() ? "" : c.getString(R.string.benachrichtigung_bis, s.bisUhr));
        v.setViewVisibility(R.id.w_fasten_uhr, View.VISIBLE);
        long basis = SystemClock.elapsedRealtime() + Math.max(0L, s.restSekunden) * 1000L;
        v.setChronometer(R.id.w_fasten_uhr, basis, null, true);

        /* Plakette nur im Essensfenster: der einzige farbliche Hinweis, dass
           jetzt gegessen werden darf. */
        v.setViewVisibility(R.id.w_fasten_patch, s.fastet ? View.GONE : View.VISIBLE);

        v.setTextViewText(
                R.id.w_fasten_knopf,
                c.getString(s.fastet ? R.string.widget_fasten_umschalten : R.string.widget_fasten_starten));
        v.setOnClickPendingIntent(
                R.id.w_fasten_knopf,
                WidgetAktualisierer.knopfIntent(
                        c, WidgetAktualisierer.AKTION_FASTEN, 11, s.fastet ? "eating" : "fasting", 0));

        v.setViewVisibility(R.id.w_fasten_balken, View.VISIBLE);
        v.setProgressBar(R.id.w_fasten_balken, 1000, s.fortschrittPromille, false);
        return v;
    }
}

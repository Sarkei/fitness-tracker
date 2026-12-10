package com.sarkei.fitness.widget;

import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;
import android.widget.RemoteViews;
import com.sarkei.fitness.R;

import java.text.NumberFormat;
import java.util.Locale;

/**
 * Heute-Widget: Kalorien, Protein und Schritte in einer Zeile, Balken für die
 * Kalorien. Reine Anzeige — ein Tipp öffnet die App.
 */
public class HeuteWidget extends AppWidgetProvider {

    @Override
    public void onUpdate(Context context, AppWidgetManager manager, int[] ids) {
        WidgetAktualisierer.zeichne(context, Stand.ausJson(WidgetDaten.statusJson(context)));
        WidgetAktualisierer.alle(context);
    }

    private static String zahl(int wert) {
        return NumberFormat.getIntegerInstance(Locale.GERMANY).format(wert);
    }

    static RemoteViews baue(Context c, Stand s) {
        RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.widget_heute);
        v.setOnClickPendingIntent(R.id.w_heute_wurzel, WidgetAktualisierer.appIntent(c));

        if (!s.verbunden) {
            v.setTextViewText(R.id.w_heute_kcal, c.getString(R.string.widget_nicht_gekoppelt));
            v.setTextViewText(R.id.w_heute_protein, "");
            v.setTextViewText(R.id.w_heute_schritte, "");
            v.setProgressBar(R.id.w_heute_balken, 1000, 0, false);
            return v;
        }

        v.setTextViewText(R.id.w_heute_kcal, zahl(s.kcal) + " / " + zahl(s.kcalZiel) + " kcal");
        v.setTextViewText(R.id.w_heute_protein, "P " + zahl(s.protein) + "/" + zahl(s.proteinZiel) + " g");
        v.setTextViewText(R.id.w_heute_schritte, zahl(s.schritte) + " Schritte");

        int promille = s.kcalZiel > 0 ? Math.min(1000, Math.round(s.kcal * 1000f / s.kcalZiel)) : 0;
        v.setProgressBar(R.id.w_heute_balken, 1000, promille, false);
        return v;
    }
}

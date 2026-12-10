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
 * Wasser-Widget: Tagesstand plus zwei Knöpfe (+250, +500 ml).
 *
 * Die Knöpfe schreiben direkt über `/api/widget/wasser` auf den Server, damit
 * der Stand sofort auch in der App stimmt. Ohne Netz passiert nichts — lieber
 * nichts als eine Zahl, die nur lokal gilt.
 */
public class WasserWidget extends AppWidgetProvider {

    @Override
    public void onUpdate(Context context, AppWidgetManager manager, int[] ids) {
        WidgetAktualisierer.zeichne(context, Stand.ausJson(WidgetDaten.statusJson(context)));
        WidgetAktualisierer.alle(context);
    }

    private static String liter(int ml) {
        NumberFormat nf = NumberFormat.getNumberInstance(Locale.GERMANY);
        nf.setMinimumFractionDigits(1);
        nf.setMaximumFractionDigits(1);
        return nf.format(ml / 1000.0);
    }

    static RemoteViews baue(Context c, Stand s) {
        RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.widget_wasser);
        v.setOnClickPendingIntent(R.id.w_wasser_wurzel, WidgetAktualisierer.appIntent(c));

        if (!s.verbunden) {
            v.setTextViewText(R.id.w_wasser_stand, c.getString(R.string.widget_nicht_gekoppelt_kurz));
            v.setTextViewText(R.id.w_wasser_ziel, c.getString(R.string.widget_tippen_verbinden));
            v.setTextViewText(R.id.w_wasser_prozent, "");
            v.setViewVisibility(R.id.w_wasser_250, View.GONE);
            v.setViewVisibility(R.id.w_wasser_500, View.GONE);
            v.setProgressBar(R.id.w_wasser_balken, 1000, 0, false);
            return v;
        }

        v.setViewVisibility(R.id.w_wasser_250, View.VISIBLE);
        v.setViewVisibility(R.id.w_wasser_500, View.VISIBLE);
        v.setTextViewText(R.id.w_wasser_stand, liter(s.wasserMl) + " l");
        v.setTextViewText(
                R.id.w_wasser_ziel,
                s.wasserZiel > 0
                        ? c.getString(R.string.widget_von_ziel, liter(s.wasserZiel) + " l")
                        : "");

        int promille = s.wasserZiel > 0 ? Math.min(1000, Math.round(s.wasserMl * 1000f / s.wasserZiel)) : 0;
        v.setTextViewText(
                R.id.w_wasser_prozent,
                s.wasserZiel > 0 ? c.getString(R.string.widget_prozent, promille / 10) : "");

        v.setOnClickPendingIntent(
                R.id.w_wasser_250,
                WidgetAktualisierer.knopfIntent(c, WidgetAktualisierer.AKTION_WASSER, 21, null, 250));
        v.setOnClickPendingIntent(
                R.id.w_wasser_500,
                WidgetAktualisierer.knopfIntent(c, WidgetAktualisierer.AKTION_WASSER, 22, null, 500));

        v.setProgressBar(R.id.w_wasser_balken, 1000, promille, false);
        return v;
    }
}

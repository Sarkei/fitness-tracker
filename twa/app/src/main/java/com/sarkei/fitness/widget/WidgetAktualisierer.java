package com.sarkei.fitness.widget;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;

import com.sarkei.fitness.LauncherActivity;
import com.sarkei.fitness.R;

import java.text.NumberFormat;
import java.util.Locale;
import java.util.concurrent.atomic.AtomicBoolean;

/**
 * Verteilt einen Status an alle platzierten Widgets.
 *
 * Ein Abruf, fünf Widgets: die Launcher rufen `onUpdate` je Widget auf, das
 * würde sonst fünfmal dasselbe holen. `LAEUFT` verhindert genau das.
 */
final class WidgetAktualisierer {

    static final String AKTION_FASTEN = "com.sarkei.fitness.widget.FASTEN";
    static final String AKTION_WASSER = "com.sarkei.fitness.widget.WASSER";
    static final String EXTRA_PHASE = "phase";
    static final String EXTRA_ML = "ml";

    private static final AtomicBoolean LAEUFT = new AtomicBoolean(false);

    private WidgetAktualisierer() {
    }

    /** Holt den Stand und zeichnet alle Widgets neu. */
    static void alle(Context context) {
        final Context c = context.getApplicationContext();
        if (!WidgetDaten.verbunden(c)) {
            zeichne(c, Stand.leer());
            return;
        }
        if (!LAEUFT.compareAndSet(false, true)) {
            return;
        }
        Thread faden = new Thread(new Runnable() {
            @Override
            public void run() {
                try {
                    Stand frisch = WidgetNetz.holeStatus(c);
                    zeichne(c, frisch != null ? frisch : Stand.ausJson(WidgetDaten.statusJson(c)));
                } finally {
                    LAEUFT.set(false);
                }
            }
        }, "fitness-widget");
        faden.start();
    }

    /** Zeichnet mit einem bereits bekannten Stand — ohne Netz. */
    static void zeichne(Context c, Stand stand) {
        AppWidgetManager manager = AppWidgetManager.getInstance(c);

        int[] fasten = manager.getAppWidgetIds(new ComponentName(c, FastenWidget.class));
        for (int id : fasten) {
            manager.updateAppWidget(id, FastenWidget.baue(c, stand));
        }

        int[] heute = manager.getAppWidgetIds(new ComponentName(c, HeuteWidget.class));
        for (int id : heute) {
            manager.updateAppWidget(id, HeuteWidget.baue(c, stand));
        }

        int[] wasser = manager.getAppWidgetIds(new ComponentName(c, WasserWidget.class));
        for (int id : wasser) {
            manager.updateAppWidget(id, WasserWidget.baue(c, stand));
        }

        int[] essen = manager.getAppWidgetIds(new ComponentName(c, EssenWidget.class));
        for (int id : essen) {
            manager.updateAppWidget(id, EssenWidget.baue(c, stand));
        }

        int[] erholung = manager.getAppWidgetIds(new ComponentName(c, ErholungWidget.class));
        for (int id : erholung) {
            manager.updateAppWidget(id, ErholungWidget.baue(c, stand));
        }
    }

    /**
     * Budget-Zeile unter der Zahl: „von 2.850" bei Garmin, „von 2.400 Ziel",
     * solange Garmin für heute nichts geliefert hat.
     */
    static String budgetText(Context c, Stand s) {
        int budget = s.kcalBudget > 0 ? s.kcalBudget : s.kcalZiel;
        if (budget <= 0) {
            return "";
        }
        int vorlage = s.budgetVonGarmin ? R.string.widget_von_garmin : R.string.widget_von_ziel;
        return c.getString(vorlage, NumberFormat.getIntegerInstance(Locale.GERMANY).format(budget));
    }

    /** Tipp auf das Widget: App öffnen. */
    static PendingIntent appIntent(Context c) {
        Intent i = new Intent(c, LauncherActivity.class);
        i.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        return PendingIntent.getActivity(c, 100, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    /**
     * Tipp auf einen Erfassungs-Knopf: kleines Fenster über dem Homescreen.
     *
     * Das ist bewusst kein Aufruf der App: eine Trusted Web Activity lädt beim
     * Start erst den WebView, das Fenster ist nach wenigen Millisekunden da.
     * Gespeichert wird trotzdem über den Server, damit die App denselben Stand
     * sieht.
     */
    static PendingIntent erfassungIntent(Context c, String modus, int kennung) {
        Intent i = new Intent(c, SchnellErfassung.class);
        i.setAction(SchnellErfassung.AKTION);
        i.putExtra(SchnellErfassung.EXTRA_MODUS, modus);
        i.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        return PendingIntent.getActivity(c, kennung, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    /** Tipp auf einen Knopf im Widget: Aktion im Hintergrund ausführen. */
    static PendingIntent knopfIntent(Context c, String aktion, int kennung, String phase, int ml) {
        Intent i = new Intent(c, WidgetAktion.class).setAction(aktion);
        if (phase != null) {
            i.putExtra(EXTRA_PHASE, phase);
        }
        if (ml != 0) {
            i.putExtra(EXTRA_ML, ml);
        }
        return PendingIntent.getBroadcast(c, kennung, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }
}

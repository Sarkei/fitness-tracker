package com.sarkei.fitness.widget;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/**
 * Knopf im Widget gedrückt: Fasten umschalten oder Wasser nachtragen.
 *
 * Läuft im Receiver, also kurzlebig — `goAsync()` hält den Prozess am Leben,
 * bis der Server geantwortet hat, danach werden alle Widgets neu gezeichnet.
 */
public class WidgetAktion extends BroadcastReceiver {

    @Override
    public void onReceive(Context context, Intent intent) {
        final Context c = context.getApplicationContext();
        final String aktion = intent == null ? null : intent.getAction();
        final String phase = intent == null ? null : intent.getStringExtra(WidgetAktualisierer.EXTRA_PHASE);
        final int ml = intent == null ? 0 : intent.getIntExtra(WidgetAktualisierer.EXTRA_ML, 0);
        final PendingResult ergebnis = goAsync();

        new Thread(new Runnable() {
            @Override
            public void run() {
                try {
                    if (WidgetAktualisierer.AKTION_FASTEN.equals(aktion)) {
                        WidgetNetz.schalteFasten(c, phase == null ? "umschalten" : phase);
                    } else if (WidgetAktualisierer.AKTION_WASSER.equals(aktion)) {
                        WidgetNetz.addiereWasser(c, ml == 0 ? 250 : ml);
                    }
                    WidgetAktualisierer.zeichne(c, Stand.ausJson(WidgetDaten.statusJson(c)));
                    WidgetAktualisierer.alle(c);
                    FastenDienst.aktualisiere(c);
                } finally {
                    ergebnis.finish();
                }
            }
        }, "fitness-widget-aktion").start();
    }
}

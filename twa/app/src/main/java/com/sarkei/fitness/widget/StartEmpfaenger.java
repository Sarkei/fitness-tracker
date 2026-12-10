package com.sarkei.fitness.widget;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/**
 * Nach Neustart oder App-Update: Widgets auffrischen und die dauerhafte
 * Fasten-Anzeige wieder hochnehmen, wenn sie eingeschaltet war.
 */
public class StartEmpfaenger extends BroadcastReceiver {

    @Override
    public void onReceive(Context context, Intent intent) {
        String aktion = intent == null ? null : intent.getAction();
        boolean relevant = Intent.ACTION_BOOT_COMPLETED.equals(aktion)
                || Intent.ACTION_MY_PACKAGE_REPLACED.equals(aktion)
                || "android.intent.action.QUICKBOOT_POWERON".equals(aktion);
        if (!relevant) {
            return;
        }
        WidgetAktualisierer.alle(context);
        FastenDienst.aktualisiere(context);
    }
}

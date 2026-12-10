package com.sarkei.fitness.widget;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.graphics.drawable.Icon;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;

import com.sarkei.fitness.R;

/**
 * Dauerhafte Fasten-Anzeige in der Benachrichtigungsleiste.
 *
 * Ein Vordergrunddienst, weil Android sonst nach wenigen Minuten aufräumt. Die
 * Restzeit rechnet ein Chronometer im System — der Dienst holt den Stand alle
 * zehn Minuten und zeichnet nur dann neu. Kein Sekundentakt, kein Wecker.
 *
 * Der Sperrbildschirm zeigt die Meldung, weil die Sichtbarkeit auf „öffentlich"
 * steht. Ganz oben garantiert Android sie nicht, dauerhaft sichtbar ist sie
 * aber als laufende Meldung mit niedriger Wichtigkeit.
 */
public class FastenDienst extends Service {

    static final String AKTION_START = "com.sarkei.fitness.widget.DIENST_START";
    static final String AKTION_STOP = "com.sarkei.fitness.widget.DIENST_STOP";
    static final String AKTION_REFRESH = "com.sarkei.fitness.widget.DIENST_REFRESH";

    private static final int KENNUNG = 4711;
    private static final String KANAL = "fasten_live";
    private static final long TAKT_MS = 10L * 60L * 1000L;

    private Handler haupt;

    private final Runnable takt = new Runnable() {
        @Override
        public void run() {
            holeUndZeige();
            if (haupt != null) {
                haupt.postDelayed(this, TAKT_MS);
            }
        }
    };

    /** Dienst anstoßen, wenn er laufen soll (nach Aktion im Widget, Pairing, Neustart). */
    static void aktualisiere(Context c) {
        if (!WidgetDaten.dienstAn(c) || !WidgetDaten.verbunden(c)) {
            return;
        }
        starte(c, new Intent(c, FastenDienst.class).setAction(AKTION_REFRESH));
    }

    static void starte(Context c, Intent i) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            c.startForegroundService(i);
        } else {
            c.startService(i);
        }
    }

    @Override
    public void onCreate() {
        super.onCreate();
        haupt = new Handler(Looper.getMainLooper());
        kanalAnlegen();
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        String aktion = intent == null ? null : intent.getAction();

        if (AKTION_STOP.equals(aktion)) {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
                stopForeground(true);
            }
            stopSelf();
            return START_NOT_STICKY;
        }

        // Sofort mit dem letzten bekannten Stand hochkommen — Android gibt fünf Sekunden.
        startForeground(KENNUNG, baue(Stand.ausJson(WidgetDaten.statusJson(this))));

        if (haupt != null) {
            haupt.removeCallbacks(takt);
            haupt.post(takt);
        }
        return START_STICKY;
    }

    @Override
    public void onDestroy() {
        if (haupt != null) {
            haupt.removeCallbacks(takt);
        }
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    private void holeUndZeige() {
        new Thread(new Runnable() {
            @Override
            public void run() {
                final Stand stand = WidgetNetz.holeStatus(FastenDienst.this);
                if (stand == null) {
                    return;
                }
                if (haupt == null) {
                    return;
                }
                haupt.post(new Runnable() {
                    @Override
                    public void run() {
                        NotificationManager manager =
                                (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
                        if (manager != null) {
                            manager.notify(KENNUNG, baue(stand));
                        }
                        WidgetAktualisierer.zeichne(FastenDienst.this, stand);
                    }
                });
            }
        }, "fasten-stand").start();
    }

    private void kanalAnlegen() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) {
            return;
        }
        NotificationManager manager = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
        if (manager == null) {
            return;
        }
        NotificationChannel kanal =
                new NotificationChannel(KANAL, getString(R.string.kanal_fasten), NotificationManager.IMPORTANCE_LOW);
        kanal.setDescription(getString(R.string.kanal_fasten_beschreibung));
        kanal.setShowBadge(false);
        kanal.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
        manager.createNotificationChannel(kanal);
    }

    private Notification baue(Stand s) {
        Notification.Builder b;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            b = new Notification.Builder(this, KANAL);
        } else {
            b = new Notification.Builder(this);
            b.setPriority(Notification.PRIORITY_LOW);
        }

        b.setSmallIcon(R.drawable.ic_notification_icon)
                .setOngoing(true)
                .setOnlyAlertOnce(true)
                .setShowWhen(true)
                .setVisibility(Notification.VISIBILITY_PUBLIC)
                .setCategory(Notification.CATEGORY_STOPWATCH)
                .setContentIntent(WidgetAktualisierer.appIntent(this));

        if (!s.verbunden) {
            b.setContentTitle(getString(R.string.kanal_fasten));
            b.setContentText(getString(R.string.widget_nicht_gekoppelt));
            return b.build();
        }

        if (!s.fastenAktiv) {
            b.setContentTitle(getString(R.string.kanal_fasten));
            b.setContentText(getString(R.string.benachrichtigung_kein_plan));
            return b.build();
        }

        String titel = getString(s.fastet ? R.string.benachrichtigung_titel_fasten : R.string.benachrichtigung_titel_essen);
        if (!s.label.isEmpty()) {
            titel = titel + " · " + s.label;
        }
        b.setContentTitle(titel);
        b.setContentText(
                s.serie > 1
                        ? getString(R.string.benachrichtigung_serie, s.bisUhr, s.serie)
                        : getString(R.string.benachrichtigung_bis, s.bisUhr));

        // Laufende Uhr: Basis ist der Phasenwechsel, Android zählt selbst herunter.
        b.setWhen(System.currentTimeMillis() + Math.max(0L, s.restSekunden) * 1000L);
        b.setUsesChronometer(true);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
            b.setChronometerCountDown(true);
        }
        b.setProgress(1000, s.fortschrittPromille, false);

        PendingIntent umschalten = WidgetAktualisierer.knopfIntent(
                this, WidgetAktualisierer.AKTION_FASTEN, 31, s.fastet ? "eating" : "fasting", 0);
        b.addAction(new Notification.Action.Builder(
                        Icon.createWithResource(this, R.drawable.ic_notification_icon),
                        getString(s.fastet ? R.string.benachrichtigung_umschalten_essen : R.string.benachrichtigung_umschalten_fasten),
                        umschalten)
                .build());

        return b.build();
    }
}

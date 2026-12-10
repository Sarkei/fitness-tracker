package com.sarkei.fitness.widget;

import android.Manifest;
import android.app.Activity;
import android.appwidget.AppWidgetManager;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.widget.Button;
import android.widget.EditText;
import android.widget.Switch;
import android.widget.TextView;

import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowInsetsCompat;

import com.sarkei.fitness.R;

/**
 * Kopplung der Widgets mit dem Konto.
 *
 * Der Launcher startet dieses Fenster, wenn ein Widget auf den Homescreen
 * gelegt wird. Es nimmt den sechsstelligen Code aus der App, tauscht ihn gegen
 * ein Geräte-Token und schaltet auf Wunsch die dauerhafte Fasten-Anzeige an.
 *
 * Ist bereits gekoppelt, zeigt es nur den Zustand — man muss also nicht bei
 * jedem zweiten Widget wieder einen Code tippen.
 */
public class WidgetKonfigActivity extends Activity {

    private static final int PERMISSION_BENACHRICHTIGUNG = 41;

    private int widgetId = AppWidgetManager.INVALID_APPWIDGET_ID;

    private EditText feldCode;
    private TextView etikettCode;
    private Button knopfVerbinden;
    private Button knopfFertig;
    private Button knopfTrennen;
    private Switch schalter;
    private TextView zustand;

    @Override
    protected void onCreate(Bundle zustandSicherung) {
        super.onCreate(zustandSicherung);
        setContentView(R.layout.activity_widget_konfig);
        raenderFreihalten();

        Bundle extras = getIntent() == null ? null : getIntent().getExtras();
        if (extras != null) {
            widgetId = extras.getInt(AppWidgetManager.EXTRA_APPWIDGET_ID, AppWidgetManager.INVALID_APPWIDGET_ID);
        }
        // Bis der Nutzer bestätigt, gilt: nichts hinzugefügt.
        setResult(RESULT_CANCELED);

        feldCode = findViewById(R.id.konfig_code);
        etikettCode = findViewById(R.id.konfig_code_etikett);
        knopfVerbinden = findViewById(R.id.konfig_verbinden);
        knopfFertig = findViewById(R.id.konfig_fertig);
        knopfTrennen = findViewById(R.id.konfig_trennen);
        schalter = findViewById(R.id.konfig_schalter);
        zustand = findViewById(R.id.konfig_zustand);

        knopfVerbinden.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                verbinden();
            }
        });
        knopfFertig.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                fertig();
            }
        });
        knopfTrennen.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                trennen();
            }
        });
        schalter.setOnCheckedChangeListener((knopf, an) -> {
            WidgetDaten.setzeDienst(WidgetKonfigActivity.this, an);
            if (an) {
                berechtigungSichern();
                FastenDienst.aktualisiere(WidgetKonfigActivity.this);
            } else {
                FastenDienst.starte(WidgetKonfigActivity.this,
                        new Intent(WidgetKonfigActivity.this, FastenDienst.class)
                                .setAction(FastenDienst.AKTION_STOP));
            }
        });

        zeigeZustand();
    }

    private void zeigeZustand() {
        boolean verbunden = WidgetDaten.verbunden(this);
        schalter.setChecked(WidgetDaten.dienstAn(this));
        knopfTrennen.setVisibility(verbunden ? View.VISIBLE : View.GONE);
        etikettCode.setVisibility(verbunden ? View.GONE : View.VISIBLE);
        feldCode.setVisibility(verbunden ? View.GONE : View.VISIBLE);
        knopfVerbinden.setVisibility(verbunden ? View.GONE : View.VISIBLE);
        if (verbunden) {
            zustand.setVisibility(View.VISIBLE);
            zustand.setText(getString(R.string.konfig_verbunden, WidgetDaten.geraet(this)));
        } else {
            zustand.setVisibility(View.GONE);
        }
    }

    private void verbinden() {
        String code = feldCode.getText().toString().replaceAll("\\D", "");
        if (code.length() != 6) {
            zeigeMeldung(getString(R.string.konfig_code_falsch));
            return;
        }
        knopfVerbinden.setEnabled(false);
        final String geraet = "Android · " + Build.MODEL;
        new Thread(() -> {
            final String token = WidgetNetz.paare(this, code, geraet);
            runOnUiThread(() -> {
                knopfVerbinden.setEnabled(true);
                if (token == null || token.isEmpty()) {
                    zeigeMeldung(getString(R.string.konfig_netz_fehler));
                    return;
                }
                WidgetDaten.setzeToken(this, token);
                WidgetDaten.setzeGeraet(this, geraet);
                zeigeZustand();
                berechtigungSichern();
                FastenDienst.aktualisiere(this);
                WidgetAktualisierer.alle(this);
                fertig();
            });
        }, "widget-koppeln").start();
    }

    private void trennen() {
        FastenDienst.starte(this, new Intent(this, FastenDienst.class).setAction(FastenDienst.AKTION_STOP));
        WidgetDaten.trennen(this);
        WidgetAktualisierer.zeichne(this, Stand.leer());
        zeigeZustand();
    }

    private void fertig() {
        WidgetAktualisierer.alle(this);
        if (widgetId != AppWidgetManager.INVALID_APPWIDGET_ID) {
            Intent ergebnis = new Intent();
            ergebnis.putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, widgetId);
            setResult(RESULT_OK, ergebnis);
        }
        finish();
    }

    /**
     * Ab Android 15 zeichnet die App bis unter Status- und Navigationsleiste.
     * Ohne diesen Abstand lag die Überschrift halb hinter der Uhr und der
     * untere Knopf hinter der Gestenleiste — genau der abgeschnittene Text,
     * den Tim gesehen hat.
     */
    private void raenderFreihalten() {
        final View seite = findViewById(R.id.konfig_scroll);
        final int oben = seite.getPaddingTop();
        final int unten = seite.getPaddingBottom();
        ViewCompat.setOnApplyWindowInsetsListener(seite, (v, insets) -> {
            Insets leisten = insets.getInsets(
                    WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout());
            v.setPadding(v.getPaddingLeft(), oben + leisten.top, v.getPaddingRight(), unten + leisten.bottom);
            return insets;
        });
        ViewCompat.requestApplyInsets(seite);
    }

    /**
     * Ab Android 13 braucht die dauerhafte Meldung eine Erlaubnis. Ohne sie
     * läuft der Dienst, wird aber nicht angezeigt — deshalb vorher fragen.
     */
    private void berechtigungSichern() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) {
            return;
        }
        if (checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED) {
            return;
        }
        requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, PERMISSION_BENACHRICHTIGUNG);
    }

    @Override
    public void onRequestPermissionsResult(int code, String[] rechte, int[] ergebnisse) {
        super.onRequestPermissionsResult(code, rechte, ergebnisse);
        if (code != PERMISSION_BENACHRICHTIGUNG) {
            return;
        }
        boolean erlaubt = ergebnisse.length > 0 && ergebnisse[0] == PackageManager.PERMISSION_GRANTED;
        if (erlaubt) {
            FastenDienst.aktualisiere(this);
        } else {
            WidgetDaten.setzeDienst(this, false);
            schalter.setChecked(false);
            zeigeMeldung(getString(R.string.konfig_berechtigung_fehler));
        }
    }

    private void zeigeMeldung(String text) {
        zustand.setVisibility(View.VISIBLE);
        zustand.setText(text);
    }
}

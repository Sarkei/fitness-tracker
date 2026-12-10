package com.sarkei.fitness.widget;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.net.Uri;
import android.os.Bundle;
import android.provider.MediaStore;
import android.util.Base64;
import android.view.Gravity;
import android.view.View;
import android.view.Window;
import android.view.WindowManager;
import android.widget.EditText;
import android.widget.ProgressBar;
import android.widget.TextView;
import android.widget.Toast;

import androidx.core.content.FileProvider;

import com.google.mlkit.vision.codescanner.GmsBarcodeScannerOptions;
import com.google.mlkit.vision.codescanner.GmsBarcodeScanning;
import com.sarkei.fitness.R;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.InputStream;

/**
 * Schnell-Erfassung aus dem Widget — Barcode, Foto oder Beschreibung.
 *
 * Warum ein eigenes Fenster und nicht die App: die APK ist eine Trusted Web
 * Activity, jeder Start lädt erst den WebView mit Netz und Bundle. Dieses
 * Fenster ist eine halbe Sekunde da, schätzt über den Server und schreibt den
 * Eintrag ins selbe Protokoll. Kein Doppelbestand, kein WebView.
 *
 * Nichts wird ungesehen gespeichert: die Schätzung steht erst da, gespeichert
 * wird auf Tipp.
 */
public class SchnellErfassung extends Activity {

    static final String AKTION = "com.sarkei.fitness.widget.ERFASSEN";
    static final String EXTRA_MODUS = "modus";
    static final String MODUS_TEXT = "text";
    static final String MODUS_BARCODE = "barcode";
    static final String MODUS_FOTO = "foto";

    private static final int ANFRAGE_FOTO = 501;
    /** Längste Bildkante vor dem Hochladen — 5-MP-Fotos sind für eine Schätzung zu viel. */
    private static final int BILD_KANTE = 900;

    private String modus = MODUS_TEXT;
    private EssenSchaetzung schaetzung;
    private Uri fotoUri;
    private boolean arbeitet;

    private TextView titel;
    private EditText feld;
    private TextView name;
    private TextView werte;
    private TextView stand;
    private ProgressBar laeuft;
    private TextView neben;
    private TextView haupt;

    @Override
    protected void onCreate(Bundle zustand) {
        super.onCreate(zustand);
        setContentView(R.layout.activity_schnell_erfassung);

        Window fenster = getWindow();
        if (fenster != null) {
            fenster.setGravity(Gravity.BOTTOM);
            fenster.setLayout(WindowManager.LayoutParams.MATCH_PARENT, WindowManager.LayoutParams.WRAP_CONTENT);
        }

        String gewuenscht = getIntent() == null ? null : getIntent().getStringExtra(EXTRA_MODUS);
        if (MODUS_BARCODE.equals(gewuenscht) || MODUS_FOTO.equals(gewuenscht) || MODUS_TEXT.equals(gewuenscht)) {
            modus = gewuenscht;
        }

        titel = findViewById(R.id.s_erfassen_titel);
        feld = findViewById(R.id.s_erfassen_feld);
        name = findViewById(R.id.s_erfassen_name);
        werte = findViewById(R.id.s_erfassen_werte);
        stand = findViewById(R.id.s_erfassen_stand);
        laeuft = findViewById(R.id.s_erfassen_laeuft);
        neben = findViewById(R.id.s_erfassen_neben);
        haupt = findViewById(R.id.s_erfassen_haupt);

        neben.setOnClickListener(v -> {
            if (schaetzung != null) {
                schaetzung = null;
                zeigeEingabe();
                if (!MODUS_TEXT.equals(modus)) {
                    aufnahmeStarten();
                }
            } else {
                finish();
            }
        });

        haupt.setOnClickListener(v -> {
            if (arbeitet) {
                return;
            }
            if (schaetzung != null) {
                speichere();
                return;
            }
            if (MODUS_TEXT.equals(modus)) {
                schaetzeText();
            } else {
                aufnahmeStarten();
            }
        });

        if (!WidgetDaten.verbunden(this)) {
            titel.setText(R.string.schnell_nicht_gekoppelt);
            neben.setText(R.string.schnell_schliessen);
            haupt.setVisibility(View.GONE);
            feld.setVisibility(View.GONE);
            meldung(getString(R.string.schnell_nicht_gekoppelt_hinweis));
            return;
        }

        zeigeEingabe();
        if (!MODUS_TEXT.equals(modus)) {
            aufnahmeStarten();
        }
    }

    @Override
    protected void onDestroy() {
        super.onDestroy();
        loescheFoto();
    }

    /* ── Zustände ─────────────────────────────────────────────────────────── */

    private void zeigeEingabe() {
        schaetzung = null;
        arbeitet = false;
        laeuft.setVisibility(View.GONE);
        name.setVisibility(View.GONE);
        werte.setVisibility(View.GONE);
        stand.setVisibility(View.GONE);
        haupt.setEnabled(true);
        neben.setEnabled(true);

        if (MODUS_TEXT.equals(modus)) {
            titel.setText(R.string.schnell_titel_text);
            feld.setVisibility(View.VISIBLE);
            feld.requestFocus();
            haupt.setText(R.string.schnell_schaetzen);
            neben.setText(R.string.schnell_abbrechen);
        } else if (MODUS_BARCODE.equals(modus)) {
            titel.setText(R.string.schnell_titel_barcode);
            feld.setVisibility(View.GONE);
            haupt.setText(R.string.schnell_erneut_scannen);
            neben.setText(R.string.schnell_abbrechen);
        } else {
            titel.setText(R.string.schnell_titel_foto);
            feld.setVisibility(View.GONE);
            haupt.setText(R.string.schnell_erneut_foto);
            neben.setText(R.string.schnell_abbrechen);
        }
    }

    private void zeigeArbeit(int text) {
        arbeitet = true;
        schaetzung = null;
        laeuft.setVisibility(View.VISIBLE);
        name.setVisibility(View.GONE);
        werte.setVisibility(View.GONE);
        stand.setVisibility(View.VISIBLE);
        stand.setText(text);
        haupt.setEnabled(false);
        neben.setEnabled(false);
    }

    private void zeigeErgebnis(EssenSchaetzung s) {
        schaetzung = s;
        arbeitet = false;
        laeuft.setVisibility(View.GONE);
        stand.setVisibility(View.GONE);
        feld.setVisibility(View.GONE);
        name.setText(s.name);
        name.setVisibility(View.VISIBLE);
        werte.setText(s.anzeige());
        werte.setVisibility(View.VISIBLE);
        haupt.setEnabled(true);
        neben.setEnabled(true);
        haupt.setText(R.string.schnell_speichern);
        neben.setText(R.string.schnell_verwerfen);
    }

    private void zeigeFehler(int text) {
        arbeitet = false;
        laeuft.setVisibility(View.GONE);
        haupt.setEnabled(true);
        neben.setEnabled(true);
        meldung(getString(text));
        if (MODUS_TEXT.equals(modus)) {
            feld.setVisibility(View.VISIBLE);
            haupt.setText(R.string.schnell_schaetzen);
        }
    }

    private void meldung(String text) {
        stand.setVisibility(View.VISIBLE);
        stand.setText(text);
    }

    /* ── Aufnahme ─────────────────────────────────────────────────────────── */

    private void aufnahmeStarten() {
        if (MODUS_BARCODE.equals(modus)) {
            scanne();
        } else if (MODUS_FOTO.equals(modus)) {
            fotoMachen();
        }
    }

    private void scanne() {
        zeigeArbeit(R.string.schnell_scan_laeuft);
        GmsBarcodeScannerOptions optionen = new GmsBarcodeScannerOptions.Builder()
                .allowManualInput()
                .enableAutoZoom()
                .build();
        GmsBarcodeScanning.getClient(this, optionen)
                .startScan()
                .addOnSuccessListener(this, barcode -> {
                    String roh = barcode == null ? null : barcode.getRawValue();
                    if (roh == null || roh.trim().isEmpty()) {
                        zeigeFehler(R.string.schnell_scan_leer);
                        return;
                    }
                    schaetzeBarcode(roh.replaceAll("\\D", ""));
                })
                .addOnCanceledListener(this, () -> finish())
                .addOnFailureListener(this, e -> zeigeFehler(R.string.schnell_scan_fehler));
    }

    private void fotoMachen() {
        try {
            File ordner = new File(getCacheDir(), "foto");
            if (!ordner.exists() && !ordner.mkdirs()) {
                zeigeFehler(R.string.schnell_foto_fehler);
                return;
            }
            File datei = new File(ordner, "mahlzeit-" + System.currentTimeMillis() + ".jpg");
            fotoUri = FileProvider.getUriForFile(this, getString(R.string.providerAuthority), datei);

            Intent i = new Intent(MediaStore.ACTION_IMAGE_CAPTURE);
            i.putExtra(MediaStore.EXTRA_OUTPUT, fotoUri);
            i.addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION | Intent.FLAG_GRANT_READ_URI_PERMISSION);
            zeigeArbeit(R.string.schnell_foto_laeuft);
            startActivityForResult(i, ANFRAGE_FOTO);
        } catch (ActivityNotFoundException e) {
            zeigeFehler(R.string.schnell_keine_kamera);
        } catch (Exception e) {
            zeigeFehler(R.string.schnell_foto_fehler);
        }
    }

    @Override
    protected void onActivityResult(int anfrage, int ergebnis, Intent daten) {
        super.onActivityResult(anfrage, ergebnis, daten);
        if (anfrage != ANFRAGE_FOTO) {
            return;
        }
        if (ergebnis != RESULT_OK || fotoUri == null) {
            loescheFoto();
            zeigeEingabe();
            return;
        }
        zeigeArbeit(R.string.schnell_foto_schaetzt);
        final Uri bild = fotoUri;
        new Thread(() -> {
            final String dataUrl = alsDatenUrl(bild);
            runOnUiThread(() -> {
                if (dataUrl == null) {
                    zeigeFehler(R.string.schnell_foto_fehler);
                    return;
                }
                sendeSchaetzung(WidgetNetz.schaetzeFoto(SchnellErfassung.this, dataUrl));
            });
        }, "foto-schaetzen").start();
    }

    /** Bild auf eine sinnvolle Kantenlänge bringen und als Data-URL verpacken. */
    private String alsDatenUrl(Uri uri) {
        try {
            BitmapFactory.Options masse = new BitmapFactory.Options();
            masse.inJustDecodeBounds = true;
            try (InputStream ein = getContentResolver().openInputStream(uri)) {
                BitmapFactory.decodeStream(ein, null, masse);
            }
            int kante = Math.max(masse.outWidth, masse.outHeight);
            if (kante <= 0) {
                return null;
            }
            int probe = 1;
            while (kante / probe > BILD_KANTE * 2) {
                probe *= 2;
            }

            BitmapFactory.Options optionen = new BitmapFactory.Options();
            optionen.inSampleSize = probe;
            Bitmap bild;
            try (InputStream ein = getContentResolver().openInputStream(uri)) {
                bild = BitmapFactory.decodeStream(ein, null, optionen);
            }
            if (bild == null) {
                return null;
            }
            int lang = Math.max(bild.getWidth(), bild.getHeight());
            if (lang > BILD_KANTE) {
                float faktor = (float) BILD_KANTE / lang;
                Bitmap kleiner = Bitmap.createScaledBitmap(
                        bild,
                        Math.max(1, Math.round(bild.getWidth() * faktor)),
                        Math.max(1, Math.round(bild.getHeight() * faktor)),
                        true);
                if (kleiner != bild) {
                    bild.recycle();
                    bild = kleiner;
                }
            }
            ByteArrayOutputStream aus = new ByteArrayOutputStream();
            bild.compress(Bitmap.CompressFormat.JPEG, 80, aus);
            bild.recycle();
            return "data:image/jpeg;base64," + Base64.encodeToString(aus.toByteArray(), Base64.NO_WRAP);
        } catch (Exception e) {
            return null;
        } finally {
            loescheFoto();
        }
    }

    private void loescheFoto() {
        try {
            if (fotoUri == null) {
                return;
            }
            File ordner = new File(getCacheDir(), "foto");
            File[] dateien = ordner.listFiles();
            if (dateien != null) {
                for (File f : dateien) {
                    if (!f.delete()) {
                        // Beim nächsten Lauf erneut versuchen; ein Restbild im Cache schadet nicht.
                        break;
                    }
                }
            }
            fotoUri = null;
        } catch (Exception ignored) {
            /* Aufräumen darf nie den Ablauf stören. */
        }
    }

    /* ── Schätzen und Speichern ───────────────────────────────────────────── */

    private void schaetzeText() {
        String text = feld.getText().toString().trim();
        if (text.isEmpty()) {
            meldung(getString(R.string.schnell_text_leer));
            return;
        }
        zeigeArbeit(R.string.schnell_schaetzt);
        final String eingabe = text;
        new Thread(() -> {
            final EssenSchaetzung s = WidgetNetz.schaetzeText(SchnellErfassung.this, eingabe);
            runOnUiThread(() -> sendeSchaetzung(s));
        }, "text-schaetzen").start();
    }

    private void schaetzeBarcode(String code) {
        zeigeArbeit(R.string.schnell_barcode_sucht);
        new Thread(() -> {
            final EssenSchaetzung s = WidgetNetz.schaetzeBarcode(SchnellErfassung.this, code);
            runOnUiThread(() -> sendeSchaetzung(s));
        }, "barcode-schaetzen").start();
    }

    private void sendeSchaetzung(EssenSchaetzung s) {
        if (isFinishing()) {
            return;
        }
        if (s == null) {
            zeigeFehler(R.string.schnell_fehler);
            return;
        }
        zeigeErgebnis(s);
    }

    private void speichere() {
        final EssenSchaetzung s = schaetzung;
        if (s == null) {
            return;
        }
        zeigeArbeit(R.string.schnell_speichert);
        new Thread(() -> {
            final boolean ok = WidgetNetz.speichereEssen(SchnellErfassung.this, s);
            runOnUiThread(() -> {
                if (isFinishing()) {
                    return;
                }
                if (!ok) {
                    zeigeFehler(R.string.schnell_fehler);
                    return;
                }
                Toast.makeText(
                                SchnellErfassung.this,
                                getString(R.string.schnell_gespeichert, s.name),
                                Toast.LENGTH_SHORT)
                        .show();
                WidgetAktualisierer.zeichne(SchnellErfassung.this, Stand.ausJson(WidgetDaten.statusJson(SchnellErfassung.this)));
                WidgetAktualisierer.alle(SchnellErfassung.this);
                finish();
            });
        }, "essen-speichern").start();
    }
}

/**
 * Fassung der installierten APK.
 *
 * Die LauncherActivity der APK hängt beim Start `?apk=4.4.6` an die Adresse.
 * Der Router räumt die Adresse kurz danach auf, deshalb wird der Wert sofort
 * beim Start gelesen und abgelegt — die Profilkarte liest ihn später nur noch.
 *
 * Im Browser fehlt der Parameter; dann bleibt der gespeicherte Stand stehen
 * oder es ist eben keiner da („im Browser geöffnet").
 */

const SCHLUESSEL = 'fitness_apk_version';

export function merkeApkVersion(): void {
  try {
    const apk = new URLSearchParams(window.location.search).get('apk');
    if (apk) localStorage.setItem(SCHLUESSEL, apk);
  } catch {
    /* ohne localStorage bleibt es beim alten Stand */
  }
}

export function installierteApkVersion(): string | null {
  try {
    return localStorage.getItem(SCHLUESSEL);
  } catch {
    return null;
  }
}

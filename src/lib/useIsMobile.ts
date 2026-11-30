import { useEffect, useState } from 'react';

/**
 * Ist die Ansicht mobil (schmaler als 768 px)?
 *
 * Nötig, weil Kopfmenü und Leiste unten zwei verschiedene Aufklapp-Orte haben:
 * am Rechner hängt das Menü unter der Kopfzeile, auf dem Handy klappt es über
 * der Leiste unten auf. CSS allein könnte beides rendern und eines ausblenden —
 * dann stünde das Menü doppelt im DOM (doppelte Fokusziele, doppelte Vorlese-
 * Ausgabe). Deshalb entscheidet die Breite im JS, welche Fassung existiert.
 */
const ABFRAGE = '(max-width: 767px)';

export function useIsMobile(): boolean {
  const [mobil, setMobil] = useState<boolean>(() =>
    typeof window === 'undefined' ? false : window.matchMedia(ABFRAGE).matches,
  );

  useEffect(() => {
    const mq = window.matchMedia(ABFRAGE);
    const uebernehmen = () => setMobil(mq.matches);
    /* Beim Einhängen nachziehen — die Breite kann sich zwischen Render und Effekt ändern. */
    uebernehmen();
    mq.addEventListener('change', uebernehmen);
    return () => mq.removeEventListener('change', uebernehmen);
  }, []);

  return mobil;
}

/**
 * Health-Bereich (`/health`) mit eigenen Unterseiten.
 *
 * Bewusst getrennt statt einer überladenen Seite:
 *   /wellness               Übersicht (Tageslage)
 *   /wellness/schlaf        Schlaf
 *   /wellness/bewegung      Schritte & Etagen
 *   /wellness/koerper       HRV, Ruhepuls, Gewicht
 *   /wellness/form          Trainingsbelastung (CTL/ATL/TSB)
 *   /wellness/aktivitaeten  Einheiten mit Detailansicht
 */

import { Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { Activity, BatteryCharging, Footprints, Heart, LayoutGrid, Moon } from 'lucide-react';
import { Seitenkopf, Segmentleiste } from '@/src/components/kit/kit';
import { WellnessProvider } from './WellnessProvider';
import WellnessUebersicht from './WellnessUebersicht';
import WellnessSchlaf from './WellnessSchlaf';
import WellnessBewegung from './WellnessBewegung';
import WellnessKoerper from './WellnessKoerper';
import WellnessForm from './WellnessForm';
import WellnessAktivitaeten from './WellnessAktivitaeten';
import WellnessKalorien from './WellnessKalorien';
import WellnessTagesform from './WellnessTagesform';

/**
 * Titel und Beschreibung je Bereich. Die Kopfzeile zeigt, was man gerade
 * anschaut — vorher stand ueberall "Wellness", auch auf Schlaf oder Kalorien.
 */
const BEREICHE: Record<string, { titel: string; text: string }> = {
  '/health': {
    titel: 'Körper',
    text: 'Schlaf, Herz, Tagesform und Aktivitäten — alles von der Uhr, an einem Ort.',
  },
  '/health/schlaf': {
    titel: 'Schlaf',
    text: 'Dauer, Phasen und Score je Nacht. Bei „Heute“ nur die reellen Werte der letzten Nacht.',
  },
  '/health/bewegung': {
    titel: 'Bewegung',
    text: 'Schritte, Etagen und Strecke aus dem Alltag.',
  },
  '/health/koerper': {
    titel: 'Herz',
    text: 'Ruhepuls, HRV, Blutsauerstoff, Atmung und Körperzusammensetzung.',
  },
  '/health/form': {
    titel: 'Form',
    text: 'Trainingsbelastung: Fitness (CTL), Ermüdung (ATL) und Form (TSB).',
  },
  '/health/aktivitaeten': {
    titel: 'Aktivitäten',
    text: 'Aufgezeichnete Einheiten von der Uhr, mit Puls, Tempo und Höhenprofil.',
  },
  '/health/tagesform': {
    titel: 'Tagesform',
    text: 'Body Battery, Stress, Trainingsbereitschaft und Atmung — die Werte, die du sonst nur in Garmin Connect siehst.',
  },
  '/health/kalorien': {
    titel: 'Kalorien',
    text: 'Verbrauch von Garmin und Gegessenes aus deinen Mahlzeiten — Tag für Tag.',
  },
};

const UNTERSEITEN = [
  { pfad: '/health', label: 'Übersicht', icon: LayoutGrid },
  { pfad: '/health/schlaf', label: 'Schlaf', icon: Moon },
  { pfad: '/health/koerper', label: 'Herz', icon: Heart },
  { pfad: '/health/tagesform', label: 'Tagesform', icon: BatteryCharging },
  { pfad: '/health/aktivitaeten', label: 'Aktivitäten', icon: Activity },
];

const SEGMENTE = UNTERSEITEN.map((u) => ({ id: u.pfad, label: u.label }));

export default function WellnessPage() {
  const location = useLocation();
  const navigate = useNavigate();

  return (
    <div className="flex flex-col gap-5 pb-10">
      <Seitenkopf
        augenbraue="Körper"
        titel={(BEREICHE[location.pathname] ?? BEREICHE['/health']).titel}
        hinweis={(BEREICHE[location.pathname] ?? BEREICHE['/health']).text}
      />

      <Segmentleiste
        ziele={SEGMENTE}
        aktiv={(BEREICHE[location.pathname] ? location.pathname : '/health') as string}
        onChange={(id) => navigate(id)}
        label="Körper-Bereiche"
      />

      <WellnessProvider>
        <Routes>
          <Route index element={<WellnessUebersicht />} />
          <Route path="schlaf" element={<WellnessSchlaf />} />
          <Route path="bewegung" element={<WellnessBewegung />} />
          <Route path="koerper" element={<WellnessKoerper />} />
          <Route path="tagesform" element={<WellnessTagesform />} />
          {/*
            Form, Aktivitäten und Kalorien sind aus der Leiste raus (Tims
            Vorgabe: Schlaf, Bewegung, Herz & Körper, Tagesform genügen).
            Die Routen bleiben als Weiterleitung bestehen, damit alte Links
            und Lesezeichen nicht ins Leere laufen.
          */}
          <Route path="form" element={<Navigate to="/health" replace />} />
          <Route path="aktivitaeten" element={<WellnessAktivitaeten />} />
          <Route path="kalorien" element={<Navigate to="/health" replace />} />
          <Route path="*" element={<Navigate to="/health" replace />} />
        </Routes>
      </WellnessProvider>
    </div>
  );
}

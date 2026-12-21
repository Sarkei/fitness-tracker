import { lazy, Suspense, useEffect } from 'react';
import { Routes, Route, Navigate, useLocation } from 'react-router-dom';
import ResetPasswordScreen from './components/auth/ResetPasswordScreen';
import { useAuth } from './lib/AuthContext';
import Shell from './components/layout/Shell';
import { prefetchMainRoutes } from './lib/prefetchRoutes';
import { vorladenStarten } from './lib/vorladen';
import { needsDataMigration } from './lib/dataMigration';
import DataMigrationOverlay from './components/system/DataMigrationOverlay';
import RouteErrorBoundary from './components/ui/RouteErrorBoundary';

/* Der Onboarding-Assistent wiegt ~140 KB Quellcode und wird nur von neuen Konten
   gebraucht — deshalb erst beim ersten Rendern laden. */
const OnboardingFlow = lazy(() => import('./components/onboarding/OnboardingFlow'));

const TodayPage = lazy(() => import('./v3/HeutePage'));
const TrainingPage = lazy(() => import('./v3/TrainingPage'));
const FoodPage = lazy(() => import('./v3/EssenPage'));
const EinheitPage = lazy(() => import('./simple/EinheitPage'));
const VerlaufPage = lazy(() => import('./v3/VerlaufPage'));
const ProgressPage = lazy(() => import('./v3/FortschrittPage'));
const TrainingsplanPage = lazy(() => import('./simple/TrainingsplanPage'));
const CoachHubPage = lazy(() => import('./components/coach/CoachHubPage'));
const ProfilePage = lazy(() => import('./components/profile/ProfilePage'));
const StatisticsPage = lazy(() => import('./components/stats/StatisticsPage'));
const WellnessPage = lazy(() => import('./components/wellness/WellnessPage'));
const SocialPage = lazy(() => import('./components/social/SocialPage'));
const AdminPage = lazy(() => import('./pages/AdminPage'));
const Rechtliches = lazy(() => import('./pages/Rechtliches'));

/**
 * Platzhalter, während ein Seiten-Paket lädt.
 *
 * Steht im Rahmen (siehe unten), damit Kopfzeile und Leiste stehen bleiben —
 * vorher ersetzte der Spinner die ganze App. Form wie „Heute", damit der
 * Wechsel nicht wie ein Neustart aussieht.
 */
function RouteFallback() {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14, paddingTop: 8 }} role="status" aria-label="Seite lädt">
      <div className="a-skelett" style={{ height: 30, width: '55%' }} />
      <div className="a-skelett" style={{ height: 208, borderRadius: 34 }} />
      <div className="a-bento">
        <div className="a-skelett" style={{ height: 92, borderRadius: 26 }} />
        <div className="a-skelett" style={{ height: 92, borderRadius: 26 }} />
      </div>
    </div>
  );
}

/** Alte /wellness-Links auf /health umbiegen — inklusive Unterseite. */
function WellnessUmleitung() {
  const { pathname } = useLocation();
  return <Navigate to={pathname.replace('/wellness', '/health')} replace />;
}

const AppContent = () => {
  const { user, profile } = useAuth();

  useEffect(() => {
    /* Pakete sofort nach dem ersten Anstrich holen — Anmeldung ist dafür egal. */
    prefetchMainRoutes();
  }, []);

  useEffect(() => {
    if (user && profile?.onboarded) {
      /*
       * Daten parallel zum Chunk-Laden holen. Vorher lud jede Seite ihre Werte
       * selbst beim ersten Öffnen — sichtbar als „2.000 kcal", das kurz darauf
       * auf „1.900 kcal" sprang.
       */
      vorladenStarten();
    }
  }, [user, profile?.onboarded]);

  if (!user) return null;

  if (profile && !profile.onboarded) {
    return (
      <Suspense fallback={<RouteFallback />}>
        <OnboardingFlow />
      </Suspense>
    );
  }

  if (profile && needsDataMigration(profile)) {
    return <DataMigrationOverlay />;
  }

  return (
    <Shell>
      <Suspense fallback={<RouteFallback />}>
        <Routes>
        <Route
          path="/"
          element={
            <RouteErrorBoundary title="Heute konnte nicht geladen werden">
              <TodayPage />
            </RouteErrorBoundary>
          }
        />
        <Route path="/today" element={<Navigate to="/" replace />} />
        <Route path="/dashboard" element={<Navigate to="/" replace />} />
        <Route
          path="/einheit/:id"
          element={
            <RouteErrorBoundary title="Einheit konnte nicht geladen werden">
              <EinheitPage />
            </RouteErrorBoundary>
          }
        />
        <Route
          path="/training"
          element={
            <RouteErrorBoundary title="Training konnte nicht geladen werden">
              <TrainingPage />
            </RouteErrorBoundary>
          }
        />
        <Route
          path="/foods"
          element={
            <RouteErrorBoundary title="Essen konnte nicht geladen werden">
              <FoodPage />
            </RouteErrorBoundary>
          }
        />
        <Route
          path="/progress"
          element={
            <RouteErrorBoundary title="Fortschritt konnte nicht geladen werden">
              <ProgressPage />
            </RouteErrorBoundary>
          }
        />
        <Route
          path="/plan"
          element={
            <RouteErrorBoundary title="Trainingsplan konnte nicht geladen werden">
              <TrainingsplanPage />
            </RouteErrorBoundary>
          }
        />
        {/* Alte Seiten: Workout-Vorlagen liegen im Trainingsplan, Ernährung in /foods. */}
        <Route path="/workouts" element={<Navigate to="/plan" replace />} />
        <Route path="/nutrition" element={<Navigate to="/foods" replace />} />
        <Route path="/nutrition/*" element={<Navigate to="/foods" replace />} />
        <Route
          path="/coach"
          element={
            <RouteErrorBoundary title="Coach konnte nicht geladen werden">
              <CoachHubPage />
            </RouteErrorBoundary>
          }
        />
        <Route
          path="/verlauf"
          element={
            <RouteErrorBoundary title="Verlauf konnte nicht geladen werden">
              <VerlaufPage />
            </RouteErrorBoundary>
          }
        />
        <Route
          path="/stats"
          element={
            <RouteErrorBoundary title="Statistiken konnten nicht geladen werden">
              <StatisticsPage />
            </RouteErrorBoundary>
          }
        />
        <Route
          path="/social"
          element={
            <RouteErrorBoundary title="Community konnte nicht geladen werden">
              <SocialPage />
            </RouteErrorBoundary>
          }
        />
        <Route
          path="/health/*"
          element={
            <RouteErrorBoundary title="Health-Daten konnten nicht geladen werden">
              <WellnessPage />
            </RouteErrorBoundary>
          }
        />
        {/* Alter Pfad: bleibt als Umleitung und behält die Unterseite bei. */}
        <Route path="/wellness/*" element={<WellnessUmleitung />} />
        <Route
          path="/profile"
          element={
            <RouteErrorBoundary title="Profil konnte nicht geladen werden">
              <ProfilePage />
            </RouteErrorBoundary>
          }
        />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      </Suspense>
    </Shell>
  );
};

export default function App() {
  return (
    <Suspense fallback={<RouteFallback />}>
      <Routes>
        <Route path="/reset-password" element={<ResetPasswordScreen />} />
        <Route path="/impressum" element={<Rechtliches seite="impressum" />} />
        <Route path="/datenschutz" element={<Rechtliches seite="datenschutz" />} />
        <Route path="/admin" element={<AdminPage />} />
        <Route path="*" element={<AppContent />} />
      </Routes>
    </Suspense>
  );
}

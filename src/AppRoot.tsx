import { Suspense } from 'react';
import { BrowserRouter, Route, Routes, useLocation } from 'react-router-dom';
import { MotionConfig } from 'motion/react';
import App from './App.tsx';
import LoginScreen from './components/auth/LoginScreen.tsx';
import ResetPasswordScreen from './components/auth/ResetPasswordScreen.tsx';
import { AuthBootLoader, AuthProvider, useAuth } from './lib/AuthContext.tsx';
import { AppDataProvider } from './lib/AppDataContext.tsx';
import { ActiveWorkoutSessionProvider } from './lib/ActiveWorkoutSessionContext.tsx';
import { I18nProvider } from './lib/i18n.tsx';
import LandingPage from './pages/LandingPage.tsx';

function AppGate() {
  const { user, loading } = useAuth();
  const location = useLocation();
  if (location.pathname === '/reset-password') {
    return <ResetPasswordScreen />;
  }
  /** Admin hat eigenes Basic-Auth — nicht hinter App-JWT-Login sperren. */
  if (location.pathname === '/admin') {
    return (
      <Suspense fallback={<AuthBootLoader />}>
        <App />
      </Suspense>
    );
  }
  if (loading) return <AuthBootLoader />;
  if (!user) {
    /* Landing fuer Erstbesucher; Deep-Links und /login gehen direkt zum Login. */
    return (
      <Routes>
        <Route path="/" element={<LandingPage />} />
        <Route path="/*" element={<LoginScreen />} />
      </Routes>
    );
  }
  return (
    <AppDataProvider>
      <ActiveWorkoutSessionProvider>
        <Suspense fallback={<AuthBootLoader />}>
          <App />
        </Suspense>
      </ActiveWorkoutSessionProvider>
    </AppDataProvider>
  );
}

export default function AppRoot() {
  return (
    <MotionConfig reducedMotion="user">
      <BrowserRouter>
        <AuthProvider>
          <I18nProvider>
            <AppGate />
          </I18nProvider>
        </AuthProvider>
      </BrowserRouter>
    </MotionConfig>
  );
}

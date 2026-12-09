/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { ReactNode, useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { useAuth } from '@/src/lib/AuthContext';
import { initMobileViewportInsets, resetMobileChromeAfterRouteChange } from '@/src/lib/mobileViewport';
import PullToRefresh from './PullToRefresh';

import { applyTheme, persistTheme, resolveTheme } from '@/src/lib/themePreference';
import { ExerciseDetailProvider } from '@/src/lib/exerciseDetailContext';
import AppHeader from './AppHeader';

interface ShellProps {
  children: ReactNode;
}

/** Seiten mit eigenem Vollbreite-Aufbau bringen ihren Container selbst mit. */
const FULL_BLEED_ROUTES = new Set<string>();

export default function Shell({ children }: ShellProps) {
  const location = useLocation();
  const { profile } = useAuth();

  useEffect(() => {
    resetMobileChromeAfterRouteChange();
  }, [location.pathname]);

  useEffect(() => initMobileViewportInsets(), []);

  useEffect(() => {
    const mode = resolveTheme(profile?.themePreference);
    applyTheme(mode);
    if (profile?.themePreference === 'light' || profile?.themePreference === 'dark') {
      persistTheme(mode);
    }
  }, [profile?.themePreference]);

  const fullBleed = FULL_BLEED_ROUTES.has(location.pathname);

  return (
    <ExerciseDetailProvider>
      <div className="app">
        <a className="skip-link" href="#inhalt">
          Zum Inhalt springen
        </a>

        <AppHeader />

        <main id="inhalt" className="app-main">
          {/* Herunterziehen aktualisiert überall — auf dem Desktop wirkungslos. */}
          <PullToRefresh>
            {fullBleed ? (
              children
            ) : (
              <div className="shell-page">{children}</div>
            )}
          </PullToRefresh>
        </main>
      </div>
    </ExerciseDetailProvider>
  );
}

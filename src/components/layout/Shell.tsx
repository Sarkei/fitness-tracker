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

/** Seiten ohne Seitenrahmen: der Satz-Player bringt seine eigene Bühne mit. */
const VOLLBILD = ['/einheit/'];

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

  const vollbild = VOLLBILD.some((p) => location.pathname.startsWith(p));

  return (
    <ExerciseDetailProvider>
      <div className="p-app">
        <a className="skip-link" href="#inhalt">
          Zum Inhalt springen
        </a>

        <AppHeader />

        <main id="inhalt" className="p-main" style={vollbild ? { padding: 0 } : undefined}>
          {vollbild ? (
            children
          ) : (
            <PullToRefresh>
              <div className="p-seite">{children}</div>
            </PullToRefresh>
          )}
        </main>
      </div>
    </ExerciseDetailProvider>
  );
}

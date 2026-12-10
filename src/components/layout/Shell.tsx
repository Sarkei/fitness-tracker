/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { ReactNode, useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { useAuth } from '@/src/lib/AuthContext';
import { initMobileViewportInsets, resetMobileChromeAfterRouteChange } from '@/src/lib/mobileViewport';
import PullToRefresh from './PullToRefresh';

import { applyTheme, persistTheme, resolveTheme } from '@/src/lib/themePreference';
import { ExerciseDetailProvider } from '@/src/lib/exerciseDetailContext';
import Nav from '@/src/v3/Nav';

interface ShellProps {
  children: ReactNode;
}

/** Seiten ohne Seitenrahmen: der Satz-Player bringt seine eigene Bühne mit. */
const VOLLBILD = ['/einheit/'];

export default function Shell({ children }: ShellProps) {
  const location = useLocation();
  const { profile } = useAuth();
  const ruhig = useReducedMotion();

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
      <div className="a-buehne">
        <a className="skip-link" href="#inhalt">
          Zum Inhalt springen
        </a>

        <Nav />

        <main id="inhalt" className={vollbild ? undefined : 'a-inhalt'}>
          {vollbild ? (
            children
          ) : (
            <PullToRefresh>
              <AnimatePresence mode="wait" initial={false}>
                <motion.div
                  key={location.pathname}
                  initial={ruhig ? false : { opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={ruhig ? { opacity: 1 } : { opacity: 0, y: -6 }}
                  transition={ruhig ? { duration: 0 } : { duration: 0.26, ease: [0.22, 1, 0.36, 1] }}
                >
                  {children}
                </motion.div>
              </AnimatePresence>
            </PullToRefresh>
          )}
        </main>
      </div>
    </ExerciseDetailProvider>
  );
}

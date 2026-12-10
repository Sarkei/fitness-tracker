/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { ReactNode, useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { motion, useReducedMotion } from 'motion/react';
import { useAuth } from '@/src/lib/AuthContext';
import { initMobileViewportInsets, resetMobileChromeAfterRouteChange } from '@/src/lib/mobileViewport';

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
            /*
             * Bis 4.2.0 hing hier `AnimatePresence mode="wait"`: der Wechsel
             * wartete erst die 260-ms-Ausblendung der alten Seite ab, bevor die
             * neue überhaupt montiert wurde. Jetzt blendet nur die neue Seite
             * kurz ein — der Inhalt steht sofort.
             */
            <motion.div
              key={location.pathname}
              initial={ruhig ? false : { opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={ruhig ? { duration: 0 } : { duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
            >
              {children}
            </motion.div>
          )}
        </main>
      </div>
    </ExerciseDetailProvider>
  );
}

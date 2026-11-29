import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  CalendarCheck,
  Dumbbell,
  Heart,
  Menu,
  Moon,
  Sun,
  TrendingUp,
  Utensils,
  X,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { useAuth } from '@/src/lib/AuthContext';
import { useI18n } from '@/src/lib/i18n';
import { applyTheme, getStoredTheme, persistTheme, resolveTheme, type ThemeMode } from '@/src/lib/themePreference';

/**
 * Kopfzeile nach der Portfolio-Vorlage (knowledge/design-system/layout.md, Abschnitt 2):
 * Marke links, Navigation als Pillen mittig, Theme-Knopf und Mobilmenü rechts.
 */
/**
 * Navigation — zwei Fassungen aus einer Quelle.
 *
 * `PRIMARY` sind die täglichen Ziele: am Rechner die Pillen in der Kopfzeile,
 * auf dem Handy die Leiste unten (fünf Plätze, das passt ohne Scrollen).
 * Der Rest liegt hinter „Mehr". Vorher war /progress auf keinem Gerät
 * erreichbar und /workouts, /nutrition, /social nur auf dem Handy.
 */
type NavEntry = { to: string; labelKey: string; end?: boolean; icon?: LucideIcon };

const PRIMARY: NavEntry[] = [
  { to: '/', labelKey: 'nav.today', end: true, icon: CalendarCheck },
  { to: '/training', labelKey: 'nav.training', icon: Dumbbell },
  { to: '/foods', labelKey: 'nav.nutrition.short', icon: Utensils },
  { to: '/progress', labelKey: 'nav.progress', icon: TrendingUp },
  { to: '/health', labelKey: 'nav.wellness.short', icon: Heart },
];

/** Ziele, die nicht in die Leiste unten passen (und am Rechner Pillen sind). */
const DESKTOP_EXTRA: NavEntry[] = [
  { to: '/coach', labelKey: 'nav.coach.short' },
  { to: '/profile', labelKey: 'nav.profile' },
];

/** Ausführliche Ansichten — Details, die nie in eine Leiste gehören. */
const SECONDARY: NavEntry[] = [
  { to: '/coach', labelKey: 'nav.coach.short' },
  { to: '/profile', labelKey: 'nav.profile' },
  { to: '/workouts', labelKey: 'nav.workouts' },
  { to: '/nutrition', labelKey: 'nav.nutrition' },
  { to: '/verlauf', labelKey: 'nav.history' },
  { to: '/coach?plans=1', labelKey: 'nav.coachPlans' },
  { to: '/social', labelKey: 'nav.social' },
];

/** Bereichsname für die Kopfzeile (11px, uppercase) — folgt der aktuellen Route. */
function sectionLabelKey(pathname: string): string {
  const all = [...PRIMARY, ...SECONDARY];
  const exact = all.find((item) => item.to === pathname);
  if (exact) return exact.labelKey;
  const nested = all
    .filter((item) => item.to !== '/' && pathname.startsWith(`${item.to}/`))
    .sort((a, b) => b.to.length - a.to.length)[0];
  return nested?.labelKey ?? 'nav.today';
}

/**
 * Detailseiten liegen unter einem anderen Pfad als ihre Pille
 * (z. B. /workouts → Training, /nutrition → Ernährung).
 */
const PILL_MATCH: Record<string, string[]> = {
  '/training': ['/training', '/workouts'],
  '/foods': ['/foods', '/nutrition'],
};

function isPillActive(item: NavEntry, pathname: string): boolean {
  if (item.to === '/') return pathname === '/';
  const base = item.to.split('?')[0];
  const paths = PILL_MATCH[base] ?? [base];
  return paths.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}

export default function AppHeader() {
  const { profile, updateProfile } = useAuth();
  const { t } = useI18n();
  const location = useLocation();
  const [open, setOpen] = useState(false);
  const [theme, setTheme] = useState<ThemeMode>(() => getStoredTheme());

  useEffect(() => {
    const mode = resolveTheme(profile?.themePreference);
    applyTheme(mode);
    setTheme(mode);
  }, [profile?.themePreference]);

  // Mobilmenü schließt bei Navigation
  useEffect(() => {
    setOpen(false);
  }, [location.pathname]);

  const toggleTheme = () => {
    const next: ThemeMode = theme === 'dark' ? 'light' : 'dark';
    persistTheme(next);
    setTheme(next);
    if (profile) {
      void updateProfile({ themePreference: next }).catch(() => {
        /* Theme bleibt lokal gesetzt, auch wenn das Profil nicht speichern kann */
      });
    }
  };

  return (
    <>
      <header className="app-header">
      <div className="app-container app-header__inner">
        <Link className="app-brand" to="/" aria-label={`${t('app.name')} — ${t('nav.today')}`}>
          <span className="app-brand__mark" aria-hidden>
            <Dumbbell size={20} strokeWidth={1.8} />
          </span>
          <span className="app-brand__text">
            {t('app.name')}
            <span className="app-brand__sub">{t(sectionLabelKey(location.pathname))}</span>
          </span>
        </Link>

        <nav className="app-nav" aria-label={t('nav.primary')}>
          {[...PRIMARY, ...DESKTOP_EXTRA].map((item) => {
            const active = isPillActive(item, location.pathname);
            return (
              <Link
                key={item.to}
                to={item.to}
                className={`app-nav-item${active ? ' is-active' : ''}`}
                aria-current={active ? 'page' : undefined}
              >
                {t(item.labelKey)}
              </Link>
            );
          })}
        </nav>

        <div className="app-actions">
          <button
            type="button"
            className="app-iconbtn"
            onClick={toggleTheme}
            aria-label={theme === 'dark' ? t('nav.theme.toLight') : t('nav.theme.toDark')}
            title={theme === 'dark' ? t('nav.theme.toLight') : t('nav.theme.toDark')}
          >
            {theme === 'dark' ? <Sun size={16} /> : <Moon size={16} />}
          </button>
          <button
            type="button"
            className="app-iconbtn app-mobile-toggle"
            onClick={() => setOpen((v) => !v)}
            aria-label={open ? t('nav.closeMenu') : t('nav.openMenu')}
            aria-expanded={open}
          >
            {open ? <X size={18} /> : <Menu size={18} />}
          </button>
        </div>
      </div>

      {open ? (
        <nav className="app-mobile-nav" aria-label={t('nav.primary')}>
          {/* Am Rechner stehen Coach und Profil schon als Pille oben — im Menü
              nur die ausführlichen Ansichten. Auf dem Handy fehlen sie in der
              Leiste unten, deshalb sind sie dort Teil des Menüs. */}
          <p className="app-mobile-nav__label">{t('nav.more')}</p>
          {SECONDARY.map((item) => {
            /* Einträge mit Abfrage (`/coach?plans=1`) werden über den Pfad aktiv. */
            const active = location.pathname === item.to.split('?')[0];
            return (
              <Link
                key={item.to}
                to={item.to}
                className={`app-mobile-nav__item${active ? ' is-active' : ''}`}
                aria-current={active ? 'page' : undefined}
              >
                {t(item.labelKey)}
              </Link>
            );
          })}
        </nav>
      ) : null}

      </header>

      {/* Handy: feste Leiste unten. Am Rechner gibt es sie nicht — dort stehen
          dieselben Ziele als Pillen in der Kopfzeile. Bewusst außerhalb des
          <header>: dessen backdrop-filter würde sie sonst einrahmen. */}
      <nav className="app-tabbar" aria-label={t('nav.primary')}>
        {PRIMARY.map(({ to, labelKey, icon: Icon, end }) => {
          const active = isPillActive({ to, labelKey, end }, location.pathname);
          return (
            <Link
              key={to}
              to={to}
              className={`app-tabbar__item${active ? ' is-active' : ''}`}
              aria-current={active ? 'page' : undefined}
            >
              {Icon ? <Icon size={20} strokeWidth={1.9} /> : null}
              <span>{t(labelKey)}</span>
            </Link>
          );
        })}
        <button
          type="button"
          className={`app-tabbar__item${open ? ' is-active' : ''}`}
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          aria-label={t('nav.more')}
        >
          <Menu size={20} strokeWidth={1.9} />
          <span>{t('nav.more')}</span>
        </button>
      </nav>
    </>
  );
}

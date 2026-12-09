import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  Activity,
  Dumbbell,
  Heart,
  History,
  LayoutGrid,
  Moon,
  Search,
  Sparkles,
  Sun,
  TrendingUp,
  User,
  Users,
  Utensils,
  X,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { useAuth } from '@/src/lib/AuthContext';
import { useI18n } from '@/src/lib/i18n';
import { applyTheme, getStoredTheme, persistTheme, resolveTheme, type ThemeMode } from '@/src/lib/themePreference';

/**
 * App-Rahmen: links eine feste Leiste am Rechner, unten eine Leiste auf dem
 * Handy, dazu eine Befehlssuche (⌘K / Strg+K).
 *
 * Der Aufbau ist bewusst einspaltig: ein Ziel pro Bildschirm. Am Rechner steht
 * die Navigation dauerhaft links und nimmt dem Inhalt keine Höhe weg. Auf dem
 * Handy liegen die vier häufigsten Ziele in Daumenreichweite, alles andere
 * hinter „Mehr" als echtes Sheet von unten.
 */

type NavEntry = { to: string; labelKey: string; icon: LucideIcon; end?: boolean };

/** Was auf dem Handy in der unteren Leiste steht — fünf Ziele, mehr nicht. */
const HANDY: NavEntry[] = [
  { to: '/', labelKey: 'nav.today', icon: Activity, end: true },
  { to: '/training', labelKey: 'nav.training', icon: Dumbbell },
  { to: '/foods', labelKey: 'nav.nutrition.short', icon: Utensils },
  { to: '/progress', labelKey: 'nav.progress', icon: TrendingUp },
  { to: '/health', labelKey: 'nav.wellness.short', icon: Heart },
];

/** Gliederung der Seitenleiste. */
const RAIL: Array<{ labelKey: string; items: NavEntry[] }> = [
  {
    labelKey: 'nav.groupDaily',
    items: [
      { to: '/', labelKey: 'nav.today', icon: Activity, end: true },
      { to: '/training', labelKey: 'nav.training', icon: Dumbbell },
      { to: '/foods', labelKey: 'nav.nutrition.short', icon: Utensils },
      { to: '/progress', labelKey: 'nav.progress', icon: TrendingUp },
      { to: '/health', labelKey: 'nav.wellness.short', icon: Heart },
    ],
  },
  {
    labelKey: 'nav.groupMore',
    items: [
      { to: '/coach', labelKey: 'nav.coach.short', icon: Sparkles },
      { to: '/workouts', labelKey: 'nav.workouts', icon: LayoutGrid },
      { to: '/verlauf', labelKey: 'nav.history', icon: History },
      { to: '/social', labelKey: 'nav.social', icon: Users },
      { to: '/profile', labelKey: 'nav.profile', icon: User },
    ],
  },
];

/** Alles, was die Befehlssuche findet — auch Ziele, die in keiner Leiste stehen. */
const SUCHE: NavEntry[] = [
  ...RAIL.flatMap((g) => g.items),
  { to: '/nutrition', labelKey: 'nav.nutrition', icon: Utensils },
  { to: '/stats', labelKey: 'nav.stats', icon: TrendingUp },
  { to: '/plan', labelKey: 'nav.coachPlans', icon: LayoutGrid },
];

/** Detailseiten liegen unter anderem Pfad als ihre Schaltfläche. */
const PILL_MATCH: Record<string, string[]> = {
  '/training': ['/training', '/workouts'],
  '/foods': ['/foods', '/nutrition'],
  '/progress': ['/progress', '/plan'],
};

function istAktiv(item: NavEntry, pathname: string): boolean {
  if (item.to === '/') return pathname === '/';
  const pfade = PILL_MATCH[item.to] ?? [item.to];
  return pfade.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}

function initialen(vorname?: string, nachname?: string, mail?: string): string {
  const a = (vorname ?? '').trim();
  const b = (nachname ?? '').trim();
  if (a || b) return `${a.charAt(0)}${b.charAt(0)}`.toUpperCase() || 'V';
  return (mail ?? 'V').charAt(0).toUpperCase();
}

export default function AppHeader() {
  const { profile, user, updateProfile } = useAuth();
  const { t } = useI18n();
  const location = useLocation();
  const navigate = useNavigate();

  const [mehrOffen, setMehrOffen] = useState(false);
  const [sucheOffen, setSucheOffen] = useState(false);
  const [suche, setSuche] = useState('');
  const [zeiger, setZeiger] = useState(0);
  const [theme, setTheme] = useState<ThemeMode>(() => getStoredTheme());
  const sucheFeld = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const mode = resolveTheme(profile?.themePreference);
    applyTheme(mode);
    setTheme(mode);
  }, [profile?.themePreference]);

  /* Jede Navigation schließt, was offen war. */
  useEffect(() => {
    setMehrOffen(false);
    setSucheOffen(false);
    setSuche('');
  }, [location.pathname]);

  /* ⌘K / Strg+K öffnet die Suche, Escape schließt alles. */
  useEffect(() => {
    const onKey = (ev: KeyboardEvent) => {
      if ((ev.metaKey || ev.ctrlKey) && ev.key.toLowerCase() === 'k') {
        ev.preventDefault();
        setSucheOffen((v) => !v);
        return;
      }
      if (ev.key === 'Escape') {
        setSucheOffen(false);
        setMehrOffen(false);
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    if (sucheOffen) sucheFeld.current?.focus();
  }, [sucheOffen]);

  /* Offene Flächen sperren das Scrollen dahinter. */
  useEffect(() => {
    const offen = mehrOffen || sucheOffen;
    document.documentElement.classList.toggle('mobile-overlay-open', offen);
    return () => document.documentElement.classList.remove('mobile-overlay-open');
  }, [mehrOffen, sucheOffen]);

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

  const treffer = useMemo(() => {
    const q = suche.trim().toLowerCase();
    if (!q) return SUCHE;
    return SUCHE.filter((e) => t(e.labelKey).toLowerCase().includes(q) || e.to.includes(q));
  }, [suche, t]);

  const waehlen = (eintrag: NavEntry | undefined) => {
    if (!eintrag) return;
    setSucheOffen(false);
    setSuche('');
    navigate(eintrag.to);
  };

  const namen = initialen(profile?.firstName, profile?.lastName, user?.email);
  const themeLabel = theme === 'dark' ? t('nav.theme.toLight') : t('nav.theme.toDark');

  return (
    <>
      {/* ---------------- Seitenleiste: Rechner ab 1024 px ---------------- */}
      <aside className="app-rail" aria-label={t('nav.primary')}>
        <Link className="rail-brand" to="/" aria-label={t('app.name')}>
          <span className="rail-brand__mark" aria-hidden>
            <Dumbbell size={18} strokeWidth={2} />
          </span>
          <span className="rail-brand__text">
            <span className="rail-brand__name">{t('app.name')}</span>
            <span className="rail-brand__claim">{t('app.claim')}</span>
          </span>
        </Link>

        <button type="button" className="rail-suche" onClick={() => setSucheOffen(true)}>
          <Search size={16} strokeWidth={2} aria-hidden />
          <span>{t('nav.search')}</span>
          <kbd className="rail-suche__kbd">Strg K</kbd>
        </button>

        <nav className="rail-nav" aria-label={t('nav.primary')}>
          {RAIL.map((gruppe) => (
            <div className="rail-nav__gruppe" key={gruppe.labelKey}>
              <p className="rail-nav__label">{t(gruppe.labelKey)}</p>
              {gruppe.items.map((item) => {
                const aktiv = istAktiv(item, location.pathname);
                const Icon = item.icon;
                return (
                  <Link
                    key={item.to}
                    to={item.to}
                    className={`rail-item${aktiv ? ' is-active' : ''}`}
                    aria-current={aktiv ? 'page' : undefined}
                  >
                    <Icon size={18} strokeWidth={1.9} aria-hidden />
                    <span>{t(item.labelKey)}</span>
                  </Link>
                );
              })}
            </div>
          ))}
        </nav>

        <div className="rail-fuss">
          <button type="button" className="rail-theme" onClick={toggleTheme} aria-label={themeLabel} title={themeLabel}>
            {theme === 'dark' ? <Sun size={16} strokeWidth={1.9} /> : <Moon size={16} strokeWidth={1.9} />}
            <span>{themeLabel}</span>
          </button>
          <Link className="rail-konto" to="/profile" aria-label={t('nav.profile')}>
            <span className="rail-konto__bild" aria-hidden>
              {namen}
            </span>
            <span className="rail-konto__text">
              <span className="rail-konto__name">
                {[profile?.firstName, profile?.lastName].filter(Boolean).join(' ') || t('nav.profile')}
              </span>
              <span className="rail-konto__mail">{user?.email ?? ''}</span>
            </span>
          </Link>
        </div>
      </aside>

      {/* ---------------- Kopfzeile: Handy und Tablet --------------------- */}
      <header className="app-topbar">
        <Link className="topbar-brand" to="/" aria-label={`${t('app.name')} — ${t('nav.today')}`}>
          <span className="topbar-brand__mark" aria-hidden>
            <Dumbbell size={18} strokeWidth={2} />
          </span>
          <span className="topbar-brand__name">{t('app.name')}</span>
        </Link>

        <div className="topbar-actions">
          <button type="button" className="topbar-btn" onClick={toggleTheme} aria-label={themeLabel}>
            {theme === 'dark' ? <Sun size={18} strokeWidth={1.9} /> : <Moon size={18} strokeWidth={1.9} />}
          </button>
          <button
            type="button"
            className="topbar-btn"
            onClick={() => setSucheOffen(true)}
            aria-label={t('nav.search')}
          >
            <Search size={18} strokeWidth={1.9} />
          </button>
        </div>
      </header>

      {/* ---------------- Untere Leiste: Handy ---------------------------- */}
      <nav className="app-tabbar" aria-label={t('nav.primary')}>
        <div className="app-tabbar__row">
          {HANDY.map((item) => {
            const aktiv = istAktiv(item, location.pathname);
            const Icon = item.icon;
            return (
              <Link
                key={item.to}
                to={item.to}
                className={`app-tabbar__item${aktiv ? ' is-active' : ''}`}
                aria-current={aktiv ? 'page' : undefined}
              >
                <span className="app-tabbar__icon" aria-hidden>
                  <Icon size={21} strokeWidth={aktiv ? 2.2 : 1.9} />
                </span>
                <span className="app-tabbar__text">{t(item.labelKey)}</span>
              </Link>
            );
          })}
          <button
            type="button"
            className={`app-tabbar__item${mehrOffen ? ' is-active' : ''}`}
            onClick={() => setMehrOffen(true)}
            aria-expanded={mehrOffen}
            aria-label={t('nav.more')}
          >
            <span className="app-tabbar__icon" aria-hidden>
              <LayoutGrid size={21} strokeWidth={1.9} />
            </span>
            <span className="app-tabbar__text">{t('nav.more')}</span>
          </button>
        </div>
      </nav>

      {/* ---------------- „Mehr": Sheet von unten ------------------------- */}
      {mehrOffen ? (
        <div className="sheet-welt" role="presentation">
          <button
            type="button"
            className="sheet-schleier"
            aria-label={t('nav.closeMenu')}
            onClick={() => setMehrOffen(false)}
          />
          <div className="sheet" role="dialog" aria-modal="true" aria-label={t('nav.more')}>
            <div className="sheet__griff" aria-hidden />
            <div className="sheet__kopf">
              <h2>{t('nav.more')}</h2>
              <button type="button" className="sheet__schliessen" onClick={() => setMehrOffen(false)} aria-label={t('nav.closeMenu')}>
                <X size={18} />
              </button>
            </div>
            <div className="sheet__liste">
              {RAIL[1].items.map((item) => {
                const aktiv = istAktiv(item, location.pathname);
                const Icon = item.icon;
                return (
                  <Link
                    key={item.to}
                    to={item.to}
                    className={`sheet__eintrag${aktiv ? ' is-active' : ''}`}
                    aria-current={aktiv ? 'page' : undefined}
                  >
                    <span className="sheet__symbol" aria-hidden>
                      <Icon size={19} strokeWidth={1.9} />
                    </span>
                    <span>{t(item.labelKey)}</span>
                  </Link>
                );
              })}
              <Link to="/nutrition" className="sheet__eintrag">
                <span className="sheet__symbol" aria-hidden>
                  <Utensils size={19} strokeWidth={1.9} />
                </span>
                <span>{t('nav.nutrition')}</span>
              </Link>
              <Link to="/stats" className="sheet__eintrag">
                <span className="sheet__symbol" aria-hidden>
                  <TrendingUp size={19} strokeWidth={1.9} />
                </span>
                <span>{t('nav.stats')}</span>
              </Link>
            </div>
          </div>
        </div>
      ) : null}

      {/* ---------------- Befehlssuche ----------------------------------- */}
      {sucheOffen ? (
        <div className="befehl-welt" role="presentation">
          <button type="button" className="befehl-schleier" aria-label={t('nav.closeMenu')} onClick={() => setSucheOffen(false)} />
          <div className="befehl" role="dialog" aria-modal="true" aria-label={t('nav.search')}>
            <div className="befehl__feld">
              <Search size={17} strokeWidth={2} aria-hidden />
              <input
                ref={sucheFeld}
                value={suche}
                onChange={(e) => {
                  setSuche(e.target.value);
                  setZeiger(0);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'ArrowDown') {
                    e.preventDefault();
                    setZeiger((i) => Math.min(i + 1, treffer.length - 1));
                  } else if (e.key === 'ArrowUp') {
                    e.preventDefault();
                    setZeiger((i) => Math.max(i - 1, 0));
                  } else if (e.key === 'Enter') {
                    e.preventDefault();
                    waehlen(treffer[zeiger]);
                  }
                }}
                placeholder={t('nav.searchPlaceholder')}
                aria-label={t('nav.search')}
                autoComplete="off"
              />
              <kbd className="befehl__esc">Esc</kbd>
            </div>
            <ul className="befehl__liste" role="listbox" aria-label={t('nav.search')}>
              {treffer.length === 0 ? (
                <li className="befehl__leer">{t('nav.searchEmpty')}</li>
              ) : (
                treffer.map((eintrag, i) => {
                  const Icon = eintrag.icon;
                  return (
                    <li key={eintrag.to}>
                      <button
                        type="button"
                        role="option"
                        aria-selected={i === zeiger}
                        className={`befehl__eintrag${i === zeiger ? ' is-active' : ''}`}
                        onMouseEnter={() => setZeiger(i)}
                        onClick={() => waehlen(eintrag)}
                      >
                        <Icon size={17} strokeWidth={1.9} aria-hidden />
                        <span>{t(eintrag.labelKey)}</span>
                        <span className="befehl__pfad">{eintrag.to}</span>
                      </button>
                    </li>
                  );
                })
              )}
            </ul>
          </div>
        </div>
      ) : null}
    </>
  );
}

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
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { useAuth } from '@/src/lib/AuthContext';
import { useI18n } from '@/src/lib/i18n';
import { applyTheme, getStoredTheme, persistTheme, resolveTheme, type ThemeMode } from '@/src/lib/themePreference';
import { Sheet } from '@/src/components/kit/kit';

/**
 * App-Rahmen 2.0: eine schwebende Glas-Leiste auf dem Handy, eine Glas-Schiene
 * am Rechner. Fünf Ziele mit Beschriftung — „wo bin ich" ist ohne Antippen klar.
 * Alles andere (Plan, Verlauf, Statistik, Community, Profil, Körper) liegt im
 * Konto-Sheet und in der Befehlssuche, also nie ohne zweiten Weg.
 */

type NavEntry = { to: string; labelKey: string; icon: LucideIcon; end?: boolean };

export const HANDY: NavEntry[] = [
  { to: '/', labelKey: 'nav.today', icon: Activity, end: true },
  { to: '/training', labelKey: 'nav.training', icon: Dumbbell },
  { to: '/foods', labelKey: 'nav.nutrition.short', icon: Utensils },
  { to: '/progress', labelKey: 'nav.progress', icon: TrendingUp },
  { to: '/coach', labelKey: 'nav.coach.short', icon: Sparkles },
];

const TAEGLICH: NavEntry[] = [
  ...HANDY,
  { to: '/health', labelKey: 'nav.wellness.short', icon: Heart },
];

const MEHR: NavEntry[] = [
  { to: '/plan', labelKey: 'nav.coachPlans', icon: LayoutGrid },
  { to: '/verlauf', labelKey: 'nav.history', icon: History },
  { to: '/stats', labelKey: 'nav.stats', icon: TrendingUp },
  { to: '/social', labelKey: 'nav.social', icon: Users },
  { to: '/profile', labelKey: 'nav.profile', icon: User },
];

const SUCHE: NavEntry[] = [...TAEGLICH, ...MEHR, { to: '/nutrition', labelKey: 'nav.nutrition', icon: Utensils }];

const PILL_MATCH: Record<string, string[]> = {
  '/': [],
  '/training': ['/training', '/workouts', '/einheit'],
  '/foods': ['/foods', '/nutrition'],
  '/progress': ['/progress', '/stats', '/verlauf'],
  '/health': ['/health', '/wellness'],
};

function istAktiv(item: NavEntry, pathname: string): boolean {
  if (item.to === '/') return pathname === '/';
  const pfade = PILL_MATCH[item.to] ?? [item.to];
  return pfade.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}

function initialen(vorname?: string, nachname?: string, mail?: string): string {
  const a = (vorname ?? '').trim();
  const b = (nachname ?? '').trim();
  if (a || b) return `${a.charAt(0)}${b.charAt(0)}`.toUpperCase() || 'F';
  return (mail ?? 'F').charAt(0).toUpperCase();
}

export default function AppHeader() {
  const { profile, user, updateProfile } = useAuth();
  const { t } = useI18n();
  const location = useLocation();
  const navigate = useNavigate();

  const [kontoOffen, setKontoOffen] = useState(false);
  const [sucheOffen, setSucheOffen] = useState(false);
  const [suche, setSuche] = useState('');
  const [zeiger, setZeiger] = useState(0);
  const [theme, setTheme] = useState<ThemeMode>(() => getStoredTheme());
  const [eingefahren, setEingefahren] = useState(false);
  const letzterScroll = useRef(0);
  const sucheFeld = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const mode = resolveTheme(profile?.themePreference);
    applyTheme(mode);
    setTheme(mode);
  }, [profile?.themePreference]);

  useEffect(() => {
    setKontoOffen(false);
    setSucheOffen(false);
    setSuche('');
  }, [location.pathname]);

  /* ⌘K / Strg+K öffnet die Suche, Escape schließt. */
  useEffect(() => {
    const onKey = (ev: KeyboardEvent) => {
      if ((ev.metaKey || ev.ctrlKey) && ev.key.toLowerCase() === 'k') {
        ev.preventDefault();
        setSucheOffen((v) => !v);
        return;
      }
      if (ev.key === 'Escape') {
        setSucheOffen(false);
        setKontoOffen(false);
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    if (sucheOffen) window.setTimeout(() => sucheFeld.current?.focus(), 80);
  }, [sucheOffen]);

  /*
   * Beim Scrollen nach unten fährt die Leiste 8 px ein und wird transparenter,
   * beim Hochscrollen kommt sie zurück. Nur Darstellung — Tastatur und
   * Screenreader merken davon nichts.
   */
  useEffect(() => {
    const onScroll = () => {
      const jetzt = window.scrollY;
      const runter = jetzt > letzterScroll.current && jetzt > 120;
      letzterScroll.current = jetzt;
      setEingefahren(runter);
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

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
  const vollbild = location.pathname.startsWith('/einheit/');

  return (
    <>
      {/* ---------------- Schiene: Rechner ab 1100 px ---------------- */}
      <aside className="p-rail" aria-label={t('nav.primary')}>
        <Link className="p-rail__marke" to="/" aria-label={t('app.name')}>
          <span className="p-rail__zeichen" aria-hidden>
            <Dumbbell size={19} strokeWidth={2} />
          </span>
          <span>
            <span className="p-rail__name">{t('app.name')}</span>
            <span className="p-rail__claim">{t('app.claim')}</span>
          </span>
        </Link>

        <button type="button" className="p-rail__suche" onClick={() => setSucheOffen(true)}>
          <Search size={15} strokeWidth={2} aria-hidden />
          <span>{t('nav.search')}</span>
          <kbd>Strg K</kbd>
        </button>

        <nav className="p-rail__nav" aria-label={t('nav.primary')}>
          <p className="p-rail__gruppe">{t('nav.groupDaily')}</p>
          {TAEGLICH.map((item) => {
            const aktiv = istAktiv(item, location.pathname);
            const Icon = item.icon;
            return (
              <Link
                key={item.to}
                to={item.to}
                className={`p-rail__eintrag${aktiv ? ' is-active' : ''}`}
                aria-current={aktiv ? 'page' : undefined}
              >
                <Icon size={17} strokeWidth={1.9} aria-hidden />
                <span>{t(item.labelKey)}</span>
              </Link>
            );
          })}

          <p className="p-rail__gruppe">{t('nav.groupMore')}</p>
          {MEHR.map((item) => {
            const aktiv = istAktiv(item, location.pathname);
            const Icon = item.icon;
            return (
              <Link
                key={item.to}
                to={item.to}
                className={`p-rail__eintrag${aktiv ? ' is-active' : ''}`}
                aria-current={aktiv ? 'page' : undefined}
              >
                <Icon size={17} strokeWidth={1.9} aria-hidden />
                <span>{t(item.labelKey)}</span>
              </Link>
            );
          })}
        </nav>

        <div className="p-rail__fuss">
          <button type="button" className="p-rail__eintrag" onClick={toggleTheme} aria-label={themeLabel}>
            {theme === 'dark' ? <Sun size={17} strokeWidth={1.9} /> : <Moon size={17} strokeWidth={1.9} />}
            <span>{themeLabel}</span>
          </button>
          <Link className="p-rail__konto" to="/profile" aria-label={t('nav.profile')}>
            <span className="p-avatar" aria-hidden>
              {namen}
            </span>
            <span className="p-rail__konto-text">
              <span>{[profile?.firstName, profile?.lastName].filter(Boolean).join(' ') || t('nav.profile')}</span>
              <small>{user?.email ?? ''}</small>
            </span>
          </Link>
        </div>
      </aside>

      {/* ---------------- Kopfzeile: Handy und Tablet ------------------ */}
      {!vollbild ? (
        <header className="p-topbar">
          <Link className="p-topbar__marke" to="/" aria-label={`${t('app.name')} — ${t('nav.today')}`}>
            <span className="p-topbar__symbol" aria-hidden>
              <Dumbbell size={17} strokeWidth={2.2} />
            </span>
            <span>{t('app.name')}</span>
          </Link>

          <div className="p-topbar__aktionen">
            <button type="button" className="p-ikonknopf" onClick={toggleTheme} aria-label={themeLabel}>
              {theme === 'dark' ? <Sun size={19} strokeWidth={1.9} /> : <Moon size={19} strokeWidth={1.9} />}
            </button>
            <button
              type="button"
              className="p-ikonknopf"
              onClick={() => setSucheOffen(true)}
              aria-label={t('nav.search')}
            >
              <Search size={19} strokeWidth={1.9} />
            </button>
            <button
              type="button"
              className="p-avatar"
              onClick={() => setKontoOffen(true)}
              aria-label={t('nav.more')}
              aria-expanded={kontoOffen}
            >
              {namen}
            </button>
          </div>
        </header>
      ) : null}

      {/* ---------------- Schwebende Leiste: Handy --------------------- */}
      {!vollbild ? (
        <nav
          className={`p-nav${eingefahren ? ' p-nav--eingefahren' : ''}`}
          aria-label={t('nav.primary')}
        >
          {HANDY.map((item) => {
            const aktiv = istAktiv(item, location.pathname);
            const Icon = item.icon;
            return (
              <Link
                key={item.to}
                to={item.to}
                className={`p-nav__ziel${aktiv ? ' is-active' : ''}`}
                aria-current={aktiv ? 'page' : undefined}
              >
                <Icon size={21} strokeWidth={aktiv ? 2.2 : 1.85} aria-hidden />
                <span>{t(item.labelKey)}</span>
              </Link>
            );
          })}
        </nav>
      ) : null}

      {/* ---------------- Konto & mehr --------------------------------- */}
      <Sheet offen={kontoOffen} onClose={() => setKontoOffen(false)} titel={t('nav.more')}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
          {[...MEHR, { to: '/health', labelKey: 'nav.wellness.short', icon: Heart }].map((item) => {
            const Icon = item.icon;
            return (
              <Link key={item.to} to={item.to} className="p-zeile" onClick={() => setKontoOffen(false)}>
                <span style={{ color: 'var(--muted)' }}>
                  <Icon size={18} strokeWidth={1.9} aria-hidden />
                </span>
                <span className="p-zeile__haupt">
                  <span className="p-zeile__titel">{t(item.labelKey)}</span>
                </span>
              </Link>
            );
          })}
        </div>
        <div style={{ display: 'flex', gap: 8, marginTop: 16 }}>
          <button type="button" className="p-knopf p-knopf--rand p-knopf--weit" onClick={toggleTheme}>
            {theme === 'dark' ? <Sun size={16} /> : <Moon size={16} />}
            {theme === 'dark' ? 'Hell' : 'Dunkel'}
          </button>
          <Link className="p-knopf p-knopf--voll p-knopf--weit" to="/profile" onClick={() => setKontoOffen(false)}>
            <User size={16} /> Profil
          </Link>
        </div>
      </Sheet>

      {/* ---------------- Befehlssuche --------------------------------- */}
      <Sheet offen={sucheOffen} onClose={() => setSucheOffen(false)} titel={t('nav.search')}>
        <div style={{ position: 'relative', marginBottom: 12 }}>
          <Search
            size={16}
            aria-hidden
            style={{ position: 'absolute', left: 14, top: 15, color: 'var(--muted)' }}
          />
          <input
            ref={sucheFeld}
            className="p-feld"
            style={{ paddingLeft: 40 }}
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
        </div>
        {treffer.length === 0 ? (
          <p className="p-sheet__leer">{t('nav.searchEmpty')}</p>
        ) : (
          <div role="listbox" aria-label={t('nav.search')}>
            {treffer.map((eintrag, i) => {
              const Icon = eintrag.icon;
              return (
                <button
                  key={eintrag.to}
                  type="button"
                  role="option"
                  aria-selected={i === zeiger}
                  className="p-zeile"
                  onMouseEnter={() => setZeiger(i)}
                  onClick={() => waehlen(eintrag)}
                  style={i === zeiger ? { background: 'var(--surface-2)', borderRadius: 10 } : undefined}
                >
                  <span style={{ color: 'var(--muted)' }}>
                    <Icon size={17} strokeWidth={1.9} aria-hidden />
                  </span>
                  <span className="p-zeile__haupt">
                    <span className="p-zeile__titel">{t(eintrag.labelKey)}</span>
                  </span>
                  <span className="p-zeile__neben">{eintrag.to}</span>
                </button>
              );
            })}
          </div>
        )}
      </Sheet>
    </>
  );
}

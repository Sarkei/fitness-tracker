/**
 * Nav.tsx — Rahmen 3.0.
 *
 * Mobil: schlanke Kopfzeile (Glas, sticky) und eine schwebende Glas-Leiste
 * unten mit gleitendem Indikator. Rechner ab 1100 px: Glas-Schiene links.
 * Alles außerhalb der fünf Hauptziele liegt im Konto-Sheet und in der Suche.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'motion/react';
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
import { prefetchRoute } from '@/src/lib/prefetchRoutes';
import { useI18n } from '@/src/lib/i18n';
import { applyTheme, getStoredTheme, persistTheme, resolveTheme, type ThemeMode } from '@/src/lib/themePreference';
import { Sheet, tick } from './kit';

type Ziel = { to: string; labelKey: string; icon: LucideIcon };

export const HAUPT: Ziel[] = [
  { to: '/', labelKey: 'nav.today', icon: Activity },
  { to: '/training', labelKey: 'nav.training', icon: Dumbbell },
  { to: '/foods', labelKey: 'nav.nutrition.short', icon: Utensils },
  { to: '/progress', labelKey: 'nav.progress', icon: TrendingUp },
  { to: '/coach', labelKey: 'nav.coach.short', icon: Sparkles },
];

const MEHR: Ziel[] = [
  { to: '/plan', labelKey: 'nav.coachPlans', icon: LayoutGrid },
  { to: '/verlauf', labelKey: 'nav.history', icon: History },
  { to: '/stats', labelKey: 'nav.stats', icon: TrendingUp },
  { to: '/health', labelKey: 'nav.wellness.short', icon: Heart },
  { to: '/social', labelKey: 'nav.social', icon: Users },
  { to: '/profile', labelKey: 'nav.profile', icon: User },
];

const GRUPPEN: Record<string, string[]> = {
  '/': [],
  '/training': ['/training', '/einheit', '/plan'],
  '/foods': ['/foods', '/nutrition'],
  '/progress': ['/progress', '/stats', '/verlauf'],
  '/coach': ['/coach'],
};

function istAktiv(ziel: Ziel, pfad: string): boolean {
  if (ziel.to === '/') return pfad === '/';
  const liste = GRUPPEN[ziel.to] ?? [ziel.to];
  return liste.some((p) => pfad === p || pfad.startsWith(`${p}/`));
}

function initialen(vorname?: string, nachname?: string, mail?: string): string {
  const a = (vorname ?? '').trim();
  const b = (nachname ?? '').trim();
  if (a || b) return `${a.charAt(0)}${b.charAt(0)}`.toUpperCase() || 'V';
  return (mail ?? 'V').charAt(0).toUpperCase();
}

export default function Nav() {
  const { profile, user, updateProfile } = useAuth();
  const { t } = useI18n();
  const location = useLocation();
  const navigate = useNavigate();

  const [konto, setKonto] = useState(false);
  const [suche, setSuche] = useState(false);
  const [begriff, setBegriff] = useState('');
  const [zeiger, setZeiger] = useState(0);
  const [theme, setTheme] = useState<ThemeMode>(() => getStoredTheme());
  const feld = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const mode = resolveTheme(profile?.themePreference);
    applyTheme(mode);
    setTheme(mode);
  }, [profile?.themePreference]);

  useEffect(() => {
    setKonto(false);
    setSuche(false);
    setBegriff('');
  }, [location.pathname]);

  useEffect(() => {
    const onKey = (ev: KeyboardEvent) => {
      if ((ev.metaKey || ev.ctrlKey) && ev.key.toLowerCase() === 'k') {
        ev.preventDefault();
        setSuche((v) => !v);
      }
      if (ev.key === 'Escape') {
        setSuche(false);
        setKonto(false);
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    if (suche) window.setTimeout(() => feld.current?.focus(), 90);
  }, [suche]);

  const umschalten = () => {
    const naechstes: ThemeMode = theme === 'dark' ? 'light' : 'dark';
    tick(6);
    persistTheme(naechstes);
    setTheme(naechstes);
    if (profile) void updateProfile({ themePreference: naechstes }).catch(() => undefined);
  };

  const alle = useMemo(() => [...HAUPT, ...MEHR], []);
  const treffer = useMemo(() => {
    const q = begriff.trim().toLowerCase();
    if (!q) return alle;
    return alle.filter((e) => t(e.labelKey).toLowerCase().includes(q) || e.to.includes(q));
  }, [begriff, alle, t]);

  const waehlen = (ziel: Ziel | undefined) => {
    if (!ziel) return;
    setSuche(false);
    navigate(ziel.to);
  };

  const namen = initialen(profile?.firstName, profile?.lastName, user?.email);
  const themaLabel = theme === 'dark' ? t('nav.theme.toLight') : t('nav.theme.toDark');

  return (
    <>
      {/* -------------------------------------------------- Schiene ab 1100 px */}
      <aside className="a-schiene" aria-label={t('nav.primary')}>
        <Link className="a-schiene__marke" to="/" aria-label={t('app.name')}>
          <span className="a-schiene__zeichen" aria-hidden>
            <Dumbbell size={19} strokeWidth={2.2} />
          </span>
          <span>
            <span className="a-schiene__name">{t('app.name')}</span>
            <span className="a-schiene__claim">{t('app.claim')}</span>
          </span>
        </Link>

        <button
          type="button"
          className="a-schiene__eintrag"
          onClick={() => setSuche(true)}
          style={{ border: '1px solid var(--a-linie)' }}
        >
          <Search size={16} strokeWidth={2} aria-hidden />
          <span style={{ flex: 1 }}>{t('nav.search')}</span>
          <kbd style={{ fontSize: 10, color: 'var(--a-muted)' }}>Strg K</kbd>
        </button>

        <nav style={{ display: 'flex', flexDirection: 'column', gap: 2 }} aria-label={t('nav.primary')}>
          <p className="a-schiene__gruppe">{t('nav.groupDaily')}</p>
          {HAUPT.map((ziel) => {
            const aktiv = istAktiv(ziel, location.pathname);
            const Icon = ziel.icon;
            return (
              <Link
                key={ziel.to}
                to={ziel.to}
                className={`a-schiene__eintrag${aktiv ? ' is-active' : ''}`}
                aria-current={aktiv ? 'page' : undefined}
                onMouseEnter={() => prefetchRoute(ziel.to)}
                onFocus={() => prefetchRoute(ziel.to)}
                onClick={() => tick(5)}
              >
                <Icon size={17} strokeWidth={aktiv ? 2.2 : 1.9} aria-hidden />
                <span>{t(ziel.labelKey)}</span>
              </Link>
            );
          })}
          <p className="a-schiene__gruppe">{t('nav.groupMore')}</p>
          {MEHR.map((ziel) => {
            const aktiv = istAktiv(ziel, location.pathname);
            const Icon = ziel.icon;
            return (
              <Link
                key={ziel.to}
                to={ziel.to}
                className={`a-schiene__eintrag${aktiv ? ' is-active' : ''}`}
                aria-current={aktiv ? 'page' : undefined}
                onMouseEnter={() => prefetchRoute(ziel.to)}
                onFocus={() => prefetchRoute(ziel.to)}
                onClick={() => tick(5)}
              >
                <Icon size={17} strokeWidth={1.9} aria-hidden />
                <span>{t(ziel.labelKey)}</span>
              </Link>
            );
          })}
        </nav>

        <div className="a-schiene__fuss">
          <button type="button" className="a-schiene__eintrag" onClick={umschalten} aria-label={themaLabel}>
            {theme === 'dark' ? <Sun size={17} strokeWidth={1.9} /> : <Moon size={17} strokeWidth={1.9} />}
            <span>{theme === 'dark' ? 'Hell' : 'Dunkel'}modus</span>
          </button>
          <Link className="a-schiene__eintrag" to="/profile" aria-label={t('nav.profile')}>
            <span className="a-avatar" aria-hidden style={{ width: 26, height: 26, fontSize: 10 }}>
              <span>{namen}</span>
            </span>
            <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {[profile?.firstName, profile?.lastName].filter(Boolean).join(' ') || t('nav.profile')}
            </span>
          </Link>
        </div>
      </aside>

      {/* -------------------------------------------------- Kopfzeile mobil */}
      <header className="a-kopf">
        <Link className="a-kopf__marke" to="/" aria-label={t('app.name')}>
          <span className="a-kopf__zeichen" aria-hidden>
            <Dumbbell size={16} strokeWidth={2.3} />
          </span>
          {t('app.name')}
        </Link>
        <button type="button" className="a-ikonknopf" onClick={umschalten} aria-label={themaLabel}>
          {theme === 'dark' ? <Sun size={18} strokeWidth={1.9} /> : <Moon size={18} strokeWidth={1.9} />}
        </button>
        <button type="button" className="a-ikonknopf" onClick={() => setSuche(true)} aria-label={t('nav.search')}>
          <Search size={18} strokeWidth={1.9} />
        </button>
        <button
          type="button"
          className="a-avatar"
          onClick={() => setKonto(true)}
          aria-label={t('nav.more')}
          aria-expanded={konto}
        >
          <span>{namen}</span>
        </button>
      </header>

      {/* -------------------------------------------------- Leiste mobil */}
      <nav className="a-leiste" aria-label={t('nav.primary')}>
        {HAUPT.map((ziel) => {
          const aktiv = istAktiv(ziel, location.pathname);
          const Icon = ziel.icon;
          return (
            <Link
              key={ziel.to}
              to={ziel.to}
              className={`a-leiste__ziel${aktiv ? ' is-active' : ''}`}
              aria-current={aktiv ? 'page' : undefined}
              onTouchStart={() => prefetchRoute(ziel.to)}
              onMouseEnter={() => prefetchRoute(ziel.to)}
              onClick={() => tick(6)}
            >
              <AnimatePresence>
                {aktiv ? (
                  <motion.span
                    className="a-leiste__pille"
                    layoutId="nav-pille"
                    transition={{ type: 'spring', stiffness: 460, damping: 36 }}
                  />
                ) : null}
              </AnimatePresence>
              <motion.span
                animate={aktiv ? { y: -1, scale: 1.06 } : { y: 0, scale: 1 }}
                transition={{ type: 'spring', stiffness: 500, damping: 26 }}
                style={{ display: 'grid', placeItems: 'center' }}
              >
                <Icon size={21} strokeWidth={aktiv ? 2.3 : 1.85} aria-hidden />
              </motion.span>
              <span>{t(ziel.labelKey)}</span>
            </Link>
          );
        })}
      </nav>

      {/* -------------------------------------------------- Konto-Sheet */}
      <Sheet offen={konto} onClose={() => setKonto(false)} titel={t('nav.more')}>
        <div style={{ display: 'flex', flexDirection: 'column' }}>
          {MEHR.map((ziel) => {
            const Icon = ziel.icon;
            const aktiv = istAktiv(ziel, location.pathname);
            return (
              <Link
                key={ziel.to}
                to={ziel.to}
                className="a-zeile"
                onClick={() => setKonto(false)}
                style={aktiv ? { color: 'var(--a-mint)' } : undefined}
              >
                <span style={{ color: aktiv ? 'var(--a-mint)' : 'var(--a-muted)', display: 'grid', placeItems: 'center', width: 28 }}>
                  <Icon size={18} strokeWidth={1.9} aria-hidden />
                </span>
                <span className="a-zeile__haupt">
                  <span className="a-zeile__titel">{t(ziel.labelKey)}</span>
                </span>
              </Link>
            );
          })}
        </div>
        <div style={{ display: 'flex', gap: 8, marginTop: 14 }}>
          <button type="button" className="a-knopf a-knopf--rand a-knopf--weit" onClick={umschalten}>
            {theme === 'dark' ? <Sun size={16} /> : <Moon size={16} />}
            {theme === 'dark' ? 'Hell' : 'Dunkel'}
          </button>
          <Link className="a-knopf a-knopf--voll a-knopf--weit" to="/profile" onClick={() => setKonto(false)}>
            <User size={16} /> Profil
          </Link>
        </div>
      </Sheet>

      {/* -------------------------------------------------- Suche */}
      <Sheet offen={suche} onClose={() => setSuche(false)} titel={t('nav.search')}>
        <div style={{ position: 'relative', marginBottom: 10 }}>
          <Search size={16} aria-hidden style={{ position: 'absolute', left: 14, top: 15, color: 'var(--a-muted)' }} />
          <input
            ref={feld}
            className="a-feld"
            style={{ paddingLeft: 40 }}
            value={begriff}
            onChange={(e) => {
              setBegriff(e.target.value);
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
          <p className="a-leise" style={{ padding: '18px 4px' }}>{t('nav.searchEmpty')}</p>
        ) : (
          <div role="listbox" aria-label={t('nav.search')}>
            {treffer.map((ziel, i) => {
              const Icon = ziel.icon;
              return (
                <button
                  key={ziel.to}
                  type="button"
                  role="option"
                  aria-selected={i === zeiger}
                  className="a-zeile"
                  onMouseEnter={() => setZeiger(i)}
                  onClick={() => waehlen(ziel)}
                  style={i === zeiger ? { background: 'var(--a-flaeche-2)', borderRadius: 12 } : undefined}
                >
                  <span style={{ color: 'var(--a-muted)', display: 'grid', placeItems: 'center', width: 28 }}>
                    <Icon size={17} strokeWidth={1.9} aria-hidden />
                  </span>
                  <span className="a-zeile__haupt">
                    <span className="a-zeile__titel">{t(ziel.labelKey)}</span>
                  </span>
                  <span className="a-zeile__neben">{ziel.to}</span>
                </button>
              );
            })}
          </div>
        )}
      </Sheet>
    </>
  );
}

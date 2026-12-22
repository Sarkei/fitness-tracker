/**
 * Bausteine der Gestaltungsschicht „Puls".
 *
 * Eine Datei, weil alle Bausteine dieselbe Sprache sprechen und zusammen
 * gepflegt werden. Kein Hex-Wert, jede Farbe kommt aus puls.css. Jeder
 * Baustein ist in beiden Themes geprüft und ohne Hover bedienbar.
 */

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type CSSProperties,
  type HTMLAttributes,
  type InputHTMLAttributes,
  type ReactNode,
} from 'react';
import { Link } from 'react-router-dom';
import { Minus, Plus, X } from 'lucide-react';

type Klasse = { className?: string };

function cx(...teile: Array<string | false | null | undefined>): string {
  return teile.filter(Boolean).join(' ');
}

/* ------------------------------------------------------------------ Karte */

export function Karte({
  children,
  className,
  variante = 'flach',
  ...rest
}: { children: ReactNode; variante?: 'flach' | 'gross' | 'zwei' | 'nackt' | 'ki' } & Klasse &
  HTMLAttributes<HTMLElement>) {
  return (
    <section className={cx('p-karte', `p-karte--${variante}`, className)} {...rest}>
      {children}
    </section>
  );
}

/* ------------------------------------------------------------- Seitenkopf */

export function Seitenkopf({
  augenbraue,
  titel,
  hinweis,
  aktion,
}: {
  augenbraue?: string;
  titel: string;
  hinweis?: string;
  aktion?: ReactNode;
}) {
  return (
    <header className="p-kopf">
      <div className="p-kopf__text">
        {augenbraue ? <p className="p-kopf__augenbraue">{augenbraue}</p> : null}
        <h1>{titel}</h1>
        {hinweis ? <p className="p-kopf__hinweis">{hinweis}</p> : null}
      </div>
      {aktion ? <div className="p-kopf__aktion">{aktion}</div> : null}
    </header>
  );
}

export function Abschnitt({ titel, aktion }: { titel: string; aktion?: ReactNode }) {
  return (
    <div className="p-abschnitt">
      <h2>{titel}</h2>
      {aktion}
    </div>
  );
}

/* ---------------------------------------------------------------- Kennzahl */

export function Kennzahl({
  label,
  wert,
  einheit,
  fuss,
  held,
  farbe,
}: {
  label: string;
  wert: ReactNode;
  einheit?: string;
  fuss?: ReactNode;
  held?: boolean;
  farbe?: string;
}) {
  return (
    <div className={cx('p-kennzahl', held && 'p-kennzahl--held')}>
      <span className="p-kennzahl__label">{label}</span>
      <span className="p-kennzahl__wert" style={farbe ? { color: farbe } : undefined}>
        {wert}
        {einheit ? <small>{einheit}</small> : null}
      </span>
      {fuss ? <span className="p-kennzahl__fuss">{fuss}</span> : null}
    </div>
  );
}

/* ------------------------------------------------------------------ Knopf */

type KnopfVariante = 'voll' | 'tinte' | 'rand' | 'still' | 'standard';

export function Knopf({
  children,
  variante = 'standard',
  gross,
  weit,
  kreis,
  className,
  ...rest
}: {
  children: ReactNode;
  variante?: KnopfVariante;
  gross?: boolean;
  weit?: boolean;
  kreis?: boolean;
} & ButtonHTMLAttributes<HTMLButtonElement> &
  Klasse) {
  return (
    <button
      type="button"
      className={cx(
        'p-knopf',
        variante !== 'standard' && `p-knopf--${variante}`,
        gross && 'p-knopf--gross',
        weit && 'p-knopf--weit',
        kreis && 'p-knopf--kreis',
        className,
      )}
      {...rest}
    >
      {children}
    </button>
  );
}

/* ------------------------------------------------------------------ Pille */

export function Pille({
  children,
  aktiv,
  className,
  ...rest
}: { children: ReactNode; aktiv?: boolean } & ButtonHTMLAttributes<HTMLButtonElement> & Klasse) {
  return (
    <button
      type="button"
      className={cx('p-pille', aktiv && 'is-active', className)}
      aria-pressed={aktiv}
      {...rest}
    >
      {children}
    </button>
  );
}

/* ---------------------------------------------------------- Segmentleiste */

export function Segmentleiste<T extends string>({
  ziele,
  aktiv,
  onChange,
  label,
}: {
  ziele: Array<{ id: T; label: string }>;
  aktiv: T;
  onChange: (id: T) => void;
  label: string;
}) {
  return (
    <div className="p-segment" role="tablist" aria-label={label}>
      {ziele.map((z) => (
        <button
          key={z.id}
          type="button"
          role="tab"
          aria-selected={z.id === aktiv}
          className={cx('p-segment__ziel', z.id === aktiv && 'is-active')}
          onClick={() => onChange(z.id)}
        >
          {z.label}
        </button>
      ))}
    </div>
  );
}

/* ------------------------------------------------------------------- Ring */

export function Ring({
  wert,
  max,
  groesse = 148,
  dicke = 10,
  farbe,
  spur,
  children,
  label,
}: {
  wert: number;
  max: number;
  groesse?: number;
  dicke?: number;
  farbe?: string;
  spur?: string;
  children?: ReactNode;
  label?: string;
}) {
  const anteil = max > 0 ? Math.max(0, Math.min(1, wert / max)) : 0;
  const r = (groesse - dicke) / 2;
  const umfang = 2 * Math.PI * r;
  const verlaufId = `ring-${useId().replace(/:/g, '')}`;
  const strich = farbe ?? `url(#${verlaufId})`;
  return (
    <div
      className="p-ring"
      style={{ width: groesse, height: groesse }}
      role="img"
      aria-label={label ?? `${Math.round(wert)} von ${Math.round(max)}`}
    >
      <svg width={groesse} height={groesse} className="-rotate-90" aria-hidden>
        <defs>
          <linearGradient id={verlaufId} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="var(--a-glut)" />
            <stop offset="100%" stopColor="var(--a-sonne)" />
          </linearGradient>
        </defs>
        <circle
          cx={groesse / 2}
          cy={groesse / 2}
          r={r}
          fill="none"
          stroke={spur ?? 'var(--surface-3)'}
          strokeWidth={dicke}
        />
        <circle
          cx={groesse / 2}
          cy={groesse / 2}
          r={r}
          fill="none"
          stroke={strich}
          strokeWidth={dicke}
          strokeLinecap={anteil === 0 ? 'butt' : 'round'}
          strokeDasharray={`${umfang * anteil} ${umfang}`}
          style={{ transition: 'stroke-dasharray 600ms cubic-bezier(.22,1,.36,1)' }}
        />
      </svg>
      <div className="p-ring__inhalt">{children}</div>
    </div>
  );
}

/* ------------------------------------------------------------------ Balken */

export function Balken({ wert, max, farbe, hoehe }: { wert: number; max: number; farbe?: string; hoehe?: number }) {
  const anteil = max > 0 ? Math.min(1, Math.max(0, wert / max)) : 0;
  return (
    <div className="p-balken" style={hoehe ? { height: hoehe } : undefined} role="presentation">
      <span style={{ width: `${anteil * 100}%`, background: farbe }} />
    </div>
  );
}

/* ---------------------------------------------------------------- Kapseln */

export function Kapseln({
  tage,
  max,
  schnitt,
  onWaehlen,
}: {
  tage: Array<{ ymd: string; label: string; wert: number | null; istHeute?: boolean; titel?: string }>;
  max?: number;
  schnitt?: number | null;
  onWaehlen?: (ymd: string) => void;
}) {
  const spitze = Math.max(1, max ?? 1, ...tage.map((t) => t.wert ?? 0));
  return (
    <div className="p-kapseln">
      {schnitt != null && schnitt > 0 ? (
        <div className="p-kapsel__schnitt" style={{ bottom: `${(schnitt / spitze) * 78 + 18}%` }} aria-hidden />
      ) : null}
      {tage.map((t) => {
        const h = t.wert == null ? 4 : Math.max(4, Math.round(((t.wert ?? 0) / spitze) * 78));
        return (
          <button
            key={t.ymd}
            type="button"
            className={cx('p-kapsel', t.istHeute && 'is-heute')}
            onClick={() => onWaehlen?.(t.ymd)}
            aria-label={`${t.label}: ${t.wert == null ? 'keine Daten' : Math.round(t.wert)}`}
            title={t.titel}
            style={{ background: 'none', border: 0, padding: 0, cursor: onWaehlen ? 'pointer' : 'default' }}
          >
            <span className="p-kapsel__saeule" style={{ '--h': `${h}%` } as CSSProperties} />
            <span className="p-kapsel__tag">{t.label}</span>
          </button>
        );
      })}
    </div>
  );
}

/* ------------------------------------------------------------------ Zeile */

export function Zeile({
  titel,
  neben,
  wert,
  icon,
  zu,
  onClick,
}: {
  titel: ReactNode;
  neben?: ReactNode;
  wert?: ReactNode;
  icon?: ReactNode;
  zu?: string;
  onClick?: () => void;
}) {
  const innen = (
    <>
      {icon ? <span style={{ color: 'var(--muted)', flexShrink: 0 }}>{icon}</span> : null}
      <span className="p-zeile__haupt">
        <span className="p-zeile__titel">{titel}</span>
        {neben ? <span className="p-zeile__neben">{neben}</span> : null}
      </span>
      {wert != null ? <span className="p-zeile__wert">{wert}</span> : null}
    </>
  );
  if (zu) {
    return (
      <Link className="p-zeile" to={zu}>
        {innen}
      </Link>
    );
  }
  if (onClick) {
    return (
      <button type="button" className="p-zeile" onClick={onClick}>
        {innen}
      </button>
    );
  }
  return <div className="p-zeile">{innen}</div>;
}

/* ------------------------------------------------------------------- Feld */

export function Feld({
  label,
  id,
  className,
  ...rest
}: { label?: string } & InputHTMLAttributes<HTMLInputElement> & Klasse) {
  const auto = useId();
  const feldId = id ?? auto;
  return (
    <div>
      {label ? (
        <label className="p-feld-label" htmlFor={feldId}>
          {label}
        </label>
      ) : null}
      <input id={feldId} className={cx('p-feld', className)} {...rest} />
    </div>
  );
}

/* ---------------------------------------------------------------- Schalter */

export function Schalter({ an, onChange, label }: { an: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={an}
      aria-label={label}
      className="p-schalter"
      onClick={() => onChange(!an)}
    />
  );
}

/* ------------------------------------------------------------------ Haptik */

/** Kurzer Vibrations-Impuls; schweigt bei prefers-reduced-motion und ohne Motor. */
export function tick(ms = 8): void {
  try {
    if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    navigator.vibrate?.(ms);
  } catch {
    /* Geraet ohne Vibrationsmotor */
  }
}

/* ------------------------------------------------------------------ Badge */

export function Badge({
  children,
  ton = 'neutral',
}: {
  children: ReactNode;
  ton?: 'neutral' | 'gut' | 'warn' | 'schlecht' | 'akzent';
}) {
  return <span className={cx('p-badge', ton !== 'neutral' && `p-badge--${ton}`)}>{children}</span>;
}

/* ------------------------------------------------------------------- Leer */

export function Leer({
  symbol,
  titel,
  text,
  aktion,
}: {
  symbol?: ReactNode;
  titel: string;
  text?: string;
  aktion?: ReactNode;
}) {
  return (
    <div className="p-leer">
      {symbol ? <div className="p-leer__symbol">{symbol}</div> : null}
      <h3>{titel}</h3>
      {text ? <p>{text}</p> : null}
      {aktion ? <div style={{ marginTop: 6 }}>{aktion}</div> : null}
    </div>
  );
}

/* ---------------------------------------------------------------- Skelett */

export function Skelett({ hoehe = 16, breite = '100%', radius }: { hoehe?: number; breite?: number | string; radius?: number }) {
  return <div className="p-skelett" style={{ height: hoehe, width: breite, borderRadius: radius }} aria-hidden />;
}

/* ---------------------------------------------------------------- KiKarte */

export function KiKarte({ children, className }: { children: ReactNode } & Klasse) {
  return <div className={cx('p-karte', 'p-karte--ki', className)}>{children}</div>;
}

/* ------------------------------------------------------------------ Sheet */

const SheetEbene = createContext(0);

export function Sheet({
  offen,
  onClose,
  titel,
  children,
  label,
}: {
  offen: boolean;
  onClose: () => void;
  titel?: string;
  children: ReactNode;
  label?: string;
}) {
  const ebene = useContext(SheetEbene);
  const karte = useRef<HTMLDivElement | null>(null);
  const vorher = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!offen) return;
    vorher.current = document.activeElement as HTMLElement | null;
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        ev.stopPropagation();
        onClose();
        return;
      }
      if (ev.key !== 'Tab' || !karte.current) return;
      const fokus = karte.current.querySelectorAll<HTMLElement>(
        'a[href],button:not([disabled]),input:not([disabled]),select,textarea,[tabindex]:not([tabindex="-1"])',
      );
      if (fokus.length === 0) return;
      const erst = fokus[0];
      const letzt = fokus[fokus.length - 1];
      if (ev.shiftKey && document.activeElement === erst) {
        ev.preventDefault();
        letzt.focus();
      } else if (!ev.shiftKey && document.activeElement === letzt) {
        ev.preventDefault();
        erst.focus();
      }
    };
    const timer = window.setTimeout(() => {
      const erst = karte.current?.querySelector<HTMLElement>(
        'input,button:not([disabled]),a[href],select,textarea',
      );
      erst?.focus();
    }, 60);
    document.addEventListener('keydown', onKey);
    document.documentElement.classList.add('p-sheet-offen');
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('keydown', onKey);
      document.documentElement.classList.remove('p-sheet-offen');
      vorher.current?.focus?.();
    };
  }, [offen, onClose]);

  if (!offen) return null;

  return (
    <div className="p-sheet-welt" style={{ zIndex: 80 + ebene * 10 }}>
      <button type="button" className="p-sheet-schleier" aria-label="Schließen" onClick={onClose} />
      <div
        className="p-sheet"
        role="dialog"
        aria-modal="true"
        aria-label={label ?? titel ?? 'Dialog'}
        ref={karte}
      >
        <div className="p-sheet__griff" aria-hidden />
        {titel ? (
          <div className="p-sheet__kopf">
            <h2>{titel}</h2>
            <button type="button" className="p-sheet__schliessen" onClick={onClose} aria-label="Schließen">
              <X size={17} />
            </button>
          </div>
        ) : null}
        <SheetEbene.Provider value={ebene + 1}>{children}</SheetEbene.Provider>
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------- Stepper */

export function Stepper({
  wert,
  einheit,
  schritt = 1,
  min = 0,
  max = 9999,
  onChange,
  label,
  gross,
  fokusToken,
}: {
  wert: number;
  einheit?: string;
  schritt?: number;
  min?: number;
  max?: number;
  onChange: (v: number) => void;
  label: string;
  gross?: boolean;
  fokusToken?: number;
}) {
  const runden = (v: number) => Math.round(v * 1000) / 1000;
  const setzen = (v: number) => onChange(Math.min(max, Math.max(min, runden(v))));
  const knopf = gross ? 48 : 40;
  const [tippen, setTippen] = useState(false);
  const [entwurf, setEntwurf] = useState('');

  /* Auto-Fokus (Satz-Player): ein neuer Token oeffnet das Eingabefeld sofort. */
  useEffect(() => {
    if (fokusToken) {
      setEntwurf(String(wert));
      setTippen(true);
    }
    // fokusToken ist bewusst der einzige Ausloeser; wert nur als Startwert.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fokusToken]);

  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
      <button
        type="button"
        aria-label={`${label} verringern`}
        onClick={() => setzen(wert - schritt)}
        style={{
          width: knopf,
          height: knopf,
          display: 'grid',
          placeItems: 'center',
          borderRadius: 'var(--radius-pill)',
          border: '1px solid var(--line)',
          background: 'var(--surface)',
          color: 'var(--ink)',
          cursor: 'pointer',
        }}
      >
        <Minus size={gross ? 20 : 17} />
      </button>
      <div style={{ minWidth: gross ? 96 : 76, textAlign: 'center' }}>
        {tippen ? (
          <input
            autoFocus
            inputMode="decimal"
            value={entwurf}
            onChange={(e) => setEntwurf(e.target.value)}
            onBlur={() => {
              const zahl = Number(entwurf.replace(',', '.'));
              if (Number.isFinite(zahl)) setzen(zahl);
              setTippen(false);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
            }}
            aria-label={label}
            style={{
              width: '100%',
              textAlign: 'center',
              background: 'var(--surface-2)',
              border: '1px solid var(--accent)',
              borderRadius: 10,
              color: 'var(--ink)',
              font: 'inherit',
              fontSize: gross ? 26 : 20,
              fontWeight: 600,
              padding: '4px 0',
            }}
          />
        ) : (
          <button
            type="button"
            onClick={() => {
              setEntwurf(String(wert));
              setTippen(true);
            }}
            aria-label={`${label} eingeben`}
            style={{
              background: 'none',
              border: 0,
              color: 'var(--ink)',
              font: 'inherit',
              fontSize: gross ? 28 : 20,
              fontWeight: 600,
              letterSpacing: '-0.03em',
              cursor: 'text',
            }}
          >
            {wert}
            {einheit ? <span style={{ fontSize: '0.5em', color: 'var(--muted)', marginLeft: 3 }}>{einheit}</span> : null}
          </button>
        )}
      </div>
      <button
        type="button"
        aria-label={`${label} erhöhen`}
        onClick={() => setzen(wert + schritt)}
        style={{
          width: knopf,
          height: knopf,
          display: 'grid',
          placeItems: 'center',
          borderRadius: 'var(--radius-pill)',
          border: '1px solid var(--line)',
          background: 'var(--surface)',
          color: 'var(--ink)',
          cursor: 'pointer',
        }}
      >
        <Plus size={gross ? 20 : 17} />
      </button>
    </div>
  );
}

/* ------------------------------------------------------- Ladezustand-Hook */

/** Kleiner Helfer: erzwingt ein erneutes Laden per Zähler. */
export function useNeuLaden(): [number, () => void] {
  const [zaehler, setzen] = useState(0);
  const neu = useCallback(() => setzen((z) => z + 1), []);
  return [zaehler, neu];
}

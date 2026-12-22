/**
 * kit.tsx — Bausteine der Gestaltungsschicht 3.0.
 *
 * Jede Komponente setzt nur aurora-Klassen (a-…). Kein Hex-Wert, keine
 * Inline-Farbe außerhalb von var(--a-…). Bewegung kommt aus `motion`, damit
 * Ringe, Zahlen und Karten wirklich federn statt linear zu laufen.
 */
import {
  type CSSProperties,
  type ReactNode,
  useEffect,
  useId,
  useRef,
  useState,
} from 'react';
import { AnimatePresence, animate, motion, useReducedMotion } from 'motion/react';
import { X } from 'lucide-react';

/* ------------------------------------------------------------- Haptik */
export function tick(ms = 8): void {
  try {
    navigator.vibrate?.(ms);
  } catch {
    /* Geräte ohne Vibrationsmotor — reine Zugabe */
  }
}

/* --------------------------------------------------------------- Karte */
type KarteProps = {
  children: ReactNode;
  variante?: 'flach' | 'held' | 'zwei' | 'glas' | 'nackt';
  als?: 'div' | 'button' | 'section';
  onClick?: () => void;
  className?: string;
  style?: CSSProperties;
  ariaLabel?: string;
  verzoegerung?: number;
};

export function Karte({
  children,
  variante = 'flach',
  als = 'div',
  onClick,
  className = '',
  style,
  ariaLabel,
  verzoegerung = 0,
}: KarteProps) {
  const ruhig = useReducedMotion();
  const klasse = [
    'a-karte',
    variante === 'held' ? 'a-karte--held' : '',
    variante === 'zwei' ? 'a-karte--zwei' : '',
    variante === 'glas' ? 'a-karte--glas' : '',
    variante === 'nackt' ? 'a-karte--nackt' : '',
    className,
  ]
    .filter(Boolean)
    .join(' ');

  const inhalt = (
    <>
      {children}
    </>
  );

  if (als === 'button') {
    return (
      <motion.button
        type="button"
        className={klasse}
        onClick={onClick}
        aria-label={ariaLabel}
        style={style}
        initial={ruhig ? false : { opacity: 0, y: 14 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.42, delay: verzoegerung, ease: [0.22, 1, 0.36, 1] }}
      >
        {inhalt}
      </motion.button>
    );
  }

  const Tag = als === 'section' ? motion.section : motion.div;
  return (
    <Tag
      className={klasse}
      style={style}
      initial={ruhig ? false : { opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.42, delay: verzoegerung, ease: [0.22, 1, 0.36, 1] }}
    >
      {inhalt}
    </Tag>
  );
}

/* ------------------------------------------------------------- Seitenkopf */
export function Kopf({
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
  const ruhig = useReducedMotion();
  return (
    <motion.header
      initial={ruhig ? false : { opacity: 0, y: -8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
      style={{ display: 'flex', alignItems: 'flex-start', gap: 12, marginBottom: 16 }}
    >
      <div style={{ flex: 1, minWidth: 0 }}>
        {augenbraue ? <p className="a-ueber" style={{ margin: '0 0 6px' }}>{augenbraue}</p> : null}
        <h1 className="a-titel">{titel}</h1>
        {hinweis ? (
          <p style={{ margin: '6px 0 0', fontSize: 13, color: 'var(--a-muted)', lineHeight: 1.45 }}>{hinweis}</p>
        ) : null}
      </div>
      {aktion ? <div style={{ flexShrink: 0, paddingTop: 4 }}>{aktion}</div> : null}
    </motion.header>
  );
}

/* ----------------------------------------------------------------- Zahl */
export function Zahl({
  wert,
  nachkomma = 0,
  suffix,
  prefix,
  className = '',
  style,
}: {
  wert: number | null | undefined;
  nachkomma?: number;
  suffix?: string;
  prefix?: string;
  className?: string;
  style?: CSSProperties;
}) {
  const ruhig = useReducedMotion();
  const ziel = typeof wert === 'number' && Number.isFinite(wert) ? wert : null;
  const [anzeige, setAnzeige] = useState<number | null>(ziel);

  useEffect(() => {
    if (ziel === null) {
      setAnzeige(null);
      return;
    }
    if (ruhig) {
      setAnzeige(ziel);
      return;
    }
    const start = anzeige ?? 0;
    const steuerung = animate(start, ziel, {
      duration: 0.9,
      ease: [0.16, 1, 0.3, 1],
      onUpdate: (v) => setAnzeige(v),
    });
    return () => steuerung.stop();
    // anzeige absichtlich nicht in den Abhängigkeiten: sonst startet jede
    // Zwischenstufe eine neue Animation.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ziel, ruhig]);

  if (anzeige === null) {
    return (
      <span className={className} style={style}>
        —
      </span>
    );
  }

  return (
    <span className={className} style={style}>
      {prefix}
      {anzeige.toLocaleString('de-DE', {
        minimumFractionDigits: nachkomma,
        maximumFractionDigits: nachkomma,
      })}
      {suffix ? <small>{suffix}</small> : null}
    </span>
  );
}

/* ----------------------------------------------------------------- Ring */
export function Ring({
  wert,
  max = 100,
  groesse = 140,
  dicke = 12,
  farbe,
  verlauf = 'glut',
  children,
  ariaLabel,
}: {
  wert: number;
  max?: number;
  groesse?: number;
  dicke?: number;
  farbe?: string;
  verlauf?: 'glut' | 'iris' | 'lagune' | 'sonne' | 'still' | 'mint' | 'cyan' | 'violett' | 'warm';
  children?: ReactNode;
  ariaLabel?: string;
}) {
  const ruhig = useReducedMotion();
  const id = useId().replace(/:/g, '');
  const anteil = Math.max(0, Math.min(1, max > 0 ? wert / max : 0));
  const radius = (groesse - dicke) / 2;
  const umfang = 2 * Math.PI * radius;

  /* Die alten Namen bleiben als Alias, damit vorhandene Seiten weiterlaufen. */
  const paare: Record<string, [string, string]> = {
    glut: ['var(--a-glut)', 'var(--a-sonne)'],
    iris: ['var(--a-iris)', 'var(--a-lagune)'],
    lagune: ['var(--a-lagune)', 'var(--a-iris)'],
    sonne: ['var(--a-sonne)', 'var(--a-glut)'],
    still: ['var(--a-muted)', 'var(--a-muted)'],
    mint: ['var(--a-glut)', 'var(--a-sonne)'],
    cyan: ['var(--a-lagune)', 'var(--a-iris)'],
    violett: ['var(--a-iris)', 'var(--a-lagune)'],
    warm: ['var(--a-sonne)', 'var(--a-beere)'],
  };
  const [von, bis] = paare[verlauf] ?? paare.glut;

  return (
    <div
      className="a-ring"
      style={{ width: groesse, height: groesse }}
      role="img"
      aria-label={ariaLabel ?? `${Math.round(anteil * 100)} Prozent`}
    >
      <svg width={groesse} height={groesse} style={{ transform: 'rotate(-90deg)' }} aria-hidden>
        <defs>
          <linearGradient id={`ring-${id}`} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor={farbe ?? von} />
            <stop offset="100%" stopColor={farbe ?? bis} />
          </linearGradient>
        </defs>
        <circle
          cx={groesse / 2}
          cy={groesse / 2}
          r={radius}
          fill="none"
          stroke="var(--a-flaeche-3)"
          strokeWidth={dicke}
        />
        <motion.circle
          cx={groesse / 2}
          cy={groesse / 2}
          r={radius}
          fill="none"
          stroke={`url(#ring-${id})`}
          strokeWidth={dicke}
          strokeLinecap="round"
          strokeDasharray={umfang}
          initial={ruhig ? { strokeDashoffset: umfang * (1 - anteil) } : { strokeDashoffset: umfang }}
          animate={{ strokeDashoffset: umfang * (1 - anteil) }}
          transition={ruhig ? { duration: 0 } : { type: 'spring', stiffness: 42, damping: 14, mass: 0.9 }}
          style={anteil > 0 ? { filter: 'drop-shadow(0 0 10px color-mix(in srgb, var(--a-glut) 34%, transparent))' } : undefined}
        />
      </svg>
      <div className="a-ring__inhalt">{children}</div>
    </div>
  );
}

/* --------------------------------------------------------------- Balken */
export function Balken({
  wert,
  max,
  farbe = 'var(--a-verlauf-held)',
  hoehe = 8,
  ariaLabel,
}: {
  wert: number;
  max: number;
  farbe?: string;
  hoehe?: number;
  ariaLabel?: string;
}) {
  const ruhig = useReducedMotion();
  const anteil = max > 0 ? Math.max(0, Math.min(1, wert / max)) : 0;
  return (
    <div
      className="a-balken"
      style={{ height: hoehe }}
      role="progressbar"
      aria-valuenow={Math.round(wert)}
      aria-valuemax={max}
      aria-label={ariaLabel}
    >
      <motion.div
        className="a-balken__fuellung"
        style={{ background: farbe }}
        initial={ruhig ? false : { width: 0 }}
        animate={{ width: `${anteil * 100}%` }}
        transition={ruhig ? { duration: 0 } : { type: 'spring', stiffness: 90, damping: 18 }}
      />
    </div>
  );
}

/* -------------------------------------------------------------- Kennzahl */
export function Kennzahl({
  label,
  wert,
  einheit,
  fuss,
  kind,
}: {
  label: string;
  wert: ReactNode;
  einheit?: string;
  fuss?: ReactNode;
  kind?: ReactNode;
}) {
  return (
    <div className="a-kennzahl">
      <span className="a-kennzahl__label">{label}</span>
      <span className="a-kennzahl__wert">
        {wert}
        {einheit ? <small>{einheit}</small> : null}
      </span>
      {fuss ? <span className="a-kennzahl__fuss">{fuss}</span> : null}
      {kind}
    </div>
  );
}

/* ------------------------------------------------------------- Segmente */
export function Segment<T extends string>({
  werte,
  aktiv,
  onChange,
  ariaLabel,
}: {
  werte: { wert: T; label: string }[];
  aktiv: T;
  onChange: (v: T) => void;
  ariaLabel?: string;
}) {
  const id = useId().replace(/:/g, '');
  return (
    <div className="a-segment" role="tablist" aria-label={ariaLabel}>
      {werte.map((eintrag) => {
        const an = eintrag.wert === aktiv;
        return (
          <button
            key={eintrag.wert}
            type="button"
            role="tab"
            aria-selected={an}
            className={`a-segment__ziel${an ? ' is-active' : ''}`}
            onClick={() => {
              tick();
              onChange(eintrag.wert);
            }}
          >
            {an ? (
              <motion.span
                layoutId={`segment-${id}`}
                transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                style={{
                  position: 'absolute',
                  inset: 0,
                  borderRadius: 'var(--a-r-pill)',
                  background: 'var(--a-verlauf-held)',
                  boxShadow: 'var(--a-glut-schatten)',
                }}
              />
            ) : null}
            <span style={{ position: 'relative' }}>{eintrag.label}</span>
          </button>
        );
      })}
    </div>
  );
}

/* ----------------------------------------------------------------- Zeile */
export function Zeile({
  titel,
  neben,
  wert,
  symbol,
  onClick,
  als = 'div',
  farbe,
}: {
  titel: ReactNode;
  neben?: ReactNode;
  wert?: ReactNode;
  symbol?: ReactNode;
  onClick?: () => void;
  als?: 'div' | 'button';
  farbe?: string;
}) {
  const inner = (
    <>
      {symbol ? (
        <span
          style={{
            display: 'grid',
            placeItems: 'center',
            width: 38,
            height: 38,
            borderRadius: 12,
            background: farbe ?? 'var(--a-flaeche-2)',
            color: 'var(--a-ink)',
            flexShrink: 0,
          }}
        >
          {symbol}
        </span>
      ) : null}
      <span className="a-zeile__haupt">
        <span className="a-zeile__titel">{titel}</span>
        {neben ? <span className="a-zeile__neben">{neben}</span> : null}
      </span>
      {wert ? <span className="a-zeile__wert">{wert}</span> : null}
    </>
  );

  if (als === 'button') {
    return (
      <button type="button" className="a-zeile" onClick={onClick}>
        {inner}
      </button>
    );
  }
  return <div className="a-zeile">{inner}</div>;
}

/* ---------------------------------------------------------------- Zustände */
export function Skelett({ hoehe = 16, breite = '100%', radius }: { hoehe?: number; breite?: number | string; radius?: number }) {
  return <div className="a-skelett" style={{ height: hoehe, width: breite, borderRadius: radius }} aria-hidden />;
}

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
    <div className="a-leer">
      {symbol ? <span className="a-leer__symbol">{symbol}</span> : null}
      <p className="a-leer__titel">{titel}</p>
      {text ? <p className="a-leer__text">{text}</p> : null}
      {aktion}
    </div>
  );
}

/* ---------------------------------------------------------------- Sheet */
export function Sheet({
  offen,
  onClose,
  titel,
  children,
  fuss,
}: {
  offen: boolean;
  onClose: () => void;
  titel: string;
  children: ReactNode;
  fuss?: ReactNode;
}) {
  const ruhig = useReducedMotion();
  const [zug, setZug] = useState(0);
  const start = useRef(0);

  useEffect(() => {
    if (!offen) {
      setZug(0);
      return;
    }
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    const alt = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = alt;
    };
  }, [offen, onClose]);

  return (
    <AnimatePresence>
      {offen ? (
        <>
          <motion.div
            className="a-sheet-hinter"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            onClick={onClose}
          />
          <motion.div
            className="a-sheet"
            role="dialog"
            aria-modal="true"
            aria-label={titel}
            initial={ruhig ? { opacity: 0 } : { y: '100%' }}
            animate={ruhig ? { opacity: 1 } : { y: 0 }}
            exit={ruhig ? { opacity: 0 } : { y: '100%' }}
            transition={ruhig ? { duration: 0.01 } : { type: 'spring', stiffness: 320, damping: 34 }}
            drag={ruhig ? false : 'y'}
            dragConstraints={{ top: 0, bottom: 0 }}
            dragElastic={{ top: 0, bottom: 0.55 }}
            onDragStart={() => {
              start.current = performance.now();
            }}
            onDrag={(_, info) => setZug(Math.max(0, info.offset.y))}
            onDragEnd={(_, info) => {
              const schnell = info.velocity.y > 520 && performance.now() - start.current > 60;
              if (info.offset.y > 130 || schnell) {
                tick(6);
                onClose();
              } else {
                setZug(0);
              }
            }}
            style={{ paddingBottom: undefined }}
          >
            <div className="a-sheet__griff" aria-hidden />
            <div className="a-sheet__kopf">
              <h2 className="a-sheet__titel">{titel}</h2>
              <button type="button" className="a-ikonknopf" onClick={onClose} aria-label="Schließen">
                <X size={18} />
              </button>
            </div>
            <div className="a-sheet__koerper" style={zug > 0 ? { transform: `translateY(${zug * 0.12}px)` } : undefined}>
              {children}
            </div>
            {fuss ? <div style={{ paddingTop: 12 }}>{fuss}</div> : null}
          </motion.div>
        </>
      ) : null}
    </AnimatePresence>
  );
}

/* -------------------------------------------------------- Abschnittstitel */
export function Abschnitt({ titel, aktion }: { titel: string; aktion?: ReactNode }) {
  return (
    <div style={{ display: 'flex', alignItems: 'baseline', gap: 10, margin: '4px 2px 0' }}>
      <h2 style={{ margin: 0, fontSize: 13, fontWeight: 680, letterSpacing: '0.01em' }}>{titel}</h2>
      <span style={{ flex: 1 }} />
      {aktion}
    </div>
  );
}

/* ------------------------------------------------------------ Larifari? */
export function Badge({ children, ton = 'glut' }: { children: ReactNode; ton?: 'glut' | 'mint' | 'warm' | 'still' | 'gut' }) {
  return (
    <span className={`a-badge${ton === 'warm' ? ' a-badge--warm' : ton === 'still' ? ' a-badge--still' : ton === 'gut' ? ' a-badge--gut' : ''}`}>
      {children}
    </span>
  );
}

/* ------------------------------------------------------------ Sparkline */
export function Sparkline({
  werte,
  hoehe = 64,
  farbe = 'var(--a-glut)',
  fuellung = true,
  ariaLabel,
}: {
  werte: number[];
  hoehe?: number;
  farbe?: string;
  fuellung?: boolean;
  ariaLabel?: string;
}) {
  const ruhig = useReducedMotion();
  const id = useId().replace(/:/g, '');
  if (werte.length < 2) return null;

  const breite = 300;
  const min = Math.min(...werte);
  const max = Math.max(...werte);
  const spanne = max - min || 1;
  const punkte = werte.map((wert, i) => {
    const x = (i / (werte.length - 1)) * breite;
    const y = hoehe - 4 - ((wert - min) / spanne) * (hoehe - 8);
    return [x, y] as const;
  });

  /* Weiche Linie: halbe Distanz als Kontrollpunkt, wie Catmull-Rom ohne Überschwinger. */
  let pfad = `M ${punkte[0][0]} ${punkte[0][1]}`;
  for (let i = 1; i < punkte.length; i += 1) {
    const [x0, y0] = punkte[i - 1];
    const [x1, y1] = punkte[i];
    const mx = (x0 + x1) / 2;
    pfad += ` C ${mx} ${y0}, ${mx} ${y1}, ${x1} ${y1}`;
  }
  const flaeche = `${pfad} L ${breite} ${hoehe} L 0 ${hoehe} Z`;

  return (
    <svg
      viewBox={`0 0 ${breite} ${hoehe}`}
      width="100%"
      height={hoehe}
      preserveAspectRatio="none"
      role="img"
      aria-label={ariaLabel ?? 'Verlauf'}
      style={{ overflow: 'visible' }}
    >
      <defs>
        <linearGradient id={`fl-${id}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={farbe} stopOpacity="0.28" />
          <stop offset="100%" stopColor={farbe} stopOpacity="0" />
        </linearGradient>
      </defs>
      {fuellung ? <path d={flaeche} fill={`url(#fl-${id})`} /> : null}
      <motion.path
        d={pfad}
        fill="none"
        stroke={farbe}
        strokeWidth={2.2}
        strokeLinecap="round"
        initial={ruhig ? false : { pathLength: 0 }}
        animate={{ pathLength: 1 }}
        transition={ruhig ? { duration: 0 } : { duration: 1.1, ease: [0.22, 1, 0.36, 1] }}
        vectorEffect="non-scaling-stroke"
      />
      <motion.circle
        cx={punkte[punkte.length - 1][0]}
        cy={punkte[punkte.length - 1][1]}
        r={3.2}
        fill={farbe}
        initial={ruhig ? false : { scale: 0 }}
        animate={{ scale: 1 }}
        transition={ruhig ? { duration: 0 } : { delay: 0.9, type: 'spring', stiffness: 400, damping: 16 }}
      />
    </svg>
  );
}

/* --------------------------------------------------------------- Säulen */
export function Saeulen({
  werte,
  hoehe = 92,
  ariaLabel,
}: {
  werte: { label: string; wert: number; heute?: boolean; titel?: string }[];
  hoehe?: number;
  ariaLabel?: string;
}) {
  const ruhig = useReducedMotion();
  const max = Math.max(1, ...werte.map((w) => w.wert));
  return (
    <div
      style={{ display: 'flex', alignItems: 'flex-end', gap: 6, height: hoehe + 22 }}
      role="img"
      aria-label={ariaLabel ?? 'Säulen'}
    >
      {werte.map((w) => (
        <div key={w.label + w.wert} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 5, minWidth: 0 }}>
          <motion.div
            initial={ruhig ? false : { height: 0 }}
            animate={{ height: Math.max(3, (w.wert / max) * hoehe) }}
            transition={ruhig ? { duration: 0 } : { type: 'spring', stiffness: 90, damping: 18 }}
            title={w.titel}
            style={{
              width: '100%',
              maxWidth: 28,
              borderRadius: 7,
              background: w.heute ? 'var(--a-verlauf-held)' : 'var(--a-flaeche-3)',
            }}
          />
          <span
            style={{
              fontSize: 9.5,
              color: w.heute ? 'var(--a-ink)' : 'var(--a-muted)',
              fontWeight: w.heute ? 700 : 500,
              whiteSpace: 'nowrap',
            }}
          >
            {w.label}
          </span>
        </div>
      ))}
    </div>
  );
}

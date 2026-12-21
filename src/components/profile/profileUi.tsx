import { Badge } from '@/src/components/kit/kit';

/** profileUi: aus AdminPage.tsx herausgetrennt (Phase 0). */

export const SPRUNGZIELE = [
  { id: 'profil-konto', label: 'Konto' },
  { id: 'profil-ziele', label: 'Ziele' },
  { id: 'profil-koerper', label: 'Körper' },
  { id: 'profil-geraete', label: 'Geräte' },
  { id: 'profil-app', label: 'App' },
  { id: 'profil-daten', label: 'Daten' },
] as const;

/** Gemeinsames Maß der Abschnitte (Abstand nach oben, wenn angesprungen wird). */
export const ABSCHNITT = {
  display: 'flex',
  flexDirection: 'column' as const,
  gap: 10,
  minWidth: 0,
  scrollMarginTop: 84,
};

/** Kleine Ueberschrift innerhalb einer Karte (feiner als ein Abschnitt). */
export function KartenTitel({ children, neben }: { children: string; neben?: string }) {
  return (
    <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 10 }}>
      <p
        style={{
          margin: 0,
          fontSize: 11,
          fontWeight: 650,
          letterSpacing: '.07em',
          textTransform: 'uppercase',
          color: 'var(--muted)',
        }}
      >
        {children}
      </p>
      {neben ? <span style={{ fontSize: 11.5, color: 'var(--muted)' }}>{neben}</span> : null}
    </div>
  );
}

/** Fehlerzeile im Klartext — nie nur ueber Farbe, immer mit Text. */
export function FehlerZeile({ text }: { text: string }) {
  return (
    <p
      role="alert"
      style={{
        margin: 0,
        display: 'flex',
        alignItems: 'flex-start',
        gap: 8,
        fontSize: 12.5,
        lineHeight: 1.5,
        color: 'var(--danger)',
      }}
    >
      <Badge ton="schlecht">!</Badge>
      <span style={{ minWidth: 0 }}>{text}</span>
    </p>
  );
}

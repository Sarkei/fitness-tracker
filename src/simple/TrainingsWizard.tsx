/**
 * TrainingsWizard — ein Workout in vier Schritten anlegen.
 *
 * Vorher: Art wählen (nur vier Arten), dann ein langes Formular mit allen
 * Feldern gleichzeitig, danach das Workout in einer Liste suchen und auf einen
 * Tag ziehen. Tim fand das nicht intuitiv — zu Recht: der Weg vom „Ich will
 * trainieren" zum Eintrag im Plan waren drei Bildschirme ohne roten Faden.
 *
 * Jetzt: Art → Eckdaten → Übungen → Tage. Jeder Schritt eine Frage, unten
 * immer ein Knopf weiter. Die Tage stehen am Ende, weil dort die Entscheidung
 * „wann" hingehört; ohne Auswahl wird nur gespeichert, nicht eingeplant.
 *
 * Die Sätze haben eine schnelle und eine genaue Ansicht: Sätze/Wiederholungen/
 * Gewicht als Zähler für den Normalfall, „Sätze einzeln" für Aufwärm-, Top-Sätze
 * und unterschiedliche Gewichte.
 */
import { useMemo, useState } from 'react';
import { ArrowLeft, Check, ChevronDown, ChevronUp, Copy, GripVertical, Plus, Trash2, X } from 'lucide-react';
import { Badge, Feld, Karte, Knopf, Pille, Stepper } from '@/src/components/kit/kit';
import ExercisePaletteModal from '@/src/components/workout/ExercisePaletteModal';
import type { LibraryExercise } from '@/src/lib/exerciseLibrary';
import {
  ARTEN,
  WOCHENTAGE,
  artIcon,
  artLabel,
  gewichtSetzen,
  leeresIntervall,
  neueId,
  neueUebung,
  plusTage,
  saetzeMitAnzahl,
  tagKurz,
  wiederholungenSetzen,
  type Satz,
  type SatzTyp,
  type Training,
  type TrainingsArt,
  type Uebung,
} from './planModel';

const SCHRITTE = ['Art', 'Eckdaten', 'Übungen', 'Tage'] as const;

const MIT_UEBUNGEN: TrainingsArt[] = ['gym', 'hybrid', 'frei', 'emom', 'hiit', 'zirkel'];
const MIT_INTERVALL: TrainingsArt[] = ['emom', 'hiit', 'zirkel'];

const KNOPF_IKON = {
  display: 'grid',
  placeItems: 'center',
  width: 40,
  height: 40,
  flexShrink: 0,
  border: 0,
  borderRadius: 'var(--radius-pill)',
  background: 'transparent',
  color: 'var(--muted)',
  cursor: 'pointer',
} as const;

export default function TrainingsWizard({
  start,
  woche,
  heute,
  belegteTage,
  onAbbrechen,
  onFertig,
}: {
  start: Training | null;
  /** Montag der Woche, in die geplant wird. */
  woche: string;
  heute: string;
  /** Datum → Anzahl bereits geplanter Einheiten (nur als Hinweis). */
  belegteTage: Record<string, number>;
  onAbbrechen: () => void;
  onFertig: (training: Training, tage: string[]) => Promise<void>;
}) {
  const bearbeiten = Boolean(start?.id);
  const [schritt, setSchritt] = useState(bearbeiten ? 1 : 0);
  const [tage, setTage] = useState<string[]>([]);
  const [katalog, setKatalog] = useState(false);
  const [schnellName, setSchnellName] = useState('');
  const [busy, setBusy] = useState(false);
  const [fehler, setFehler] = useState<string | null>(null);

  const [t, setT] = useState<Training>(() => ({
    id: start?.id ?? '',
    name: start?.name ?? '',
    art: start?.art ?? 'gym',
    notiz: start?.notiz ?? null,
    dauer_min: start?.dauer_min ?? null,
    inhalt: {
      uebungen: start?.inhalt?.uebungen ?? [],
      intervall: start?.inhalt?.intervall ?? leeresIntervall(),
    },
  }));

  const uebungen = t.inhalt.uebungen ?? [];
  const istKraft = MIT_UEBUNGEN.includes(t.art);
  const istIntervall = MIT_INTERVALL.includes(t.art);
  const wochenTage = useMemo(
    () => Array.from({ length: 7 }, (_, i) => plusTage(woche, i)),
    [woche],
  );

  const satzSumme = uebungen.reduce((a, u) => a + u.saetze.length, 0);
  const volumen = uebungen.reduce(
    (a, u) => a + u.saetze.reduce((b, s) => b + (s.wiederholungen ?? 0) * (s.gewicht ?? 0), 0),
    0,
  );

  const setze = (teil: Partial<Training>) => setT((alt) => ({ ...alt, ...teil }));
  const setUebungen = (liste: Uebung[]) =>
    setT((alt) => ({ ...alt, inhalt: { ...alt.inhalt, uebungen: liste } }));
  const setIntervall = (feld: keyof NonNullable<Training['inhalt']['intervall']>, wert: number | null) =>
    setT((alt) => ({
      ...alt,
      inhalt: {
        ...alt.inhalt,
        intervall: { ...(alt.inhalt.intervall ?? leeresIntervall()), [feld]: wert },
      },
    }));

  /** Übung aus dem Katalog übernehmen — drei Sätze à zehn als Startwert. */
  const uebernehmeAusKatalog = (liste: LibraryExercise[]) => {
    const neu = liste.map((ex) => ({
      ...neueUebung(),
      name: ex.name,
      saetze: [1, 2, 3].map(() => ({ id: neueId(), wiederholungen: 10, gewicht: null, typ: 'normal' as SatzTyp })),
    }));
    setUebungen([...uebungen, ...neu]);
    setKatalog(false);
  };

  /** Getippte Übung übernehmen (schneller als der Katalog, wenn man sie kennt). */
  const schnellHinzufuegen = () => {
    const name = schnellName.trim();
    if (!name) return;
    setUebungen([
      ...uebungen,
      {
        ...neueUebung(),
        name,
        saetze: [1, 2, 3].map(() => ({ id: neueId(), wiederholungen: 10, gewicht: null, typ: 'normal' as SatzTyp })),
      },
    ]);
    setSchnellName('');
  };

  const artWechseln = (art: TrainingsArt) => {
    const info = ARTEN.find((a) => a.id === art);
    setT((alt) => ({
      ...alt,
      art,
      name: alt.name.trim() === '' || ARTEN.some((a) => a.label === alt.name) ? (info?.label ?? alt.name) : alt.name,
    }));
  };

  const weiter = () => setSchritt((s) => Math.min(SCHRITTE.length - 1, s + 1));
  const zurueck = () => setSchritt((s) => Math.max(0, s - 1));

  const speichern = async () => {
    setBusy(true);
    setFehler(null);
    try {
      await onFertig({ ...t, name: t.name.trim() || artLabel(t.art) }, tage);
    } catch (e) {
      setFehler(e instanceof Error ? e.message : 'Konnte nicht speichern.');
      setBusy(false);
    }
  };

  const schrittInhalt = () => {
    /* ---------------------------------------------------------------- Art */
    if (schritt === 0) {
      return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <p style={{ margin: 0, fontSize: 13, lineHeight: 1.55, color: 'var(--muted)' }}>
            Was machst du? Die Art bestimmt, welche Felder danach kommen.
          </p>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0,1fr))', gap: 10 }}>
            {ARTEN.map((art) => {
              const Icon = art.icon;
              const aktiv = t.art === art.id;
              return (
                <button
                  key={art.id}
                  type="button"
                  onClick={() => {
                    artWechseln(art.id);
                    weiter();
                  }}
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'flex-start',
                    gap: 6,
                    minHeight: 92,
                    padding: 14,
                    borderRadius: 'var(--radius-lg)',
                    border: `1px solid ${aktiv ? 'var(--akzent-flaeche)' : 'var(--line)'}`,
                    background: aktiv ? 'var(--accent-soft)' : 'var(--surface-2)',
                    color: 'var(--ink)',
                    fontFamily: 'inherit',
                    textAlign: 'left',
                    cursor: 'pointer',
                  }}
                >
                  <Icon size={19} style={{ color: 'var(--accent)' }} />
                  <span style={{ fontSize: 14.5, fontWeight: 620 }}>{art.label}</span>
                  <span style={{ fontSize: 11.5, lineHeight: 1.35, color: 'var(--muted)' }}>{art.hinweis}</span>
                </button>
              );
            })}
          </div>
        </div>
      );
    }

    /* ----------------------------------------------------------- Eckdaten */
    if (schritt === 1) {
      return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <Badge ton="akzent">
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                {(() => {
                  const Icon = artIcon(t.art);
                  return <Icon size={13} />;
                })()}
                {artLabel(t.art)}
              </span>
            </Badge>
            <Pille onClick={() => setSchritt(0)}>Art ändern</Pille>
          </div>

          <Feld
            label="Name"
            value={t.name}
            onChange={(e) => setze({ name: e.target.value })}
            placeholder="z. B. Push Day, 5 km locker, EMOM 20"
          />

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0,1fr))', gap: 10 }}>
            <Feld
              label="Dauer (min)"
              type="number"
              inputMode="numeric"
              className="tabular-nums"
              value={t.dauer_min ?? ''}
              onChange={(e) => setze({ dauer_min: e.target.value === '' ? null : Number(e.target.value) })}
              placeholder="45"
            />
            <Feld
              label="Notiz"
              value={t.notiz ?? ''}
              onChange={(e) => setze({ notiz: e.target.value || null })}
              placeholder="optional"
            />
          </div>

          {istIntervall ? (
            <div style={{ padding: 14, borderRadius: 'var(--radius-lg)', background: 'var(--surface-2)' }}>
              <p
                style={{
                  margin: '0 0 10px',
                  fontSize: 11,
                  fontWeight: 650,
                  letterSpacing: '.06em',
                  textTransform: 'uppercase',
                  color: 'var(--accent)',
                }}
              >
                {artLabel(t.art)}-Vorgabe
              </p>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0,1fr))', gap: 10 }}>
                {[
                  { feld: 'runden' as const, label: t.art === 'emom' ? 'Minuten' : 'Runden' },
                  { feld: 'arbeitSek' as const, label: 'Belastung (s)' },
                  { feld: 'pauseSek' as const, label: 'Pause (s)' },
                  { feld: 'stationen' as const, label: 'Stationen' },
                ].map((f) => (
                  <Feld
                    key={f.feld}
                    label={f.label}
                    type="number"
                    inputMode="numeric"
                    className="tabular-nums"
                    value={t.inhalt.intervall?.[f.feld] ?? ''}
                    onChange={(e) => setIntervall(f.feld, e.target.value === '' ? null : Number(e.target.value))}
                  />
                ))}
              </div>
            </div>
          ) : null}

          {!istKraft ? (
            <p style={{ margin: 0, fontSize: 12.5, lineHeight: 1.55, color: 'var(--muted)' }}>
              {artLabel(t.art)} braucht keine Übungsliste — Dauer und Notiz genügen. Übungen kannst
              du im nächsten Schritt trotzdem ergänzen.
            </p>
          ) : null}
        </div>
      );
    }

    /* ------------------------------------------------------------ Übungen */
    if (schritt === 2) {
      return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <Knopf variante="rand" onClick={() => setKatalog(true)}>
              <Plus size={15} /> Aus dem Katalog
            </Knopf>
            <div style={{ display: 'flex', gap: 8, flex: '1 1 220px', minWidth: 0 }}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <input
                  value={schnellName}
                  onChange={(e) => setSchnellName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      schnellHinzufuegen();
                    }
                  }}
                  placeholder="oder eintippen und Enter"
                  aria-label="Übung eintippen"
                  className="p-feld"
                />
              </div>
              <Knopf variante="still" onClick={schnellHinzufuegen} disabled={!schnellName.trim()}>
                <Plus size={15} />
              </Knopf>
            </div>
          </div>

          {uebungen.length === 0 ? (
            <p
              style={{
                margin: 0,
                padding: 16,
                borderRadius: 'var(--radius-lg)',
                border: '1px dashed var(--line-strong)',
                fontSize: 12.5,
                lineHeight: 1.55,
                color: 'var(--muted)',
              }}
            >
              Noch keine Übung. Über den Katalog filterst du nach Muskelgruppe und übernimmst
              mehrere auf einmal — jede startet mit drei Sätzen à zehn Wiederholungen.
            </p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {uebungen.map((u, idx) => (
                <UebungKarte
                  key={u.id}
                  uebung={u}
                  erster={idx === 0}
                  letzter={idx === uebungen.length - 1}
                  onChange={(neu) => setUebungen(uebungen.map((x) => (x.id === u.id ? neu : x)))}
                  onDuplizieren={() =>
                    setUebungen([
                      ...uebungen.slice(0, idx + 1),
                      { ...u, id: neueId(), saetze: u.saetze.map((s) => ({ ...s, id: neueId() })) },
                      ...uebungen.slice(idx + 1),
                    ])
                  }
                  onEntfernen={() => setUebungen(uebungen.filter((x) => x.id !== u.id))}
                  onHoch={() => {
                    if (idx === 0) return;
                    const kopie = [...uebungen];
                    [kopie[idx - 1], kopie[idx]] = [kopie[idx], kopie[idx - 1]];
                    setUebungen(kopie);
                  }}
                  onRunter={() => {
                    if (idx >= uebungen.length - 1) return;
                    const kopie = [...uebungen];
                    [kopie[idx], kopie[idx + 1]] = [kopie[idx + 1], kopie[idx]];
                    setUebungen(kopie);
                  }}
                />
              ))}
            </div>
          )}

          {uebungen.length > 0 ? (
            <p style={{ margin: 0, fontSize: 12, color: 'var(--muted)' }} className="tabular-nums">
              {uebungen.length} Übungen · {satzSumme} Sätze
              {volumen > 0 ? ` · ${Math.round(volumen).toLocaleString('de-DE')} kg Volumen` : ''}
            </p>
          ) : null}
        </div>
      );
    }

    /* --------------------------------------------------------------- Tage */
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <p style={{ margin: 0, fontSize: 13, lineHeight: 1.55, color: 'var(--muted)' }}>
          Auf welche Tage soll das Workout? Mehrere sind erlaubt, dasselbe Workout darf öfter in
          der Woche liegen. Ohne Auswahl wird nur gespeichert.
        </p>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0,1fr))', gap: 8 }}>
          {wochenTage.map((datum, i) => {
            const an = tage.includes(datum);
            const belegt = belegteTage[datum] ?? 0;
            const istHeute = datum === heute;
            return (
              <button
                key={datum}
                type="button"
                aria-pressed={an}
                onClick={() =>
                  setTage((alt) => (alt.includes(datum) ? alt.filter((x) => x !== datum) : [...alt, datum]))
                }
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 2,
                  minHeight: 64,
                  padding: '10px 12px',
                  alignItems: 'flex-start',
                  borderRadius: 'var(--radius)',
                  border: `1px solid ${an ? 'var(--akzent-flaeche)' : istHeute ? 'var(--line-strong)' : 'var(--line)'}`,
                  background: an ? 'var(--accent-soft)' : 'var(--surface-2)',
                  color: 'var(--ink)',
                  fontFamily: 'inherit',
                  cursor: 'pointer',
                }}
              >
                <span style={{ fontSize: 14, fontWeight: 620, display: 'flex', alignItems: 'center', gap: 6 }}>
                  {WOCHENTAGE[i]}
                  {an ? <Check size={14} style={{ color: 'var(--accent)' }} /> : null}
                </span>
                <span style={{ fontSize: 12, color: 'var(--muted)' }} className="tabular-nums">
                  {tagKurz(datum)}
                  {belegt > 0 ? ` · ${belegt} geplant` : ''}
                </span>
              </button>
            );
          })}
        </div>
        {tage.length > 0 ? (
          <p style={{ margin: 0, fontSize: 12, color: 'var(--muted)' }}>
            {tage.length === 1 ? 'Ein Tag' : `${tage.length} Tage`}:{' '}
            {tage
              .slice()
              .sort()
              .map((d) => tagKurz(d))
              .join(', ')}
          </p>
        ) : null}
      </div>
    );
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <button type="button" onClick={onAbbrechen} aria-label="Abbrechen" style={KNOPF_IKON}>
          <ArrowLeft size={18} />
        </button>
        <div style={{ flex: 1, minWidth: 0 }}>
          <p style={{ margin: 0, fontSize: 11, fontWeight: 650, letterSpacing: '.07em', textTransform: 'uppercase', color: 'var(--muted)' }}>
            {bearbeiten ? 'Workout bearbeiten' : 'Neues Workout'} · Schritt {schritt + 1} von {SCHRITTE.length}
          </p>
          <p style={{ margin: '2px 0 0', fontSize: 17, fontWeight: 640, letterSpacing: '-0.02em' }}>
            {SCHRITTE[schritt]}
          </p>
        </div>
      </div>

      <div style={{ display: 'flex', gap: 6 }} aria-hidden>
        {SCHRITTE.map((s, i) => (
          <span
            key={s}
            style={{
              flex: 1,
              height: 4,
              borderRadius: 999,
              background: i <= schritt ? 'var(--accent)' : 'var(--line)',
              transition: 'background 200ms ease',
            }}
          />
        ))}
      </div>

      <Karte>{schrittInhalt()}</Karte>

      {fehler ? (
        <p role="alert" style={{ margin: 0, fontSize: 12.5, lineHeight: 1.5, color: 'var(--danger)' }}>
          {fehler}
        </p>
      ) : null}

      <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
        {schritt > 0 ? (
          <Knopf variante="still" onClick={zurueck} disabled={busy}>
            Zurück
          </Knopf>
        ) : null}
        <span style={{ flex: 1 }} />
        {schritt < SCHRITTE.length - 1 ? (
          <Knopf variante={schritt === 0 ? 'rand' : 'voll'} onClick={weiter}>
            Weiter
          </Knopf>
        ) : (
          <Knopf variante="voll" gross onClick={() => void speichern()} disabled={busy}>
            {busy
              ? 'Speichert …'
              : tage.length > 0
                ? `Speichern & ${tage.length === 1 ? 'einplanen' : `${tage.length} Tage planen`}`
                : 'Speichern'}
          </Knopf>
        )}
      </div>

      <ExercisePaletteModal
        open={katalog}
        onClose={() => setKatalog(false)}
        onPickMultiple={uebernehmeAusKatalog}
        multiSelect
      />
    </div>
  );
}

/** Eine Übung mit schneller und genauer Satz-Ansicht. */
function UebungKarte({
  uebung,
  erster,
  letzter,
  onChange,
  onDuplizieren,
  onEntfernen,
  onHoch,
  onRunter,
}: {
  uebung: Uebung;
  erster: boolean;
  letzter: boolean;
  onChange: (u: Uebung) => void;
  onDuplizieren: () => void;
  onEntfernen: () => void;
  onHoch: () => void;
  onRunter: () => void;
}) {
  const [einzeln, setEinzeln] = useState(false);
  const saetze = uebung.saetze;
  const wdh = saetze[0]?.wiederholungen ?? 10;
  const kg = saetze.find((s) => s.typ !== 'warmup')?.gewicht ?? null;

  const satzAendern = (id: string, teil: Partial<Satz>) =>
    onChange({ ...uebung, saetze: saetze.map((s) => (s.id === id ? { ...s, ...teil } : s)) });

  return (
    <div style={{ padding: 12, borderRadius: 'var(--radius-lg)', background: 'var(--surface-2)' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
        <GripVertical size={14} style={{ color: 'var(--muted)', flexShrink: 0 }} aria-hidden />
        <input
          value={uebung.name}
          onChange={(e) => onChange({ ...uebung, name: e.target.value })}
          placeholder="Übung, z. B. Bankdrücken"
          aria-label="Übungsname"
          className="p-feld"
          style={{ flex: 1, minWidth: 0 }}
        />
        <button type="button" onClick={onHoch} disabled={erster} aria-label="Übung nach oben" style={{ ...KNOPF_IKON, opacity: erster ? 0.3 : 1 }}>
          <ChevronUp size={16} />
        </button>
        <button type="button" onClick={onRunter} disabled={letzter} aria-label="Übung nach unten" style={{ ...KNOPF_IKON, opacity: letzter ? 0.3 : 1 }}>
          <ChevronDown size={16} />
        </button>
        <button type="button" onClick={onDuplizieren} aria-label="Übung duplizieren" style={KNOPF_IKON}>
          <Copy size={15} />
        </button>
        <button type="button" onClick={onEntfernen} aria-label="Übung entfernen" style={{ ...KNOPF_IKON, color: 'var(--danger)' }}>
          <Trash2 size={15} />
        </button>
      </div>

      {!einzeln ? (
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 170px), 1fr))',
            gap: 10,
            marginTop: 10,
            alignItems: 'end',
          }}
        >
          <div>
            <p style={{ margin: '0 0 4px', fontSize: 11, fontWeight: 650, letterSpacing: '.06em', textTransform: 'uppercase', color: 'var(--muted)' }}>
              Sätze
            </p>
            <Stepper
              wert={saetze.length}
              min={1}
              max={12}
              label="Sätze"
              onChange={(n) => onChange({ ...uebung, saetze: saetzeMitAnzahl(uebung, n) })}
            />
          </div>
          <div>
            <p style={{ margin: '0 0 4px', fontSize: 11, fontWeight: 650, letterSpacing: '.06em', textTransform: 'uppercase', color: 'var(--muted)' }}>
              Wiederholungen
            </p>
            <Stepper
              wert={wdh}
              min={1}
              max={100}
              label="Wiederholungen"
              onChange={(n) => onChange({ ...uebung, saetze: wiederholungenSetzen(uebung, n) })}
            />
          </div>
          <div>
            <p style={{ margin: '0 0 4px', fontSize: 11, fontWeight: 650, letterSpacing: '.06em', textTransform: 'uppercase', color: 'var(--muted)' }}>
              Gewicht
            </p>
            <Stepper
              wert={kg ?? 0}
              min={0}
              max={500}
              schritt={2.5}
              einheit="kg"
              label="Gewicht"
              onChange={(n) => onChange({ ...uebung, saetze: gewichtSetzen(uebung, n > 0 ? n : null) })}
            />
          </div>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 10 }}>
          {saetze.map((s, i) => (
            <div key={s.id} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <span style={{ width: 44, flexShrink: 0, fontSize: 11.5, color: 'var(--muted)' }} className="tabular-nums">
                Satz {i + 1}
              </span>
              <input
                type="number"
                inputMode="numeric"
                value={s.wiederholungen ?? ''}
                onChange={(e) => satzAendern(s.id, { wiederholungen: e.target.value === '' ? null : Number(e.target.value) })}
                placeholder="Wdh"
                aria-label="Wiederholungen"
                className="p-feld tabular-nums"
                style={{ width: 68 }}
              />
              <input
                type="number"
                inputMode="decimal"
                value={s.gewicht ?? ''}
                onChange={(e) => satzAendern(s.id, { gewicht: e.target.value === '' ? null : Number(e.target.value) })}
                placeholder="kg"
                aria-label="Gewicht"
                className="p-feld tabular-nums"
                style={{ width: 68 }}
              />
              <select
                value={s.typ}
                onChange={(e) => satzAendern(s.id, { typ: e.target.value as SatzTyp })}
                aria-label="Satztyp"
                className="p-feld"
                style={{ flex: 1, minWidth: 0 }}
              >
                <option value="normal">Arbeit</option>
                <option value="warmup">Aufwärmen</option>
                <option value="top">Top-Satz</option>
              </select>
              <button
                type="button"
                onClick={() => onChange({ ...uebung, saetze: saetze.filter((x) => x.id !== s.id) })}
                aria-label="Satz entfernen"
                style={{ ...KNOPF_IKON, width: 34, height: 34 }}
              >
                <X size={15} />
              </button>
            </div>
          ))}
          <button
            type="button"
            onClick={() =>
              onChange({
                ...uebung,
                saetze: [
                  ...saetze,
                  { id: neueId(), wiederholungen: saetze[saetze.length - 1]?.wiederholungen ?? 10, gewicht: null, typ: 'normal' },
                ],
              })
            }
            style={{
              alignSelf: 'flex-start',
              marginTop: 2,
              minHeight: 40,
              padding: '0 12px',
              border: 0,
              borderRadius: 'var(--radius-pill)',
              background: 'transparent',
              color: 'var(--accent)',
              fontFamily: 'inherit',
              fontSize: 12.5,
              fontWeight: 620,
              cursor: 'pointer',
            }}
          >
            + Satz
          </button>
        </div>
      )}

      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 10 }}>
        <Pille aktiv={einzeln} onClick={() => setEinzeln((v) => !v)}>
          {einzeln ? 'Schnellansicht' : 'Sätze einzeln'}
        </Pille>
        <span style={{ fontSize: 11.5, color: 'var(--muted)' }} className="tabular-nums">
          {saetze.length} × {wdh}
          {kg ? ` · ${kg} kg` : ''}
        </span>
      </div>
    </div>
  );
}

/**
 * Intervallfasten in den Einstellungen (Profil → Ziele).
 *
 * Tim wollte die Plan-Auswahl nicht mehr auf der Startseite: Dort stand ein
 * „Plan ändern"-Knopf mitten in der Fasten-Uhr. Jetzt schaltet man das Fasten
 * hier ein und wählt gleich darunter Verhältnis und Startzeit; die Startseite
 * zeigt nur noch die laufende Uhr.
 *
 * Gespeichert wird am Profil (`goals.fasting`, `goals.fastingEnabled`), damit
 * der Plan auf jedem Gerät gilt. Der Entwurf im Formular wird erst mit
 * „Speichern" übernommen.
 */

import { useEffect, useState } from 'react';
import { Check, Moon } from 'lucide-react';
import { useAuth } from '@/src/lib/AuthContext';
import { Feld, Knopf, Pille, Schalter } from '@/src/components/kit/kit';
import {
  FASTING_PRESETS,
  formatClock,
  isValidPlan,
  nextEatingStart,
  parseClock,
  planLabel,
  type FastingPlan,
} from '@/src/lib/fasting';

export default function FastingSettings() {
  const { profile, updateProfile } = useAuth();

  const goals = ((profile as unknown as { goals?: Record<string, unknown> } | null)?.goals ?? {}) as {
    fasting?: FastingPlan;
    fastingEnabled?: boolean;
    fastingSince?: string;
  };
  const enabled = goals.fastingEnabled !== false;
  const saved = isValidPlan(goals.fasting) ? (goals.fasting as FastingPlan) : null;

  const [draftFast, setDraftFast] = useState<number | null>(saved?.fastHours ?? null);
  const [draftEat, setDraftEat] = useState<number | null>(saved?.eatHours ?? null);
  const [draftStart, setDraftStart] = useState(saved?.startTime ?? '20:00');
  const [saving, setSaving] = useState(false);
  const [fehler, setFehler] = useState<string | null>(null);
  const [gespeichert, setGespeichert] = useState(false);

  /* Gespeicherten Plan übernehmen, wenn das Profil nachgeladen wird. */
  useEffect(() => {
    setDraftFast(saved?.fastHours ?? null);
    setDraftEat(saved?.eatHours ?? null);
    setDraftStart(saved?.startTime ?? '20:00');
  }, [saved?.fastHours, saved?.eatHours, saved?.startTime]);

  const draftValid =
    draftFast != null &&
    draftEat != null &&
    draftFast > 0 &&
    draftFast < 24 &&
    draftEat > 0 &&
    draftEat < 24 &&
    draftFast + draftEat === 24 &&
    parseClock(draftStart) !== null;

  const unveraendert =
    !!saved && saved.fastHours === draftFast && saved.eatHours === draftEat && saved.startTime === draftStart;

  const speichere = async (next: FastingPlan | null) => {
    setSaving(true);
    setFehler(null);
    setGespeichert(false);
    try {
      await updateProfile({
        goals: {
          ...goals,
          fasting: next,
          fastingEnabled: next ? true : goals.fastingEnabled,
          /* Startdatum der Serie: beim ersten Plan setzen, beim Entfernen löschen. */
          fastingSince: next ? (goals.fastingSince ?? new Date().toISOString().slice(0, 10)) : undefined,
        },
      } as never);
      setGespeichert(true);
    } catch (e) {
      setFehler(e instanceof Error ? e.message : 'Speichern fehlgeschlagen.');
    } finally {
      setSaving(false);
    }
  };

  const schalte = async (an: boolean) => {
    setSaving(true);
    setFehler(null);
    try {
      await updateProfile({ goals: { ...goals, fastingEnabled: an } } as never);
    } catch (e) {
      setFehler(e instanceof Error ? e.message : 'Speichern fehlgeschlagen.');
    } finally {
      setSaving(false);
    }
  };

  const uebernehmen = () => {
    if (!draftValid || draftFast == null || draftEat == null) return;
    const passend = FASTING_PRESETS.find((p) => p.fastHours === draftFast && p.eatHours === draftEat);
    void speichere({
      fastHours: draftFast,
      eatHours: draftEat,
      startTime: draftStart,
      label: passend ? planLabel(passend) : `${draftFast}:${draftEat}`,
    });
  };

  return (
    <section className="p-karte" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      {/* Schalter */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
          <Moon size={16} aria-hidden style={{ color: 'var(--accent)', flexShrink: 0 }} />
          <div style={{ minWidth: 0 }}>
            <p style={{ margin: 0, fontSize: 13.5, fontWeight: 620 }}>Intervallfasten</p>
            <p style={{ margin: '2px 0 0', fontSize: 12, lineHeight: 1.5, color: 'var(--muted)' }}>
              {enabled
                ? saved
                  ? `${planLabel(saved)} · Fastenstart ${saved.startTime}`
                  : 'eingeschaltet, noch kein Plan gewählt'
                : 'aus — die Fasten-Box erscheint nicht auf der Startseite'}
            </p>
          </div>
        </div>
        <Schalter
          an={enabled}
          onChange={(an) => void schalte(an)}
          label="Intervallfasten ein- oder ausschalten"
        />
      </div>

      {/* Plan-Auswahl nur bei aktivem Fasten */}
      {enabled && (
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: 12,
            marginTop: 2,
            paddingTop: 12,
            borderTop: '1px solid var(--line)',
          }}
        >
          <p style={{ margin: 0, fontSize: 12, lineHeight: 1.5, color: 'var(--muted)' }}>
            Verhältnis wählen und die Startzeit der Fastenzeit einstellen — übernommen wird erst mit „Speichern".
          </p>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }} aria-label="Fastenverhältnis" role="group">
            {FASTING_PRESETS.map((preset) => {
              const ausgewaehlt = draftFast === preset.fastHours && draftEat === preset.eatHours;
              return (
                <Pille
                  key={planLabel(preset)}
                  aktiv={ausgewaehlt}
                  disabled={saving}
                  style={{ minHeight: 48, height: 'auto', padding: '8px 14px', flexDirection: 'column', alignItems: 'flex-start', gap: 2 }}
                  onClick={() => {
                    setDraftFast(preset.fastHours);
                    setDraftEat(preset.eatHours);
                    setGespeichert(false);
                  }}
                >
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 13, fontWeight: 650 }}>
                    {ausgewaehlt ? <Check size={13} aria-hidden /> : null}
                    {planLabel(preset)}
                  </span>
                  <span style={{ fontSize: 11.5, fontWeight: 500, opacity: 0.85 }}>
                    {preset.fastHours} h fasten · {preset.eatHours} h essen
                  </span>
                </Pille>
              );
            })}
          </div>

          <Feld
            label="Startzeit Fasten"
            type="time"
            value={draftStart}
            disabled={saving}
            onChange={(e) => {
              setDraftStart(e.target.value || '20:00');
              setGespeichert(false);
            }}
          />

          <p style={{ margin: 0, fontSize: 12, lineHeight: 1.5, color: 'var(--muted)' }}>
            {draftValid
              ? `Essen ab ${formatClock(
                  nextEatingStart({ fastHours: draftFast!, eatHours: draftEat!, startTime: draftStart }, new Date()),
                )}`
              : 'Bitte ein Verhältnis wählen.'}
          </p>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, justifyContent: 'flex-end' }}>
            {saved && (
              <Knopf variante="still" disabled={saving} onClick={() => void speichere(null)}>
                Plan entfernen
              </Knopf>
            )}
            <Knopf
              variante="voll"
              disabled={saving || !draftValid || unveraendert}
              onClick={uebernehmen}
            >
              {saving ? '…' : <Check size={15} aria-hidden />}
              Speichern
            </Knopf>
          </div>

          {fehler && (
            <p style={{ margin: 0, fontSize: 12, lineHeight: 1.5, color: 'var(--danger)' }}>{fehler}</p>
          )}
          {gespeichert && !fehler && (
            <p style={{ margin: 0, fontSize: 12, lineHeight: 1.5, color: 'var(--success)' }}>Gespeichert.</p>
          )}
        </div>
      )}
    </section>
  );
}

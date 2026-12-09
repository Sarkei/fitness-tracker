/**
 * Tagesdetail: ein einzelner Tag mit allem, was dazu vorliegt.
 *
 * Wird von allen Wellness-Unterseiten genutzt — Klick auf einen Tag in einer
 * Liste oder auf eine Kapsel öffnet diese Ansicht. Je nach Bereich wird nur
 * gezeigt, was dort hingehört (Schlaf-Seite → Schlafdetails usw.).
 *
 * Gestaltung: Schicht „Puls" — Hülle ist das Kit-Sheet, innen Karten und
 * Zeilen. Auswahl, Felder und Rechenwege sind unverändert.
 */

import { cn } from '@/src/lib/utils';
import { useMobileOverlaySheet } from '@/src/lib/mobileViewport';
import { formLabel, schlafBewertung, schlafStunden, type WellnessAktivitaet, type WellnessTag } from '@/src/lib/wellness';
import { Karte, Sheet } from '@/src/components/kit/kit';

/** Zeile mit Bezeichnung links und Wert rechts. Nur zeigen, wenn ein Wert da ist. */
function Zeile({ label, wert, einheit }: { label: string; wert: string | number | null | undefined; einheit?: string }) {
  if (wert == null || wert === '') return null;
  return (
    <div className="p-zeile" style={{ minHeight: 44 }}>
      <span className="p-zeile__haupt">
        <span className="p-zeile__neben" style={{ fontSize: 13 }}>
          {label}
        </span>
      </span>
      <span className="p-zeile__wert">
        {wert}
        {einheit ? (
          <span style={{ marginLeft: 4, fontSize: 11, fontWeight: 500, color: 'var(--muted)' }}>{einheit}</span>
        ) : null}
      </span>
    </div>
  );
}

function Block({ titel, children }: { titel: string; children: React.ReactNode }) {
  return (
    <Karte variante="zwei">
      <p
        style={{
          margin: '0 0 6px',
          fontSize: 10.5,
          fontWeight: 650,
          letterSpacing: '0.07em',
          textTransform: 'uppercase',
          color: 'var(--muted)',
        }}
      >
        {titel}
      </p>
      {children}
    </Karte>
  );
}

function datumLang(ymd: string): string {
  const d = new Date(`${ymd}T12:00:00`);
  if (Number.isNaN(d.getTime())) return ymd;
  return d.toLocaleDateString('de-DE', {
    weekday: 'long',
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  });
}

export type TagesdetailFokus = 'alle' | 'schlaf' | 'bewegung' | 'koerper' | 'form';

export function Tagesdetail({
  tag,
  aktivitaeten,
  fokus = 'alle',
  onClose,
}: {
  tag: WellnessTag;
  aktivitaeten: WellnessAktivitaet[];
  fokus?: TagesdetailFokus;
  onClose: () => void;
}): React.ReactElement {
  /* Hintergrund sperren, solange das Sheet offen ist. */
  useMobileOverlaySheet(true);
  const schlaf = schlafStunden(tag.sleepSecs);
  const form = formLabel(tag.tsb);
  const tagAktivitaeten = aktivitaeten.filter((a) => String(a.start_date_local ?? '').slice(0, 10) === tag.date);

  const zeigeSchlaf = fokus === 'alle' || fokus === 'schlaf';
  const zeigeBewegung = fokus === 'alle' || fokus === 'bewegung';
  const zeigeKoerper = fokus === 'alle' || fokus === 'koerper';
  const zeigeForm = fokus === 'alle' || fokus === 'form';

  return (
    <Sheet offen onClose={onClose} titel={datumLang(tag.date)} label={`Tagesdetail ${tag.date}`}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        {zeigeSchlaf && (schlaf != null || tag.sleepScore != null) && (
          <Block titel="Schlaf">
            <Zeile label="Dauer" wert={schlaf != null ? schlaf.toFixed(1) : null} einheit="h" />
            <Zeile label="Score" wert={tag.sleepScore != null ? Math.round(tag.sleepScore) : null} />
            <Zeile
              label="Bewertung"
              wert={tag.sleepScore != null ? schlafBewertung(tag.sleepScore) : null}
            />
            {/* Schlafphasen — nur Garmin liefert sie */}
            {tag.deepSecs != null && (
              <Zeile label="Tiefschlaf" wert={(tag.deepSecs / 3600).toFixed(1)} einheit="h" />
            )}
            {tag.remSecs != null && (
              <Zeile label="REM" wert={(tag.remSecs / 3600).toFixed(1)} einheit="h" />
            )}
            {tag.lightSecs != null && (
              <Zeile label="Leichtschlaf" wert={(tag.lightSecs / 3600).toFixed(1)} einheit="h" />
            )}
            {tag.awakeSecs != null && (
              <Zeile label="Wach" wert={Math.round(tag.awakeSecs / 60)} einheit="min" />
            )}
          </Block>
        )}

        {zeigeBewegung && (tag.steps != null || tag.floors != null) && (
          <Block titel="Bewegung">
            <Zeile label="Schritte" wert={tag.steps != null ? Math.round(tag.steps).toLocaleString('de-DE') : null} />
            <Zeile label="Etagen" wert={tag.floors != null ? Math.round(tag.floors) : null} />
            {tag.distanceMeters != null && (
              <Zeile label="Strecke" wert={(tag.distanceMeters / 1000).toFixed(2)} einheit="km" />
            )}
            {tag.activeCalories != null && (
              <Zeile label="Aktiv verbrannt" wert={Math.round(tag.activeCalories)} einheit="kcal" />
            )}
            {tag.totalCalories != null && (
              <Zeile label="Gesamtverbrauch" wert={Math.round(tag.totalCalories)} einheit="kcal" />
            )}
          </Block>
        )}

        {zeigeKoerper && (tag.hrv != null || tag.restingHr != null || (tag.weight != null && tag.weight > 0)) && (
          <Block titel="Herz & Körper">
            <Zeile label="HRV" wert={tag.hrv != null ? Math.round(tag.hrv) : null} einheit="ms" />
            {tag.hrvStatus && <Zeile label="HRV-Status" wert={tag.hrvStatus} />}
            <Zeile label="Ruhepuls" wert={tag.restingHr != null ? Math.round(tag.restingHr) : null} einheit="bpm" />
            {tag.minHr != null && <Zeile label="Puls min." wert={Math.round(tag.minHr)} einheit="bpm" />}
            {tag.maxHr != null && <Zeile label="Puls max." wert={Math.round(tag.maxHr)} einheit="bpm" />}
            {tag.spo2 != null && <Zeile label="Sauerstoff" wert={Math.round(tag.spo2)} einheit="%" />}
            {tag.respiration != null && (
              <Zeile label="Atemfrequenz" wert={Math.round(tag.respiration)} einheit="/min" />
            )}
            {tag.vo2max != null && <Zeile label="VO₂max" wert={Math.round(tag.vo2max)} />}
            {tag.fitnessAge != null && (
              <Zeile label="Fitnessalter" wert={Math.round(tag.fitnessAge)} einheit="Jahre" />
            )}
            {tag.weight != null && tag.weight > 0 && (
              <Zeile label="Gewicht" wert={tag.weight.toFixed(1)} einheit="kg" />
            )}
            {tag.bodyFat != null && (
              <Zeile label="Körperfett" wert={tag.bodyFat.toFixed(1)} einheit="%" />
            )}
          </Block>
        )}

        {/* Erholung: Stress und Body Battery liefert nur Garmin */}
        {(tag.stress != null || tag.bodyBatteryMin != null || tag.bodyBatteryMax != null) && (
          <Block titel="Erholung">
            {tag.stress != null && <Zeile label="Stress Ø" wert={Math.round(tag.stress)} />}
            {tag.stressMax != null && <Zeile label="Stress max." wert={Math.round(tag.stressMax)} />}
            {tag.bodyBatteryMax != null && (
              <Zeile label="Body Battery hoch" wert={Math.round(tag.bodyBatteryMax)} />
            )}
            {tag.bodyBatteryMin != null && (
              <Zeile label="Body Battery tief" wert={Math.round(tag.bodyBatteryMin)} />
            )}
          </Block>
        )}

        {zeigeForm && (tag.ctl != null || tag.atl != null || tag.tsb != null) && (
          <Block titel="Trainingsbelastung">
            <Zeile label="Fitness (CTL)" wert={tag.ctl != null ? Math.round(tag.ctl) : null} />
            <Zeile label="Ermüdung (ATL)" wert={tag.atl != null ? Math.round(tag.atl) : null} />
            <Zeile label="Form (TSB)" wert={tag.tsb != null ? Math.round(tag.tsb) : null} />
            <Zeile label="Zustand" wert={form.text} />
          </Block>
        )}

        {tagAktivitaeten.length > 0 && (
          <Block titel="Einheiten an diesem Tag">
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {tagAktivitaeten.map((a) => (
                <div
                  key={a.id}
                  style={{ background: 'var(--surface)', borderRadius: 'var(--radius-sm)', padding: '8px 10px' }}
                >
                  <p style={{ margin: 0, fontSize: 12.5, fontWeight: 620, color: 'var(--ink)' }}>
                    {a.name ?? a.type ?? 'Einheit'}
                  </p>
                  <p style={{ margin: 0, fontSize: 11.5, color: 'var(--muted)' }}>
                    {a.distance ? `${(a.distance / 1000).toFixed(2)} km` : ''}
                    {a.moving_time ? ` · ${Math.round(a.moving_time / 60)} min` : ''}
                    {a.icu_training_load ? ` · Last ${Math.round(a.icu_training_load)}` : ''}
                  </p>
                </div>
              ))}
            </div>
          </Block>
        )}

        {!zeigeSchlaf && !zeigeBewegung && !zeigeKoerper && !zeigeForm && tagAktivitaeten.length === 0 && (
          <p style={{ margin: 0, padding: '24px 0', textAlign: 'center', fontSize: 13, color: 'var(--muted)' }}>
            Für diesen Tag liegen keine Werte vor.
          </p>
        )}
      </div>
    </Sheet>
  );
}

/** Zeile in einer Tagestabelle: klickbar, mit Hover. */
export function TagesZeile({
  onClick,
  aktiv,
  children,
}: {
  onClick: () => void;
  aktiv?: boolean;
  children: React.ReactNode;
}) {
  return (
    <tr
      onClick={onClick}
      className={cn('cursor-pointer transition', aktiv && 'is-active')}
      style={{ borderBottom: '1px solid var(--line)', background: aktiv ? 'var(--surface-2)' : undefined }}
    >
      {children}
    </tr>
  );
}

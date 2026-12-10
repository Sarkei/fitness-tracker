/** Portionseinheit, in der eine Zutat erfasst wurde. */
export type PortionDisplayUnit = 'g' | 'piece';

/**
 * Vom Nutzer geprüfte Zutat einer Mahlzeit.
 *
 * `user_modified` unterscheidet KI-Vorschlag und Handarbeit; `pieceGrams`
 * merkt sich das Stückgewicht, damit die Karte beim erneuten Öffnen dieselbe
 * Einheit zeigt.
 */
export type ReviewedComponent = {
  component_id: string;
  grams: number;
  selectedRank: number;
  user_modified: boolean;
  displayUnit: PortionDisplayUnit;
  pieceGrams: number | null;
};

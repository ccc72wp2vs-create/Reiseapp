/**
 * "Checkliste vor Abflug": to-dos for a new trip, depending on the country.
 * Due dates count back from the start (never before today).
 */
import { addDaysToDate, diffDays } from './trip';

/** EU/Schengen-free-travel countries: ID card is enough, EU roaming, no visa. */
const EU = new Set(['AT', 'BE', 'BG', 'HR', 'CY', 'CZ', 'DK', 'EE', 'FI', 'FR', 'GR', 'HU', 'IE', 'IT', 'LV', 'LT', 'LU', 'MT', 'NL', 'PL', 'PT', 'RO', 'SK', 'SI', 'ES', 'SE', 'DE', 'CH', 'NO', 'IS', 'LI']);
/** Countries where travel vaccinations are usually worth a check. */
const TROPICAL = new Set([
  'TH', 'VN', 'KH', 'LA', 'MM', 'ID', 'MY', 'PH', 'LK', 'IN', 'NP', 'MV', 'BD',
  'KE', 'TZ', 'UG', 'RW', 'ET', 'GH', 'SN', 'NG', 'MG', 'MZ', 'MU', 'SC', 'NA', 'ZA', 'BW', 'ZM', 'ZW',
  'BR', 'PE', 'CO', 'EC', 'BO', 'CR', 'PA', 'NI', 'GT', 'HN', 'BZ', 'MX', 'CU', 'DO', 'JM', 'VE',
]);

export interface ChecklistItem {
  title: string;
  notes: string | null;
  dueDate: string;
}

export function departureChecklist(iso: string | null, start: string, today: string): ChecklistItem[] {
  const eu = !!iso && EU.has(iso);
  const due = (days: number) => {
    const d = addDaysToDate(start, -days);
    return d < today ? today : d;
  };
  const out: (ChecklistItem & { show: boolean })[] = [
    { show: true, title: eu ? 'Personalausweis oder Reisepass prüfen' : 'Reisepass prüfen (mind. 6 Monate gültig)', notes: 'Gültigkeit für alle Mitreisenden checken', dueDate: due(60) },
    { show: !eu, title: 'Einreise & Visum prüfen', notes: 'Reise- und Sicherheitshinweise: auswaertiges-amt.de', dueDate: due(45) },
    { show: !!iso && TROPICAL.has(iso), title: 'Impfungen klären', notes: 'Hausarzt oder Tropenmedizin – am besten 6–8 Wochen vorher', dueDate: due(56) },
    { show: true, title: 'Auslandskrankenversicherung prüfen', notes: null, dueDate: due(30) },
    { show: true, title: 'Karten fürs Ausland prüfen', notes: 'Kreditkarte, Limit, Gebühren beim Abheben', dueDate: due(14) },
    { show: !eu, title: 'Handy: eSIM oder Roaming klären', notes: null, dueDate: due(7) },
    { show: true, title: 'Dokumente offline speichern', notes: 'Pass-Kopie, Buchungen, Versicherung', dueDate: due(2) },
  ];
  return out.filter((x) => x.show).map(({ show: _s, ...x }) => x).sort((a, b) => diffDays(b.dueDate, a.dueDate));
}

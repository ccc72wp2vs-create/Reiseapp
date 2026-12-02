/**
 * "Neu in TRAVIO": shown once after an update – but ONLY for new, genuinely
 * useful features. Fixes, layout tweaks and small polish get no entry, and
 * an update without an entry shows no window at all.
 * Newest first. Keep each item to one or two short sentences.
 */
export interface ChangeItem {
  icon: 'plus' | 'lightbulb' | 'bell' | 'undo' | 'language' | 'receipt' | 'wallet' | 'route' | 'sparkles';
  title: string;
  text: string;
  /** Optional in-app link ("Ansehen"). */
  to?: string;
}

export interface ChangeEntry {
  version: string;
  date: string;
  items: ChangeItem[];
}

export const CHANGELOG: ChangeEntry[] = [
  {
    version: '2.34.0',
    date: '2026-12-02',
    items: [
      { icon: 'sparkles', title: 'Frag TRAVIO oben in der Kopfzeile', text: 'Der Assistent schwebt nicht mehr über Inhalten und dem „+“ – er sitzt jetzt oben rechts auf jeder Seite. Unterseiten haben einen Zurück-Pfeil.' },
      { icon: 'wallet', title: 'Ruhigere Reisekasse und Tagesplan', text: 'Gesamtausgaben, dein Anteil und Saldo zuerst, letzte Ausgaben weiter oben; im Plan kompakte Filter und „Heute“ im Kalender.' },
    ],
  },
  {
    version: '2.33.0',
    date: '2026-12-01',
    items: [
      { icon: 'plus', title: 'Freunde einladen', text: 'Unter Mehr: persönlicher Einladungslink für TRAVIO (7 Tage, einmalig) oder direkt zu einer Reise oder einem Plan – mit Übersicht, wer angenommen hat.', to: '/freunde' },
    ],
  },
  {
    version: '2.31.0',
    date: '2026-11-30',
    items: [
      { icon: 'sparkles', title: 'Neue Startseite zwischen den Reisen', text: 'Ruhiger Kopfbereich mit deinen Reisezahlen, Reiseinspiration mit Fotos, deine Reisewelt auf der Weltkarte und vergangene Reisen als Bildkarten.', to: '/' },
    ],
  },
  {
    version: '2.29.0',
    date: '2026-11-29',
    items: [
      { icon: 'route', title: 'Reisen im Apple Kalender', text: 'Flüge, Unterkünfte und deine Aktivitäten automatisch im Kalender – Änderungen kommen von selbst nach. Einrichten unter Einstellungen.', to: '/einstellungen' },
      { icon: 'sparkles', title: 'Ruhigere Startseite', text: 'Hinweise erscheinen nach Dringlichkeit – höchstens zwei auf einmal, der Rest auf Tipp.' },
    ],
  },
  {
    version: '2.28.0',
    date: '2026-11-29',
    items: [
      {
        icon: 'lightbulb',
        title: 'Erst gemeinsam planen',
        text: 'Beim „+“ für eine neue Reise: Plan anlegen, Mitplanende wählen oder per Link einladen, Ziele abstimmen und freie Termine eintragen – daraus wird mit einem Tipp die Reise.',
        to: '/reisen',
      },
    ],
  },
  {
    version: '2.27.0',
    date: '2026-11-29',
    items: [
      { icon: 'sparkles', title: 'Fotos & Tagebuch', text: 'Fotos pro Station im Rückblick, dazu abends „Wie war dein Tag?“ – ein, zwei Sätze für eure Erinnerungen.', to: '/rueckblick' },
      { icon: 'route', title: 'Spätestens losfahren', text: 'Am Reisetag zeigt der Check, wann ihr am Flughafen sein und spätestens losfahren solltet – mit Fahrzeit von der Unterkunft.' },
      { icon: 'plus', title: 'Neue Reise mit Budget & Checkliste', text: 'Tagesbudget mit Vorschlag aus der letzten Reise und To-dos vor Abflug: Pass, Versicherung, Einreise, Impfungen.' },
    ],
  },
  {
    version: '2.26.0',
    date: '2026-11-28',
    items: [
      {
        icon: 'wallet',
        title: 'Meine Kasse',
        text: 'Ohne aktuelle Reise zeigt die Kasse, was dich jede Reise gekostet hat und wie viel insgesamt – mit offenen Beträgen, Kategorien, „Wir zwei“-Ansicht und PDF.',
        to: '/kasse',
      },
    ],
  },
  {
    version: '2.25.0',
    date: '2026-11-28',
    items: [
      {
        icon: 'sparkles',
        title: 'Archiv für dich allein',
        text: 'Wer eine Reise archiviert, archiviert sie nur für sich – bei den anderen bleibt sie, bis sie selbst archivieren. Ohne aktuelle Reise zeigt die Startseite deine Reisebilanz, Ideen für die nächste Reise und das Archiv.',
      },
    ],
  },
  {
    version: '2.24.0',
    date: '2026-11-28',
    items: [
      {
        icon: 'route',
        title: 'Neue Reise in drei Schritten',
        text: 'Land antippen, Reisedaten im Kalender wählen, Mitreisende hinzufügen – Name, Währung und Startort füllt TRAVIO selbst aus.',
        to: '/reisen',
      },
    ],
  },
  {
    version: '2.23.0',
    date: '2026-11-28',
    items: [
      {
        icon: 'sparkles',
        title: 'Startseite nach der Reise',
        text: 'Nach der Rückkehr zeigt die Startseite, was noch offen ist, einen Rückblick in Zahlen und „Nächste Reise planen“ mit frei wählbaren Mitreisenden.',
      },
    ],
  },
  {
    version: '2.22.0',
    date: '2026-11-24',
    items: [
      {
        icon: 'route',
        title: 'Wer ist dabei?',
        text: 'Aktivitäten im Tagesplan können nur für einzelne Personen gelten. Mit „Ich“ oder „Wir zwei“ seht ihr nur euren eigenen Plan – gleichzeitige Programme gelten als „Parallel“, nicht als Konflikt.',
        to: '/plan',
      },
    ],
  },
  {
    version: '2.21.0',
    date: '2026-11-23',
    items: [
      {
        icon: 'wallet',
        title: 'Bargeld im Blick',
        text: 'In der Kasse trägt jede:r einmal ein, wie viel Bargeld da ist. Barausgaben ziehen es automatisch ab, Abheben und Tauschen kommen dazu – mit Hinweis, wenn es knapp wird.',
        to: '/kasse',
      },
    ],
  },
  {
    version: '2.20.0',
    date: '2026-11-23',
    items: [
      {
        icon: 'sparkles',
        title: 'Reise abschließen',
        text: 'Am Ende der Reise in einer Minute bewerten: Sterne, Lieblingsstation, bestes Essen, schönster Moment und Reise-Awards – alles landet im Rückblick.',
        to: '/abschluss',
      },
    ],
  },
  {
    version: '2.19.0',
    date: '2026-11-21',
    items: [
      {
        icon: 'wallet',
        title: 'Ausgaben auch offline erfassen',
        text: 'Kein Netz auf der Fähre oder in den Bergen? Neue Ausgaben werden trotzdem gespeichert, zählen sofort in den Salden und werden automatisch gesendet, sobald wieder Netz da ist.',
      },
    ],
  },
  {
    version: '2.18.0',
    date: '2026-11-20',
    items: [
      { icon: 'plus', title: 'To-dos für die Gruppe', text: 'Wer erledigt was bis wann – z. B. „Fähre bestätigen“. Auch über das + anlegbar.', to: '/todos' },
      { icon: 'sparkles', title: 'Kommentare', text: 'Hinweise für alle direkt an Buchungen, Orten, Aktivitäten und Ausgaben.' },
      { icon: 'lightbulb', title: 'Suche über alles', text: 'Lupe oben auf der Startseite: findet Buchungsnummern, Notizen, Orte, Ausgaben und Kommentare – auch offline.', to: '/suche' },
      { icon: 'route', title: 'Heimreise-Check', text: 'In den letzten zwei Tagen zeigt die Startseite, was vor dem Heimflug noch offen ist.' },
    ],
  },
  {
    version: '2.16.0',
    date: '2026-11-19',
    items: [
      {
        icon: 'sparkles',
        title: 'Lage vor Ort',
        text: 'Wichtige Meldungen für eure Stationen – Unwetter, Fährausfälle, Reisehinweise des Auswärtigen Amts, Feste – kurz auf Deutsch. Dringendes auch als Push.',
      },
    ],
  },
  {
    version: '2.13.0',
    date: '2026-11-18',
    items: [
      { icon: 'plus', title: 'Ein „+“ für alles', text: 'Unten in der Mitte: Ausgabe, Beleg aufteilen, Buchung, Aktivität, Ort – plus „Nochmal erfassen“ für wiederkehrende Ausgaben.' },
      { icon: 'receipt', title: 'Ausgabe als Satz', text: 'Im „+“ einfach tippen, z. B. „Taxi 450 Baht, Lilli hat bezahlt, für alle“ – das Formular ist dann ausgefüllt.' },
      { icon: 'lightbulb', title: 'Ideen im Plan', text: '„Entdecken“ steckt jetzt im Plan unter „Ideen“. Unter jedem Tag stehen die gemerkten Orte der Station zum Einplanen.', to: '/plan?ansicht=ideen' },
      { icon: 'bell', title: 'Push-Benachrichtigungen', text: 'Check-in offen, morgen Reisetag, Restzahlung fällig, neue Ausgabe für dich. Einschalten unter Mehr → Einstellungen (iPhone: nur in der installierten App).', to: '/einstellungen' },
      { icon: 'undo', title: 'Rückgängig', text: 'Nach dem Löschen oder Ändern ein paar Sekunden lang „Rückgängig“ – nichts geht mehr aus Versehen verloren.' },
      { icon: 'wallet', title: 'Wer zahlt als Nächstes?', text: 'Die Kasse zeigt, welches Paar bisher am wenigsten vorgestreckt hat.', to: '/kasse' },
    ],
  },
];

/** -1 / 0 / 1 for "2.10.1" style versions. */
export function compareVersions(a: string, b: string): number {
  const pa = a.split('.').map((n) => Number(n) || 0);
  const pb = b.split('.').map((n) => Number(n) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d) return d < 0 ? -1 : 1;
  }
  return 0;
}

/** Entries newer than `seen` and not newer than the running app version. */
export function unseenChanges(seen: string, current: string): ChangeEntry[] {
  return CHANGELOG.filter((e) => compareVersions(e.version, seen) > 0 && compareVersions(e.version, current) <= 0);
}

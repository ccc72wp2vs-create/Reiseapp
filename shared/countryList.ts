/**
 * Countries for the "Neue Reise" picker: German name, ISO code and the
 * currency paid on the spot. The ISO code gives the flag and – through the
 * existing country helpers – phrasebook, emergency numbers and local news.
 */
export interface CountryEntry {
  iso: string;
  name: string;
  currency: string;
  /** Other spellings people type ("Bali", "USA", …). */
  alias?: string[];
}

export const COUNTRY_LIST: CountryEntry[] = [
  { iso: 'TH', name: 'Thailand', currency: 'THB' },
  { iso: 'ES', name: 'Spanien', currency: 'EUR', alias: ['Mallorca', 'Teneriffa', 'Kanaren', 'Ibiza', 'Gran Canaria'] },
  { iso: 'IT', name: 'Italien', currency: 'EUR', alias: ['Sizilien', 'Sardinien', 'Toskana'] },
  { iso: 'GR', name: 'Griechenland', currency: 'EUR', alias: ['Kreta', 'Rhodos', 'Santorini'] },
  { iso: 'PT', name: 'Portugal', currency: 'EUR', alias: ['Madeira', 'Azoren', 'Algarve'] },
  { iso: 'FR', name: 'Frankreich', currency: 'EUR', alias: ['Korsika', 'Paris'] },
  { iso: 'HR', name: 'Kroatien', currency: 'EUR' },
  { iso: 'TR', name: 'Türkei', currency: 'TRY', alias: ['Antalya', 'Istanbul'] },
  { iso: 'AT', name: 'Österreich', currency: 'EUR' },
  { iso: 'CH', name: 'Schweiz', currency: 'CHF' },
  { iso: 'NL', name: 'Niederlande', currency: 'EUR', alias: ['Holland', 'Amsterdam'] },
  { iso: 'BE', name: 'Belgien', currency: 'EUR' },
  { iso: 'DK', name: 'Dänemark', currency: 'DKK' },
  { iso: 'SE', name: 'Schweden', currency: 'SEK' },
  { iso: 'NO', name: 'Norwegen', currency: 'NOK' },
  { iso: 'FI', name: 'Finnland', currency: 'EUR' },
  { iso: 'IS', name: 'Island', currency: 'ISK' },
  { iso: 'IE', name: 'Irland', currency: 'EUR' },
  { iso: 'GB', name: 'Großbritannien', currency: 'GBP', alias: ['England', 'Schottland', 'London', 'UK'] },
  { iso: 'PL', name: 'Polen', currency: 'PLN' },
  { iso: 'CZ', name: 'Tschechien', currency: 'CZK', alias: ['Prag'] },
  { iso: 'HU', name: 'Ungarn', currency: 'HUF', alias: ['Budapest'] },
  { iso: 'MT', name: 'Malta', currency: 'EUR' },
  { iso: 'CY', name: 'Zypern', currency: 'EUR' },
  { iso: 'SI', name: 'Slowenien', currency: 'EUR' },
  { iso: 'ME', name: 'Montenegro', currency: 'EUR' },
  { iso: 'AL', name: 'Albanien', currency: 'ALL' },
  { iso: 'DE', name: 'Deutschland', currency: 'EUR' },
  { iso: 'VN', name: 'Vietnam', currency: 'VND' },
  { iso: 'KH', name: 'Kambodscha', currency: 'KHR' },
  { iso: 'LA', name: 'Laos', currency: 'LAK' },
  { iso: 'MY', name: 'Malaysia', currency: 'MYR' },
  { iso: 'SG', name: 'Singapur', currency: 'SGD' },
  { iso: 'ID', name: 'Indonesien', currency: 'IDR', alias: ['Bali', 'Lombok'] },
  { iso: 'PH', name: 'Philippinen', currency: 'PHP' },
  { iso: 'JP', name: 'Japan', currency: 'JPY', alias: ['Tokio', 'Tokyo'] },
  { iso: 'KR', name: 'Südkorea', currency: 'KRW', alias: ['Korea', 'Seoul'] },
  { iso: 'CN', name: 'China', currency: 'CNY' },
  { iso: 'IN', name: 'Indien', currency: 'INR' },
  { iso: 'LK', name: 'Sri Lanka', currency: 'LKR' },
  { iso: 'MV', name: 'Malediven', currency: 'MVR' },
  { iso: 'NP', name: 'Nepal', currency: 'NPR' },
  { iso: 'AE', name: 'Vereinigte Arabische Emirate', currency: 'AED', alias: ['Dubai', 'Abu Dhabi', 'VAE'] },
  { iso: 'OM', name: 'Oman', currency: 'OMR' },
  { iso: 'JO', name: 'Jordanien', currency: 'JOD' },
  { iso: 'EG', name: 'Ägypten', currency: 'EGP', alias: ['Hurghada', 'Kairo'] },
  { iso: 'MA', name: 'Marokko', currency: 'MAD', alias: ['Marrakesch'] },
  { iso: 'TN', name: 'Tunesien', currency: 'TND' },
  { iso: 'ZA', name: 'Südafrika', currency: 'ZAR', alias: ['Kapstadt'] },
  { iso: 'KE', name: 'Kenia', currency: 'KES' },
  { iso: 'TZ', name: 'Tansania', currency: 'TZS', alias: ['Sansibar'] },
  { iso: 'MU', name: 'Mauritius', currency: 'MUR' },
  { iso: 'SC', name: 'Seychellen', currency: 'SCR' },
  { iso: 'NA', name: 'Namibia', currency: 'NAD' },
  { iso: 'US', name: 'USA', currency: 'USD', alias: ['Vereinigte Staaten', 'Amerika', 'New York', 'Florida', 'Kalifornien'] },
  { iso: 'CA', name: 'Kanada', currency: 'CAD' },
  { iso: 'MX', name: 'Mexiko', currency: 'MXN' },
  { iso: 'CU', name: 'Kuba', currency: 'CUP' },
  { iso: 'DO', name: 'Dominikanische Republik', currency: 'DOP' },
  { iso: 'CR', name: 'Costa Rica', currency: 'CRC' },
  { iso: 'BR', name: 'Brasilien', currency: 'BRL' },
  { iso: 'AR', name: 'Argentinien', currency: 'ARS' },
  { iso: 'PE', name: 'Peru', currency: 'PEN' },
  { iso: 'CL', name: 'Chile', currency: 'CLP' },
  { iso: 'CO', name: 'Kolumbien', currency: 'COP' },
  { iso: 'AU', name: 'Australien', currency: 'AUD' },
  { iso: 'NZ', name: 'Neuseeland', currency: 'NZD' },
];

/** Popular picks shown before typing. */
export const POPULAR_ISO = ['ES', 'IT', 'GR', 'TH', 'PT', 'HR', 'TR', 'US'];

/** Flag emoji from an ISO code (regional indicator symbols). */
export const flag = (iso: string) => String.fromCodePoint(...[...iso.toUpperCase()].map((c) => 0x1f1e6 + c.charCodeAt(0) - 65));

const norm = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .trim();

/** Countries matching what was typed (name, alias or ISO), best first. */
export function searchCountries(query: string, limit = 8): CountryEntry[] {
  const q = norm(query);
  if (!q) return [];
  const scored = COUNTRY_LIST.map((c) => {
    const names = [c.name, ...(c.alias ?? [])].map(norm);
    const score = names.some((n) => n === q) || c.iso.toLowerCase() === q ? 3 : names.some((n) => n.startsWith(q)) ? 2 : names.some((n) => n.includes(q)) ? 1 : 0;
    return { c, score };
  }).filter((x) => x.score > 0);
  return scored.sort((a, b) => b.score - a.score || a.c.name.localeCompare(b.c.name, 'de')).slice(0, limit).map((x) => x.c);
}

export const countryByIso = (iso: string | null | undefined) => (iso ? COUNTRY_LIST.find((c) => c.iso === iso.toUpperCase()) ?? null : null);

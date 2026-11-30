/**
 * "Reiseinspiration": destinations with freely licensed photos (Wikimedia
 * Commons, bundled under public/inspiration, credits below). Personalised
 * only with real data: places you have already been move to the end and are
 * marked – nothing else is pretended.
 */
export interface InspirationCredit {
  author: string;
  license: string;
  licenseUrl: string | null;
  source: string;
  title: string;
}

export interface Inspiration {
  iso: string;
  tagline: string;
  image: string;
  credit: InspirationCredit;
}

export const INSPIRATIONS: Inspiration[] = [
  {
    iso: 'ES',
    tagline: 'Sonne & Meer',
    image: '/inspiration/es.webp',
    credit: {
      author: "Jebulon",
      license: "CC0",
      licenseUrl: "http://creativecommons.org/publicdomain/zero/1.0/deed.en",
      source: "https://commons.wikimedia.org/wiki/File:Fishing_boats,_morning,_Beach,_Rincon_de_la_Victoria,_Andalusia,_Spain.jpg",
      title: "Fishing boats, morning, Beach, Rincon de la Victoria, Andalusia, Spain",
    },
  },
  {
    iso: 'IT',
    tagline: 'Kultur & Genuss',
    image: '/inspiration/it.webp',
    credit: {
      author: "Wolfgang Moroder",
      license: "CC BY-SA 3.0",
      licenseUrl: "https://creativecommons.org/licenses/by-sa/3.0",
      source: "https://commons.wikimedia.org/wiki/File:Canal_Grande_Chiesa_della_Salute_e_Dogana_dal_ponte_dell_Accademia.jpg",
      title: "Canal Grande Chiesa della Salute e Dogana dal ponte dell Accademia",
    },
  },
  {
    iso: 'GR',
    tagline: 'Inseln entdecken',
    image: '/inspiration/gr.webp',
    credit: {
      author: "Wilnel José Verdú Guerrero",
      license: "CC BY-SA 4.0",
      licenseUrl: "https://creativecommons.org/licenses/by-sa/4.0",
      source: "https://commons.wikimedia.org/wiki/File:Navagio,_Zante_02.jpg",
      title: "Navagio, Zante 02",
    },
  },
  {
    iso: 'PT',
    tagline: 'Küsten & Genuss',
    image: '/inspiration/pt.webp',
    credit: {
      author: "Diego Delso",
      license: "CC BY-SA 3.0",
      licenseUrl: "https://creativecommons.org/licenses/by-sa/3.0",
      source: "https://commons.wikimedia.org/wiki/File:Rabelos_en_el_r%C3%ADo_Duero,_Vila_Nova_de_Gaia,_Portugal,_2012-05-09,_DD_14.JPG",
      title: "Rabelos en el río Duero, Vila Nova de Gaia, Portugal, 2012-05-09, DD 14",
    },
  },
  {
    iso: 'JP',
    tagline: 'Kultur & Abenteuer',
    image: '/inspiration/jp.webp',
    credit: {
      author: "Ximonic (Simo Räsänen)",
      license: "CC BY-SA 4.0",
      licenseUrl: "https://creativecommons.org/licenses/by-sa/4.0",
      source: "https://commons.wikimedia.org/wiki/File:View_towards_Mount_Fuji_from_Arakurayama_Sengen_Park_in_Fujiyoshida,_Yamanashi,_Japan,_2024_May_-_2.jpg",
      title: "View towards Mount Fuji from Arakurayama Sengen Park in Fujiyoshida, Yamanashi, Japan, 2024 May - 2",
    },
  },
  {
    iso: 'TH',
    tagline: 'Tropische Auszeit',
    image: '/inspiration/th.webp',
    credit: {
      author: "Diego Delso",
      license: "CC BY-SA 3.0",
      licenseUrl: "https://creativecommons.org/licenses/by-sa/3.0",
      source: "https://commons.wikimedia.org/wiki/File:Templo_Phra_Si_Sanphet,_Ayutthaya,_Tailandia,_2013-08-23,_DD_17.jpg",
      title: "Templo Phra Si Sanphet, Ayutthaya, Tailandia, 2013-08-23, DD 17",
    },
  },
];

export interface InspirationItem extends Inspiration {
  beenThere: boolean;
}

/** Not yet visited first (in the curated order), visited ones last and marked. */
export function orderInspirations(list: readonly Inspiration[], visitedIso: readonly string[]): InspirationItem[] {
  const visited = new Set(visitedIso);
  const items = list.map((x) => ({ ...x, beenThere: visited.has(x.iso) }));
  return [...items.filter((x) => !x.beenThere), ...items.filter((x) => x.beenThere)];
}

/** Photo for a country (e.g. as cover of a past trip without own image). */
export const inspirationImage = (iso: string | null | undefined) => (iso ? (INSPIRATIONS.find((x) => x.iso === iso)?.image ?? null) : null);

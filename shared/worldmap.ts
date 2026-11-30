/**
 * World map ("Deine Reisewelt"): Equal Earth projection – the same formula
 * that produced public/world-110m.json (Natural Earth 1:110m, public domain,
 * Antarctica left out). Pure, so markers land exactly on the country shapes.
 */
const A1 = 1.340264;
const A2 = -0.081106;
const A3 = 0.000893;
const A4 = 0.003796;
const M = Math.sqrt(3) / 2;

export interface WorldMeta {
  width: number;
  height: number;
  /** Projected y of the northernmost point (top edge). */
  ymax: number;
  scale: number;
  /** Projected x at 180° (half width before scaling). */
  xmax: number;
}

export interface WorldCountry {
  iso: string | null;
  name: string;
  d: string;
}

export function equalEarth(lon: number, lat: number): [number, number] {
  const lam = (lon * Math.PI) / 180;
  const th = Math.asin(M * Math.sin((lat * Math.PI) / 180));
  const t2 = th * th;
  const t6 = t2 * t2 * t2;
  const x = (2 * Math.sqrt(3) * lam * Math.cos(th)) / (3 * (9 * A4 * t6 * t2 + 7 * A3 * t6 + 3 * A2 * t2 + A1));
  const y = th * (A4 * t6 * t2 + A3 * t6 + A2 * t2 + A1);
  return [x, y];
}

/** Longitude/latitude → SVG coordinates of the bundled map. */
export function toMap(meta: WorldMeta, lon: number, lat: number): [number, number] {
  const [x, y] = equalEarth(lon, lat);
  return [(x + meta.xmax) * meta.scale, (meta.ymax - y) * meta.scale];
}

/** Bounding box (with padding) around points, kept at the map's aspect ratio. */
export function focusBox(meta: WorldMeta, pts: [number, number][], minWidth = 260): [number, number, number, number] {
  if (!pts.length) return [0, 0, meta.width, meta.height];
  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  const cx = (Math.min(...xs) + Math.max(...xs)) / 2;
  const cy = (Math.min(...ys) + Math.max(...ys)) / 2;
  const ratio = meta.height / meta.width;
  let w = Math.max(minWidth, (Math.max(...xs) - Math.min(...xs)) * 1.6, ((Math.max(...ys) - Math.min(...ys)) * 1.6) / ratio);
  w = Math.min(w, meta.width);
  const h = w * ratio;
  const x = Math.min(Math.max(cx - w / 2, 0), meta.width - w);
  const y = Math.min(Math.max(cy - h / 2, 0), meta.height - h);
  return [x, y, w, h];
}

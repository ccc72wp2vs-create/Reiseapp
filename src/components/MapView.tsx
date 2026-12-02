/**
 * Lazy Leaflet map. Leaflet (JS + CSS) is only downloaded when a map is shown.
 * Stops and lines are drawn even when the base map is missing (offline, tile
 * provider blocked or slow); a notice then explains that only the background
 * is missing. Callers always keep a list view as fallback.
 */
import type * as Leaflet from 'leaflet';
import { MapPinOff, WifiOff } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { t } from '../i18n';
import { mapConfig } from '../lib/maps';
import { useOnline } from '../lib/store';
import { Skeleton, cx } from './ui';

export interface MapMarker {
  id: string;
  lat: number;
  lng: number;
  label: string;
  title: string;
  kind?: 'stop' | 'home' | 'place' | 'fav';
}
export interface MapLine {
  from: [number, number];
  to: [number, number];
  mode: 'flight' | 'boat' | 'land' | 'unknown';
}

const LINE_STYLE: Record<MapLine['mode'], Leaflet.PolylineOptions> = {
  flight: { color: '#8EA8FF', weight: 2.5, dashArray: '2 8', lineCap: 'round' },
  boat: { color: '#79AFC7', weight: 3, dashArray: '10 8', lineCap: 'round' },
  land: { color: '#F2B45A', weight: 3.5 },
  unknown: { color: '#52677D', weight: 2, dashArray: '4 6', opacity: 0.8 },
};

/** Great-circle-ish arc so flights read differently from surface legs. */
function arc(from: [number, number], to: [number, number], bend: number): [number, number][] {
  const [lat1, lng1] = from;
  const [lat2, lng2] = to;
  const mx = (lat1 + lat2) / 2;
  const my = (lng1 + lng2) / 2;
  const dx = lat2 - lat1;
  const dy = lng2 - lng1;
  const cx = mx - dy * bend;
  const cy = my + dx * bend;
  const pts: [number, number][] = [];
  for (let i = 0; i <= 24; i++) {
    const s = i / 24;
    pts.push([(1 - s) ** 2 * lat1 + 2 * (1 - s) * s * cx + s ** 2 * lat2, (1 - s) ** 2 * lng1 + 2 * (1 - s) * s * cy + s ** 2 * lng2]);
  }
  return pts;
}

/** Pixel distance under which two pins are treated as overlapping. */
const OVERLAP_PX = 34;

/**
 * Spread pins that would sit on top of each other at the current zoom
 * (e.g. two airports of the same city) on a small circle around their
 * shared spot, so every number stays visible and tappable. Exported for tests.
 */
export function spreadOffsets(points: { x: number; y: number }[], minDist = OVERLAP_PX): [number, number][] {
  const n = points.length;
  // Groups are merged transitively and again whenever a spread ring would hit
  // another pin, until no two pins are closer than `minDist`.
  const parent = points.map((_, i) => i);
  const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  const join = (a: number, b: number) => {
    parent[find(a)] = find(b);
  };
  const tooClose = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y) < minDist - 0.5;
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) if (tooClose(points[i], points[j])) join(i, j);

  let out: [number, number][] = points.map(() => [0, 0]);
  for (let round = 0; round < n; round++) {
    const groups = new Map<number, number[]>();
    points.forEach((_, i) => groups.set(find(i), [...(groups.get(find(i)) ?? []), i]));
    out = points.map(() => [0, 0]);
    for (const g of groups.values()) {
      if (g.length < 2) continue;
      // Before: each pin moved by a ring offset from its OWN spot, so pins of a
      // wider group could land on top of each other again (e.g. 1 and 5 in a
      // zoomed-out recap). Now the group sits on a ring around its centre.
      const cx = g.reduce((sum, k) => sum + points[k].x, 0) / g.length;
      const cy = g.reduce((sum, k) => sum + points[k].y, 0) / g.length;
      const r = Math.max(20, minDist / (2 * Math.sin(Math.PI / g.length)));
      const order = [...g].sort((a, b) => Math.atan2(points[a].y - cy, points[a].x - cx) - Math.atan2(points[b].y - cy, points[b].x - cx));
      order.forEach((idx, k) => {
        const a = -Math.PI / 2 + (2 * Math.PI * k) / g.length;
        out[idx] = [Math.round(cx + Math.cos(a) * r - points[idx].x), Math.round(cy + Math.sin(a) * r - points[idx].y)];
      });
    }
    const placed = points.map((p, i) => ({ x: p.x + out[i][0], y: p.y + out[i][1] }));
    let merged = false;
    for (let i = 0; i < n; i++)
      for (let j = i + 1; j < n; j++)
        if (find(i) !== find(j) && tooClose(placed[i], placed[j])) {
          join(i, j);
          merged = true;
        }
    if (!merged) break;
  }
  return out;
}

export function MapView({
  markers,
  lines = [],
  selectedId,
  onSelect,
  className,
  focusIds,
}: {
  markers: MapMarker[];
  lines?: MapLine[];
  selectedId?: string | null;
  onSelect?: (id: string) => void;
  className?: string;
  /** Marker IDs used to fit the initial view (defaults to all). */
  focusIds?: string[];
}) {
  const online = useOnline();
  const el = useRef<HTMLDivElement>(null);
  const mapRef = useRef<Leaflet.Map | null>(null);
  const layerRef = useRef<Leaflet.LayerGroup | null>(null);
  const LRef = useRef<typeof Leaflet | null>(null);
  const [ready, setReady] = useState(false);
  /** Leaflet itself could not be loaded (offline before it was ever cached). */
  const [libFailed, setLibFailed] = useState(false);
  /** No base-map tile has loaded (yet): failed, blocked or far too slow. */
  const [tilesMissing, setTilesMissing] = useState(false);
  /** At least one base-map tile is on screen (offline: from the browser cache). */
  const [tilesShown, setTilesShown] = useState(false);
  const [zoomTick, setZoomTick] = useState(0);
  const refit = useRef<(() => void) | null>(null);
  /** Someone panned the map themselves: stop re-fitting it. */
  const touched = useRef(false);
  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;

  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let ro: ResizeObserver | undefined;
    void (async () => {
      const [L] = await Promise.all([import('leaflet'), import('leaflet/dist/leaflet.css')]);
      if (cancelled || !el.current) return;
      LRef.current = L;
      const map = L.map(el.current, { zoomControl: true, attributionControl: true, scrollWheelZoom: false, tap: true } as Leaflet.MapOptions);
      let loaded = 0;
      let errors = 0;
      // Before: the notice needed more than 6 failed tiles. A small map only
      // requests about 6, and blocked requests may never fail at all – the map
      // then stayed an empty grey box without any explanation.
      L.tileLayer(mapConfig.tileUrl, { attribution: mapConfig.attribution, maxZoom: mapConfig.maxZoom, crossOrigin: true })
        .on('tileerror', () => {
          errors++;
          if (!loaded && errors >= 2) setTilesMissing(true);
        })
        .on('tileload', () => {
          loaded++;
          setTilesMissing(false);
          setTilesShown(true);
        })
        .addTo(map);
      timer = setTimeout(() => {
        if (!cancelled && !loaded) setTilesMissing(true);
      }, 6000);
      layerRef.current = L.layerGroup().addTo(map);
      map.setView([20, 100], 3);
      map.on('zoomend', () => setZoomTick((n) => n + 1));
      // Height in dvh changes with the Safari toolbar: keep the size in sync and,
      // until someone pans the map themselves, keep all stops in view.
      map.on('dragstart', () => (touched.current = true));
      if (typeof ResizeObserver !== 'undefined') {
        ro = new ResizeObserver(() => {
          const m = mapRef.current;
          if (!m) return;
          m.invalidateSize();
          if (!touched.current) refit.current?.();
        });
        ro.observe(el.current);
      }
      mapRef.current = map;
      setReady(true);
    })().catch(() => {
      if (!cancelled) setLibFailed(true);
    });
    return () => {
      cancelled = true;
      clearTimeout(timer);
      ro?.disconnect();
      mapRef.current?.remove();
      mapRef.current = null;
      layerRef.current = null;
      setReady(false);
    };
  }, []);

  // Draw markers & lines (pins that would overlap at this zoom are spread out)
  useEffect(() => {
    const L = LRef.current;
    const map = mapRef.current;
    const layer = layerRef.current;
    if (!ready || !L || !map || !layer) return;
    layer.clearLayers();
    lines.forEach((ln, i) => {
      const pts = ln.mode === 'flight' ? arc(ln.from, ln.to, i % 2 ? 0.18 : -0.18) : [ln.from, ln.to];
      L.polyline(pts, LINE_STYLE[ln.mode]).addTo(layer);
    });
    const offsets = spreadOffsets(markers.map((m) => map.latLngToLayerPoint([m.lat, m.lng])));
    markers.forEach((m, i) => {
      const cls = ['travio-pin', m.kind === 'home' && 'is-home', m.kind === 'place' && 'is-place', m.kind === 'fav' && 'is-place is-fav', m.id === selectedId && 'is-active']
        .filter(Boolean)
        .join(' ');
      const [dx, dy] = offsets[i];
      const icon = L.divIcon({ className: '', html: `<div class="${cls}">${m.label}</div>`, iconSize: [32, 32], iconAnchor: [16 - dx, 16 - dy] });
      L.marker([m.lat, m.lng], { icon, title: m.title, alt: m.title, keyboard: true, riseOnHover: true })
        .on('click', () => onSelectRef.current?.(m.id))
        .addTo(layer);
    });
  }, [ready, markers, lines, selectedId, zoomTick]);

  // Fit bounds when the set of markers changes
  const fitKey = (focusIds ?? markers.map((m) => m.id)).join(',');
  useEffect(() => {
    const L = LRef.current;
    const map = mapRef.current;
    if (!ready || !L || !map) return;
    const pts = markers.filter((m) => !focusIds || focusIds.includes(m.id)).map((m) => [m.lat, m.lng] as [number, number]);
    const fit = () => {
      if (pts.length === 1) map.setView(pts[0], 12, { animate: false });
      else if (pts.length > 1) map.fitBounds(L.latLngBounds(pts), { padding: [36, 36], animate: false });
    };
    refit.current = fit;
    fit();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, fitKey]);

  const notice = !online ? (tilesShown ? t.explore.mapOfflineCached : t.explore.mapOfflineBase) : tilesMissing ? t.explore.mapBaseMissing : null;
  if (libFailed) {
    return (
      <div className={cx('grid place-items-center rounded-[1.5rem] border border-line bg-surface p-6 text-center', className)}>
        <div>
          {online ? <MapPinOff className="mx-auto text-text-3" /> : <WifiOff className="mx-auto text-text-3" />}
          <p className="mt-3 text-[14px] text-text-2">{online ? t.explore.mapUnavailable : t.explore.mapOfflineHint}</p>
        </div>
      </div>
    );
  }

  return (
    <div>
      <div className={cx('relative isolate overflow-hidden rounded-[1.5rem] border border-line', className)} data-basemap={tilesShown && !tilesMissing ? 'ok' : 'missing'}>
        <div ref={el} className="travio-map absolute inset-0" />
        {!ready && <Skeleton className="absolute inset-0 rounded-none" />}
      </div>
      {/* Before: the notice floated over the top of the map and could hide a stop
          (marker 5 in the dark recap). It now sits right below the map, so stops,
          zoom and attribution stay free and the map keeps its zoom. */}
      {ready && notice && (
        <p role="status" className="mt-2 flex items-start gap-2 px-1 text-[13px] leading-snug text-text-2">
          {online ? <MapPinOff size={15} className="mt-0.5 shrink-0 text-text-3" /> : <WifiOff size={15} className="mt-0.5 shrink-0 text-text-3" />}
          <span>{notice}</span>
        </p>
      )}
    </div>
  );
}

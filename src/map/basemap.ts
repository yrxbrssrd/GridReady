import type { FeatureCollection } from 'geojson';
import type { LayerSpecification, Map as MlMap, SourceSpecification, StyleSpecification } from 'maplibre-gl';
import districtsJson from './hk-districts.json';
import outlineJson from './hk-outline.json';
import { LABEL_FONT, setPaint } from './layers';

/** One `kind: 'land'` MultiPolygon and one `kind: 'sea'` Polygon (sea mask, islands as holes). */
const hkOutline = outlineJson as unknown as FeatureCollection;
/** 18 district MultiPolygons plus 18 label Points, each with `name`. Boundaries extend over the sea. */
const hkDistricts = districtsJson as unknown as FeatureCollection;

export type Basemap = 'dark' | 'streets' | 'satellite';

export const CARTO_GLYPHS = 'https://tiles.basemaps.cartocdn.com/fonts/{fontstack}/{range}.pbf';

const STYLE_URL: Record<Exclude<Basemap, 'satellite'>, string> = {
  dark: 'https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json',
  // Dark streets: the same Dark Matter vector tiles, tuned so roads and street names read clearly.
  streets: 'https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json',
};

const SATELLITE_STYLE: StyleSpecification = {
  version: 8,
  name: 'grid-satellite',
  sources: {
    esri: {
      type: 'raster',
      tiles: ['https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'],
      tileSize: 256,
      maxzoom: 19,
      attribution: 'Esri, Maxar, Earthstar Geographics',
    },
  },
  layers: [
    { id: 'background', type: 'background', paint: { 'background-color': '#0d0f12' } },
    { id: 'satellite', type: 'raster', source: 'esri', paint: { 'raster-brightness-max': 0.62, 'raster-saturation': -0.45 } },
  ],
};

/* ---------- style JSON prefetch ---------- */

const styleCache = new Map<Basemap, Promise<StyleSpecification>>();

/** Style JSON for a basemap. Fetched once and shared; the dark style starts downloading at module load. */
export function fetchBasemapStyle(basemap: Basemap): Promise<StyleSpecification> {
  let p = styleCache.get(basemap);
  if (!p) {
    p =
      basemap === 'satellite'
        ? Promise.resolve(SATELLITE_STYLE)
        : fetch(STYLE_URL[basemap]).then((r) => {
            if (!r.ok) throw new Error(`HTTP ${r.status}`);
            return r.json() as Promise<StyleSpecification>;
          });
    // A failed fetch may succeed on the next basemap switch.
    p.catch(() => styleCache.delete(basemap));
    styleCache.set(basemap, p);
  }
  return p;
}

if (typeof window !== 'undefined' && typeof fetch === 'function') void fetchBasemapStyle('dark').catch(() => undefined);

/* ---------- the base style: offline HK outline, drawn immediately ---------- */

const FALLBACK_LAND = '#1a1d22';
const FALLBACK_SEA = '#0a0b0e';

/** The offline outline, treated as the first "basemap" so a real one can crossfade over it. */
export const FALLBACK_BASEMAP: AddedBasemap = { layers: ['fb-background', 'fb-sea', 'fb-coast'], sources: ['hk-outline'] };

/** Empty source that anchor layers use. Anchors split the stack into basemap / overlay / labels. */
const ANCHOR_SRC = 'gm-anchor';
/** Basemap fills and lines go below this; district and grid layers go above it. */
export const ANCHOR_BASE = 'gm-anchor-base';
/** Grid geometry goes below this; basemap labels go above it. */
export const ANCHOR_LABELS = 'gm-anchor-labels';

/**
 * The map's only `setStyle`: bundled HK land/sea outline plus two empty anchor layers. It needs no network,
 * so the grid can draw on the first frame. Real basemaps are added on top of it later (see `addBasemap`).
 */
export function baseStyle(reducedMotion: boolean): StyleSpecification {
  return {
    version: 8,
    name: 'grid-base',
    glyphs: CARTO_GLYPHS,
    transition: { duration: reducedMotion ? 0 : 300, delay: 0 },
    sources: {
      'hk-outline': { type: 'geojson', data: hkOutline },
      [ANCHOR_SRC]: { type: 'geojson', data: { type: 'FeatureCollection', features: [] } },
    },
    layers: [
      { id: 'fb-background', type: 'background', paint: { 'background-color': FALLBACK_LAND } },
      { id: 'fb-sea', type: 'fill', source: 'hk-outline', filter: ['==', ['get', 'kind'], 'sea'], paint: { 'fill-color': FALLBACK_SEA } },
      {
        id: 'fb-coast',
        type: 'line',
        source: 'hk-outline',
        filter: ['==', ['get', 'kind'], 'land'],
        paint: { 'line-color': '#333941', 'line-width': ['interpolate', ['linear'], ['zoom'], 9, 0.6, 13, 1.2] },
      },
      { id: ANCHOR_BASE, type: 'line', source: ANCHOR_SRC },
      { id: ANCHOR_LABELS, type: 'symbol', source: ANCHOR_SRC },
    ],
  };
}

/* ---------- adding a real basemap under the live grid ---------- */

/** Paint overrides on CARTO Dark Matter: neutral greys from memory/design.md, land a step above sea. */
const DARK_TUNING: Record<string, Record<string, string>> = {
  background: { 'background-color': '#1a1d22' },
  landcover: { 'fill-color': '#181b20' },
  park_national_park: { 'fill-color': '#181b20' },
  park_nature_reserve: { 'fill-color': '#181b20' },
  landuse: { 'fill-color': '#1b1e23' },
  water: { 'fill-color': '#0a0b0e' },
  waterway: { 'line-color': '#14181d' },
  road_mot_fill_noramp: { 'line-color': '#3a4048' },
  road_mot_fill_ramp: { 'line-color': '#3a4048' },
  road_trunk_fill_noramp: { 'line-color': '#353a42' },
  road_trunk_fill_ramp: { 'line-color': '#353a42' },
  road_pri_fill_noramp: { 'line-color': '#2f343b' },
  road_pri_fill_ramp: { 'line-color': '#2f343b' },
  road_sec_fill_noramp: { 'line-color': '#2a2e34' },
  road_minor_fill: { 'line-color': '#24282d' },
  bridge_mot_fill: { 'line-color': '#3a4048' },
  bridge_trunk_fill: { 'line-color': '#353a42' },
  bridge_pri_fill: { 'line-color': '#2f343b' },
  rail: { 'line-color': '#2a2e34' },
  place_suburbs: { 'text-color': '#4f565e' },
  place_villages: { 'text-color': '#4f565e' },
  place_hamlet: { 'text-color': '#454b53' },
  place_town: { 'text-color': '#8a929b' },
  place_city_r6: { 'text-color': '#8a929b' },
  place_city_r5: { 'text-color': '#a3abb4' },
  watername_sea: { 'text-color': '#4a525b' },
  watername_ocean: { 'text-color': '#4a525b' },
  roadname_major: { 'text-color': '#5f6770' },
  roadname_pri: { 'text-color': '#5f6770' },
  roadname_sec: { 'text-color': '#5f6770' },
  roadname_minor: { 'text-color': '#5f6770' },
};

/** Dark streets: Dark Matter with roads, buildings and street names lifted for street-level reading. */
const STREETS_TUNING: Record<string, Record<string, string>> = {
  ...DARK_TUNING,
  building: { 'fill-color': '#22262c' },
  road_mot_fill_noramp: { 'line-color': '#6b6250' },
  road_mot_fill_ramp: { 'line-color': '#6b6250' },
  road_trunk_fill_noramp: { 'line-color': '#5e584b' },
  road_trunk_fill_ramp: { 'line-color': '#5e584b' },
  road_pri_fill_noramp: { 'line-color': '#4d525a' },
  road_pri_fill_ramp: { 'line-color': '#4d525a' },
  road_sec_fill_noramp: { 'line-color': '#41464d' },
  road_minor_fill: { 'line-color': '#363a40' },
  bridge_mot_fill: { 'line-color': '#6b6250' },
  bridge_trunk_fill: { 'line-color': '#5e584b' },
  bridge_pri_fill: { 'line-color': '#4d525a' },
  rail: { 'line-color': '#44494f' },
  place_suburbs: { 'text-color': '#7d858e' },
  place_villages: { 'text-color': '#6f777f' },
  roadname_major: { 'text-color': '#9aa2ab' },
  roadname_pri: { 'text-color': '#8a929b' },
  roadname_sec: { 'text-color': '#7d858e' },
  roadname_minor: { 'text-color': '#6f777f' },
};

export interface AddedBasemap {
  /** Layer ids, bottom to top. */
  layers: string[];
  sources: string[];
}

/**
 * Adds a basemap's sources and layers into the live map, below `below` (the previous basemap, so it can
 * fade out on top) or the anchors. Ids are prefixed, so two basemaps can coexist during a crossfade.
 * Sprite icons are dropped (CARTO only uses them for small city dots), so no sprite request is needed.
 */
export function addBasemap(map: MlMap, basemap: Basemap, style: StyleSpecification, prefix: string, below: AddedBasemap | null): AddedBasemap {
  const sources: string[] = [];
  for (const [id, spec] of Object.entries(style.sources)) {
    map.addSource(prefix + id, spec as SourceSpecification);
    sources.push(prefix + id);
  }
  const firstOf = (symbol: boolean) => below?.layers.find((id) => map.getLayer(id) && (map.getLayer(id)!.type === 'symbol') === symbol);
  const baseBefore = firstOf(false) ?? ANCHOR_BASE;
  const labelBefore = firstOf(true) ?? ANCHOR_LABELS;
  const tuning = basemap === 'dark' ? DARK_TUNING : basemap === 'streets' ? STREETS_TUNING : {};
  const layers: string[] = [];
  for (const src of style.layers) {
    const layer = { ...src, id: prefix + src.id } as Record<string, unknown> & { id: string; type: string };
    if ('source' in src && typeof src.source === 'string') layer.source = prefix + src.source;
    const layout = layer.layout as Record<string, unknown> | undefined;
    if (layout && 'icon-image' in layout) {
      const { ['icon-image']: _drop, ...rest } = layout;
      layer.layout = rest;
    }
    const t = tuning[src.id];
    if (t) layer.paint = { ...((layer.paint as object | undefined) ?? {}), ...t };
    map.addLayer(layer as unknown as LayerSpecification, layer.type === 'symbol' ? labelBefore : baseBefore);
    layers.push(layer.id);
  }
  return { layers, sources };
}

/** Id of the basemap's water fill, if it has one (the district boundary line goes under it). */
export function waterLayer(added: AddedBasemap): string | undefined {
  return added.layers.find((id) => id === 'fb-sea' || /:water$/.test(id));
}

const OPACITY_PROPS: Record<string, string[]> = {
  background: ['background-opacity'],
  fill: ['fill-opacity'],
  line: ['line-opacity'],
  symbol: ['text-opacity', 'icon-opacity'],
  raster: ['raster-opacity'],
  circle: ['circle-opacity', 'circle-stroke-opacity'],
  'fill-extrusion': ['fill-extrusion-opacity'],
  heatmap: ['heatmap-opacity'],
};

/** Fades layers to transparent (a GPU-side paint transition, no per-frame JS), then removes them. */
export function fadeOutAndRemove(map: MlMap, old: AddedBasemap, durationMs: number): void {
  for (const id of old.layers) {
    const type = map.getLayer(id)?.type;
    for (const prop of OPACITY_PROPS[type ?? ''] ?? []) {
      setPaint(map, id, `${prop}-transition`, { duration: durationMs, delay: 0 });
      setPaint(map, id, prop, 0);
    }
  }
  setTimeout(() => {
    if (!map.style) return;
    for (const id of old.layers) if (map.getLayer(id)) map.removeLayer(id);
    for (const id of old.sources) if (map.getSource(id)) map.removeSource(id);
  }, durationMs + 50);
}

/** Resolves when every listed source has loaded its visible tiles, or after timeoutMs. */
export function whenSourcesLoaded(map: MlMap, sources: string[], timeoutMs: number): Promise<void> {
  return new Promise((resolve) => {
    const loaded = () => sources.every((id) => !map.getSource(id) || map.isSourceLoaded(id));
    const cleanup = () => {
      clearTimeout(timer);
      map.off('sourcedata', check);
      map.off('idle', check);
    };
    const check = () => {
      if (!loaded()) return;
      cleanup();
      resolve();
    };
    const timer = setTimeout(() => {
      cleanup();
      resolve();
    }, timeoutMs);
    map.on('sourcedata', check);
    map.on('idle', check);
  });
}

/* ---------- district boundaries ---------- */

const DISTRICT_SRC = 'hk-districts';
export const DISTRICT_LINE = 'hk-district-line';
export const DISTRICT_LABEL = 'hk-district-label';

/**
 * Subtle district boundaries and names, added once. Boundaries also run over the sea, so the line layer sits
 * below the basemap's water fill (see `styleDistricts`), which hides the sea parts.
 */
export function addDistricts(map: MlMap): void {
  map.addSource(DISTRICT_SRC, { type: 'geojson', data: hkDistricts });
  map.addLayer(
    {
      id: DISTRICT_LINE,
      type: 'line',
      source: DISTRICT_SRC,
      filter: ['==', ['geometry-type'], 'Polygon'],
      paint: {
        'line-color': '#3a4048',
        'line-width': ['interpolate', ['linear'], ['zoom'], 9, 0.5, 13, 1],
        'line-dasharray': [4, 3],
      },
    },
    'fb-sea',
  );
  map.addLayer(
    {
      id: DISTRICT_LABEL,
      type: 'symbol',
      source: DISTRICT_SRC,
      filter: ['==', ['geometry-type'], 'Point'],
      minzoom: 9,
      maxzoom: 12.5,
      layout: {
        'text-field': ['upcase', ['get', 'name']],
        'text-font': LABEL_FONT,
        'text-size': ['interpolate', ['linear'], ['zoom'], 9, 9, 12, 11],
        'text-letter-spacing': 0.12,
        'text-max-width': 7,
        'text-optional': true,
      },
      paint: { 'text-color': '#5f6770', 'text-halo-color': '#0d0f12', 'text-halo-width': 1 },
    },
    ANCHOR_LABELS,
  );
}

/** Moves the boundary line under the current water layer and recolours boundaries for the basemap. */
export function styleDistricts(map: MlMap, basemap: Basemap | 'fallback', water: string | undefined): void {
  if (!map.getLayer(DISTRICT_LINE)) return;
  map.moveLayer(DISTRICT_LINE, water && map.getLayer(water) ? water : ANCHOR_BASE);
  const satellite = basemap === 'satellite';
  map.setPaintProperty(DISTRICT_LINE, 'line-color', satellite ? 'rgba(214,219,225,0.35)' : '#3a4048');
  map.setPaintProperty(DISTRICT_LABEL, 'text-color', satellite ? '#c3c9d0' : '#5f6770');
  map.setPaintProperty(DISTRICT_LABEL, 'text-halo-color', '#0d0f12');
}

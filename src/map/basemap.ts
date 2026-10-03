import type { FeatureCollection } from 'geojson';
import type { LayerSpecification, Map as MlMap, StyleSpecification } from 'maplibre-gl';
import districtsJson from './hk-districts.json';
import outlineJson from './hk-outline.json';
import { LABEL_FONT } from './layers';

/** One `kind: 'land'` MultiPolygon and one `kind: 'sea'` Polygon (sea mask, islands as holes). */
const hkOutline = outlineJson as unknown as FeatureCollection;
/** 18 district MultiPolygons plus 18 label Points, each with `name`. Boundaries extend over the sea. */
const hkDistricts = districtsJson as unknown as FeatureCollection;

export type Basemap = 'dark' | 'streets' | 'satellite';

const CARTO_GLYPHS = 'https://tiles.basemaps.cartocdn.com/fonts/{fontstack}/{range}.pbf';

const STYLE_URL: Record<Exclude<Basemap, 'satellite'>, string> = {
  dark: 'https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json',
  streets: 'https://basemaps.cartocdn.com/gl/voyager-gl-style/style.json',
};

const SATELLITE_STYLE: StyleSpecification = {
  version: 8,
  name: 'grid-satellite',
  glyphs: CARTO_GLYPHS,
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
    { id: 'background', type: 'background', paint: { 'background-color': '#05080b' } },
    { id: 'satellite', type: 'raster', source: 'esri', paint: { 'raster-brightness-max': 0.7, 'raster-saturation': -0.25 } },
  ],
};

export function styleFor(basemap: Basemap): string | StyleSpecification {
  return basemap === 'satellite' ? SATELLITE_STYLE : STYLE_URL[basemap];
}

const FALLBACK_LAND = '#161c24';
const FALLBACK_SEA = '#0a1016';

/** Offline style: bundled HK land and sea mask, no network. No glyphs, so no labels. */
export const FALLBACK_STYLE: StyleSpecification = {
  version: 8,
  name: 'grid-fallback',
  sources: { 'hk-outline': { type: 'geojson', data: hkOutline } },
  layers: [
    { id: 'background', type: 'background', paint: { 'background-color': FALLBACK_LAND } },
    { id: 'hk-sea', type: 'fill', source: 'hk-outline', filter: ['==', ['get', 'kind'], 'sea'], paint: { 'fill-color': FALLBACK_SEA } },
    {
      id: 'hk-coast',
      type: 'line',
      source: 'hk-outline',
      filter: ['==', ['get', 'kind'], 'land'],
      paint: { 'line-color': '#34465a', 'line-width': ['interpolate', ['linear'], ['zoom'], 9, 0.6, 13, 1.4] },
    },
  ],
};

/** Paint overrides that make the CARTO Dark Matter basemap read clearly under the grid. */
const DARK_TUNING: Array<[string, Parameters<MlMap['setPaintProperty']>[1], string]> = [
  // Land (background) a touch lighter than the stock style, sea darker, so the coastline reads at a glance.
  ['background', 'background-color', '#1b2129'],
  ['landcover', 'fill-color', '#171d23'],
  ['park_national_park', 'fill-color', '#161c22'],
  ['park_nature_reserve', 'fill-color', '#161c22'],
  ['landuse', 'fill-color', '#1a2028'],
  ['water', 'fill-color', '#080d12'],
  ['waterway', 'line-color', '#14202b'],
  ['road_mot_fill_noramp', 'line-color', '#4a5466'],
  ['road_mot_fill_ramp', 'line-color', '#4a5466'],
  ['road_trunk_fill_noramp', 'line-color', '#444d5e'],
  ['road_trunk_fill_ramp', 'line-color', '#444d5e'],
  ['road_pri_fill_noramp', 'line-color', '#3c4454'],
  ['road_pri_fill_ramp', 'line-color', '#3c4454'],
  ['road_sec_fill_noramp', 'line-color', '#333a48'],
  ['road_minor_fill', 'line-color', '#2b313d'],
  ['bridge_mot_fill', 'line-color', '#4a5466'],
  ['bridge_trunk_fill', 'line-color', '#444d5e'],
  ['bridge_pri_fill', 'line-color', '#3c4454'],
  ['rail', 'line-color', '#2e3542'],
  ['place_suburbs', 'text-color', '#8d99a8'],
  ['place_villages', 'text-color', '#9aa5b3'],
  ['place_hamlet', 'text-color', '#8a94a1'],
  ['place_town', 'text-color', '#d4dbe8'],
  ['place_city_r6', 'text-color', '#c3ccd6'],
  ['place_city_r5', 'text-color', '#dde7ef'],
  ['watername_sea', 'text-color', '#5b7183'],
  ['watername_ocean', 'text-color', '#6d8394'],
  ['roadname_major', 'text-color', '#7d8794'],
  ['roadname_pri', 'text-color', '#9ea6b0'],
];

export function tuneBasemap(map: MlMap, basemap: Basemap): void {
  if (basemap !== 'dark') return;
  for (const [layer, prop, value] of DARK_TUNING) {
    if (map.getLayer(layer)) map.setPaintProperty(layer, prop, value);
  }
}

/** First label layer of the basemap: the grid draws below it. */
export function firstLabelLayerId(map: MlMap): string | undefined {
  return map.getStyle().layers.find((l) => l.type === 'symbol')?.id;
}

const DISTRICT_SRC = 'hk-districts';

/**
 * Subtle district boundaries and names. Boundaries also run over the sea, so the line layer goes
 * below the basemap's water fill (or the fallback sea mask), which hides the sea parts.
 */
export function addDistricts(map: MlMap, basemap: Basemap | 'fallback', labelsBeforeId: string | undefined): void {
  map.addSource(DISTRICT_SRC, { type: 'geojson', data: hkDistricts });
  const satellite = basemap === 'satellite';
  const lineBefore = ['water', 'hk-sea'].find((id) => map.getLayer(id)) ?? labelsBeforeId;
  const light = basemap === 'streets';
  const line: LayerSpecification = {
    id: 'hk-district-line',
    type: 'line',
    source: DISTRICT_SRC,
    filter: ['==', ['geometry-type'], 'Polygon'],
    paint: {
      'line-color': light ? 'rgba(70,90,120,0.45)' : satellite ? 'rgba(255,255,255,0.28)' : 'rgba(150,175,205,0.32)',
      'line-width': ['interpolate', ['linear'], ['zoom'], 9, 0.7, 13, 1.4],
      'line-dasharray': [3, 2],
    },
  };
  map.addLayer(line, lineBefore);
  if (basemap === 'fallback') return;
  const label: LayerSpecification = {
    id: 'hk-district-label',
    type: 'symbol',
    source: DISTRICT_SRC,
    filter: ['==', ['geometry-type'], 'Point'],
    minzoom: 9,
    maxzoom: 12.5,
    layout: {
      'text-field': ['upcase', ['get', 'name']],
      'text-font': LABEL_FONT,
      'text-size': ['interpolate', ['linear'], ['zoom'], 9, 9, 12, 12],
      'text-letter-spacing': 0.18,
      'text-max-width': 7,
      'text-optional': true,
    },
    paint: {
      'text-color': light ? 'rgba(60,80,110,0.7)' : satellite ? 'rgba(255,255,255,0.8)' : 'rgba(160,182,206,0.6)',
      'text-halo-color': light ? 'rgba(255,255,255,0.8)' : 'rgba(5,8,11,0.85)',
      'text-halo-width': 1.2,
    },
  };
  map.addLayer(label, labelsBeforeId);
}

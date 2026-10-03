import type { FeatureCollection } from 'geojson';
import type { Map as MlMap } from 'maplibre-gl';

/**
 * Neighbouring grids, drawn in grey and never simulated: Shenzhen (China Southern Grid), HK Electric
 * (Hong Kong Island, Lamma) and the 400kV ties from CLP into Shenzhen. Built by scripts/build-context.mjs.
 */
interface ContextData {
  lines: FeatureCollection;
  points: FeatureCollection;
}

const SRC_LINES = 'context-lines';
const SRC_POINTS = 'context-points';
export const CONTEXT_LAYERS = ['context-line', 'context-tie', 'context-point', 'context-label'];

const GREY = '#59606a';
const GREY_TEXT = '#6b737c';
const LABEL_FONT = ['Open Sans Regular'];

/** Loaded after first paint so the 370 KB file never delays the grid. */
let pending: Promise<ContextData> | null = null;
function load(): Promise<ContextData> {
  pending ??= import('./context.json').then((m) => m.default as unknown as ContextData);
  return pending;
}

/** Adds the context layers below `beforeId` (the grid), once the data is loaded. */
export async function addContextLayers(map: MlMap, beforeId: string, withLabels: boolean): Promise<void> {
  const data = await load();
  if (!map.getStyle() || map.getSource(SRC_LINES)) return;
  map.addSource(SRC_LINES, { type: 'geojson', data: data.lines });
  map.addSource(SRC_POINTS, { type: 'geojson', data: data.points });
  const width = (z9: number, z13: number) => ['interpolate', ['linear'], ['zoom'], 9, z9, 13, z13];
  map.addLayer(
    {
      id: 'context-line',
      type: 'line',
      source: SRC_LINES,
      filter: ['!=', ['get', 'region'], 'tie'],
      layout: { 'line-join': 'round', 'line-cap': 'round' },
      paint: {
        'line-color': GREY,
        // Zoom must be the outer expression (MapLibre rule); voltage picks the width at each stop.
        'line-width': [
          'interpolate', ['linear'], ['zoom'],
          9, ['match', ['get', 'kv'], [500, 400], 1.4, 220, 0.9, 0.55],
          13, ['match', ['get', 'kv'], [500, 400], 2.2, 220, 1.4, 0.9],
        ],
        'line-opacity': 0.85,
      },
    },
    beforeId,
  );
  map.addLayer(
    {
      id: 'context-tie',
      type: 'line',
      source: SRC_LINES,
      filter: ['==', ['get', 'region'], 'tie'],
      layout: { 'line-join': 'round' },
      paint: { 'line-color': '#7d858e', 'line-width': width(1.4, 2.2) as never, 'line-dasharray': [3, 2], 'line-opacity': 0.9 },
    },
    beforeId,
  );
  map.addLayer(
    {
      id: 'context-point',
      type: 'circle',
      source: SRC_POINTS,
      paint: {
        'circle-color': ['case', ['==', ['get', 'kind'], 'plant'], '#6b737c', GREY],
        'circle-radius': ['interpolate', ['linear'], ['zoom'], 9, ['case', ['==', ['get', 'kind'], 'plant'], 3.5, ['>=', ['get', 'kv'], 220], 2.2, 1.4], 13, ['case', ['==', ['get', 'kind'], 'plant'], 6, ['>=', ['get', 'kv'], 220], 4, 2.5]],
        'circle-stroke-color': '#0d0f12',
        'circle-stroke-width': 1,
        'circle-opacity': 0.85,
        'circle-pitch-alignment': 'viewport',
      },
    },
    beforeId,
  );
  if (!withLabels) return;
  map.addLayer(
    {
      id: 'context-label',
      type: 'symbol',
      source: SRC_POINTS,
      filter: ['any', ['==', ['get', 'kind'], 'plant'], ['>=', ['get', 'kv'], 275]],
      minzoom: 10,
      layout: {
        'text-field': ['coalesce', ['get', 'name'], ''],
        'text-font': LABEL_FONT,
        'text-size': 10,
        'text-offset': [0, 0.9],
        'text-anchor': 'top',
        'text-max-width': 9,
        'text-optional': true,
      },
      paint: { 'text-color': GREY_TEXT, 'text-halo-color': '#0d0f12', 'text-halo-width': 1 },
    },
    beforeId,
  );
}

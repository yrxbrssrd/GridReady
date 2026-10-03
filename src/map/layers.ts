import type {
  ExpressionSpecification,
  GeoJSONSourceSpecification,
  LayerSpecification,
  Map as MlMap,
} from 'maplibre-gl';
import type { Feature, FeatureCollection, LineString, Point } from 'geojson';
import type { GridModel, GridNode, LngLat } from '../types/grid';
import { NEUTRAL_COLOR, UTILIZATION_COLOR_STOPS } from './geo';

export { buildDcLinks } from './links';

/** Tokens from memory/design.md. */
export const COLOR = {
  bg: '#0d0f12',
  panel: '#14171b',
  line: '#262b31',
  text: '#d6dbe1',
  muted: '#8a929b',
  dim: '#5f6770',
  accent: '#4c9eff',
  /** Fixes proposed by GridReady, once applied: blue with a glow. */
  upgrade: '#3d9bff',
  warn: '#d29922',
  bad: '#f85149',
} as const;

export const INITIAL_BOUNDS: [LngLat, LngLat] = [
  [113.82, 22.19],
  [114.42, 22.57],
];

/**
 * CARTO's glyph server has no IBM Plex. Open Sans Semibold is the cleanest compact face it serves;
 * Noto Sans covers anything Open Sans lacks.
 */
export const LABEL_FONT = ['Open Sans Semibold', 'Noto Sans Regular'];

export const SRC_LINES = 'grid-lines';
export const SRC_NODES = 'grid-nodes';
export const SRC_DC_LINKS = 'grid-dc-links';

export const LAYER = {
  lineHalo: 'grid-line-halo',
  nodeHalo: 'grid-node-halo',
  lineSelect: 'grid-line-select',
  line: 'grid-line',
  linePlanned: 'grid-line-planned',
  lineBlink: 'grid-line-blink',
  lineHit: 'grid-line-hit',
  dcLink: 'grid-dc-link',
  nodeSelect: 'grid-node-select',
  node: 'grid-node',
  nodePlanned: 'grid-node-planned',
  nodeBlink: 'grid-node-blink',
  lineUpgrade: 'grid-line-upgrade',
  lineUpgradeGlow: 'grid-line-upgrade-glow',
  nodeUpgrade: 'grid-node-upgrade',
  nodeUpgradeGlow: 'grid-node-upgrade-glow',
  labelMajor: 'grid-node-label-major',
  labelMinor: 'grid-node-label-minor',
} as const;

/** Layers whose whole-layer opacity the blink animation drives (a constant, so no bucket rebuild). */
export const BLINK_LAYERS = {
  line: [LAYER.lineBlink],
  node: [LAYER.nodeBlink],
} as const;

export const NODE_HIT_LAYERS = [LAYER.node, LAYER.nodePlanned];
export const LINE_HIT_LAYERS = [LAYER.lineHit];

/* ---------- static geometry ---------- */

export interface GridGeometry {
  lines: FeatureCollection<LineString>;
  nodes: FeatureCollection<Point>;
  /** element id -> numeric feature id, per source. */
  lineIds: Map<string, number>;
  nodeIds: Map<string, number>;
  nodeById: Map<string, GridNode>;
}

/** Radius in px at city zoom (11). Compact: 400kV substations 4.5, 132kV about 3. */
function nodeRadius(node: GridNode, maxSubstationMw: number): number {
  if (node.kind === 'plant') return 6;
  if (node.kind === 'import') return 5.5;
  const base = node.voltageKv === 400 ? 4.5 : 3;
  const scale = 0.9 + 0.2 * Math.min(1, node.capacityMw / Math.max(1, maxSubstationMw));
  return base * scale;
}

export function buildGridGeometry(grid: GridModel): GridGeometry {
  const nodeById = new Map(grid.nodes.map((n) => [n.id, n]));
  const nodeIds = new Map<string, number>();
  const lineIds = new Map<string, number>();
  const maxMw = (kv: number) =>
    Math.max(1, ...grid.nodes.filter((n) => n.kind === 'substation' && n.voltageKv === kv).map((n) => n.capacityMw));
  const maxByKv = { 400: maxMw(400), 132: maxMw(132) };

  const nodes: Feature<Point>[] = grid.nodes.map((node, i) => {
    nodeIds.set(node.id, i);
    return {
      type: 'Feature',
      id: i,
      geometry: { type: 'Point', coordinates: node.lngLat },
      properties: {
        id: node.id,
        name: node.name,
        kind: node.kind,
        kv: node.voltageKv,
        planned: node.planned === true,
        major: node.kind !== 'substation' || node.voltageKv === 400,
        r: nodeRadius(node, maxByKv[node.voltageKv]),
      },
    };
  });

  const lines: Feature<LineString>[] = [];
  grid.lines.forEach((line, i) => {
    const a = nodeById.get(line.from);
    const b = nodeById.get(line.to);
    const coords = line.path && line.path.length >= 2 ? line.path : a && b ? [a.lngLat, b.lngLat] : null;
    if (!coords) return;
    lineIds.set(line.id, i);
    lines.push({
      type: 'Feature',
      id: i,
      geometry: { type: 'LineString', coordinates: coords },
      properties: { id: line.id, kv: line.voltageKv, planned: line.planned === true },
    });
  });

  return {
    lines: { type: 'FeatureCollection', features: lines },
    nodes: { type: 'FeatureCollection', features: nodes },
    lineIds,
    nodeIds,
    nodeById,
  };
}

/* ---------- paint expressions ---------- */

const U: ExpressionSpecification = ['number', ['feature-state', 'u'], -1];

export const utilColor: ExpressionSpecification = [
  'case',
  ['<', U, 0],
  NEUTRAL_COLOR,
  ['interpolate', ['linear'], U, ...UTILIZATION_COLOR_STOPS.flat()] as ExpressionSpecification,
];

const isState = (key: string): ExpressionSpecification => ['boolean', ['feature-state', key], false];
const overloaded: ExpressionSpecification = ['>', U, 1];

/**
 * How much an element is "under load": 0 below u = 0.6 (and for neutral, u < 0), 1 from u = 0.8.
 * Lightly loaded elements recede (thinner, 75% opacity); loaded ones get thicker and fully opaque.
 */
const mix = (lo: number, hi: number): ExpressionSpecification => ['interpolate', ['linear'], U, 0.6, lo, 0.8, hi];

/** Opacity: 0.75 when light, 1 when loaded; neutral (no step data) a little stronger so the grid still reads. */
export const loadOpacity: ExpressionSpecification = ['case', ['<', U, 0], 0.85, mix(0.75, 1)];

/**
 * 'state' follows feature-state u. 'hi' is the loaded size, for layers that only show loaded elements: a
 * size that does not depend on feature-state is not re-evaluated when u changes, which keeps steps cheap.
 */
type Load = 'state' | 'hi';

/**
 * Line width by voltage and load. Light: 400kV 2.2px, 132kV 1.3px. Loaded (u >= 0.8): 3.2px and 2.2px.
 * A little wider in the district view. Zoom must be the outer interpolation (MapLibre rule).
 */
function lineWidth(add = 0, factor = 1, load: Load = 'state'): ExpressionSpecification {
  const pick = (lo: number, hi: number) => (load === 'state' ? mix(lo, hi) : load === 'hi' ? hi : lo);
  const w = (l400: number, l132: number, h400: number, h132: number): ExpressionSpecification => [
    '+',
    ['*', ['match', ['get', 'kv'], 400, pick(l400, h400), pick(l132, h132)], factor],
    add,
  ];
  return ['interpolate', ['linear'], ['zoom'], 9, w(1.7, 1, 2.8, 1.8), 11, w(2.2, 1.3, 3.2, 2.2), 13, w(2.2, 1.3, 3.2, 2.2), 16, w(3, 1.8, 4.2, 3)];
}

/** Node radius by zoom, 5% smaller when light and 15% larger when loaded. */
function nodeRadiusExpr(add = 0, factor = 1, load: Load = 'state'): ExpressionSpecification {
  const scale = load === 'state' ? mix(0.95, 1.15) : load === 'hi' ? 1.15 : 0.95;
  const r = (k: number): ExpressionSpecification => ['+', ['*', ['get', 'r'], k * factor, scale], add];
  return ['interpolate', ['linear'], ['zoom'], 9, r(0.8), 11, r(1), 14, r(1.5), 16, r(1.9)];
}

/** The only glow: a soft halo around elements at u >= 0.8, so the eye goes to the problems. */
const HALO_OPACITY: ExpressionSpecification = ['interpolate', ['linear'], U, 0.8, 0, 0.85, 0.22, 1, 0.32, 1.2, 0.4];

const TRANSPARENT = 'rgba(0,0,0,0)';
const SOURCE_COLOR = '#c8b98f';
/**
 * Hidden-but-drawn opacity for layers that appear later (applied fixes). MapLibre skips layers at opacity 0, so
 * their WebGL programs would compile on first show, a ~0.1-0.5 s hitch at the demo's key moment. Drawing them
 * at load (with transparent colours) compiles the shaders up front.
 */
export const WARM_OPACITY = 0.001;

export function gridLayers(withLabels: boolean, lightBasemap = false): LayerSpecification[] {
  const nodeStroke = lightBasemap ? '#ffffff' : COLOR.bg;
  const layers: LayerSpecification[] = [
    {
      id: LAYER.lineHalo,
      type: 'line',
      source: SRC_LINES,
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': utilColor, 'line-width': lineWidth(0, 5, 'hi'), 'line-blur': lineWidth(0, 3.5, 'hi'), 'line-opacity': HALO_OPACITY },
    },
    {
      id: LAYER.nodeHalo,
      type: 'circle',
      source: SRC_NODES,
      filter: ['==', ['get', 'kind'], 'substation'],
      paint: {
        'circle-color': utilColor,
        'circle-radius': nodeRadiusExpr(0, 3.2, 'hi'),
        'circle-blur': 1,
        'circle-opacity': HALO_OPACITY,
        'circle-pitch-alignment': 'viewport',
      },
    },
    {
      // Selection: a flat accent band under the line.
      id: LAYER.lineSelect,
      type: 'line',
      source: SRC_LINES,
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': ['case', isState('sel'), COLOR.accent, TRANSPARENT], 'line-width': lineWidth(4, 1, 'hi') },
    },
    {
      id: LAYER.line,
      type: 'line',
      source: SRC_LINES,
      filter: ['!', ['get', 'planned']],
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': utilColor, 'line-width': lineWidth(), 'line-opacity': loadOpacity },
    },
    {
      id: LAYER.linePlanned,
      type: 'line',
      source: SRC_LINES,
      filter: ['get', 'planned'],
      layout: { 'line-join': 'round' },
      paint: { 'line-color': utilColor, 'line-width': lineWidth(), 'line-dasharray': [2, 1.5], 'line-opacity': ['*', 0.85, loadOpacity] },
    },
    {
      // Overloads and highlighted elements: a background-coloured overlay whose opacity blinks, so the line's
      // own colour dims and recovers. Same width, no blur.
      id: LAYER.lineBlink,
      type: 'line',
      source: SRC_LINES,
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': ['case', ['any', overloaded, isState('hl')], COLOR.bg, TRANSPARENT],
        'line-width': lineWidth(0, 1, 'hi'),
        'line-opacity': 0,
        'line-opacity-transition': { duration: 0, delay: 0 },
      },
    },
    {
      // Glow under applied fixes (the one deliberate glow besides overload halos): marks what GridReady proposed.
      id: LAYER.lineUpgradeGlow,
      type: 'line',
      source: SRC_LINES,
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': ['case', isState('up'), COLOR.upgrade, TRANSPARENT],
        'line-width': lineWidth(6, 2.5, 'hi'),
        'line-blur': lineWidth(4, 2, 'hi'),
        'line-opacity': WARM_OPACITY,
        'line-opacity-transition': { duration: 700, delay: 0 },
      },
    },
    {
      // Applied fixes: a parallel blue line beside a reinforced circuit, like the new circuit itself.
      id: LAYER.lineUpgrade,
      type: 'line',
      source: SRC_LINES,
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': ['case', isState('up'), COLOR.upgrade, TRANSPARENT],
        'line-width': lineWidth(0, 0.8, 'hi'),
        'line-offset': lineWidth(1.5, 1, 'hi'),
        'line-opacity': WARM_OPACITY,
        'line-opacity-transition': { duration: 700, delay: 0 },
      },
    },
    {
      id: LAYER.lineHit,
      type: 'line',
      source: SRC_LINES,
      paint: { 'line-color': '#000', 'line-width': 12, 'line-opacity': 0.01 },
    },
    {
      id: LAYER.dcLink,
      type: 'line',
      source: SRC_DC_LINKS,
      paint: {
        'line-color': COLOR.accent,
        'line-width': ['case', ['get', 'local'], 1, 1.25],
        'line-dasharray': [3, 2],
        'line-opacity': 0.95,
      },
    },
    {
      id: LAYER.nodeSelect,
      type: 'circle',
      source: SRC_NODES,
      paint: {
        'circle-color': TRANSPARENT,
        'circle-radius': nodeRadiusExpr(3, 1, 'hi'),
        'circle-stroke-width': ['case', isState('sel'), 1.5, 0],
        'circle-stroke-color': COLOR.accent,
        'circle-pitch-alignment': 'viewport',
      },
    },
    {
      id: LAYER.node,
      type: 'circle',
      source: SRC_NODES,
      filter: ['!', ['get', 'planned']],
      paint: {
        // Power stations and imports run near capacity by design: a calm neutral, never an alarm colour.
        'circle-color': ['case', ['==', ['get', 'kind'], 'substation'], utilColor, SOURCE_COLOR],
        'circle-radius': nodeRadiusExpr(),
        'circle-opacity': loadOpacity,
        'circle-stroke-width': 1,
        'circle-stroke-color': nodeStroke,
        'circle-stroke-opacity': loadOpacity,
        'circle-pitch-alignment': 'viewport',
      },
    },
    {
      // Planned substations: hollow, a ring in the utilization colour.
      id: LAYER.nodePlanned,
      type: 'circle',
      source: SRC_NODES,
      filter: ['get', 'planned'],
      paint: {
        'circle-color': nodeStroke,
        'circle-radius': nodeRadiusExpr(),
        'circle-stroke-width': 1.5,
        'circle-stroke-color': utilColor,
        'circle-pitch-alignment': 'viewport',
      },
    },
    {
      // Overload ring: a 1.5px stroke outside the node whose opacity blinks.
      id: LAYER.nodeBlink,
      type: 'circle',
      source: SRC_NODES,
      paint: {
        'circle-color': TRANSPARENT,
        'circle-radius': nodeRadiusExpr(2.5, 1, 'hi'),
        'circle-stroke-width': 1.5,
        'circle-stroke-color': ['case', overloaded, COLOR.bad, isState('hl'), COLOR.warn, TRANSPARENT],
        'circle-stroke-opacity': 0,
        'circle-stroke-opacity-transition': { duration: 0, delay: 0 },
        'circle-pitch-alignment': 'viewport',
      },
    },
    {
      id: LAYER.nodeUpgradeGlow,
      type: 'circle',
      source: SRC_NODES,
      paint: {
        'circle-color': ['case', isState('up'), COLOR.upgrade, TRANSPARENT],
        'circle-radius': nodeRadiusExpr(12, 1.4, 'hi'),
        'circle-blur': 1,
        'circle-opacity': WARM_OPACITY,
        'circle-opacity-transition': { duration: 700, delay: 0 },
        'circle-pitch-alignment': 'viewport',
      },
    },
    {
      // Applied fixes: a blue ring around an upgraded substation.
      id: LAYER.nodeUpgrade,
      type: 'circle',
      source: SRC_NODES,
      paint: {
        'circle-color': TRANSPARENT,
        'circle-radius': nodeRadiusExpr(5, 1, 'hi'),
        'circle-stroke-width': 2,
        'circle-stroke-color': ['case', isState('up'), COLOR.upgrade, TRANSPARENT],
        'circle-stroke-opacity': WARM_OPACITY,
        'circle-stroke-opacity-transition': { duration: 700, delay: 0 },
        'circle-pitch-alignment': 'viewport',
      },
    },
  ];

  if (withLabels) {
    const label = (id: string, minzoom: number, major: boolean): LayerSpecification => ({
      id,
      type: 'symbol',
      source: SRC_NODES,
      minzoom,
      filter: major ? ['get', 'major'] : ['!', ['get', 'major']],
      layout: {
        'text-field': ['get', 'name'],
        'text-font': LABEL_FONT,
        'text-size': 11,
        'text-optional': true,
        'text-padding': 3,
        'text-anchor': 'left',
        'text-offset': [0.8, 0],
      },
      paint: {
        'text-color': lightBasemap ? (major ? '#1f2329' : '#4a525b') : major ? '#a3abb4' : COLOR.muted,
        'text-halo-color': lightBasemap ? 'rgba(255,255,255,0.9)' : COLOR.bg,
        'text-halo-width': 1,
        'text-halo-blur': 0,
      },
    });
    layers.push(label(LAYER.labelMajor, 10, true), label(LAYER.labelMinor, 11.8, false));
  }
  return layers;
}

/** setPaintProperty for property names built at runtime (e.g. `${prop}-transition`). */
export function setPaint(map: MlMap, layer: string, prop: string, value: unknown): void {
  (map.setPaintProperty as (l: string, p: string, v: unknown) => void).call(map, layer, prop, value);
}

const emptyFC = (): FeatureCollection => ({ type: 'FeatureCollection', features: [] });

const FADE_PROPS: Partial<Record<LayerSpecification['type'], string[]>> = {
  line: ['line-opacity'],
  circle: ['circle-opacity', 'circle-stroke-opacity'],
  symbol: ['text-opacity'],
};
const NO_FADE = new Set<string>([LAYER.lineBlink, LAYER.nodeBlink, LAYER.lineHit, LAYER.lineHalo, LAYER.nodeHalo]);

/** A paint value to restore after a fade-in: [layer id, property, final value]. */
export type FadeTarget = [string, string, number];

/**
 * Adds sources and layers. Call once. Geometry goes between the anchors (above basemap fills, below basemap
 * labels); node labels go on top so they win collisions. With fadeMs > 0, layers start transparent and the
 * returned targets restore their opacity (a GPU-side paint transition, no per-frame JS).
 */
export function addGridToStyle(
  map: MlMap,
  geometry: GridGeometry,
  options: { lightBasemap: boolean; beforeId: string; fadeMs: number },
): FadeTarget[] {
  const src = (data: FeatureCollection): GeoJSONSourceSpecification => ({ type: 'geojson', data });
  map.addSource(SRC_LINES, src(geometry.lines));
  map.addSource(SRC_NODES, src(geometry.nodes));
  map.addSource(SRC_DC_LINKS, src(emptyFC()));
  const targets: FadeTarget[] = [];
  for (const layer of gridLayers(true, options.lightBasemap)) {
    if (options.fadeMs > 0 && !NO_FADE.has(layer.id)) {
      const paint = ((layer as { paint?: Record<string, unknown> }).paint ??= {});
      for (const prop of FADE_PROPS[layer.type] ?? []) {
        const final = paint[prop] ?? 1;
        if (typeof final !== 'number') continue;
        targets.push([layer.id, prop, final]);
        paint[prop] = 0;
        paint[`${prop}-transition`] = { duration: options.fadeMs, delay: 0 };
      }
    }
    map.addLayer(layer, layer.type === 'symbol' ? undefined : options.beforeId);
  }
  return targets;
}

/** Recolours node labels and strokes for a light or dark basemap. */
export function styleGridForBasemap(map: MlMap, lightBasemap: boolean): void {
  for (const layer of gridLayers(true, lightBasemap)) {
    if (layer.id !== LAYER.labelMajor && layer.id !== LAYER.labelMinor && layer.id !== LAYER.node && layer.id !== LAYER.nodePlanned) continue;
    const paint = (layer as { paint?: Record<string, unknown> }).paint ?? {};
    for (const prop of ['text-color', 'text-halo-color', 'circle-stroke-color', 'circle-color'] as const) {
      if (prop in paint && map.getLayer(layer.id)) setPaint(map, layer.id, prop, paint[prop]);
    }
  }
}

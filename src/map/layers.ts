import type {
  ExpressionSpecification,
  GeoJSONSourceSpecification,
  LayerSpecification,
  Map as MlMap,
} from 'maplibre-gl';
import type { Feature, FeatureCollection, LineString, Point } from 'geojson';
import type { DataCenter, GridModel, GridNode, LngLat } from '../types/grid';
import { NEUTRAL_COLOR, UTILIZATION_COLOR_STOPS } from './geo';

export const BACKGROUND_COLOR = '#0b0f14';

export const INITIAL_BOUNDS: [LngLat, LngLat] = [
  [113.82, 22.19],
  [114.42, 22.57],
];

/** Font stack exactly as the CARTO styles use it, so the glyph server already knows it. */
export const LABEL_FONT = ['Montserrat Medium', 'Open Sans Bold', 'Noto Sans Regular', 'HanWangHeiLight Regular', 'NanumBarunGothic Regular'];

export const SRC_LINES = 'grid-lines';
export const SRC_NODES = 'grid-nodes';
export const SRC_DC_LINKS = 'grid-dc-links';

export const LAYER = {
  lineGlow: 'grid-line-glow',
  lineSelect: 'grid-line-select',
  lineHalo: 'grid-line-halo',
  linePulse: 'grid-line-pulse',
  line: 'grid-line',
  linePlanned: 'grid-line-planned',
  lineHit: 'grid-line-hit',
  dcLinkGlow: 'grid-dc-link-glow',
  dcLink: 'grid-dc-link',
  nodeGlow: 'grid-node-glow',
  nodeHalo: 'grid-node-halo',
  nodeSelect: 'grid-node-select',
  node: 'grid-node',
  labelMajor: 'grid-node-label-major',
  labelMinor: 'grid-node-label-minor',
} as const;

/** Layers whose opacity follows the pulse animation. */
export const PULSE_LAYERS = {
  line: [LAYER.lineHalo, LAYER.linePulse],
  node: [LAYER.nodeHalo],
} as const;

export const NODE_HIT_LAYERS = [LAYER.node, LAYER.nodeGlow];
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

function nodeRadius(node: GridNode, maxSubstationMw: number): number {
  if (node.kind === 'plant') return 8.5;
  if (node.kind === 'import') return 7.5;
  const base = node.voltageKv === 400 ? 6.5 : 4;
  const scale = 0.85 + 0.35 * Math.min(1, node.capacityMw / Math.max(1, maxSubstationMw));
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
    const r = nodeRadius(node, maxByKv[node.voltageKv]);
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
        r,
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

export function buildDcLinks(
  dataCenters: DataCenter[],
  nodeById: Map<string, GridNode>,
  override?: { id: string; from: LngLat; toNodeId: string },
): FeatureCollection<LineString> {
  const features: Feature<LineString>[] = [];
  for (const dc of dataCenters) {
    const from = override?.id === dc.id ? override.from : dc.lngLat;
    const node = nodeById.get(override?.id === dc.id ? override.toNodeId : dc.connectNodeId);
    if (!node) continue;
    features.push({
      type: 'Feature',
      geometry: { type: 'LineString', coordinates: [from, node.lngLat] },
      properties: { id: dc.id },
    });
  }
  return { type: 'FeatureCollection', features };
}

/* ---------- paint expressions ---------- */

const U: ExpressionSpecification = ['number', ['feature-state', 'u'], -1];

const utilColor: ExpressionSpecification = [
  'case',
  ['<', U, 0],
  NEUTRAL_COLOR,
  ['interpolate', ['linear'], U, ...UTILIZATION_COLOR_STOPS.flat()] as ExpressionSpecification,
];

const isState = (key: string): ExpressionSpecification => ['boolean', ['feature-state', key], false];

/** Line width at a zoom, by voltage, times a factor (plus an offset). */
function lineWidth(factor: number, add = 0): ExpressionSpecification {
  const w = (w400: number, w132: number): ExpressionSpecification => [
    '+',
    ['*', ['match', ['get', 'kv'], 400, w400, w132], factor],
    add,
  ];
  return ['interpolate', ['exponential', 1.5], ['zoom'], 8, w(1.8, 0.9), 10, w(3, 1.6), 13, w(6, 3.4)];
}

function nodeRadiusExpr(factor: number, add = 0): ExpressionSpecification {
  const r = (z: number): ExpressionSpecification => ['+', ['*', ['get', 'r'], z * factor], add];
  return ['interpolate', ['linear'], ['zoom'], 8, r(0.6), 10, r(1), 13, r(1.9)];
}

const TRANSPARENT = 'rgba(0,0,0,0)';
const HALO_COLOR = '#7dd3fc';
const OVERLOAD_COLOR = '#ff3b4a';
const SELECT_COLOR = '#ffffff';

export function gridLayers(withLabels: boolean, lightBasemap = false): LayerSpecification[] {
  const layers: LayerSpecification[] = [
    {
      id: LAYER.lineGlow,
      type: 'line',
      source: SRC_LINES,
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': utilColor,
        'line-width': lineWidth(4.5),
        'line-blur': lineWidth(3.5),
        'line-opacity': ['case', ['get', 'planned'], 0.12, 0.3],
      },
    },
    {
      id: LAYER.lineHalo,
      type: 'line',
      source: SRC_LINES,
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': ['case', isState('hl'), HALO_COLOR, TRANSPARENT],
        'line-width': lineWidth(6),
        'line-blur': lineWidth(4),
        'line-opacity': 0.6,
      },
    },
    {
      id: LAYER.linePulse,
      type: 'line',
      source: SRC_LINES,
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': ['case', ['>', U, 1], OVERLOAD_COLOR, TRANSPARENT],
        'line-width': lineWidth(3.2),
        'line-blur': lineWidth(1.6),
        'line-opacity': 0.6,
      },
    },
    {
      id: LAYER.lineSelect,
      type: 'line',
      source: SRC_LINES,
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': ['case', isState('sel'), SELECT_COLOR, TRANSPARENT],
        'line-width': lineWidth(1, 5),
        'line-opacity': 0.95,
      },
    },
    {
      id: LAYER.line,
      type: 'line',
      source: SRC_LINES,
      filter: ['!', ['get', 'planned']],
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': utilColor, 'line-width': lineWidth(1) },
    },
    {
      id: LAYER.linePlanned,
      type: 'line',
      source: SRC_LINES,
      filter: ['get', 'planned'],
      layout: { 'line-join': 'round' },
      paint: { 'line-color': utilColor, 'line-width': lineWidth(1), 'line-dasharray': [2, 1.6] },
    },
    {
      id: LAYER.lineHit,
      type: 'line',
      source: SRC_LINES,
      paint: { 'line-color': '#000', 'line-width': 14, 'line-opacity': 0.01 },
    },
    {
      id: LAYER.dcLinkGlow,
      type: 'line',
      source: SRC_DC_LINKS,
      layout: { 'line-cap': 'round' },
      paint: { 'line-color': '#38e1ff', 'line-width': 7, 'line-blur': 6, 'line-opacity': 0.25 },
    },
    {
      id: LAYER.dcLink,
      type: 'line',
      source: SRC_DC_LINKS,
      paint: { 'line-color': '#7cecff', 'line-width': 1.8, 'line-dasharray': [1.5, 1.5], 'line-opacity': 0.95 },
    },
    {
      id: LAYER.nodeGlow,
      type: 'circle',
      source: SRC_NODES,
      paint: {
        'circle-color': ['match', ['get', 'kind'], 'plant', '#ffffff', 'import', '#b69cff', utilColor],
        'circle-radius': nodeRadiusExpr(2.6),
        'circle-blur': 1,
        'circle-opacity': ['case', ['get', 'planned'], 0.12, 0.3],
        'circle-pitch-alignment': 'map',
      },
    },
    {
      id: LAYER.nodeHalo,
      type: 'circle',
      source: SRC_NODES,
      paint: {
        'circle-color': ['case', isState('hl'), HALO_COLOR, ['>', U, 1], OVERLOAD_COLOR, TRANSPARENT],
        'circle-radius': nodeRadiusExpr(3.6),
        'circle-blur': 0.9,
        'circle-opacity': 0.6,
        'circle-pitch-alignment': 'map',
      },
    },
    {
      id: LAYER.nodeSelect,
      type: 'circle',
      source: SRC_NODES,
      paint: {
        'circle-color': TRANSPARENT,
        'circle-radius': nodeRadiusExpr(1, 5),
        'circle-stroke-width': ['case', isState('sel'), 2, 0],
        'circle-stroke-color': SELECT_COLOR,
        'circle-pitch-alignment': 'map',
      },
    },
    {
      id: LAYER.node,
      type: 'circle',
      source: SRC_NODES,
      paint: {
        'circle-color': utilColor,
        'circle-radius': nodeRadiusExpr(1),
        'circle-opacity': ['case', ['get', 'planned'], 0.18, 1],
        'circle-stroke-width': ['match', ['get', 'kind'], 'plant', 2.5, 'import', 2.5, ['case', ['get', 'planned'], 1.6, 1.2]],
        'circle-stroke-color': [
          'match',
          ['get', 'kind'],
          'plant',
          '#ffffff',
          'import',
          '#b69cff',
          ['case', ['get', 'planned'], utilColor, BACKGROUND_COLOR],
        ],
        'circle-pitch-alignment': 'map',
      },
    },
  ];

  if (withLabels) {
    const label = (id: string, minzoom: number, major: boolean, size: number): LayerSpecification => ({
      id,
      type: 'symbol',
      source: SRC_NODES,
      minzoom,
      filter: major ? ['get', 'major'] : ['!', ['get', 'major']],
      layout: {
        'text-field': ['get', 'name'],
        'text-font': LABEL_FONT,
        'text-size': size,
        'text-anchor': 'top',
        'text-offset': [0, 1.1],
        'text-optional': true,
        'text-letter-spacing': 0.02,
      },
      paint: {
        'text-color': lightBasemap ? (major ? '#0f172a' : '#334155') : major ? '#e2e8f0' : '#a9b6c4',
        'text-halo-color': lightBasemap ? 'rgba(255,255,255,0.9)' : BACKGROUND_COLOR,
        'text-halo-width': 1.4,
        'text-halo-blur': 0.5,
      },
    });
    layers.push(label(LAYER.labelMajor, 10.5, true, 12), label(LAYER.labelMinor, 11.5, false, 11));
  }
  return layers;
}

const emptyFC = (): FeatureCollection => ({ type: 'FeatureCollection', features: [] });

/**
 * Adds sources and layers to a freshly loaded style. Call once per style load.
 * Lines and nodes go below `beforeId` (the basemap's first label layer); node labels go on top so they win collisions.
 */
export function addGridToStyle(
  map: MlMap,
  geometry: GridGeometry,
  options: { labels: boolean; lightBasemap: boolean; beforeId?: string },
): void {
  const src = (data: FeatureCollection): GeoJSONSourceSpecification => ({ type: 'geojson', data });
  map.addSource(SRC_LINES, src(geometry.lines));
  map.addSource(SRC_NODES, src(geometry.nodes));
  map.addSource(SRC_DC_LINKS, src(emptyFC()));
  for (const layer of gridLayers(options.labels, options.lightBasemap)) {
    map.addLayer(layer, layer.type === 'symbol' ? undefined : options.beforeId);
  }
}

import type { ExpressionSpecification, GeoJSONSource, Map as MlMap } from 'maplibre-gl';
import type { CapacityCell, DistrictModel, SiteState } from '../types/district';
import type { GridModel } from '../types/grid';
import { NEUTRAL_COLOR, UTILIZATION_COLOR_STOPS } from './geo';

/** The district (11kV) layer appears from this zoom, the city backbone stays visible underneath. */
export const DISTRICT_MIN_ZOOM = 11.6;
/** The capacity heatmap starts fading in here, a little before the sites appear. */
const HEAT_FADE_FROM = 11;
/**
 * Below district zoom the layers are drawn at near-zero opacity instead of being cut by minzoom, so their WebGL
 * programs compile at load rather than as a stall on the first zoom-in.
 */
const WARM = 0.001;

export const SRC_SITES = 'district-sites';
export const SRC_FEEDERS = 'district-feeders';
export const SITE_HIT_LAYERS = ['district-sites-circle'];
export const DISTRICT_LAYERS = {
  heatOk: 'district-capacity-ok',
  heatShort: 'district-capacity-short',
  feeders: 'district-feeders',
  siteSelect: 'district-sites-select',
  sites: 'district-sites-circle',
} as const;

export interface DistrictOverlay {
  model: DistrictModel;
  /** Current-step states per site; missing = neutral. */
  states: Record<string, SiteState> | null;
  /**
   * Capacity map cells. No longer drawn (the heatmap uses sites); only read as a fallback for per-site
   * spare MW when `siteHosting` is not passed. Empty = no capacity heatmap unless `siteHosting` is given.
   */
  cells: CapacityCell[];
  /** The load being placed. Sites with at least this much spare show green, the rest red. */
  requestMw: number;
  /**
   * Spare MW per site over the whole day (`siteHostingCapacity` from src/district). Preferred input for the
   * capacity heatmap; when missing, the best cell per site from `cells` is used.
   */
  siteHosting?: Record<string, { availableMw: number }>;
}

const SU: ExpressionSpecification = ['number', ['feature-state', 'u'], -1];
const SITE_U_COLOR: ExpressionSpecification = [
  'case',
  ['<', SU, 0],
  NEUTRAL_COLOR,
  ['interpolate', ['linear'], SU, ...UTILIZATION_COLOR_STOPS.flat()] as ExpressionSpecification,
];
/** 0 when lightly loaded (u < 0.6), 1 from u = 0.8. */
const smix = (lo: number, hi: number): ExpressionSpecification => ['interpolate', ['linear'], SU, 0.6, lo, 0.8, hi];
const S_LOADED: ExpressionSpecification = ['>=', SU, 0.8];

/** Spare MW per site: siteHosting if given, else the best capacity cell credited to that site. */
export function siteAvailableMw(overlay: Pick<DistrictOverlay, 'cells' | 'siteHosting'>): Map<string, number> {
  const out = new Map<string, number>();
  if (overlay.siteHosting) {
    for (const [id, h] of Object.entries(overlay.siteHosting)) out.set(id, h.availableMw);
    return out;
  }
  for (const c of overlay.cells) out.set(c.siteId, Math.max(out.get(c.siteId) ?? 0, c.availableMw));
  return out;
}

/** Heatmap weight: spare MW normalised against a few times the request, with a floor so every point shows. */
export function heatWeights(availableMw: number, requestMw: number): { ok: boolean; w: number } {
  const req = Math.max(1, requestMw);
  if (availableMw >= req) return { ok: true, w: 0.35 + 0.65 * Math.min(1, availableMw / Math.max(40, req * 4)) };
  return { ok: false, w: 0.45 + 0.55 * Math.min(1, (req - availableMw) / req) };
}

/**
 * District geometry. Rebuilt only when the model, the grid or the capacity inputs change, never per step:
 * per-step utilization goes through feature-state (`siteStateValues`), like the grid. Feature ids are the
 * indexes into `model.sites` and `model.feeders`.
 */
export function buildDistrictData(grid: GridModel, overlay: DistrictOverlay) {
  const parents = new Map(grid.nodes.map((n) => [n.id, n]));
  const avail = siteAvailableMw(overlay);
  const sites = {
    type: 'FeatureCollection' as const,
    features: overlay.model.sites.map((s, i) => {
      const a = avail.get(s.id);
      const heat = a === undefined ? null : heatWeights(a, overlay.requestMw);
      return {
        type: 'Feature' as const,
        id: i,
        geometry: { type: 'Point' as const, coordinates: s.lngLat },
        properties: {
          id: s.id,
          name: s.name ?? 'Local substation',
          parent: parents.get(s.parentId)?.name ?? s.parentId,
          cap: s.capacityMw,
          avail: a === undefined ? -1 : Math.round(a),
          // heat: 1 = room for the request, 0 = constrained, -1 = unknown (not drawn in the heatmap).
          heat: heat ? (heat.ok ? 1 : 0) : -1,
          w: heat?.w ?? 0,
        },
      };
    }),
  };
  const siteById = new Map(overlay.model.sites.map((s) => [s.id, s]));
  const feeders = {
    type: 'FeatureCollection' as const,
    features: overlay.model.feeders.flatMap((f, i) => {
      const site = siteById.get(f.siteId);
      const parent = parents.get(f.parentId);
      if (!site || !parent) return [];
      return [{
        type: 'Feature' as const,
        id: i,
        geometry: { type: 'LineString' as const, coordinates: [parent.lngLat, site.lngLat] },
        properties: { id: f.id },
      }];
    }),
  };
  return { sites, feeders };
}

/** Per-step utilization for feature-state: sites by site index, feeders (load / feeder rating) by feeder index. */
export function siteStateValues(overlay: DistrictOverlay, sitesOut: Float32Array, feedersOut: Float32Array): void {
  const { sites, feeders } = overlay.model;
  const states = overlay.states;
  for (let i = 0; i < sites.length && i < sitesOut.length; i++) sitesOut[i] = states?.[sites[i].id]?.utilization ?? -1;
  for (let i = 0; i < feeders.length && i < feedersOut.length; i++) {
    const st = states?.[feeders[i].siteId];
    feedersOut[i] = st ? st.loadMw / feeders[i].capacityMw : -1;
  }
}

/** Zoom-driven fade from `from` to `to`, reaching `max`. A camera expression: free on the GPU, no JS. */
const fadeIn = (from: number, to: number, max: number): ExpressionSpecification => ['interpolate', ['linear'], ['zoom'], from, WARM, to, max];

/**
 * Heatmap kernel radius in px: about 1.3 km on the ground at every zoom (35 m/px at z12 in HK), wide enough
 * that neighbouring sites merge into one smooth field instead of separate dots.
 */
const HEAT_RADIUS: ExpressionSpecification = ['interpolate', ['exponential', 2], ['zoom'], 11, 18, 12, 36, 15, 288];

export function addDistrictLayers(map: MlMap, beforeId?: string): void {
  const empty = { type: 'FeatureCollection' as const, features: [] };
  map.addSource(SRC_FEEDERS, { type: 'geojson', data: empty });
  map.addSource(SRC_SITES, { type: 'geojson', data: empty });

  // Capacity: two smooth heatmaps of the sites. A faint red field where the requested load does not fit,
  // and a stronger green field on top where it does, so the places to connect stand out.
  map.addLayer({
    id: DISTRICT_LAYERS.heatShort,
    type: 'heatmap',
    source: SRC_SITES,
    filter: ['==', ['get', 'heat'], 0],
    paint: {
      'heatmap-weight': ['get', 'w'],
      'heatmap-radius': HEAT_RADIUS,
      'heatmap-intensity': 0.5,
      'heatmap-color': [
        'interpolate', ['linear'], ['heatmap-density'],
        0, 'rgba(248,81,73,0)',
        0.1, 'rgba(110,28,30,0.16)',
        0.4, 'rgba(160,34,36,0.28)',
        1, 'rgba(182,35,36,0.38)',
      ],
      'heatmap-opacity': fadeIn(HEAT_FADE_FROM, DISTRICT_MIN_ZOOM + 0.2, 1),
    },
  }, beforeId);
  map.addLayer({
    id: DISTRICT_LAYERS.heatOk,
    type: 'heatmap',
    source: SRC_SITES,
    filter: ['==', ['get', 'heat'], 1],
    paint: {
      'heatmap-weight': ['get', 'w'],
      'heatmap-radius': HEAT_RADIUS,
      'heatmap-intensity': 0.8,
      'heatmap-color': [
        'interpolate', ['linear'], ['heatmap-density'],
        0, 'rgba(63,185,80,0)',
        0.06, 'rgba(22,70,34,0.3)',
        0.25, 'rgba(32,110,50,0.48)',
        0.55, 'rgba(50,160,68,0.6)',
        1, 'rgba(63,185,80,0.7)',
      ],
      'heatmap-opacity': fadeIn(HEAT_FADE_FROM, DISTRICT_MIN_ZOOM + 0.2, 1),
    },
  }, beforeId);
  map.addLayer({
    id: DISTRICT_LAYERS.feeders,
    type: 'line',
    source: SRC_FEEDERS,
    paint: {
      'line-color': SITE_U_COLOR,
      'line-width': smix(0.5, 1.2),
      // Hidden below zoom 13 unless loaded; light feeders then fade in at 40%.
      'line-opacity': [
        'interpolate', ['linear'], ['zoom'],
        DISTRICT_MIN_ZOOM - 0.3, WARM,
        DISTRICT_MIN_ZOOM + 0.2, ['case', S_LOADED, 0.9, 0],
        12.6, ['case', S_LOADED, 0.9, 0],
        13.2, ['case', S_LOADED, 0.9, 0.4],
      ],
    },
  }, beforeId);
  map.addLayer({
    id: DISTRICT_LAYERS.siteSelect,
    type: 'circle',
    source: SRC_SITES,
    filter: ['==', ['get', 'id'], ''],
    paint: {
      'circle-color': 'rgba(0,0,0,0)',
      'circle-radius': ['interpolate', ['linear'], ['zoom'], DISTRICT_MIN_ZOOM, 5, 15, 8],
      'circle-stroke-width': 1.5,
      'circle-stroke-color': '#4c9eff',
      'circle-pitch-alignment': 'viewport',
    },
  }, beforeId);
  map.addLayer({
    id: DISTRICT_LAYERS.sites,
    type: 'circle',
    source: SRC_SITES,
    paint: {
      // Small and dim unless loaded.
      'circle-radius': ['interpolate', ['linear'], ['zoom'], DISTRICT_MIN_ZOOM, smix(1.5, 3), 15, smix(2.5, 5)],
      'circle-color': SITE_U_COLOR,
      'circle-stroke-color': '#0d0f12',
      'circle-stroke-width': ['interpolate', ['linear'], ['zoom'], DISTRICT_MIN_ZOOM, 0.5, 14, 1],
      'circle-opacity': ['interpolate', ['linear'], ['zoom'], DISTRICT_MIN_ZOOM - 0.3, WARM, DISTRICT_MIN_ZOOM + 0.2, smix(0.5, 1)],
      'circle-stroke-opacity': ['interpolate', ['linear'], ['zoom'], DISTRICT_MIN_ZOOM - 0.3, WARM, DISTRICT_MIN_ZOOM + 0.2, smix(0.5, 1)],
      'circle-pitch-alignment': 'viewport',
    },
  }, beforeId);
}

export function setDistrictData(map: MlMap, data: ReturnType<typeof buildDistrictData>): void {
  (map.getSource(SRC_SITES) as GeoJSONSource | undefined)?.setData(data.sites);
  (map.getSource(SRC_FEEDERS) as GeoJSONSource | undefined)?.setData(data.feeders);
}

export function setSelectedSite(map: MlMap, id: string | null): void {
  if (map.getLayer(DISTRICT_LAYERS.siteSelect)) map.setFilter(DISTRICT_LAYERS.siteSelect, ['==', ['get', 'id'], id ?? '']);
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export function siteTooltip(p: Record<string, unknown>, state: SiteState | undefined): string {
  const u = state ? state.utilization : -1;
  const avail = Number(p.avail);
  const load = state ? Math.round(state.loadMw * 10) / 10 : 0;
  const headroom = state ? Math.round(state.headroomMw) : 0;
  const row = (k: string, v: string) => `<div class="gm-tt-row"><span>${k}</span><span>${v}</span></div>`;
  return `<div class="gm-tt-title">${esc(String(p.name))}</div>
<div class="gm-tt-sub">11 kV local site · fed from ${esc(String(p.parent))}</div>
${row('Load', `${load} MW`)}
${row('Capacity', `${p.cap} MW est.`)}
${u >= 0 ? row('Utilization', `${Math.round(u * 100)}%`) : ''}
${row('Spare now', `${headroom} MW`)}
${avail >= 0 ? row('Spare all day', `${avail} MW`) : ''}`;
}

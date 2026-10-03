import type { GeoJSONSource, Map as MlMap } from 'maplibre-gl';
import type { CapacityCell, DistrictModel, SiteState } from '../types/district';
import type { GridModel } from '../types/grid';

/** The district (11kV) layer appears from this zoom, the city backbone stays visible underneath. */
export const DISTRICT_MIN_ZOOM = 11.6;

export const SRC_SITES = 'district-sites';
export const SRC_FEEDERS = 'district-feeders';
export const SRC_CAPACITY = 'district-capacity';
export const SITE_HIT_LAYERS = ['district-sites-circle'];

export interface DistrictOverlay {
  model: DistrictModel;
  /** Current-step states per site; missing = neutral. */
  states: Record<string, SiteState> | null;
  /** Capacity map cells; empty = hidden. */
  cells: CapacityCell[];
  /** Only cells with at least this much spare are highlighted as connectable. */
  requestMw: number;
}

const UTIL_COLOR = [
  'interpolate', ['linear'], ['get', 'u'],
  0, '#2ecc71', 0.6, '#a3d977', 0.8, '#f5a623', 1.0, '#ff4d4f', 1.2, '#c21f3a',
] as const;

export function buildDistrictData(grid: GridModel, overlay: DistrictOverlay) {
  const parents = new Map(grid.nodes.map((n) => [n.id, n]));
  const sites = {
    type: 'FeatureCollection' as const,
    features: overlay.model.sites.map((s) => {
      const st = overlay.states?.[s.id];
      return {
        type: 'Feature' as const,
        geometry: { type: 'Point' as const, coordinates: s.lngLat },
        properties: {
          id: s.id,
          name: s.name ?? 'Local substation',
          parent: parents.get(s.parentId)?.name ?? s.parentId,
          cap: s.capacityMw,
          u: st ? st.utilization : -1,
          load: st ? Math.round(st.loadMw * 10) / 10 : 0,
          headroom: st ? Math.round(st.headroomMw) : 0,
        },
      };
    }),
  };
  const feeders = {
    type: 'FeatureCollection' as const,
    features: overlay.model.feeders.flatMap((f) => {
      const site = overlay.model.sites.find((s) => s.id === f.siteId);
      const parent = parents.get(f.parentId);
      if (!site || !parent) return [];
      const st = overlay.states?.[site.id];
      return [{
        type: 'Feature' as const,
        geometry: { type: 'LineString' as const, coordinates: [parent.lngLat, site.lngLat] },
        properties: { id: f.id, u: st ? st.loadMw / f.capacityMw : -1 },
      }];
    }),
  };
  const capacity = {
    type: 'FeatureCollection' as const,
    features: overlay.cells.map((c) => ({
      type: 'Feature' as const,
      geometry: { type: 'Polygon' as const, coordinates: [c.ring] },
      properties: { mw: Math.round(c.availableMw), ok: c.availableMw >= overlay.requestMw ? 1 : 0, by: c.limitedBy },
    })),
  };
  return { sites, feeders, capacity };
}

export function addDistrictLayers(map: MlMap, beforeId?: string): void {
  const empty = { type: 'FeatureCollection' as const, features: [] };
  map.addSource(SRC_CAPACITY, { type: 'geojson', data: empty });
  map.addSource(SRC_FEEDERS, { type: 'geojson', data: empty });
  map.addSource(SRC_SITES, { type: 'geojson', data: empty });

  // Capacity map: 3D columns, height = spare MW. Green where the requested load fits.
  map.addLayer({
    id: 'district-capacity',
    type: 'fill-extrusion',
    source: SRC_CAPACITY,
    minzoom: DISTRICT_MIN_ZOOM - 0.6,
    paint: {
      'fill-extrusion-color': [
        'case', ['==', ['get', 'ok'], 1],
        ['interpolate', ['linear'], ['get', 'mw'], 0, '#1b5e3c', 40, '#27a35f', 120, '#5fe39a'],
        ['interpolate', ['linear'], ['get', 'mw'], 0, '#3a121a', 10, '#6e1f2a', 30, '#8a5a1c'],
      ],
      'fill-extrusion-height': ['*', ['max', ['get', 'mw'], 1], 7],
      'fill-extrusion-base': 0,
      'fill-extrusion-opacity': ['interpolate', ['linear'], ['zoom'], DISTRICT_MIN_ZOOM - 0.6, 0, DISTRICT_MIN_ZOOM, 0.38],
    },
  }, beforeId);
  map.addLayer({
    id: 'district-feeders',
    type: 'line',
    source: SRC_FEEDERS,
    minzoom: DISTRICT_MIN_ZOOM,
    paint: {
      'line-color': ['case', ['<', ['get', 'u'], 0], '#5b6b7c', UTIL_COLOR as never],
      'line-width': ['interpolate', ['linear'], ['zoom'], DISTRICT_MIN_ZOOM, 0.6, 15, 1.8],
      'line-opacity': 0.7,
      'line-dasharray': [2, 1.5],
    },
  }, beforeId);
  map.addLayer({
    id: 'district-sites-circle',
    type: 'circle',
    source: SRC_SITES,
    minzoom: DISTRICT_MIN_ZOOM,
    paint: {
      'circle-radius': ['interpolate', ['linear'], ['zoom'], DISTRICT_MIN_ZOOM, 2.5, 15, ['min', 11, ['+', 3.5, ['/', ['get', 'cap'], 10]]]],
      'circle-color': ['case', ['<', ['get', 'u'], 0], '#8b98a5', UTIL_COLOR as never],
      'circle-stroke-color': '#0b0f14',
      'circle-stroke-width': 1,
    },
  }, beforeId);
}

export function setDistrictData(map: MlMap, data: ReturnType<typeof buildDistrictData>): void {
  (map.getSource(SRC_SITES) as GeoJSONSource | undefined)?.setData(data.sites);
  (map.getSource(SRC_FEEDERS) as GeoJSONSource | undefined)?.setData(data.feeders);
  (map.getSource(SRC_CAPACITY) as GeoJSONSource | undefined)?.setData(data.capacity);
}

export function siteTooltip(p: Record<string, unknown>): string {
  const u = Number(p.u);
  return `<div class="gm-tt-title">${String(p.name)}</div>
<div class="gm-tt-sub">11kV local substation · fed from ${String(p.parent)}</div>
<div class="gm-tt-row"><span>Load</span><b>${p.load} MW</b></div>
<div class="gm-tt-row"><span>Capacity</span><b>${p.cap} MW (est.)</b></div>
${u >= 0 ? `<div class="gm-tt-row"><span>Utilization</span><b>${Math.round(u * 100)}%</b></div>` : ''}
<div class="gm-tt-row"><span>Spare now</span><b>${p.headroom} MW</b></div>`;
}

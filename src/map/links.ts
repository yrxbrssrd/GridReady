import type { Feature, FeatureCollection, LineString } from 'geojson';
import type { LocalSite } from '../types/district';
import { LOCAL_CONNECTION_MAX_MW } from '../types/district';
import type { DataCenter, GridModel, GridNode, LngLat } from '../types/grid';
import { haversineKm, nearestSubstation } from './geo';

/** Same reach the app uses in `connectionFor` (useGridApp.ts): a local site further than this is not offered. */
export const LOCAL_SITE_REACH_KM = 3;

/** Live position of a data centre being dragged, and where it would connect if dropped there. */
export interface LinkOverride {
  id: string;
  from: LngLat;
  to: LngLat;
  /** True when `to` is a local 11kV site. */
  local?: boolean;
}

/**
 * Where a data centre's connector ends: its local 11kV site when `connectSiteId` is set and known,
 * otherwise its substation. null if neither is known.
 */
export function connectionPoint(
  dc: Pick<DataCenter, 'connectNodeId' | 'connectSiteId'>,
  nodeById: ReadonlyMap<string, GridNode>,
  siteById: ReadonlyMap<string, LocalSite>,
): LngLat | null {
  if (dc.connectSiteId) {
    const site = siteById.get(dc.connectSiteId);
    if (site) return site.lngLat;
  }
  return nodeById.get(dc.connectNodeId)?.lngLat ?? null;
}

/**
 * Connector lines, one per data centre, from the marker's exact lngLat to its connection point.
 * Both ends are geographic, so the line stays attached to the marker at every zoom, pitch and bearing.
 */
export function buildDcLinks(
  dataCenters: readonly DataCenter[],
  nodeById: ReadonlyMap<string, GridNode>,
  siteById: ReadonlyMap<string, LocalSite> = new Map(),
  override?: LinkOverride,
): FeatureCollection<LineString> {
  const features: Feature<LineString>[] = [];
  for (const dc of dataCenters) {
    const live = override?.id === dc.id ? override : null;
    const from = live ? live.from : dc.lngLat;
    const to = live ? live.to : connectionPoint(dc, nodeById, siteById);
    if (!to) continue;
    features.push({
      type: 'Feature',
      geometry: { type: 'LineString', coordinates: [[from[0], from[1]], [to[0], to[1]]] },
      properties: { id: dc.id, local: live ? live.local === true : Boolean(dc.connectSiteId && siteById.has(dc.connectSiteId)) },
    });
  }
  return { type: 'FeatureCollection', features };
}

/**
 * Drag preview: where a data centre of this size would connect if dropped at lngLat. Mirrors the app's
 * `connectionFor` (local site within reach for small loads, else the nearest substation); the app re-snaps on drop.
 */
export function previewConnection(
  grid: GridModel,
  sites: readonly LocalSite[],
  lngLat: LngLat,
  capacityMw: number,
): { to: LngLat; local: boolean } | null {
  if (capacityMw <= LOCAL_CONNECTION_MAX_MW) {
    let best: { site: LocalSite; d: number } | null = null;
    for (const site of sites) {
      const d = haversineKm(site.lngLat, lngLat);
      if (!best || d < best.d) best = { site, d };
    }
    if (best && best.d < LOCAL_SITE_REACH_KM) return { to: best.site.lngLat, local: true };
  }
  const node = nearestSubstation(grid, lngLat)?.node;
  return node ? { to: node.lngLat, local: false } : null;
}

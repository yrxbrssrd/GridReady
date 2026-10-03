import type { DataCenter, DayType, GridModel, GridNode, Scenario, SimulationResult } from '../types/grid';
import { STEPS_PER_DAY } from '../types/grid';
import type { CapacityCell, DistrictModel, LngLat, LocalSite, SiteState } from './types';

// Same factors as the backbone engine (docs/briefs/T-01-grid-engine.md), so both layers agree.
export const DAY_FACTOR: Record<DayType, number> = { summer_peak: 1.0, typical: 0.85, winter: 0.65 };

export function haversineKm(a: LngLat, b: LngLat): number {
  const r = Math.PI / 180;
  const dLat = (b[1] - a[1]) * r;
  const dLon = (b[0] - a[0]) * r;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a[1] * r) * Math.cos(b[1] * r) * Math.sin(dLon / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}

function dataCenterLoad(grid: GridModel, dcs: DataCenter[], step: number): number {
  return dcs.reduce((sum, d) => sum + d.capacityMw * grid.dataCenterProfiles[d.profile][step], 0);
}

function siteLoad(grid: GridModel, scenario: Scenario, site: LocalSite, step: number): number {
  const base = site.peakDemandMw * grid.demandProfiles[site.demandProfile][step] * scenario.demandScale * DAY_FACTOR[scenario.dayType];
  return base + dataCenterLoad(grid, scenario.dataCenters.filter((d) => d.connectSiteId === site.id), step);
}

/**
 * Local states at one step. Parent headroom comes from the backbone simulation, so a site can't
 * offer more than its 132kV substation has spare.
 */
export function localStates(
  model: DistrictModel,
  grid: GridModel,
  scenario: Scenario,
  backbone: SimulationResult,
  step: number,
): Record<string, SiteState> {
  const nodes = new Map(grid.nodes.map((n) => [n.id, n]));
  const feederOf = new Map(model.feeders.map((f) => [f.siteId, f]));
  const out: Record<string, SiteState> = {};
  for (const site of model.sites) {
    const loadMw = siteLoad(grid, scenario, site, step);
    const feeder = feederOf.get(site.id);
    const parent = nodes.get(site.parentId);
    const parentState = backbone.steps[step]?.nodes[site.parentId];
    const parentHeadroom = parent && parentState ? parent.capacityMw - parentState.loadMw : Infinity;
    const headroomMw = Math.max(0, Math.min(site.capacityMw - loadMw, (feeder?.capacityMw ?? Infinity) - loadMw, parentHeadroom));
    out[site.id] = { loadMw, utilization: loadMw / site.capacityMw, headroomMw };
  }
  return out;
}

export interface SiteHosting {
  availableMw: number;
  limitedBy: CapacityCell['limitedBy'];
  /** Step at which the binding limit is tightest. */
  peakStep: number;
}

/**
 * Daily minimum headroom per site, with what limits it. Backbone hosting capacity of each parent
 * (from the engine's hostingCapacity, keyed by node id) caps every site under that parent.
 */
export function siteHostingCapacity(
  model: DistrictModel,
  grid: GridModel,
  scenario: Scenario,
  backbone: SimulationResult,
  backboneHosting: Record<string, number> = {},
): Record<string, SiteHosting> {
  const nodes = new Map(grid.nodes.map((n) => [n.id, n]));
  const feederOf = new Map(model.feeders.map((f) => [f.siteId, f]));
  const out: Record<string, SiteHosting> = {};
  for (const site of model.sites) {
    const feeder = feederOf.get(site.id);
    const parent = nodes.get(site.parentId) as GridNode | undefined;
    let best: SiteHosting = { availableMw: Infinity, limitedBy: 'site', peakStep: 0 };
    for (let step = 0; step < STEPS_PER_DAY; step++) {
      const load = siteLoad(grid, scenario, site, step);
      const parentLoad = backbone.steps[step]?.nodes[site.parentId]?.loadMw ?? 0;
      const limits: [number, CapacityCell['limitedBy']][] = [
        [site.capacityMw - load, 'site'],
        [(feeder?.capacityMw ?? Infinity) - load, 'feeder'],
        [parent ? parent.capacityMw - parentLoad : Infinity, 'primary'],
      ];
      for (const [mw, by] of limits) if (mw < best.availableMw) best = { availableMw: mw, limitedBy: by, peakStep: step };
    }
    const backboneLimit = backboneHosting[site.parentId];
    if (backboneLimit !== undefined && backboneLimit < best.availableMw) best = { ...best, availableMw: backboneLimit, limitedBy: 'backbone' };
    out[site.id] = { ...best, availableMw: Math.max(0, best.availableMw) };
  }
  return out;
}

/**
 * Capacity map: square cells (cellKm wide) within reachKm of a site. Each cell shows the best
 * available MW among sites in reach, the "where can I connect" view network operators publish.
 */
export function capacityMap(
  model: DistrictModel,
  hosting: Record<string, SiteHosting>,
  cellKm = 0.5,
  reachKm = 0.9,
): CapacityCell[] {
  if (model.sites.length === 0) return [];
  const lat0 = model.sites.reduce((a, s) => a + s.lngLat[1], 0) / model.sites.length;
  const dLat = cellKm / 111.32;
  const dLon = cellKm / (111.32 * Math.cos((lat0 * Math.PI) / 180));
  const cells = new Map<string, CapacityCell>();
  const reach = Math.ceil(reachKm / cellKm);
  for (const site of model.sites) {
    const h = hosting[site.id];
    if (!h) continue;
    const ci = Math.floor(site.lngLat[0] / dLon);
    const cj = Math.floor(site.lngLat[1] / dLat);
    for (let i = ci - reach; i <= ci + reach; i++) {
      for (let j = cj - reach; j <= cj + reach; j++) {
        const center: LngLat = [(i + 0.5) * dLon, (j + 0.5) * dLat];
        if (haversineKm(center, site.lngLat) > reachKm) continue;
        const key = `${i}:${j}`;
        const prev = cells.get(key);
        if (prev && prev.availableMw >= h.availableMw) continue;
        const [x0, y0, x1, y1] = [i * dLon, j * dLat, (i + 1) * dLon, (j + 1) * dLat];
        cells.set(key, {
          lngLat: center,
          ring: [[x0, y0], [x1, y0], [x1, y1], [x0, y1], [x0, y0]],
          siteId: site.id,
          availableMw: h.availableMw,
          limitedBy: h.limitedBy,
        });
      }
    }
  }
  return [...cells.values()];
}

export function nearestSite(model: DistrictModel, lngLat: LngLat): { site: LocalSite; distanceKm: number } | null {
  let best: { site: LocalSite; distanceKm: number } | null = null;
  for (const site of model.sites) {
    const d = haversineKm(site.lngLat, lngLat);
    if (!best || d < best.distanceKm) best = { site, distanceKm: d };
  }
  return best;
}

import type { GridModel, Recommendation, SimulationResult } from '../types/grid';
import type { DistrictModel } from './types';
import { haversineKm } from './simulate';

// Indicative: an 11kV interconnector to re-feed a site from the neighbouring substation.
export const TRANSFER_COST_HKD_M_PER_KM = 6;
export const TRANSFER_LEAD_MONTHS = 6;
const NEIGHBOUR_REACH_KM = 6;
const TARGET_UTILIZATION = 0.9;

/**
 * For an overloaded 132kV substation, moves its local sites nearest to a neighbouring substation
 * with spare capacity until the overloaded one drops to TARGET_UTILIZATION at its peak step.
 * This is how a utility relieves a primary substation without building one: re-feed 11kV load.
 */
export function transferRecommendations(
  model: DistrictModel,
  grid: GridModel,
  backbone: SimulationResult,
  overloadedId: string,
): Recommendation[] {
  const nodes = new Map(grid.nodes.map((n) => [n.id, n]));
  const from = nodes.get(overloadedId);
  if (!from || from.kind !== 'substation' || from.voltageKv !== 132) return [];
  const peakStep = backbone.steps.reduce((best, s, i) => (s.nodes[overloadedId].loadMw > backbone.steps[best].nodes[overloadedId].loadMw ? i : best), 0);
  const peakLoad = backbone.steps[peakStep].nodes[overloadedId].loadMw;
  let excess = peakLoad - TARGET_UTILIZATION * from.capacityMw;
  if (excess <= 0) return [];

  const spare = new Map(
    grid.nodes
      .filter((n) => n.id !== from.id && n.kind === 'substation' && n.voltageKv === 132 && haversineKm(n.lngLat, from.lngLat) <= NEIGHBOUR_REACH_KM)
      .map((n) => [n.id, TARGET_UTILIZATION * n.capacityMw - backbone.steps[peakStep].nodes[n.id].loadMw]),
  );
  // Share of the parent's peak each site carries, in MW at the peak step.
  const scale = from.peakDemandMw ? (peakLoad / from.peakDemandMw) : 1;
  const candidates = model.sites
    .filter((s) => s.parentId === from.id)
    .map((s) => {
      const target = [...spare.entries()]
        .filter(([, mw]) => mw > 0)
        .map(([id]) => ({ id, d: haversineKm(nodes.get(id)!.lngLat, s.lngLat) }))
        .sort((a, b) => a.d - b.d)[0];
      return { site: s, target, mw: s.peakDemandMw * Math.min(scale, 1.2) };
    })
    .filter((c) => c.target)
    .sort((a, b) => a.target!.d - b.target!.d);

  const moves = new Map<string, { siteIds: string[]; mw: number; km: number }>();
  for (const c of candidates) {
    if (excess <= 0) break;
    const room = spare.get(c.target!.id)!;
    if (room < c.mw) continue;
    spare.set(c.target!.id, room - c.mw);
    excess -= c.mw;
    const m = moves.get(c.target!.id) ?? { siteIds: [], mw: 0, km: 0 };
    m.siteIds.push(c.site.id);
    m.mw += c.mw;
    m.km += c.target!.d;
    moves.set(c.target!.id, m);
  }
  return [...moves.entries()].map(([toId, m]) => ({
    id: `transfer_${from.id}_${toId}`,
    kind: 'transfer_load' as const,
    targetId: from.id,
    endpoints: [from.id, toId] as [string, string],
    siteIds: m.siteIds,
    title: `Transfer ${m.siteIds.length} local substation${m.siteIds.length > 1 ? 's' : ''} (${Math.round(m.mw)} MW) from ${from.name} to ${nodes.get(toId)!.name}`,
    addedCapacityMw: Math.round(m.mw),
    costHkdM: Math.round(m.km * TRANSFER_COST_HKD_M_PER_KM),
    leadTimeMonths: TRANSFER_LEAD_MONTHS,
  }));
}

/** Applies transfer_load recommendations: re-parents the sites and moves their peak demand. Pure. */
export function applyTransfers(
  grid: GridModel,
  model: DistrictModel,
  recommendations: Recommendation[],
): { grid: GridModel; model: DistrictModel } {
  const transfers = recommendations.filter((r) => r.kind === 'transfer_load' && r.endpoints && r.siteIds);
  if (transfers.length === 0) return { grid, model };
  const newParent = new Map<string, string>();
  for (const r of transfers) for (const id of r.siteIds!) newParent.set(id, r.endpoints![1]);
  const delta = new Map<string, number>();
  const sites = model.sites.map((s) => {
    const to = newParent.get(s.id);
    if (!to || to === s.parentId) return s;
    delta.set(s.parentId, (delta.get(s.parentId) ?? 0) - s.peakDemandMw);
    delta.set(to, (delta.get(to) ?? 0) + s.peakDemandMw);
    return { ...s, parentId: to };
  });
  const feeders = model.feeders.map((f) => (newParent.has(f.siteId) ? { ...f, parentId: newParent.get(f.siteId)! } : f));
  const nodes = grid.nodes.map((n) => (delta.has(n.id) ? { ...n, peakDemandMw: Math.max(0, (n.peakDemandMw ?? 0) + delta.get(n.id)!) } : n));
  return { grid: { ...grid, nodes }, model: { ...model, sites, feeders } };
}

import type { GridModel, Recommendation } from '../types/grid';

/** Scenario-only suggestions (relocation, phasing, storage) are advisory, not grid mutations. */
export function applyRecommendations(grid: GridModel, recommendations: Recommendation[]): GridModel {
  const result: GridModel = {
    nodes: grid.nodes.map(node => ({ ...node, lngLat: [...node.lngLat] })),
    lines: grid.lines.map(line => ({ ...line })),
    demandProfiles: { ...grid.demandProfiles }, dataCenterProfiles: { ...grid.dataCenterProfiles },
  };
  for (const key of Object.keys(result.demandProfiles) as (keyof GridModel['demandProfiles'])[]) result.demandProfiles[key] = [...grid.demandProfiles[key]];
  for (const key of Object.keys(result.dataCenterProfiles) as (keyof GridModel['dataCenterProfiles'])[]) result.dataCenterProfiles[key] = [...grid.dataCenterProfiles[key]];
  const applied = new Set<string>();
  for (const rec of recommendations) {
    if (applied.has(rec.id)) continue;
    applied.add(rec.id);
    if (!(rec.addedCapacityMw > 0)) continue;
    if (rec.kind === 'upgrade_substation') {
      const node = result.nodes.find(node => node.id === rec.targetId && node.kind === 'substation');
      if (node) node.capacityMw += rec.addedCapacityMw;
    } else if (rec.kind === 'reinforce_line') {
      const line = result.lines.find(line => line.id === rec.targetId);
      if (line && line.capacityMw > 0) {
        line.reactancePu *= line.capacityMw / (line.capacityMw + rec.addedCapacityMw);
        line.capacityMw += rec.addedCapacityMw;
      }
    } else if (rec.kind === 'new_line') {
      // The shared contract has no voltage/reactance/length for a new line.
      // Refuse to silently invent electrical parameters; propose a contract extension.
      throw new Error('new_line needs voltage, reactance and length in the recommendation contract');
    }
  }
  return result;
}

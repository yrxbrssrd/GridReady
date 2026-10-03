import type { DataCenterProfileId, GridModel, Scenario, SimulationResult } from '../types/grid';
import { prepare, type Topology } from './flow';
import { ratio, simulatePrepared } from './simulation';

/** Call-local reuse only: no identity caches that could survive a grid/scenario edit. */
export function hostingPrepared(grid: GridModel, _scenario: Scenario, nodeId: string,
  profile: DataCenterProfileId, topology: Topology, baseline: SimulationResult): number {
  const target = topology.index.get(nodeId);
  if (target === undefined || grid.nodes[target].kind !== 'substation' || !topology.connected[target]
    || baseline.steps.some(step => step.unservedMw > 1e-6)) return 0;
  const local = new Float64Array(grid.nodes.length);
  local[target] = 1;
  // Dispatch is piecewise linear: imports ramp first, then proportional plant output.
  // Two unit-load solves give exact flow sensitivities for every bisection trial.
  function response(supply: number[], total: number) {
    const generation = Float64Array.from(supply, value => total > 0 ? value / total : 0);
    const flows = total > 0 ? topology.flows(Float64Array.from(generation, (value, i) => value - local[i]))
      : new Float64Array(grid.lines.length);
    return { generation, flows, loads: topology.throughput(local, flows) };
  }
  const importing = response(topology.imports, topology.importTotal);
  const generating = response(topology.plants, topology.plantTotal);
  const nodeLimits = grid.nodes.map(node => Math.max(1, baseline.peakUtilization[node.id]) + 1e-6);
  const lineLimits = grid.lines.map(line => Math.max(1, baseline.peakUtilization[line.id]) + 1e-6);
  function fits(mw: number) {
    for (const step of baseline.steps) {
      const extra = mw * grid.dataCenterProfiles[profile][step.step];
      const demand = step.totalDemandMw;
      if (demand + extra > topology.importTotal + topology.plantTotal + 1e-6) return false;
      const imported = Math.min(extra, Math.max(0, topology.importTotal - demand));
      const produced = extra - imported;
      for (let i = 0; i < grid.nodes.length; i++) {
        const node = grid.nodes[i], state = step.nodes[node.id];
        const load = node.kind === 'substation'
          ? state.loadMw + imported * importing.loads[i] + produced * generating.loads[i]
          : state.generationMw + imported * importing.generation[i] + produced * generating.generation[i];
        if (ratio(load, node.capacityMw) > nodeLimits[i]) return false;
      }
      for (let i = 0; i < grid.lines.length; i++) {
        const line = grid.lines[i];
        const flow = step.lines[line.id].flowMw + imported * importing.flows[i] + produced * generating.flows[i];
        if (ratio(Math.abs(flow), line.capacityMw) > lineLimits[i]) return false;
      }
    }
    return true;
  }
  if (!fits(0)) return 0;
  if (fits(5000)) return 5000;
  let low = 0, high = 5000;
  while (high - low > 5) {
    const mid = (low + high) / 2;
    if (fits(mid)) low = mid; else high = mid;
  }
  return low;
}

export function hostingCapacity(grid: GridModel, scenario: Scenario, nodeId: string, profile: DataCenterProfileId): number {
  const topology = prepare(grid, scenario);
  return hostingPrepared(grid, scenario, nodeId, profile, topology, simulatePrepared(grid, scenario, topology));
}

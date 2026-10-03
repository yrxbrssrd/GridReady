import type { DataCenterProfileId, GridModel, Scenario, SimulationResult } from '../types/grid';
import { prepare, type Topology } from './flow';
import { simulatePrepared } from './simulation';

/** Prepare numeric baseline arrays once for all alternative sites in an assessment. */
export function createHostingSearch(grid: GridModel, topology: Topology, baseline: SimulationResult) {
  const n = grid.nodes.length, m = grid.lines.length, width = n + m;
  const loads = new Float64Array(baseline.steps.length * width);
  const limits = new Float64Array(width);
  const importRoom = new Float64Array(baseline.steps.length);
  const generationRoom = new Float64Array(baseline.steps.length);
  const unserved = baseline.steps.some(step => step.unservedMw > 1e-6);
  function limit(capacity: number, peak: number) {
    const utilization = Math.max(1, peak) + 1e-6;
    return capacity > 0 ? capacity * utilization : utilization === Infinity ? Infinity : 1e-9;
  }
  grid.nodes.forEach((node, i) => { limits[i] = limit(node.capacityMw, baseline.peakUtilization[node.id]); });
  grid.lines.forEach((line, i) => { limits[n + i] = limit(line.capacityMw, baseline.peakUtilization[line.id]); });
  baseline.steps.forEach((step, s) => {
    importRoom[s] = Math.max(0, topology.importTotal - step.totalDemandMw);
    generationRoom[s] = topology.importTotal + topology.plantTotal - step.totalDemandMw + 1e-6;
    grid.nodes.forEach((node, i) => {
      loads[s * width + i] = node.kind === 'substation' ? step.nodes[node.id].loadMw : step.nodes[node.id].generationMw;
    });
    grid.lines.forEach((line, i) => { loads[s * width + n + i] = step.lines[line.id].flowMw; });
  });

  return (nodeId: string, profile: DataCenterProfileId): number => {
    const target = topology.index.get(nodeId);
    if (target === undefined || grid.nodes[target].kind !== 'substation' || !topology.connected[target] || unserved) return 0;
    const local = new Float64Array(n);
    local[target] = 1;
    // Dispatch has two linear regimes. Reuse their unit-load flow responses for
    // all bisection trials, retaining the original dispatch-crossover behaviour.
    function response(supply: number[], total: number) {
      const generation = Float64Array.from(supply, value => total > 0 ? value / total : 0);
      const flows = total > 0 ? topology.flows(Float64Array.from(generation, (value, i) => value - local[i])) : new Float64Array(m);
      const throughput = topology.throughput(local, flows);
      const coefficients = new Float64Array(width);
      grid.nodes.forEach((node, i) => { coefficients[i] = node.kind === 'substation' ? throughput[i] : generation[i]; });
      coefficients.set(flows, n);
      return coefficients;
    }
    const importing = response(topology.imports, topology.importTotal);
    const generating = response(topology.plants, topology.plantTotal);
    const curve = grid.dataCenterProfiles[profile];
    function fits(mw: number) {
      for (let s = 0; s < baseline.steps.length; s++) {
        const extra = mw * curve[baseline.steps[s].step];
        if (extra > generationRoom[s]) return false;
        const imported = Math.min(extra, importRoom[s]), produced = extra - imported;
        const offset = s * width;
        for (let i = 0; i < n; i++) {
          if (loads[offset + i] + imported * importing[i] + produced * generating[i] > limits[i]) return false;
        }
        for (let i = n; i < width; i++) {
          if (Math.abs(loads[offset + i] + imported * importing[i] + produced * generating[i]) > limits[i]) return false;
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
  };
}

export function hostingCapacity(grid: GridModel, scenario: Scenario, nodeId: string, profile: DataCenterProfileId): number {
  const topology = prepare(grid, scenario);
  return createHostingSearch(grid, topology, simulatePrepared(grid, scenario, topology))(nodeId, profile);
}

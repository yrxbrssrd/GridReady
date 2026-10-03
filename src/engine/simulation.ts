import { STEPS_PER_DAY, WARNING_UTILIZATION, OVERLOAD_UTILIZATION,
  type GridModel, type Scenario, type SimulationResult, type StepResult, type Violation,
} from '../types/grid';
import { prepare, type Topology } from './flow';

export const DAY_FACTOR = { summer_peak: 1, typical: 0.85, winter: 0.65 } as const;
export const ratio = (load: number, capacity: number) => capacity > 0 ? load / capacity : load > 1e-9 ? Infinity : 0;

export function simulatePrepared(grid: GridModel, scenario: Scenario, topology: Topology): SimulationResult {
  const dcLoads = grid.nodes.map(() => new Float64Array(STEPS_PER_DAY));
  for (const dc of scenario.dataCenters) {
    const i = topology.index.get(dc.connectNodeId);
    if (i === undefined || grid.nodes[i].kind !== 'substation') throw new Error(`Invalid data centre connection: ${dc.connectNodeId}`);
    for (let s = 0; s < STEPS_PER_DAY; s++) dcLoads[i][s] += dc.capacityMw * grid.dataCenterProfiles[dc.profile][s];
  }
  const steps: StepResult[] = [];
  for (let step = 0; step < STEPS_PER_DAY; step++) {
    const local = Float64Array.from(grid.nodes, (node, i) => node.kind === 'substation'
      ? (node.peakDemandMw ?? 0) * (node.demandProfile ? grid.demandProfiles[node.demandProfile][step] : 0)
        * (scenario.demandScale ?? 1) * DAY_FACTOR[scenario.dayType] + dcLoads[i][step] : 0);
    const totalDemandMw = local.reduce((a, b) => a + b, 0);
    let demand = 0;
    local.forEach((load, i) => { if (topology.connected[i]) demand += load; });
    const importMw = Math.min(demand, topology.importTotal);
    const plantMw = Math.min(Math.max(0, demand - importMw), topology.plantTotal);
    const totalGenerationMw = importMw + plantMw;
    const servedFraction = demand > 0 ? totalGenerationMw / demand : 0;
    const generation = Float64Array.from(grid.nodes, (_, i) =>
      (topology.importTotal ? topology.imports[i] * importMw / topology.importTotal : 0)
      + (topology.plantTotal ? topology.plants[i] * plantMw / topology.plantTotal : 0));
    local.forEach((load, i) => { local[i] = topology.connected[i] ? load * servedFraction : 0; });
    const injections = Float64Array.from(generation, (value, i) => value - local[i]);
    const flows = topology.flows(injections);
    const throughput = topology.throughput(local, flows);
    const nodes: StepResult['nodes'] = {};
    const lines: StepResult['lines'] = {};
    grid.nodes.forEach((node, i) => {
      const loadMw = node.kind === 'substation' ? throughput[i] : 0;
      nodes[node.id] = { loadMw, generationMw: generation[i], utilization: ratio(node.kind === 'substation' ? loadMw : generation[i], node.capacityMw) };
    });
    grid.lines.forEach((line, i) => { lines[line.id] = { flowMw: flows[i], utilization: ratio(Math.abs(flows[i]), line.capacityMw) }; });
    steps.push({ step, totalDemandMw, totalGenerationMw, unservedMw: Math.max(0, totalDemandMw - totalGenerationMw), nodes, lines });
  }
  const peakUtilization: Record<string, number> = {};
  const violations: Violation[] = [];
  for (const elementType of ['node', 'line'] as const) {
    for (const element of elementType === 'node' ? grid.nodes : grid.lines) {
      let peak = 0, peakStep = 0, start = -1, bestStart = 0, bestEnd = -1;
      for (let step = 0; step <= STEPS_PER_DAY; step++) {
        const value = step < STEPS_PER_DAY ? (elementType === 'node' ? steps[step].nodes[element.id] : steps[step].lines[element.id]).utilization : 0;
        if (value > peak) { peak = value; peakStep = step; }
        if (step < STEPS_PER_DAY && value >= WARNING_UTILIZATION) { if (start < 0) start = step; }
        else if (start >= 0) {
          if (step - start > bestEnd - bestStart + 1) { bestStart = start; bestEnd = step - 1; }
          start = -1;
        }
      }
      peakUtilization[element.id] = peak;
      if (bestEnd >= 0) violations.push({ elementId: element.id, elementType,
        severity: peak > OVERLOAD_UTILIZATION + 1e-9 ? 'overload' : 'warning',
        startStep: bestStart, endStep: bestEnd, peakUtilization: peak, peakStep });
    }
  }
  violations.sort((a, b) => b.peakUtilization - a.peakUtilization);
  return { steps, peakUtilization, violations };
}

export function simulateDay(grid: GridModel, scenario: Scenario): SimulationResult {
  return simulatePrepared(grid, scenario, prepare(grid, scenario));
}

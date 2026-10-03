// STUB. Owned by GPT under task T-01, which replaces everything in src/engine/.
// It only exists so the UI can be built in parallel. Line flows are always 0 here.

import {
  STEPS_PER_DAY,
  WARNING_UTILIZATION,
  type DataCenterProfileId,
  type FeasibilityReport,
  type GridModel,
  type Recommendation,
  type NodeState,
  type Scenario,
  type SimulationResult,
  type StepResult,
} from '../types/grid';

export function simulateDay(grid: GridModel, scenario: Scenario): SimulationResult {
  const steps: StepResult[] = [];
  const peakUtilization: Record<string, number> = {};
  for (let step = 0; step < STEPS_PER_DAY; step++) {
    const nodes: Record<string, NodeState> = {};
    let totalDemandMw = 0;
    for (const node of grid.nodes) {
      const local = node.peakDemandMw && node.demandProfile
        ? node.peakDemandMw * grid.demandProfiles[node.demandProfile][step] * scenario.demandScale
        : 0;
      const dc = scenario.dataCenters
        .filter((d) => d.connectNodeId === node.id)
        .reduce((sum, d) => sum + d.capacityMw * grid.dataCenterProfiles[d.profile][step], 0);
      const loadMw = local + dc;
      totalDemandMw += loadMw;
      const utilization = node.kind === 'substation' ? loadMw / node.capacityMw : 0;
      nodes[node.id] = { loadMw, generationMw: 0, utilization };
      peakUtilization[node.id] = Math.max(peakUtilization[node.id] ?? 0, utilization);
    }
    const lines = Object.fromEntries(grid.lines.map((l) => [l.id, { flowMw: 0, utilization: 0 }]));
    steps.push({ step, totalDemandMw, totalGenerationMw: totalDemandMw, unservedMw: 0, nodes, lines });
  }
  return { steps, violations: [], peakUtilization };
}

export function assessDataCenter(grid: GridModel, scenario: Scenario, dataCenterId: string): FeasibilityReport {
  const dc = scenario.dataCenters.find((d) => d.id === dataCenterId);
  if (!dc) throw new Error(`Unknown data centre ${dataCenterId}`);
  const result = simulateDay(grid, scenario);
  const peak = result.peakUtilization[dc.connectNodeId] ?? 0;
  return {
    dataCenterId,
    verdict: peak <= WARNING_UTILIZATION ? 'feasible' : peak <= 1 ? 'feasible_with_upgrades' : 'infeasible',
    hostingCapacityMw: hostingCapacity(grid, { ...scenario, dataCenters: scenario.dataCenters.filter((d) => d.id !== dataCenterId) }, dc.connectNodeId, dc.profile),
    violations: [],
    recommendations: [],
    alternatives: [],
  };
}

export function hostingCapacity(grid: GridModel, scenario: Scenario, nodeId: string, _profile: DataCenterProfileId): number {
  const node = grid.nodes.find((n) => n.id === nodeId);
  if (!node) return 0;
  const result = simulateDay(grid, scenario);
  const peakLoad = Math.max(...result.steps.map((s) => s.nodes[nodeId].loadMw));
  return Math.max(0, node.capacityMw - peakLoad);
}

export function applyRecommendations(grid: GridModel, _recommendations: Recommendation[]): GridModel {
  return grid;
}

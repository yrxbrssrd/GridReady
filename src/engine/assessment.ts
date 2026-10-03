import type { Alternative, FeasibilityReport, GridModel, LngLat, Recommendation, Scenario, SimulationResult } from '../types/grid';
import { STEP_MINUTES } from '../types/grid';
import { prepare } from './flow';
import { hostingPrepared } from './hosting';
import { simulateDay, simulatePrepared } from './simulation';
import { applyRecommendations } from './recommendations';
import { BATTERY_COST_HKD_M_PER_MWH, BATTERY_LEAD_MONTHS, CABLE_COST_HKD_M_PER_KM,
  CABLE_LEAD_MONTHS, TRANSFORMER_LEAD_MONTHS, TRANSFORMER_UNIT_COST_HKD_M, TRANSFORMER_UNIT_MW } from './costs';

function distance(a: LngLat, b: LngLat): number {
  const rad = Math.PI / 180, lat = (b[1] - a[1]) * rad, lng = (b[0] - a[0]) * rad;
  const h = Math.sin(lat / 2) ** 2 + Math.cos(a[1] * rad) * Math.cos(b[1] * rad) * Math.sin(lng / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(Math.min(1, h)));
}
const hasUnserved = (result: SimulationResult) => result.steps.some(step => step.unservedMw > 1e-6);

export function assessDataCenter(grid: GridModel, scenario: Scenario, dataCenterId: string): FeasibilityReport {
  const dc = scenario.dataCenters.find(dc => dc.id === dataCenterId);
  if (!dc) throw new Error(`Unknown data centre ${dataCenterId}`);
  const baselineScenario = { ...scenario, dataCenters: scenario.dataCenters.filter(item => item.id !== dataCenterId) };
  const topology = prepare(grid, scenario);
  const baseline = simulatePrepared(grid, baselineScenario, topology);
  const withDc = simulatePrepared(grid, scenario, topology);
  const caused = (result: SimulationResult) => result.violations.filter(violation =>
    violation.peakUtilization > (baseline.peakUtilization[violation.elementId] ?? 0) + 0.005);
  const violations = caused(withDc);
  const hostingCapacityMw = hostingPrepared(grid, baselineScenario, dc.connectNodeId, dc.profile, topology, baseline);
  const alternatives: Alternative[] = [];
  grid.nodes.forEach((node, i) => {
    if (node.kind !== 'substation' || node.id === dc.connectNodeId || !topology.connected[i]) return;
    const distanceKm = distance(dc.lngLat, node.lngLat);
    if (distanceKm > 20) return;
    const capacity = hostingPrepared(grid, baselineScenario, node.id, dc.profile, topology, baseline);
    if (capacity > 0) alternatives.push({ nodeId: node.id, hostingCapacityMw: capacity, distanceKm });
  });
  alternatives.sort((a, b) => b.hostingCapacityMw - a.hostingCapacityMw || a.distanceKm - b.distanceKm || a.nodeId.localeCompare(b.nodeId));
  alternatives.splice(3);
  const fixes: Recommendation[] = [];
  let upgraded = grid, verified = withDc;
  const overloads = (result: SimulationResult) => result.violations.filter(v => v.severity === 'overload');
  const initialOverloads = violations.filter(v => v.severity === 'overload');
  if (initialOverloads.length && !hasUnserved(withDc)) for (let round = 0; round < 6; round++) {
    // Resolve every overload, including rerouting effects and pre-existing overloads,
    // before claiming that the combined fix set clears the grid.
    const worst = overloads(verified)[0];
    if (!worst) break;
    let rec: Recommendation;
    if (worst.elementType === 'node') {
      const node = upgraded.nodes.find(node => node.id === worst.elementId)!;
      if (node.kind !== 'substation') break;
      const unit = TRANSFORMER_UNIT_MW[node.voltageKv];
      const peakMw = Math.max(...verified.steps.map(step => step.nodes[node.id].loadMw));
      const units = Math.max(1, Math.ceil((peakMw / 0.9 - node.capacityMw) / unit));
      rec = { id: `${dataCenterId}-fix-${round}`, kind: 'upgrade_substation', targetId: node.id,
        title: `Add ${units} × ${unit} MW transformers at ${node.name}`,
        addedCapacityMw: units * unit, costHkdM: units * TRANSFORMER_UNIT_COST_HKD_M[node.voltageKv], leadTimeMonths: TRANSFORMER_LEAD_MONTHS };
    } else {
      const line = upgraded.lines.find(line => line.id === worst.elementId)!;
      const from = grid.nodes.find(node => node.id === line.from)!, to = grid.nodes.find(node => node.id === line.to)!;
      rec = { id: `${dataCenterId}-fix-${round}`, kind: 'reinforce_line', targetId: line.id,
        title: `Add a parallel ${line.voltageKv} kV circuit from ${from.name} to ${to.name}`,
        addedCapacityMw: line.capacityMw, costHkdM: line.lengthKm * CABLE_COST_HKD_M_PER_KM[line.voltageKv], leadTimeMonths: CABLE_LEAD_MONTHS[line.voltageKv] };
    }
    fixes.push(rec);
    upgraded = applyRecommendations(grid, fixes);
    verified = simulateDay(upgraded, scenario);
  }
  const recommendations: Recommendation[] = [];
  if (hostingCapacityMw > 0 && hostingCapacityMw < dc.capacityMw) recommendations.push({
    id: `${dataCenterId}-phase`, kind: 'phase_load', targetId: dc.id,
    title: `Energise ${Math.floor(hostingCapacityMw)} MW now, the rest after upgrades`,
    addedCapacityMw: hostingCapacityMw, costHkdM: 0, leadTimeMonths: 0,
  });
  recommendations.push(...fixes);
  const alternative = alternatives.find(alt => alt.hostingCapacityMw >= dc.capacityMw);
  if (alternative && initialOverloads.length) recommendations.push({
    id: `${dataCenterId}-relocate`, kind: 'connect_elsewhere', targetId: alternative.nodeId,
    title: `Connect at ${grid.nodes.find(node => node.id === alternative.nodeId)!.name}`,
    addedCapacityMw: dc.capacityMw, costHkdM: alternative.distanceKm * CABLE_COST_HKD_M_PER_KM[132], leadTimeMonths: CABLE_LEAD_MONTHS[132],
  });
  // A battery is only offered for a single short overload interval, using the
  // union of actual overload steps (not the longer amber warning interval).
  const overloadedSteps = withDc.steps.filter(step => initialOverloads.some(v =>
    (v.elementType === 'node' ? step.nodes[v.elementId] : step.lines[v.elementId]).utilization > 1 + 1e-9));
  if (overloadedSteps.length > 0 && overloadedSteps.length <= 4
    && overloadedSteps.at(-1)!.step - overloadedSteps[0].step + 1 === overloadedSteps.length && !hasUnserved(withDc)) {
    let excessMw = 0;
    for (const step of overloadedSteps) for (const v of initialOverloads) {
      const capacity = v.elementType === 'node' ? grid.nodes.find(node => node.id === v.elementId)!.capacityMw : grid.lines.find(line => line.id === v.elementId)!.capacityMw;
      const utilization = (v.elementType === 'node' ? step.nodes[v.elementId] : step.lines[v.elementId]).utilization;
      excessMw = Math.max(excessMw, (utilization - 1) * capacity);
    }
    const mwh = excessMw * overloadedSteps.length * STEP_MINUTES / 60;
    recommendations.push({ id: `${dataCenterId}-storage`, kind: 'onsite_storage', targetId: dc.id,
      title: `Consider ${Math.ceil(excessMw)} MW / ${Math.ceil(mwh)} MWh onsite storage (alternative)`,
      addedCapacityMw: excessMw, costHkdM: mwh * BATTERY_COST_HKD_M_PER_MWH, leadTimeMonths: BATTERY_LEAD_MONTHS });
  }
  return { dataCenterId, hostingCapacityMw, violations, alternatives, recommendations,
    verdict: hasUnserved(withDc) ? 'infeasible' : !initialOverloads.length ? 'feasible'
      : !hasUnserved(verified) && !overloads(verified).length ? 'feasible_with_upgrades' : 'infeasible' };
}

import { OVERLOAD_UTILIZATION, type ContingencyResult, type GridModel, type N1Report, type Scenario } from '../types/grid';
import { simulateDay } from './simulation';

const WORSENING_TOLERANCE = 0.005;
const UNSERVED_TOLERANCE_MW = 1e-6;

/** Check each line/substation outage against the supplied scenario, including its existing outages. */
export function checkN1(grid: GridModel, scenario: Scenario, elementIds?: string[]): N1Report {
  const eligible = [
    ...grid.lines.map(line => ({ id: line.id, type: 'line' as const })),
    ...grid.nodes.filter(node => node.kind === 'substation').map(node => ({ id: node.id, type: 'node' as const })),
  ];
  const requested = elementIds === undefined ? undefined : new Set(elementIds);
  if (requested) {
    const ids = new Set(eligible.map(element => element.id));
    for (const id of requested) {
      if (!ids.has(id)) throw new Error(`Invalid N-1 candidate (expected a line or substation): ${id}`);
    }
  }
  const candidates = requested ? eligible.filter(element => requested.has(element.id)) : eligible;
  if (!candidates.length) return { secure: true, failures: [], checked: 0 };

  const baseline = simulateDay(grid, scenario);
  const ranked: { result: ContingencyResult; peak: number }[] = [];
  for (const candidate of candidates) {
    const result = simulateDay(grid, { ...scenario, outages: [...(scenario.outages ?? []), candidate.id] });
    const violations = result.violations.filter(violation =>
      violation.peakUtilization > OVERLOAD_UTILIZATION + 1e-9 &&
      violation.peakUtilization > baseline.peakUtilization[violation.elementId] + WORSENING_TOLERANCE + 1e-9);
    const unservedMw = Math.max(...result.steps.map(step => step.unservedMw));
    if (!violations.length && unservedMw <= UNSERVED_TOLERANCE_MW) continue;
    ranked.push({
      result: { outageId: candidate.id, outageType: candidate.type, violations,
        unservedMw: unservedMw > UNSERVED_TOLERANCE_MW ? unservedMw : 0 },
      peak: Math.max(0, ...Object.values(result.peakUtilization)),
    });
  }
  ranked.sort((a, b) => b.result.unservedMw - a.result.unservedMw || b.peak - a.peak ||
    a.result.outageId.localeCompare(b.result.outageId));
  const failures = ranked.map(entry => entry.result);
  return { secure: failures.length === 0, failures, checked: candidates.length };
}

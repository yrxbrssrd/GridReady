import { hkGrid } from '../data/grid';
import { applyTransfers, capacityMap, districtModel, siteHostingCapacity, transferRecommendations } from '../district';
import { applyRecommendations, assessDataCenter, simulateDay } from '../engine';
import type { Recommendation } from '../types/grid';
import type { Evaluation, EvaluationInput } from './types';

/** Same settled scenario as useGridApp, with its duplicate day simulations removed. */
export function evaluateScenario({ scenario, activeDcId, fixesApplied }: EvaluationInput): Evaluation {
  const dc = scenario.dataCenters.find(dc => dc.id === activeDcId);
  const before = simulateDay(hkGrid, scenario);
  let report = dc ? assessDataCenter(hkGrid, scenario, dc.id) : null;
  let transfers: Recommendation[] = [];
  let relieved = { grid: hkGrid, model: districtModel };
  if (report && dc && report.verdict !== 'feasible') {
    const shortfall = Math.max(0, dc.capacityMw - report.hostingCapacityMw);
    transfers = report.violations
      .filter(v => v.severity === 'overload' && v.elementType === 'node')
      .map(v => v.elementId)
      .filter(id => hkGrid.nodes.find(node => node.id === id)?.voltageKv === 132)
      .flatMap(id => transferRecommendations(districtModel, hkGrid, before, id))
      .filter(rec => rec.addedCapacityMw >= Math.max(10, 0.15 * shortfall));
    if (transfers.length) {
      relieved = applyTransfers(hkGrid, districtModel, transfers);
      const remaining = assessDataCenter(relieved.grid, scenario, dc.id);
      report = { ...report, verdict: remaining.verdict === 'feasible' ? 'feasible_with_upgrades' : remaining.verdict,
        recommendations: [...transfers, ...remaining.recommendations] };
    }
  }
  let fixedGrid = hkGrid, fixedModel = districtModel;
  if (fixesApplied && report) {
    const physical = report.recommendations.filter(rec => !['transfer_load', 'connect_elsewhere', 'onsite_storage', 'phase_load'].includes(rec.kind));
    fixedGrid = applyRecommendations(relieved.grid, physical);
    fixedModel = relieved.model;
  }
  const after = fixesApplied ? simulateDay(fixedGrid, scenario) : null;
  const hosting = siteHostingCapacity(fixedModel, fixedGrid, scenario, after ?? before);
  const cells = capacityMap(fixedModel, hosting);
  const local = dc?.connectSiteId ? hosting[dc.connectSiteId] : undefined;
  if (report && dc && local) report = { ...report, hostingCapacityMw: Math.min(report.hostingCapacityMw, local.availableMw + dc.capacityMw) };
  return { before, after, report, transfers, fixedGrid, fixedModel, hosting, cells };
}

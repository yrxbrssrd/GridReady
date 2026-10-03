// Independent copy of the settled useGridApp calculation, kept as a parity oracle.
import { hkGrid } from '../../data/grid';
import { applyTransfers, capacityMap, districtModel, siteHostingCapacity, transferRecommendations } from '../../district';
import { applyRecommendations, assessDataCenter, simulateDay } from '../../engine';
import type { Scenario } from '../../types/grid';

export function referenceEvaluation(input: { scenario: Scenario; activeDcId: string | null; fixesApplied: boolean; requestMw: number }) {
  const { scenario, activeDcId, fixesApplied } = input;
  const dc = scenario.dataCenters.find(d => d.id === activeDcId);
  let report = dc ? assessDataCenter(hkGrid, scenario, dc.id) : null;
  const sim = simulateDay(hkGrid, scenario);
  const shortfall = Math.max(0, (dc?.capacityMw ?? 0) - (report?.hostingCapacityMw ?? 0));
  const transfers = report && report.verdict !== 'feasible' ? report.violations
    .filter(v => v.severity === 'overload' && v.elementType === 'node')
    .map(v => v.elementId)
    .filter(id => hkGrid.nodes.find(n => n.id === id)?.voltageKv === 132)
    .flatMap(id => transferRecommendations(districtModel, hkGrid, sim, id))
    .filter(t => t.addedCapacityMw >= Math.max(10, 0.15 * shortfall)) : [];
  if (report && transfers.length) {
    const relieved = applyTransfers(hkGrid, districtModel, transfers);
    const remaining = assessDataCenter(relieved.grid, scenario, dc!.id);
    report = { ...report, verdict: remaining.verdict === 'feasible' ? 'feasible_with_upgrades' : remaining.verdict,
      recommendations: [...transfers, ...remaining.recommendations] };
  }
  let fixed = { grid: hkGrid, model: districtModel };
  if (fixesApplied && report) {
    const t = applyTransfers(hkGrid, districtModel, transfers);
    const rest = report.recommendations.filter(r => !['transfer_load', 'connect_elsewhere', 'onsite_storage', 'phase_load'].includes(r.kind));
    fixed = { grid: applyRecommendations(t.grid, rest), model: t.model };
  }
  const before = simulateDay(hkGrid, scenario);
  const after = fixesApplied ? simulateDay(fixed.grid, scenario) : null;
  const hosting = siteHostingCapacity(fixed.model, fixed.grid, scenario, after ?? simulateDay(fixed.grid, scenario));
  const cells = capacityMap(fixed.model, hosting);
  const local = dc?.connectSiteId ? hosting[dc.connectSiteId] : undefined;
  if (report && dc && local) report = { ...report, hostingCapacityMw: Math.min(report.hostingCapacityMw, local.availableMw + dc.capacityMw) };
  return { before, after, report, transfers, fixedGrid: fixed.grid, fixedModel: fixed.model, hosting, cells };
}

export function scenarioFor(count = 1): Scenario {
  return { dayType: 'summer_peak', demandScale: 1, outages: [], dataCenters: ['sandy_ridge', 'san_tin', 'centenary', 'tai_po_400'].slice(0, count).map((id, i) => {
    const node = hkGrid.nodes.find(node => node.id === id)!;
    return { id: `dc-${i}`, name: `Campus ${i + 1}`, lngLat: node.lngLat, connectNodeId: id, capacityMw: 300, profile: 'ai_training' as const };
  }) };
}

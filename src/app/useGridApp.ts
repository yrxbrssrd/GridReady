import { useCallback, useDeferredValue, useEffect, useMemo, useState } from 'react';
import { hkGrid } from '../data/grid';
import {
  applyTransfers,
  capacityMap,
  districtModel,
  localStates,
  nearestSite,
  siteHostingCapacity,
  transferRecommendations,
} from '../district';
import { applyRecommendations, assessDataCenter, simulateDay } from '../engine';
import { nearestSubstation, type DistrictOverlay } from '../map';
import { LOCAL_CONNECTION_MAX_MW } from '../types/district';
import {
  OVERLOAD_UTILIZATION,
  STEPS_PER_DAY,
  type DataCenter,
  type DataCenterProfileId,
  type DayType,
  type FeasibilityReport,
  type LngLat,
  type Recommendation,
  type Scenario,
} from '../types/grid';

export type Selection = { id: string; kind: 'node' | 'line' | 'datacenter' | 'site' } | null;

const PLAY_INTERVAL_MS = 160;
const DEFAULT_STEP = 38; // 19:00, around the evening peak

/** Where a data centre of this size connects: a local 11kV site if small enough, else a substation. */
export function connectionFor(lngLat: LngLat, capacityMw: number): Pick<DataCenter, 'connectNodeId' | 'connectSiteId'> {
  if (capacityMw <= LOCAL_CONNECTION_MAX_MW) {
    const site = nearestSite(districtModel, lngLat);
    if (site && site.distanceKm < 3) return { connectNodeId: site.site.parentId, connectSiteId: site.site.id };
  }
  return { connectNodeId: nearestSubstation(hkGrid, lngLat)?.node.id ?? hkGrid.nodes[0].id, connectSiteId: undefined };
}

/**
 * The full report for one data centre: the engine's backbone assessment, with district load transfers
 * offered first (they are cheaper and faster than new transformers), then whatever upgrades remain.
 */
function assess(scenario: Scenario, dcId: string): { report: FeasibilityReport; transfers: Recommendation[] } {
  const report = assessDataCenter(hkGrid, scenario, dcId);
  if (report.verdict === 'feasible') return { report, transfers: [] };
  const sim = simulateDay(hkGrid, scenario);
  const overloadedPrimaries = report.violations
    .filter((v) => v.severity === 'overload' && v.elementType === 'node')
    .map((v) => v.elementId)
    .filter((id) => hkGrid.nodes.find((n) => n.id === id)?.voltageKv === 132);
  // Only offer transfers that move a meaningful share of the shortfall.
  const shortfall = Math.max(0, (scenario.dataCenters.find((d) => d.id === dcId)?.capacityMw ?? 0) - report.hostingCapacityMw);
  const transfers = overloadedPrimaries
    .flatMap((id) => transferRecommendations(districtModel, hkGrid, sim, id))
    .filter((t) => t.addedCapacityMw >= Math.max(10, 0.15 * shortfall));
  if (transfers.length === 0) return { report, transfers };
  const relieved = applyTransfers(hkGrid, districtModel, transfers);
  const remaining = assessDataCenter(relieved.grid, scenario, dcId);
  return {
    report: {
      ...report,
      verdict: remaining.verdict === 'feasible' ? 'feasible_with_upgrades' : remaining.verdict,
      recommendations: [...transfers, ...remaining.recommendations],
    },
    transfers,
  };
}

/** Smallest unused number for a default "Data center N" name. */
function nextNumber(list: DataCenter[]): number {
  const used = new Set(list.map((d) => Number(/^Data center (\d+)$/.exec(d.name)?.[1])));
  let n = 1;
  while (used.has(n)) n++;
  return n;
}

export function useGridApp() {
  const [dayType, setDayType] = useState<DayType>('summer_peak');
  const [demandScale, setDemandScale] = useState(1);
  const [dataCenters, setDataCenters] = useState<DataCenter[]>([]);
  const [activeDcId, setActiveDcId] = useState<string | null>(null);
  const [fixesApplied, setFixesApplied] = useState(false);
  const [step, setStep] = useState(DEFAULT_STEP);
  const [playing, setPlaying] = useState(false);
  const [selection, setSelection] = useState<Selection>(null);
  const [placing, setPlacing] = useState(true);

  const scenario: Scenario = useMemo(
    () => ({ dayType, demandScale, dataCenters, outages: [] }),
    [dayType, demandScale, dataCenters],
  );
  // The MW slider changes the scenario on every tick; heavy assessment follows a deferred copy.
  const deferredScenario = useDeferredValue(scenario);
  const assessing = deferredScenario !== scenario;

  const assessment = useMemo(
    () => (activeDcId && deferredScenario.dataCenters.some((d) => d.id === activeDcId) ? assess(deferredScenario, activeDcId) : null),
    [deferredScenario, activeDcId],
  );
  const backboneReport = assessment?.report ?? null;

  // Grid and district model with fixes applied (transfers first, then backbone upgrades).
  const fixed = useMemo(() => {
    if (!fixesApplied || !assessment) return { grid: hkGrid, model: districtModel };
    const t = applyTransfers(hkGrid, districtModel, assessment.transfers);
    const rest = assessment.report.recommendations.filter((r) => r.kind !== 'transfer_load' && r.kind !== 'connect_elsewhere' && r.kind !== 'onsite_storage' && r.kind !== 'phase_load');
    return { grid: applyRecommendations(t.grid, rest), model: t.model };
  }, [fixesApplied, assessment]);

  const before = useMemo(() => simulateDay(hkGrid, scenario), [scenario]);
  const after = useMemo(() => (fixesApplied ? simulateDay(fixed.grid, scenario) : null), [fixesApplied, fixed, scenario]);
  const current = after ?? before;
  const stepResult = current.steps[step] ?? null;

  const violationsByStep = useMemo(
    () =>
      current.steps.map(
        (s) =>
          Object.values(s.nodes).filter((n) => n.utilization > OVERLOAD_UTILIZATION).length +
          Object.values(s.lines).filter((l) => l.utilization > OVERLOAD_UTILIZATION).length,
      ),
    [current],
  );
  const demand = useMemo(() => current.steps.map((s) => s.totalDemandMw), [current]);
  const highlightIds = useMemo(
    () => (backboneReport && !fixesApplied ? backboneReport.violations.filter((v) => v.severity === 'overload').map((v) => v.elementId) : []),
    [backboneReport, fixesApplied],
  );

  // District layer: hosting per site is per scenario; states follow the step.
  const activeDc = dataCenters.find((d) => d.id === activeDcId) ?? null;
  const hosting = useMemo(() => siteHostingCapacity(fixed.model, fixed.grid, deferredScenario, after ?? simulateDay(fixed.grid, deferredScenario)), [fixed, deferredScenario, after]);
  const cells = useMemo(() => capacityMap(fixed.model, hosting), [fixed.model, hosting]);
  const states = useMemo(() => localStates(fixed.model, fixed.grid, scenario, current, step), [fixed, scenario, current, step]);
  // A locally connected data centre is also limited by its 11kV site and feeder.
  const report = useMemo(() => {
    const dc = deferredScenario.dataCenters.find((d) => d.id === activeDcId);
    const local = dc?.connectSiteId ? hosting[dc.connectSiteId] : undefined;
    if (!backboneReport || !dc || !local) return backboneReport;
    return { ...backboneReport, hostingCapacityMw: Math.min(backboneReport.hostingCapacityMw, local.availableMw + dc.capacityMw) };
  }, [backboneReport, hosting, deferredScenario, activeDcId]);

  const district: DistrictOverlay = useMemo(
    // The 11kV heatmap answers "where can a local connection go": large loads use 132kV, so show 20 MW for them.
    () => ({
      model: fixed.model,
      states,
      cells,
      siteHosting: hosting,
      requestMw: activeDc && activeDc.capacityMw <= LOCAL_CONNECTION_MAX_MW ? activeDc.capacityMw : 20,
    }),
    [fixed.model, states, cells, hosting, activeDc],
  );

  useEffect(() => {
    if (!playing) return;
    const t = setInterval(() => setStep((s) => (s + 1) % STEPS_PER_DAY), PLAY_INTERVAL_MS);
    return () => clearInterval(t);
  }, [playing]);

  const placeDataCenter = useCallback((lngLat: LngLat, capacityMw = 300, profile: DataCenterProfileId = 'ai_training', name?: string) => {
    const id = `dc_${Date.now().toString(36)}`;
    setDataCenters((list) => [
      ...list,
      { id, name: name ?? `Data center ${nextNumber(list)}`, lngLat, capacityMw, profile, ...connectionFor(lngLat, capacityMw) },
    ]);
    setActiveDcId(id);
    setFixesApplied(false);
    setPlacing(false);
    setSelection({ id, kind: 'datacenter' });
    return id;
  }, []);

  const updateDataCenter = useCallback((id: string, patch: Partial<DataCenter>) => {
    setDataCenters((list) =>
      list.map((d) => {
        if (d.id !== id) return d;
        const next = { ...d, ...patch };
        return patch.lngLat || patch.capacityMw !== undefined ? { ...next, ...connectionFor(next.lngLat, next.capacityMw) } : next;
      }),
    );
    setFixesApplied(false);
  }, []);

  const removeDataCenter = useCallback((id: string) => {
    setDataCenters((list) => list.filter((d) => d.id !== id));
    setActiveDcId((a) => (a === id ? null : a));
    setFixesApplied(false);
    setSelection(null);
  }, []);

  const moveToAlternative = useCallback((dcId: string, nodeId: string) => {
    const node = hkGrid.nodes.find((n) => n.id === nodeId);
    if (!node) return;
    // Place it just beside the substation so the marker doesn't cover it.
    updateDataCenter(dcId, { lngLat: [node.lngLat[0] + 0.004, node.lngLat[1] + 0.003] });
  }, [updateDataCenter]);

  const reset = useCallback(() => {
    setDataCenters([]);
    setActiveDcId(null);
    setFixesApplied(false);
    setSelection(null);
    setStep(DEFAULT_STEP);
    setPlaying(false);
    setPlacing(true);
  }, []);

  return {
    grid: fixed.grid,
    baseGrid: hkGrid,
    scenario,
    dayType,
    setDayType,
    demandScale,
    setDemandScale,
    dataCenters,
    activeDc,
    setActiveDcId,
    report,
    assessing,
    fixesApplied,
    setFixesApplied,
    before,
    after,
    stepResult,
    step,
    setStep,
    playing,
    setPlaying,
    selection,
    setSelection,
    placing,
    setPlacing,
    violationsByStep,
    demand,
    highlightIds,
    district,
    placeDataCenter,
    updateDataCenter,
    removeDataCenter,
    moveToAlternative,
    reset,
  };
}

export type GridApp = ReturnType<typeof useGridApp>;

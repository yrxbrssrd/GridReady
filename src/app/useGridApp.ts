import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { hkGrid } from '../data/grid';
import { districtModel, localStates, nearestSite } from '../district';
import { simulateDay } from '../engine';
import { nearestSubstation, type DistrictOverlay } from '../map';
import { LOCAL_CONNECTION_MAX_MW } from '../types/district';
import {
  OVERLOAD_UTILIZATION,
  STEPS_PER_DAY,
  type DataCenter,
  type DataCenterProfileId,
  type DayType,
  type LngLat,
  type Scenario,
} from '../types/grid';
import { createEngineClient, type EngineClient, type Evaluation } from '../worker';

export type Selection = { id: string; kind: 'node' | 'line' | 'datacenter' | 'site' } | null;

const PLAY_INTERVAL_MS = 160;
const DEFAULT_STEP = 38; // 19:00, around the evening peak
const EMPTY_SCENARIO: Scenario = { dayType: 'summer_peak', demandScale: 1, dataCenters: [], outages: [] };

/** Where a data centre of this size connects: a local 11kV site if small enough, else a substation. */
export function connectionFor(lngLat: LngLat, capacityMw: number): Pick<DataCenter, 'connectNodeId' | 'connectSiteId'> {
  if (capacityMw <= LOCAL_CONNECTION_MAX_MW) {
    const site = nearestSite(districtModel, lngLat);
    if (site && site.distanceKm < 3) return { connectNodeId: site.site.parentId, connectSiteId: site.site.id };
  }
  return { connectNodeId: nearestSubstation(hkGrid, lngLat)?.node.id ?? hkGrid.nodes[0].id, connectSiteId: undefined };
}

/** Smallest unused number for a default "Data center N" name. */
function nextNumber(list: DataCenter[]): number {
  const used = new Set(list.map((d) => Number(/^Data center (\d+)$/.exec(d.name)?.[1])));
  let n = 1;
  while (used.has(n)) n++;
  return n;
}

/** Shown until the worker's first answer: the plain grid, no data centres, no district hosting. */
function initialEvaluation(): Evaluation {
  return { before: simulateDay(hkGrid, EMPTY_SCENARIO), after: null, report: null, transfers: [], fixedGrid: hkGrid, fixedModel: districtModel, hosting: {}, cells: [] };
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
  const [evaluation, setEvaluation] = useState<Evaluation>(initialEvaluation);
  const [assessing, setAssessing] = useState(false);
  const [engineError, setEngineError] = useState<string | null>(null);
  // With fixes applied, the map can still show the grid as it was, for before/after comparison.
  const [viewBefore, setViewBefore] = useState(false);

  const scenario: Scenario = useMemo(
    () => ({ dayType, demandScale, dataCenters, outages: [] }),
    [dayType, demandScale, dataCenters],
  );
  const activeDc = dataCenters.find((d) => d.id === activeDcId) ?? null;
  // The 11kV heatmap answers "where can a local connection go": large loads use 132kV, so show 20 MW for them.
  const requestMw = activeDc && activeDc.capacityMw <= LOCAL_CONNECTION_MAX_MW ? activeDc.capacityMw : 20;

  // All heavy work (assessment, transfers, fixes, district hosting) runs in the engine worker (T-10).
  // Superseded requests reject with AbortError; each result is applied as one atomic snapshot.
  const clientRef = useRef<EngineClient | null>(null);
  useEffect(() => {
    const client = createEngineClient();
    clientRef.current = client;
    return () => {
      client.dispose();
      clientRef.current = null;
    };
  }, []);
  useEffect(() => {
    const client = clientRef.current;
    if (!client) return;
    let current = true;
    setAssessing(true);
    client
      .evaluate({ scenario, activeDcId: scenario.dataCenters.some((d) => d.id === activeDcId) ? activeDcId : null, fixesApplied, requestMw })
      .then((result) => {
        if (!current) return;
        setEvaluation(result);
        setEngineError(null);
        setAssessing(false);
      })
      .catch((error: Error) => {
        if (current && error.name !== 'AbortError') {
          setEngineError(error.message);
          setAssessing(false);
        }
      });
    return () => {
      current = false;
    };
  }, [scenario, activeDcId, fixesApplied, requestMw]);

  const { before, after, report, fixedGrid, fixedModel, hosting, cells } = evaluation;
  const showingAfter = Boolean(after) && !viewBefore;
  const current = showingAfter && after ? after : before;
  const shownGrid = showingAfter ? fixedGrid : hkGrid;
  const shownModel = showingAfter ? fixedModel : districtModel;

  // Elements the applied fix set touches, drawn in teal on the map.
  const upgradedIds = useMemo(() => {
    if (!after || !report) return [];
    const ids = new Set<string>();
    for (const r of report.recommendations) {
      if (r.kind === 'upgrade_substation' || r.kind === 'reinforce_line') {
        if (r.targetId) ids.add(r.targetId);
      } else if (r.kind === 'transfer_load' && r.endpoints) {
        r.endpoints.forEach((id) => ids.add(id));
      }
    }
    return [...ids];
  }, [after, report]);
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
    () => (report && !fixesApplied ? report.violations.filter((v) => v.severity === 'overload').map((v) => v.elementId) : []),
    [report, fixesApplied],
  );

  // Per-step local states are cheap (416 sites) and stay on the main thread.
  const states = useMemo(() => localStates(shownModel, shownGrid, scenario, current, step), [shownModel, shownGrid, scenario, current, step]);
  const district: DistrictOverlay = useMemo(
    () => ({ model: shownModel, states, cells, siteHosting: hosting, requestMw }),
    [shownModel, states, cells, hosting, requestMw],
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
    grid: shownGrid,
    viewBefore,
    setViewBefore,
    upgradedIds,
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
    engineError,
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

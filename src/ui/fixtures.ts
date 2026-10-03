// Hand-made fixtures for the UI preview (preview/ui.html). Not used by the app.
// The stub engine returns 0 for line flows, so the "before" and "after" days are crafted here.
import { hkGrid } from '../data/grid';
import { simulateDay } from '../engine';
import {
  OVERLOAD_UTILIZATION,
  STEPS_PER_DAY,
  WARNING_UTILIZATION,
  type DataCenter,
  type ElementType,
  type FeasibilityReport,
  type GridModel,
  type Scenario,
  type SimulationResult,
  type Violation,
} from '../types/grid';

export const fixtureGrid: GridModel = hkGrid;

export const fixtureDataCenter: DataCenter = {
  id: 'dc-preview',
  name: 'Northern Metropolis AI Campus',
  lngLat: [114.072, 22.497],
  connectNodeId: 'san_tin',
  capacityMw: 300,
  profile: 'ai_training',
};

export const fixtureScenario: Scenario = {
  dayType: 'summer_peak',
  demandScale: 1,
  dataCenters: [fixtureDataCenter],
  outages: [],
};

/** Evening-peaking shape: residential demand on top of a flat data-centre draw, normalised to peak 1 and sharpened. */
const eveningShape = (() => {
  const res = hkGrid.demandProfiles.residential;
  const dc = hkGrid.dataCenterProfiles.ai_training;
  const raw = Array.from({ length: STEPS_PER_DAY }, (_, i) => 0.85 * res[i] + 0.15 * dc[i]);
  const max = Math.max(...raw);
  return raw.map((v) => (v / max) ** 2.2);
})();

/** Elements the 300 MW campus pushes over: [id, type, peak before, peak after fixes]. */
const STRESSED: [string, ElementType, number, number][] = [
  ['yuen_long_400--san_tin', 'line', 1.38, 0.74],
  ['san_tin', 'node', 1.21, 0.69],
  ['san_tin--lok_ma_chau_loop', 'line', 0.93, 0.62],
];

function longestWindow(values: number[], threshold: number, strict: boolean): [number, number] | null {
  let best: [number, number] | null = null;
  let start = -1;
  for (let i = 0; i <= values.length; i++) {
    const over = i < values.length && (strict ? values[i] > threshold : values[i] >= threshold);
    if (over && start < 0) start = i;
    if (!over && start >= 0) {
      if (!best || i - 1 - start > best[1] - best[0]) best = [start, i - 1];
      start = -1;
    }
  }
  return best;
}

function violationFor(id: string, elementType: ElementType, values: number[]): Violation | null {
  const peak = Math.max(...values);
  const overload = peak > OVERLOAD_UTILIZATION;
  const window = overload ? longestWindow(values, OVERLOAD_UTILIZATION, true) : longestWindow(values, WARNING_UTILIZATION, false);
  if (!window) return null;
  return {
    elementId: id,
    elementType,
    severity: overload ? 'overload' : 'warning',
    startStep: window[0],
    endStep: window[1],
    peakUtilization: peak,
    peakStep: values.indexOf(peak),
  };
}

function craftDay(pick: (before: number, after: number) => number): SimulationResult {
  const base = simulateDay(hkGrid, fixtureScenario);
  const nodeById = new Map(hkGrid.nodes.map((n) => [n.id, n]));
  const steps = base.steps.map((s, i) => {
    const lines = Object.fromEntries(
      hkGrid.lines.map((l) => {
        const ends = [s.nodes[l.from]?.utilization ?? 0, s.nodes[l.to]?.utilization ?? 0];
        const utilization = Math.max(...ends) * 0.62;
        return [l.id, { flowMw: utilization * l.capacityMw, utilization }];
      }),
    );
    const nodes = { ...s.nodes };
    for (const [id, type, b, a] of STRESSED) {
      const u = pick(b, a) * eveningShape[i];
      if (type === 'line') {
        const cap = hkGrid.lines.find((l) => l.id === id)!.capacityMw;
        lines[id] = { flowMw: u * cap, utilization: u };
      } else {
        nodes[id] = { ...nodes[id], utilization: u, loadMw: u * nodeById.get(id)!.capacityMw };
      }
    }
    return { ...s, nodes, lines };
  });

  const peakUtilization: Record<string, number> = {};
  for (const s of steps) {
    for (const [id, st] of [...Object.entries(s.nodes), ...Object.entries(s.lines)]) {
      peakUtilization[id] = Math.max(peakUtilization[id] ?? 0, st.utilization);
    }
  }
  const violations = STRESSED.map(([id, type]) =>
    violationFor(id, type, steps.map((s) => (type === 'line' ? s.lines[id].utilization : s.nodes[id].utilization))),
  )
    .filter((v): v is Violation => v !== null)
    .sort((x, y) => y.peakUtilization - x.peakUtilization);
  return { steps, violations, peakUtilization };
}

export const fixtureBefore: SimulationResult = craftDay((b) => b);
export const fixtureAfter: SimulationResult = craftDay((_, a) => a);

export const fixtureReport: FeasibilityReport = {
  dataCenterId: fixtureDataCenter.id,
  verdict: 'feasible_with_upgrades',
  hostingCapacityMw: 140,
  violations: fixtureBefore.violations,
  recommendations: [
    {
      id: 'rec-storage',
      kind: 'onsite_storage',
      targetId: 'san_tin',
      title: 'Add a 60 MW, 4-hour battery on site to shave the evening peak',
      addedCapacityMw: 60,
      costHkdM: 290,
      leadTimeMonths: 9,
    },
    {
      id: 'rec-transformer',
      kind: 'upgrade_substation',
      targetId: 'san_tin',
      title: 'Add a 240 MW transformer at San Tin',
      addedCapacityMw: 240,
      costHkdM: 380,
      leadTimeMonths: 18,
    },
    {
      id: 'rec-cable',
      kind: 'reinforce_line',
      targetId: 'yuen_long_400--san_tin',
      title: 'Reinforce the Yuen Long – San Tin cable to 600 MW',
      addedCapacityMw: 200,
      costHkdM: 520,
      leadTimeMonths: 24,
    },
    {
      id: 'rec-phase',
      kind: 'phase_load',
      targetId: 'san_tin',
      title: 'Energise 150 MW now and the rest when the cable is ready',
      addedCapacityMw: 0,
      costHkdM: 0,
      leadTimeMonths: 0,
    },
  ],
  alternatives: [
    { nodeId: 'tai_po_400', hostingCapacityMw: 620, distanceKm: 11.8 },
    { nodeId: 'yuen_long_400', hostingCapacityMw: 410, distanceKm: 15.6 },
  ],
};

/** What the engine would return after the fixes are applied: feasible, nothing left to fix. */
export const fixtureReportFixed: FeasibilityReport = {
  ...fixtureReport,
  verdict: 'feasible',
  hostingCapacityMw: 460,
  violations: [],
  recommendations: [],
  alternatives: [],
};

export const fixtureChartIds = fixtureReport.violations.map((v) => v.elementId);

import { describe, expect, it } from 'vitest';
import { hkGrid } from '../../data/grid';
import type { DataCenter, GridLine, GridModel, GridNode, Scenario } from '../../types/grid';
import { applyRecommendations, assessDataCenter, DAY_FACTOR, hostingCapacity, simulateDay } from '..';
import { budget } from '../../testing/budget';

// The test runtime is Node; keep Node typings out of the browser-only project.
type CpuTime = { user: number; system: number };
const { cpuUsage } = (globalThis as unknown as { process: { cpuUsage(previous?: CpuTime): CpuTime } }).process;

const flat = () => Array(48).fill(1) as number[];
const base: Scenario = { dayType: 'summer_peak', demandScale: 1, dataCenters: [], outages: [] };
const node = (id: string, kind: GridNode['kind'], capacityMw: number, peakDemandMw = 0): GridNode => ({
  id, name: id.toUpperCase(), kind, capacityMw, peakDemandMw, voltageKv: 132, lngLat: [114.07, 22.5], demandProfile: 'mixed',
});
const line = (id: string, from: string, to: string, capacityMw = 1000, reactancePu = 0.1): GridLine => ({
  id, from, to, capacityMw, reactancePu, voltageKv: 132, lengthKm: 2,
});
const model = (nodes: GridNode[], lines: GridLine[]): GridModel => ({ nodes, lines,
  demandProfiles: { mixed: flat(), residential: flat(), commercial: flat(), industrial: flat() },
  dataCenterProfiles: { flat: flat(), ai_training: flat(), cloud: flat() },
});
const dc = (connectNodeId: string, capacityMw: number): DataCenter => ({
  id: 'dc', name: 'Test campus', lngLat: [114.07, 22.5], connectNodeId, capacityMw, profile: 'flat',
});
function balance(grid: GridModel, scenario: Scenario) {
  const result = simulateDay(grid, scenario);
  for (const step of result.steps) {
    expect(step.totalGenerationMw + step.unservedMw).toBeCloseTo(step.totalDemandMw, 6);
    for (const node of grid.nodes) {
      let net = 0, lower = 0;
      for (const line of grid.lines) {
        const flow = step.lines[line.id].flowMw;
        const out = line.from === node.id ? flow : line.to === node.id ? -flow : 0;
        net += out;
        if (line.voltageKv < node.voltageKv) lower += out;
      }
      const state = step.nodes[node.id];
      const local = node.kind === 'substation' ? state.loadMw - lower : 0;
      expect(net).toBeCloseTo(state.generationMw - local, 6);
    }
  }
  return result;
}

 describe('DC power flow and dispatch', () => {
  it('matches a two-bus hand calculation, including reverse orientation', () => {
    const grid = model([node('g', 'plant', 200), node('s', 'substation', 100, 60)], [line('l', 's', 'g')]);
    const result = balance(grid, base);
    expect(result.steps[0].lines.l.flowMw).toBeCloseTo(-60, 9);
    expect(result.steps[0].nodes.g.generationMw).toBe(60);
    expect(result.steps[0].nodes.s.loadMw).toBe(60);
  });
  it('matches a three-bus equal-reactance triangle and Kirchhoff at every step', () => {
    const grid = model([node('g', 'plant', 200), node('a', 'substation', 100, 30), node('b', 'substation', 100, 60)],
      [line('ga', 'g', 'a'), line('gb', 'g', 'b'), line('ab', 'a', 'b')]);
    const result = balance(grid, base);
    expect(result.steps[0].lines.ga.flowMw).toBeCloseTo(40, 9);
    expect(result.steps[0].lines.gb.flowMw).toBeCloseTo(50, 9);
    expect(result.steps[0].lines.ab.flowMw).toBeCloseTo(10, 9);
  });
  it('balances the meshed HK grid across all steps without double-counting throughput', () => {
    balance(hkGrid, { ...base, dataCenters: [dc('san_tin', 300)] });
  });
  it('counts transformer export on lower-voltage lines in either direction', () => {
    const grid = model([node('g', 'plant', 1000), { ...node('a', 'substation', 500, 20), voltageKv: 400 }, node('b', 'substation', 100, 80)],
      [{ ...line('ga', 'g', 'a'), voltageKv: 400 }, line('ba', 'b', 'a')]);
    const step = balance(grid, base).steps[0];
    expect(step.nodes.a.loadMw).toBeCloseTo(100);
    expect(step.totalDemandMw).toBe(100);
  });
  it('scales base demand by season and growth without scaling DC demand', () => {
    const grid = model([node('g', 'plant', 1000), node('s', 'substation', 1000, 100)], [line('l', 'g', 's')]);
    for (const dayType of ['summer_peak', 'typical', 'winter'] as const) {
      expect(simulateDay(grid, { ...base, dayType, demandScale: 2, dataCenters: [dc('s', 50)] }).steps[0].totalDemandMw)
        .toBeCloseTo(200 * DAY_FACTOR[dayType] + 50);
    }
  });
  it('caps imports, scales them at low demand and dispatches plants proportionally', () => {
    const grid = model([node('g', 'plant', 100), node('h', 'plant', 300),
      { ...node('i', 'import', 40), importMw: 80 }, { ...node('j', 'import', 60), importMw: 60 }, node('s', 'substation', 1000, 300)],
      [line('gs', 'g', 's'), line('hs', 'h', 's'), line('is', 'i', 's'), line('js', 'j', 's')]);
    let step = balance(grid, base).steps[0];
    expect(step.nodes.i.generationMw).toBe(40);
    expect(step.nodes.g.generationMw).toBe(50);
    expect(step.nodes.h.generationMw).toBe(150);
    step = balance(grid, { ...base, demandScale: 0.1 }).steps[0];
    expect(step.nodes.i.generationMw).toBe(12);
    expect(step.nodes.j.generationMw).toBe(18);
    expect(step.nodes.g.generationMw).toBe(0);
  });
  it('sheds generation shortfalls proportionally at every load', () => {
    const grid = model([node('g', 'plant', 60), node('a', 'substation', 100, 50), node('b', 'substation', 100, 100)],
      [line('ga', 'g', 'a'), line('gb', 'g', 'b')]);
    const step = balance(grid, base).steps[0];
    expect(step.unservedMw).toBe(90);
    expect(step.nodes.a.loadMw).toBe(20);
    expect(step.nodes.b.loadMw).toBe(40);
  });
  it('reports island and outaged-node demand as unserved with zero element states', () => {
    const grid = model([node('g', 'plant', 300), node('a', 'substation', 100, 40), node('b', 'substation', 100, 60)],
      [line('ga', 'g', 'a'), line('ab', 'a', 'b')]);
    for (const outage of ['ab', 'b']) {
      const step = balance(grid, { ...base, outages: [outage] }).steps[0];
      expect(step.unservedMw).toBe(60);
      expect(step.nodes.b.loadMw).toBe(0);
      expect(step.lines.ab.flowMw).toBe(0);
    }
    expect(simulateDay(grid, { ...base, outages: ['g'] }).steps[0].unservedMw).toBe(100);
  });
  it('reroutes around an outaged mesh line and handles an import-only grid', () => {
    const grid = model([{ ...node('g', 'import', 100), importMw: 100 }, node('a', 'substation', 100, 30), node('b', 'substation', 100, 20)],
      [line('ga', 'g', 'a'), line('gb', 'g', 'b'), line('ab', 'a', 'b')]);
    const step = balance(grid, { ...base, outages: ['gb'] }).steps[0];
    expect(step.lines.ga.flowMw).toBeCloseTo(50);
    expect(step.lines.ab.flowMw).toBeCloseTo(20);
    expect(step.unservedMw).toBe(0);
  });
});

describe('violations and hosting', () => {
  it('uses the longest inclusive warning window and the independent daily peak', () => {
    const grid = model([node('g', 'plant', 1000), node('s', 'substation', 100, 120)], [line('l', 'g', 's')]);
    grid.demandProfiles.mixed = Array(48).fill(0);
    [2, 3, 4, 5].forEach(i => { grid.demandProfiles.mixed[i] = 0.75; });
    grid.demandProfiles.mixed[9] = 1;
    grid.demandProfiles.mixed[46] = grid.demandProfiles.mixed[47] = 0.8;
    const violation = simulateDay(grid, base).violations.find(v => v.elementId === 's')!;
    expect(violation).toMatchObject({ startStep: 2, endStep: 5, peakStep: 9, severity: 'overload' });
    expect(violation.peakUtilization).toBeCloseTo(1.2);
    grid.demandProfiles.mixed = flat().map(() => 2 / 3);
    expect(simulateDay(grid, base).violations.find(v => v.elementId === 's')).toMatchObject({ startStep: 0, endStep: 47, severity: 'warning' });
  });
  it('finds the binding thermal limit within 5 MW and falls as demand grows', () => {
    const grid = model([node('g', 'plant', 1000), node('s', 'substation', 200, 50)], [line('l', 'g', 's', 120)]);
    const capacity = hostingCapacity(grid, base, 's', 'flat');
    expect(capacity).toBeLessThanOrEqual(70.001);
    expect(capacity).toBeGreaterThan(65);
    expect(hostingCapacity(grid, { ...base, demandScale: 1.5 }, 's', 'flat')).toBeLessThan(capacity);
    expect(hostingCapacity(grid, base, 'g', 'flat')).toBe(0);
    expect(hostingCapacity(grid, { ...base, outages: ['l'] }, 's', 'flat')).toBe(0);
  });
  it('does not mistake load shedding for hosting capacity', () => {
    const grid = model([node('g', 'plant', 100), node('s', 'substation', 1000, 80)], [line('l', 'g', 's')]);
    expect(hostingCapacity(grid, base, 's', 'flat')).toBeGreaterThan(15);
    expect(hostingCapacity(grid, base, 's', 'flat')).toBeLessThanOrEqual(20.001);
    expect(hostingCapacity(grid, { ...base, demandScale: 2 }, 's', 'flat')).toBe(0);
  });
  it('allows unchanged baseline overloads on unrelated loads', () => {
    const grid = model([node('g', 'plant', 1000), node('a', 'substation', 50, 100), node('b', 'substation', 100, 20)],
      [line('ga', 'g', 'a'), line('gb', 'g', 'b')]);
    expect(hostingCapacity(grid, base, 'b', 'flat')).toBeGreaterThan(75);
    expect(hostingCapacity(grid, base, 'a', 'flat')).toBe(0);
  });
  it('matches full simulation bisection across import dispatch crossover', () => {
    const grid = model([node('g', 'plant', 600), { ...node('i', 'import', 200), importMw: 200 }, node('s', 'substation', 500, 40)],
      [line('gi', 'g', 'i', 300), line('is', 'i', 's', 310), line('gs', 'g', 's', 180)]);
    const baseline = simulateDay(grid, base);
    let low = 0, high = 5000;
    while (high - low > 5) {
      const mid = (low + high) / 2;
      const result = simulateDay(grid, { ...base, dataCenters: [dc('s', mid)] });
      const fits = result.steps.every(s => s.unservedMw < 1e-6) && Object.entries(result.peakUtilization).every(([id, peak]) => peak <= Math.max(1, baseline.peakUtilization[id]) + 1e-6);
      if (fits) low = mid; else high = mid;
    }
    expect(hostingCapacity(grid, base, 's', 'flat')).toBe(low);
  });
});

describe('feasibility and verified recommendations', () => {
  it('accepts a lightly loaded HK location and handles a large campus honestly', () => {
    expect(assessDataCenter(hkGrid, { ...base, dataCenters: [dc('san_tin', 50)] }, 'dc').verdict).toBe('feasible');
    const scenario = { ...base, dataCenters: [dc('san_tin', 2000)] };
    const report = assessDataCenter(hkGrid, scenario, 'dc');
    expect(report.verdict).not.toBe('feasible');
    if (report.verdict === 'feasible_with_upgrades') {
      expect(simulateDay(applyRecommendations(hkGrid, report.recommendations), scenario).violations.filter(v => v.severity === 'overload')).toHaveLength(0);
    }
    expect(report.alternatives.length).toBeLessThanOrEqual(3);
  });
  it('upgrades transformers and reinforces lines, then verifies the combined result', () => {
    const grid = model([node('g', 'plant', 1000), node('s', 'substation', 100, 50)], [line('l', 'g', 's', 100)]);
    const scenario = { ...base, dataCenters: [dc('s', 100)] };
    const before = JSON.stringify({ grid, scenario });
    const report = assessDataCenter(grid, scenario, 'dc');
    expect(report.verdict).toBe('feasible_with_upgrades');
    expect(report.recommendations[0].kind).toBe('phase_load');
    expect(report.recommendations.some(r => r.kind === 'upgrade_substation')).toBe(true);
    expect(report.recommendations.some(r => r.kind === 'reinforce_line')).toBe(true);
    const after = applyRecommendations(grid, report.recommendations);
    expect(after.lines[0].reactancePu).toBe(0.05);
    expect(after.lines[0].capacityMw).toBe(200);
    expect(simulateDay(after, scenario).violations.filter(v => v.severity === 'overload')).toHaveLength(0);
    expect(JSON.stringify({ grid, scenario })).toBe(before);
    after.nodes[0].lngLat[0] = 0;
    after.demandProfiles.mixed[0] = 0;
    expect(JSON.stringify({ grid, scenario })).toBe(before);
  });
  it('does not claim capacity upgrades can repair a generation shortfall or island', () => {
    const grid = model([node('g', 'plant', 100), node('s', 'substation', 1000, 80)], [line('l', 'g', 's')]);
    expect(assessDataCenter(grid, { ...base, dataCenters: [dc('s', 100)] }, 'dc').verdict).toBe('infeasible');
    expect(assessDataCenter(grid, { ...base, outages: ['l'], dataCenters: [dc('s', 10)] }, 'dc').verdict).toBe('infeasible');
  });
  it('sizes short-window storage as an advisory alternative with correct cost', () => {
    const grid = model([node('g', 'plant', 1000), node('s', 'substation', 100, 80)], [line('l', 'g', 's')]);
    grid.demandProfiles.mixed = Array(48).fill(0.5);
    grid.demandProfiles.mixed[20] = grid.demandProfiles.mixed[21] = 1;
    const report = assessDataCenter(grid, { ...base, dataCenters: [dc('s', 40)] }, 'dc');
    const storage = report.recommendations.find(r => r.kind === 'onsite_storage')!;
    expect(storage.addedCapacityMw).toBeCloseTo(20);
    expect(storage.costHkdM).toBeCloseTo(60);
    expect(applyRecommendations(grid, [storage])).toEqual(grid);
  });
  it('rejects unknown DC ids and ignores recommendation kinds it does not produce', () => {
    expect(() => assessDataCenter(hkGrid, base, 'missing')).toThrow('Unknown data centre');
    expect(applyRecommendations(hkGrid, [{ id: 'new', kind: 'new_line', endpoints: ['a', 'b'], title: 'New cable', addedCapacityMw: 100, costHkdM: 1, leadTimeMonths: 1 }])).toEqual(hkGrid);
  });
});

export function largeGrid() {
  const nodes = [node('g', 'plant', 10000), ...Array.from({ length: 119 }, (_, i) => node(`s${i}`, 'substation', 120, 20))];
  const lines = nodes.slice(1).map(n => line(`g-${n.id}`, 'g', n.id, 100));
  for (let i = 0; i < 118; i++) lines.push(line(`mesh-${i}`, `s${i}`, `s${i + 1}`, 200));
  return model(nodes, lines);
}

describe('performance', () => {
  it('keeps a 120-node day near 10 ms CPU and assessment near 300 ms CPU', () => {
    const grid = largeGrid();
    for (let i = 0; i < 5; i++) simulateDay(grid, base);
    // Other Vitest processes contend for this CPU. Preserve the compute budget
    // without counting their scheduled time; browser wall time is measured separately.
    const start = cpuUsage();
    for (let i = 0; i < 20; i++) simulateDay(grid, base);
    const simulationCpu = cpuUsage(start);
    const average = (simulationCpu.user + simulationCpu.system) / 1000 / 20;
    const assessStart = cpuUsage();
    assessDataCenter(grid, { ...base, dataCenters: [dc('s0', 150)] }, 'dc');
    const assessmentCpu = cpuUsage(assessStart);
    const assessment = (assessmentCpu.user + assessmentCpu.system) / 1000;
    // Budgets are 10 ms/day and 300 ms/assessment. Parallel agents load this machine, so fail only at 2x
    // and warn above 1x (T-10 brief, memory/lessons.md).
    if (average > 10 || assessment > 300) console.warn(`Engine over budget: day ${average.toFixed(2)} ms, assessment ${assessment.toFixed(2)} ms`);
    expect(average, `120-node mean ${average.toFixed(2)} ms`).toBeLessThan(budget(20));
    expect(assessment, `120-node assessment ${assessment.toFixed(2)} ms`).toBeLessThan(budget(600));
  });
});

import { describe, expect, it } from 'vitest';
import { checkN1, simulateDay } from '..';
import { hkGrid } from '../../data/grid';
import { STEPS_PER_DAY, type ContingencyEngine, type GridLine, type GridModel, type GridNode, type Scenario } from '../../types/grid';
import { budget } from '../../testing/budget';

const engine: ContingencyEngine = { checkN1 };
const scenario: Scenario = { dayType: 'summer_peak', demandScale: 1, dataCenters: [], outages: [] };
const flat = () => Array<number>(STEPS_PER_DAY).fill(1);
const node = (id: string, kind: GridNode['kind'], demand = 0, capacityMw = 1000): GridNode => ({
  id, name: id, kind, capacityMw, peakDemandMw: demand, demandProfile: 'mixed', voltageKv: 132, lngLat: [114.07, 22.5],
});
const line = (id: string, from: string, to: string, capacityMw = 1000, reactancePu = 0.1): GridLine => ({
  id, from, to, capacityMw, reactancePu, voltageKv: 132, lengthKm: 1,
});
const grid = (nodes: GridNode[], lines: GridLine[]): GridModel => ({
  nodes, lines, demandProfiles: { mixed: flat(), residential: flat(), commercial: flat(), industrial: flat() },
  dataCenterProfiles: { flat: flat(), ai_training: flat(), cloud: flat() },
});
const ring = (rating = 100) => grid([node('g', 'plant'), node('a', 'substation', 30), node('b', 'substation', 60)],
  [line('ga', 'g', 'a', rating), line('gb', 'g', 'b', rating), line('ab', 'a', 'b', rating)]);

describe('N-1 contingencies', () => {
  it('keeps all single line outages of a generously rated three-bus ring secure', () => {
    const model = ring();
    expect(engine.checkN1(model, scenario, model.lines.map(l => l.id))).toEqual({ secure: true, failures: [], checked: 3 });
  });

  it('finds overloads in a tightly rated ring and ignores warning-only outcomes', () => {
    const model = ring(60);
    const report = checkN1(model, scenario, ['ga', 'gb', 'ab']);
    expect(report.secure).toBe(false);
    expect(report.checked).toBe(3);
    expect(report.failures.map(f => f.outageId)).toEqual(['ga', 'gb']);
    expect(report.failures.map(f => f.violations[0].elementId)).toEqual(['gb', 'ga']);
    for (const failure of report.failures) {
      expect(failure.outageType).toBe('line');
      expect(failure.unservedMw).toBe(0);
      expect(failure.violations).toHaveLength(1);
      expect(failure.violations[0]).toMatchObject({ severity: 'overload', peakUtilization: 1.5, startStep: 0, endStep: 47 });
    }
    expect(checkN1(ring(105), scenario, ['ga', 'gb', 'ab']).secure).toBe(true);
  });

  it('reports peak unserved demand when a radial line islands load, including data centres', () => {
    const model = grid([node('g', 'plant'), node('a', 'substation', 60)], [line('ga', 'g', 'a')]);
    model.demandProfiles.mixed.fill(0.5);
    model.demandProfiles.mixed[20] = 1;
    const withDc: Scenario = { ...scenario, dataCenters: [{ id: 'dc', name: 'Campus', connectNodeId: 'a',
      capacityMw: 20, profile: 'flat', lngLat: [114.07, 22.5] }] };
    expect(checkN1(model, withDc, ['ga'])).toEqual({ secure: false, checked: 1,
      failures: [{ outageId: 'ga', outageType: 'line', violations: [], unservedMw: 80 }] });
  });

  it('checks all lines and substations by default, excluding plants and imports', () => {
    const model = ring();
    model.nodes.push({ ...node('import', 'import'), importMw: 0 });
    model.lines.push(line('gi', 'g', 'import'));
    const report = checkN1(model, scenario);
    expect(report.checked).toBe(6);
    expect(report.failures.map(f => [f.outageId, f.outageType, f.unservedMw])).toEqual([['b', 'node', 60], ['a', 'node', 30]]);
  });

  it('restricts candidates, deduplicates ids and supports an explicitly empty selection', () => {
    expect(checkN1(ring(60), scenario, ['gb', 'gb'])).toMatchObject({ checked: 1, failures: [{ outageId: 'gb' }] });
    expect(checkN1(ring(60), scenario, [])).toEqual({ secure: true, checked: 0, failures: [] });
    expect(checkN1(grid([], []), scenario)).toEqual({ secure: true, checked: 0, failures: [] });
  });

  it('rejects unknown or ineligible requested candidates rather than reporting false security', () => {
    for (const id of ['missing', 'g']) expect(() => checkN1(ring(), scenario, [id])).toThrow(`Invalid N-1 candidate`);
  });

  it('preserves existing outages and measures unserved demand without subtracting the baseline', () => {
    const model = ring();
    expect(checkN1(model, { ...scenario, outages: ['ga'] }, ['gb']).failures[0].unservedMw).toBe(90);
    // Already-outaged candidates are still counted, as specified. Existing loss of supply must remain visible.
    expect(checkN1(model, { ...scenario, outages: ['a'] }, ['a'])).toMatchObject({ checked: 1,
      failures: [{ outageId: 'a', unservedMw: 30 }] });
  });

  it('does not attribute an unchanged baseline overload to a separate contingency', () => {
    const model = grid([node('g', 'plant'), node('a', 'substation', 80, 40), node('b', 'substation')],
      [line('ga', 'g', 'a'), line('gb', 'g', 'b')]);
    expect(simulateDay(model, scenario).peakUtilization.a).toBe(2);
    expect(checkN1(model, scenario, ['gb', 'b']).secure).toBe(true);
  });

  it('compares against the scenario with its existing outages, not an intact grid', () => {
    const model = ring(60);
    model.nodes.push(node('unused', 'substation'));
    model.lines.push(line('spur', 'g', 'unused'));
    expect(checkN1(model, { ...scenario, outages: ['ga'] }, ['spur'])).toEqual({ secure: true, failures: [], checked: 1 });
  });

  it('requires worsening above 0.005 utilization as well as an overload', () => {
    const model = grid([node('g', 'plant'), node('a', 'substation', 110)],
      [line('main', 'g', 'a', 100), line('relief', 'g', 'a', 100, 100)]);
    expect(checkN1(model, scenario, ['relief']).secure).toBe(true); // delta about 0.0011
    model.lines[1].reactancePu = 10;
    const report = checkN1(model, scenario, ['relief']); // delta about 0.0109
    expect(report.secure).toBe(false);
    expect(report.failures[0].violations[0].peakUtilization).toBeCloseTo(1.1);
  });

  it('sorts by unserved MW first, then full-scenario peak utilization, with stable ties', () => {
    const model = grid([node('g', 'plant'), node('a', 'substation', 60, 30), node('b', 'substation', 60, 40),
      node('c', 'substation', 100)], [line('ga', 'g', 'a'), line('gb', 'g', 'b'), line('gc', 'g', 'c')]);
    const failures = checkN1(model, scenario, ['ga', 'gb', 'gc']).failures;
    expect(failures.map(f => f.outageId)).toEqual(['gc', 'gb', 'ga']);
    expect(failures.map(f => f.unservedMw)).toEqual([100, 60, 60]);
  });

  it('does not mutate the model, scenario or candidate list', () => {
    const model = ring(60), input = { ...scenario, outages: ['ab'] }, ids = ['gb', 'ga'];
    const before = JSON.stringify({ model, input, ids });
    checkN1(model, input, ids);
    expect(JSON.stringify({ model, input, ids })).toBe(before);
  });

  it('checks the full HK grid within the one-second compute budget', () => {
    // Use CPU time to exclude contention from other Vitest processes/agents. Report wall time separately.
    type Cpu = { user: number; system: number };
    const { cpuUsage } = (globalThis as unknown as { process: { cpuUsage(previous?: Cpu): Cpu } }).process;
    checkN1(hkGrid, scenario, hkGrid.lines.slice(0, 3).map(l => l.id));
    const started = cpuUsage();
    const result = checkN1(hkGrid, scenario);
    const elapsed = cpuUsage(started);
    expect(result.checked).toBe(hkGrid.lines.length + hkGrid.nodes.filter(n => n.kind === 'substation').length);
    expect((elapsed.user + elapsed.system) / 1000).toBeLessThan(budget(1000));
  });
});

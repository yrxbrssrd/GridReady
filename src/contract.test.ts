// Contract test for the engine API in src/types/grid.ts. Owned by the orchestrator.
// Any engine implementation must keep this passing. Engine-specific tests live in src/engine/__tests__/.
import { describe, expect, it } from 'vitest';
import { hkGrid } from './data/grid';
import { applyRecommendations, assessDataCenter, hostingCapacity, simulateDay } from './engine';
import { STEPS_PER_DAY, type GridEngine, type Scenario } from './types/grid';
import { budget } from './testing/budget';

const engine: GridEngine = { simulateDay, assessDataCenter, hostingCapacity, applyRecommendations };
const base: Scenario = { dayType: 'summer_peak', demandScale: 1, dataCenters: [], outages: [] };
const withDc: Scenario = {
  ...base,
  dataCenters: [{ id: 'dc1', name: 'Test DC', lngLat: [114.07, 22.5], connectNodeId: 'san_tin', capacityMw: 300, profile: 'ai_training' }],
};

describe('engine contract', () => {
  it('simulates a full day with a state for every element', () => {
    const result = engine.simulateDay(hkGrid, base);
    expect(result.steps).toHaveLength(STEPS_PER_DAY);
    for (const step of result.steps) {
      for (const node of hkGrid.nodes) expect(step.nodes[node.id]).toBeDefined();
      for (const line of hkGrid.lines) expect(step.lines[line.id]).toBeDefined();
    }
  });

  it('adds data centre load at its connection node', () => {
    const a = engine.simulateDay(hkGrid, base).peakUtilization.san_tin;
    const b = engine.simulateDay(hkGrid, withDc).peakUtilization.san_tin;
    expect(b).toBeGreaterThan(a);
  });

  it('returns a feasibility report for a placed data centre', () => {
    const report = engine.assessDataCenter(hkGrid, withDc, 'dc1');
    expect(report.dataCenterId).toBe('dc1');
    expect(['feasible', 'feasible_with_upgrades', 'infeasible']).toContain(report.verdict);
    expect(report.hostingCapacityMw).toBeGreaterThanOrEqual(0);
  });

  it('reports non-negative hosting capacity', () => {
    expect(engine.hostingCapacity(hkGrid, base, 'san_tin', 'flat')).toBeGreaterThanOrEqual(0);
  });

  it('is fast enough for interactive dragging (one day under 50 ms)', () => {
    const t0 = performance.now();
    engine.simulateDay(hkGrid, withDc);
    expect(performance.now() - t0).toBeLessThan(budget(50));
  });
});

describe('applyRecommendations', () => {
  it('does not mutate the input grid', () => {
    const before = JSON.stringify(hkGrid);
    const report = engine.assessDataCenter(hkGrid, withDc, 'dc1');
    engine.applyRecommendations(hkGrid, report.recommendations);
    expect(JSON.stringify(hkGrid)).toBe(before);
  });
});

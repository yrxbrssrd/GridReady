import { useMemo } from 'react';
import { hkGrid } from '../data/grid';
import { simulateDay } from '../engine';
import type { Scenario } from '../types/grid';

const baseScenario: Scenario = { dayType: 'summer_peak', demandScale: 1, dataCenters: [], outages: [] };

export function App() {
  const result = useMemo(() => simulateDay(hkGrid, baseScenario), []);
  const peak = Math.max(...result.steps.map((s) => s.totalDemandMw));
  return (
    <main style={{ padding: 24 }}>
      <h1>Grid Feasibility</h1>
      <p>
        Scaffold OK: {hkGrid.nodes.length} nodes, {hkGrid.lines.length} lines, simulated peak {Math.round(peak)} MW.
      </p>
    </main>
  );
}

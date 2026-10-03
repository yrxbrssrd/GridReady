import { expect, it } from 'vitest';
import { hkGrid } from '../../data/grid';
import type { DataCenterProfileId, Scenario } from '../../types/grid';
import { hostingCapacity, simulateDay } from '..';

/** Independent oracle: run the full simulator for every trial, not flow sensitivities. */
function simulatedCapacity(scenario: Scenario, nodeId: string, profile: DataCenterProfileId) {
  const baseline = simulateDay(hkGrid, scenario);
  const fits = (capacityMw: number) => {
    const result = simulateDay(hkGrid, { ...scenario, dataCenters: [...scenario.dataCenters,
      { id: 'probe', name: 'Probe', connectNodeId: nodeId, lngLat: [114.07, 22.5], capacityMw, profile }] });
    return result.steps.every(step => step.unservedMw <= 1e-6)
      && Object.entries(result.peakUtilization).every(([id, value]) => value <= Math.max(1, baseline.peakUtilization[id]) + 1e-6);
  };
  if (!fits(0)) return 0;
  if (fits(5000)) return 5000;
  let low = 0, high = 5000;
  while (high - low > 5) {
    const mid = (low + high) / 2;
    if (fits(mid)) low = mid; else high = mid;
  }
  return low;
}

it.each(['flat', 'cloud', 'ai_training'] as const)('matches full-simulation hosting bisection for %s', profile => {
  for (const nodeId of ['san_tin', 'sandy_ridge', 'tai_po_400']) {
    for (const demandScale of [0.1, 1]) {
      const scenario: Scenario = { dayType: 'summer_peak', demandScale, outages: [], dataCenters: [] };
      expect(hostingCapacity(hkGrid, scenario, nodeId, profile)).toBe(simulatedCapacity(scenario, nodeId, profile));
    }
  }
});

import type { AdviceInput } from './advise';
import type { Recommendation } from '../types/grid';
import { hkGrid } from '../data/grid';

export const phase: Recommendation = {
  id: 'phase', kind: 'phase_load', targetId: 'dc', title: 'Phase the connection',
  addedCapacityMw: 107.8, costHkdM: 0, leadTimeMonths: 0,
};
export const transformer: Recommendation = {
  id: 'transformer', kind: 'upgrade_substation', targetId: 'sandy', title: 'Upgrade the transformer',
  addedCapacityMw: 240, costHkdM: 50, leadTimeMonths: 30,
};
export const cable: Recommendation = {
  id: 'cable', kind: 'reinforce_line', targetId: 'line', title: 'Reinforce the cable',
  addedCapacityMw: 120, costHkdM: 461, leadTimeMonths: 18,
};
export const transfer: Recommendation = {
  id: 'transfer', kind: 'transfer_load', targetId: 'sandy', endpoints: ['sandy', 'san_tin'],
  siteIds: ['local_a', 'local_b'], title: 'Transfer local load',
  addedCapacityMw: 28, costHkdM: 8, leadTimeMonths: 6,
};

/** Small, deliberately unsorted report fixture; production data is exercised separately. */
export function example(): AdviceInput {
  return {
    grid: {
      ...hkGrid,
      nodes: [
        { id: 'sandy', name: 'Sandy Ridge', kind: 'substation', voltageKv: 132, lngLat: [114.1, 22.5], capacityMw: 120 },
        { id: 'san_tin', name: 'San Tin', kind: 'substation', voltageKv: 132, lngLat: [114.2, 22.5], capacityMw: 480 },
      ],
      lines: [{ id: 'line', from: 'sandy', to: 'san_tin', voltageKv: 132, capacityMw: 120, lengthKm: 4, reactancePu: 0.1 }],
    },
    dataCenter: { id: 'dc', name: 'Campus', connectNodeId: 'sandy', capacityMw: 300, profile: 'flat', lngLat: [114.1, 22.5] },
    report: {
      dataCenterId: 'dc', verdict: 'infeasible', hostingCapacityMw: 107.8,
      violations: [
        { elementId: 'line', elementType: 'line', severity: 'warning', startStep: 30, endStep: 32, peakStep: 31, peakUtilization: 0.91 },
        { elementId: 'sandy', elementType: 'node', severity: 'overload', startStep: 0, endStep: 47, peakStep: 38, peakUtilization: 2.58 },
      ],
      recommendations: [], alternatives: [],
    },
  };
}

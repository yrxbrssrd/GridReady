import type { SiteHosting } from '../district';
import type { CapacityCell, DistrictModel } from '../types/district';
import type { DataCenterProfileId, FeasibilityReport, GridModel, Recommendation, Scenario, SimulationResult } from '../types/grid';

export interface EvaluationInput {
  scenario: Scenario;
  activeDcId: string | null;
  fixesApplied: boolean;
  /** Display threshold for capacity cells, included in the memo key. */
  requestMw: number;
}

/** Snapshot of the settled useGridApp calculation. Treat all nested values as read-only. */
export interface Evaluation {
  before: SimulationResult;
  after: SimulationResult | null;
  report: FeasibilityReport | null;
  transfers: Recommendation[];
  fixedGrid: GridModel;
  fixedModel: DistrictModel;
  hosting: Record<string, SiteHosting>;
  cells: CapacityCell[];
}

/** Static grid/district data are owned by the worker, never sent as request arguments. */
export interface EngineOperations {
  evaluate: { args: [input: EvaluationInput]; result: Evaluation };
  simulateDay: { args: [scenario: Scenario]; result: SimulationResult };
  assessDataCenter: { args: [scenario: Scenario, dataCenterId: string]; result: FeasibilityReport };
  hostingCapacity: { args: [scenario: Scenario, nodeId: string, profile: DataCenterProfileId]; result: number };
  applyRecommendations: { args: [recommendations: Recommendation[]]; result: GridModel };
  siteHostingCapacity: { args: [scenario: Scenario, backboneHosting?: Record<string, number>]; result: Record<string, SiteHosting> };
  capacityMap: { args: [scenario: Scenario, cellKm?: number, reachKm?: number]; result: CapacityCell[] };
  transferRecommendations: { args: [scenario: Scenario, overloadedId: string]; result: Recommendation[] };
  applyTransfers: { args: [recommendations: Recommendation[]]; result: { grid: GridModel; model: DistrictModel } };
}
export type Operation = keyof EngineOperations;
export type EngineClient = {
  [K in Operation]: (...args: EngineOperations[K]['args']) => Promise<EngineOperations[K]['result']>;
} & {
  /** Reject pending work with AbortError, terminate the worker, and release caches. */
  dispose(): void;
};
export type EngineCall = { [K in Operation]: { method: K; args: EngineOperations[K]['args'] } }[Operation];
export type WorkerRequest = EngineCall & { id: number };
export type WorkerResponse =
  | { id: number; result: unknown }
  | { id: number; error: { name: string; message: string } };

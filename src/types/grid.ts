/**
 * Shared contract between the engine (src/engine, GPT) and the UI (everything else, Claude).
 * Owned by the orchestrator. Do not change it on a feature branch: propose changes in a handoff note.
 *
 * Conventions:
 * - Power is in MW everywhere. Treat MVA as MW (power factor 1).
 * - A simulated day has STEPS_PER_DAY steps of STEP_MINUTES each. Step 0 is 00:00-00:30.
 * - Utilization is a ratio: 1.0 means exactly at rated capacity.
 * - Coordinates are [longitude, latitude] (WGS84), the order MapLibre uses.
 */

export const STEPS_PER_DAY = 48;
export const STEP_MINUTES = 30;

/** Utilization at or above this is a warning (amber). */
export const WARNING_UTILIZATION = 0.8;
/** Utilization above this is an overload (red). */
export const OVERLOAD_UTILIZATION = 1.0;

export type LngLat = [number, number];

export type NodeKind =
  /** Power station. Supplies power up to capacityMw. */
  | 'plant'
  /** Cross-border import (e.g. Daya Bay, Guangdong). Supplies a fixed share, see GridNode.importMw. */
  | 'import'
  /** Substation. Transfers power; capacityMw is its firm transformer capacity. May serve local demand. */
  | 'substation';

export type VoltageKv = 400 | 132;

/** A daily curve: STEPS_PER_DAY multipliers in [0, 1], applied to a peak value. */
export type DailyProfile = number[];

export type LoadProfileId = 'residential' | 'commercial' | 'industrial' | 'mixed';
export type DataCenterProfileId = 'flat' | 'ai_training' | 'cloud';

export interface GridNode {
  id: string;
  name: string;
  kind: NodeKind;
  voltageKv: VoltageKv;
  lngLat: LngLat;
  /** plant: max output. substation: firm transformer capacity. import: max import. */
  capacityMw: number;
  /** substation only: local demand at the daily peak, before scenario scaling. 0 for pure transmission nodes. */
  peakDemandMw?: number;
  /** substation only: shape of the local demand over the day. */
  demandProfile?: LoadProfileId;
  /** import only: constant import over the day. */
  importMw?: number;
  /** true for planned/future assets, drawn dashed. Included in simulation. */
  planned?: boolean;
  /** Where the location and topology came from. 'synthetic' = generated estimate, not a real asset. */
  source?: 'osm' | 'synthetic' | 'manual';
  /** District the node serves, for labels. */
  district?: string;
}

export interface GridLine {
  id: string;
  from: string;
  to: string;
  voltageKv: VoltageKv;
  /** Thermal rating. */
  capacityMw: number;
  /** Series reactance in per unit on a 100 MVA base. Used by DC power flow. */
  reactancePu: number;
  lengthKm: number;
  planned?: boolean;
  /** Real route for drawing (from OSM). If absent, draw a straight line between the two nodes. Ignored by the engine. */
  path?: LngLat[];
  source?: 'osm' | 'synthetic' | 'manual';
}

export interface GridModel {
  nodes: GridNode[];
  lines: GridLine[];
  demandProfiles: Record<LoadProfileId, DailyProfile>;
  dataCenterProfiles: Record<DataCenterProfileId, DailyProfile>;
}

/** A data centre the user dropped on the map. Its load is added at connectNodeId. */
export interface DataCenter {
  id: string;
  name: string;
  lngLat: LngLat;
  /** Substation the data centre connects to. */
  connectNodeId: string;
  /**
   * District layer only: the local (11kV) site it connects to, for loads small enough to connect locally.
   * The backbone engine ignores it; the load still counts at connectNodeId (the site's parent).
   */
  connectSiteId?: string;
  /** Contracted peak draw. */
  capacityMw: number;
  profile: DataCenterProfileId;
}

export type DayType = 'summer_peak' | 'typical' | 'winter';

export interface Scenario {
  dayType: DayType;
  /** Multiplier on all base demand, e.g. 1.15 for a 2030 growth case. Default 1. */
  demandScale: number;
  dataCenters: DataCenter[];
  /** Line or node ids taken out of service (N-1 checks). Default []. */
  outages: string[];
}

export interface NodeState {
  /**
   * substation: power through its transformers = local demand + data centres connected here
   * + net power exported into lower-voltage lines (a 400kV node feeding 132kV lines). 0 for plant/import.
   */
  loadMw: number;
  /** plant/import: actual output. 0 for substations. */
  generationMw: number;
  utilization: number;
}

export interface LineState {
  /** Signed flow. Positive means from -> to. */
  flowMw: number;
  /** |flowMw| / capacityMw. */
  utilization: number;
}

export interface StepResult {
  step: number;
  totalDemandMw: number;
  totalGenerationMw: number;
  /** Demand that could not be served: generation ran out, or outages islanded it from the slack. */
  unservedMw: number;
  nodes: Record<string, NodeState>;
  lines: Record<string, LineState>;
}

export type ElementType = 'node' | 'line';

export interface Violation {
  elementId: string;
  elementType: ElementType;
  severity: 'warning' | 'overload';
  /** First and last step (inclusive) of the longest contiguous window above the threshold. */
  startStep: number;
  endStep: number;
  peakUtilization: number;
  peakStep: number;
}

export interface SimulationResult {
  steps: StepResult[];
  /** Worst violation per element over the day, sorted by peakUtilization descending. */
  violations: Violation[];
  /** Highest utilization of each element over the day. */
  peakUtilization: Record<string, number>;
}

/**
 * Engines must ignore kinds they don't produce: 'transfer_load' comes from the district layer
 * (src/district), which applies it itself by moving demand between substations.
 */
export type RecommendationKind =
  | 'transfer_load'
  | 'upgrade_substation'
  | 'reinforce_line'
  | 'new_line'
  | 'connect_elsewhere'
  | 'phase_load'
  | 'onsite_storage';

export interface Recommendation {
  id: string;
  kind: RecommendationKind;
  /** Element the recommendation acts on, if any. */
  targetId?: string;
  /** new_line: the two node ids. transfer_load: [fromNodeId, toNodeId]. */
  endpoints?: [string, string];
  /** transfer_load only: the local sites (src/types/district.ts) moved to the other substation. */
  siteIds?: string[];
  /** One sentence for the UI, e.g. "Add a 240 MW transformer at San Tin". */
  title: string;
  addedCapacityMw: number;
  /** Rough indicative cost in HK$ millions. */
  costHkdM: number;
  leadTimeMonths: number;
}

export interface Alternative {
  nodeId: string;
  /** Largest data centre load this node can take with no overloads. */
  hostingCapacityMw: number;
  distanceKm: number;
}

export type Verdict = 'feasible' | 'feasible_with_upgrades' | 'infeasible';

export interface FeasibilityReport {
  dataCenterId: string;
  verdict: Verdict;
  /** Largest load this data centre could draw at its connection node with no overloads anywhere. */
  hostingCapacityMw: number;
  /** Violations caused or worsened by this data centre, versus the same scenario without it. */
  violations: Violation[];
  /**
   * Ordered cheapest-effective first. Two groups:
   * - fix set (physical, applied together): transfer_load, upgrade_substation, reinforce_line, new_line.
   * - alternatives (decisions, not applied): phase_load, connect_elsewhere, onsite_storage.
   */
  recommendations: Recommendation[];
  /** Up to 3 other substations nearby that could host it, best first. */
  alternatives: Alternative[];
}

/** The engine API. src/engine/index.ts must export functions with exactly these signatures. */
export interface GridEngine {
  simulateDay(grid: GridModel, scenario: Scenario): SimulationResult;
  assessDataCenter(grid: GridModel, scenario: Scenario, dataCenterId: string): FeasibilityReport;
  hostingCapacity(grid: GridModel, scenario: Scenario, nodeId: string, profile: DataCenterProfileId): number;
  /** Returns a new grid with the recommendations' upgrades applied. Never mutates its input. */
  applyRecommendations(grid: GridModel, recommendations: Recommendation[]): GridModel;
}

/* ---------- N-1 contingency analysis (task T-05). Not part of GridEngine until T-05 merges. ---------- */

export interface ContingencyResult {
  /** The line or node taken out of service. */
  outageId: string;
  outageType: ElementType;
  /** Violations with this element out, compared against the same scenario with it in service. */
  violations: Violation[];
  /** Peak unserved demand over the day with this element out (islanding). */
  unservedMw: number;
}

export interface N1Report {
  /** true when no single outage causes an overload or unserved demand. */
  secure: boolean;
  /** Every contingency that causes an overload or unserved demand, worst first. */
  failures: ContingencyResult[];
  /** Number of contingencies checked. */
  checked: number;
}

export interface ContingencyEngine {
  /**
   * Takes each element out in turn (all lines and substations, or only elementIds if given),
   * simulates the day, and reports the outages that break the grid.
   */
  checkN1(grid: GridModel, scenario: Scenario, elementIds?: string[]): N1Report;
}

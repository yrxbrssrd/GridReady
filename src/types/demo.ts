/**
 * Contract between the scripted demo tour (src/demo, GPT, task T-07) and the UI (Claude).
 * The UI implements DemoController. The tour only drives the app through it.
 * Owned by the orchestrator.
 */
import type { DataCenterProfileId, LngLat } from './grid';

export interface CameraTarget {
  center: LngLat;
  zoom: number;
  pitch?: number;
  bearing?: number;
}

export interface DemoController {
  /** Animated camera move. Resolves when the move ends. */
  flyTo(target: CameraTarget, durationMs: number): Promise<void>;
  /** Jump the day timeline to a step (0-47). */
  setStep(step: number): void;
  /** Animate the timeline from the current step to toStep. Resolves when done. */
  playTo(toStep: number, durationMs: number): Promise<void>;
  /** Place a data centre and return its id. It snaps to the nearest substation. */
  placeDataCenter(lngLat: LngLat, capacityMw: number, profile: DataCenterProfileId, name: string): string;
  /** Change a placed data centre's size (the UI re-runs the assessment). */
  setDataCenterMw(id: string, capacityMw: number): void;
  /** Open the feasibility panel for a data centre. */
  showReport(id: string): void;
  /** Apply all recommendations of the current report (the map should turn green). */
  applyFixes(id: string): void;
  /** Show or hide the before/after chart. */
  showChart(visible: boolean): void;
  /** Show a caption at the bottom of the screen (for the muted video). Empty string hides it. */
  caption(text: string): void;
  /** Remove all placed data centres and fixes, and reset the camera and timeline. */
  reset(): void;
}

/** A tour is a list of timed beats. The runner awaits each one in order. */
export interface DemoBeat {
  /** Label for debugging, e.g. "drop-dc". */
  id: string;
  run(ctrl: DemoController): Promise<void>;
}

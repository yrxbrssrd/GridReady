# T-07 Scripted demo tour: brief for GPT

Start after T-06. Read INSTRUCTIONS.md section 0, then `memory/product.md`, `docs/pitch/video-90s.md` (your T-06 output) and **`src/types/demo.ts` (your contract)**.

## Why

The 90-second video must be recorded cleanly and repeatably. The tour drives the real app through a fixed sequence (camera moves, timeline, dropping a data centre, applying fixes, captions) so that a screen recording of it *is* the video.

## Setup

```bash
cd ../hh-gpt && git fetch origin && git switch -c gpt/demo-tour origin/dev
```

## Scope

- Files you may edit: `src/demo/**`, `docs/handoff/gpt-T-07.md`, `memory/notes/gpt-notes.md`.
- Export from `src/demo/index.ts`:
  - `export const tour: DemoBeat[]`
  - `export async function runTour(ctrl: DemoController, beats?: DemoBeat[], signal?: AbortSignal): Promise<void>`
- **Use only `DemoController` methods.** Don't import from `src/app`, `src/map` or `src/ui`. Claude wires the controller and a "Play demo" button (press `D`) in the UI.
- Data-centre placement: use a Northern Metropolis location, around `[114.07, 22.50]` (San Tin / Sandy Ridge area). Look up node coordinates in `src/data/grid.ts`, and don't hardcode node ids in the tour.

## Wiring (already done by Claude)

The app exposes the controller as `window.gridDemo`. Your tour can be started from the console with `runTour(window.gridDemo)`. The district view appears at zoom 11.6 or more, so a `flyTo` to zoom 13 with pitch 50 shows the 3D capacity map, which is a strong shot for the video. Small data centres (30 MW or less) connect at 11kV.

## Spec

- Total runtime 85 to 90 s. The beats and captions match `docs/pitch/video-90s.md`.
- `runTour` stops cleanly when `signal` aborts, and calls `ctrl.reset()` at the start.
- Timing helper: `wait(ms, signal)`.
- Unit test with a fake controller that records calls and fake timers: check the order of calls, total duration within 85 to 90 s, and that abort stops it.

## Done when

`npm test` and `npm run typecheck` pass, and the handoff is pushed on `gpt/demo-tour`.

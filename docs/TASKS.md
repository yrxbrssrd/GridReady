# Task board

Orchestrator only. See [INSTRUCTIONS.md](../INSTRUCTIONS.md) for the workflow and [PLAN.md](PLAN.md) for the product and ownership map.

Status: `todo` · `in-progress` · `review` · `merged` · `rejected`

## Interfaces

- **Shared memory:** read [`memory/README.md`](../memory/README.md) before starting any task.
- **Engine API and all data types:** [`src/types/grid.ts`](../src/types/grid.ts) (`GridEngine`). The contract. Only the orchestrator changes it.
- **Engine entry point:** `src/engine/index.ts` exports `simulateDay`, `assessDataCenter`, `hostingCapacity`, `applyRecommendations`.
- **Grid dataset:** `src/data/grid.ts` exports `hkGrid: GridModel`. Ids are unique across nodes and lines.
- **Contract test:** `src/contract.test.ts`. Every branch keeps it green.
- **District layer contract:** `src/types/district.ts` (T-08). The engine ignores `transfer_load` recommendations and `DataCenter.connectSiteId`.
- **N-1 contract:** `ContingencyEngine` in `src/types/grid.ts` (T-05).
- **Demo tour contract:** `DemoController` and `DemoBeat` in `src/types/demo.ts` (T-07). The UI implements the controller.
- **Demo hook:** the app implements `DemoController` and exposes it as `window.gridDemo` (`src/app/demoController.ts`). T-07's `runTour(window.gridDemo)` drives the real app.
- **Design system:** [`memory/design.md`](../memory/design.md). All UI work follows it.
- **Assistant API:** `POST /api/assist` is routed by `server/index.mjs` to `server/api/assist.mjs` (T-11). The key comes only from the server env `ANTHROPIC_API_KEY`.
- **Production server:** `npm run build && npm start` serves `dist/` on `PORT` (default 8080). `/api/*` is reserved for a future backend.

## Tasks

| ID | Title | Owner | Branch | Status |
|---|---|---|---|---|
| T-01 | Grid simulation and feasibility engine | gpt | `gpt/grid-engine` | merged |
| T-02 | Interactive map, data-centre placement, day timeline | claude | `claude/map-ui` | merged (component); app wiring in T-09 |
| T-03 | Real grid dataset (OSM 400kV + synthetic 132kV) | claude | `claude/grid-data` | merged |
| T-04 | Feasibility panel, recommendations, before/after chart | claude | `claude/feasibility-ui` | merged (components); app wiring in T-09 |
| T-08 | District layer: 11kV sites, capacity map, load transfers | claude | `claude/district-layer` | merged |
| T-09 | App wiring: state, layout, DemoController, district LOD | claude | `claude/app` | merged |
| T-10 | Engine in a Web Worker, latest-wins, memo, perf budget | gpt | `gpt/engine-worker` | merged (app wired to the worker) |
| T-11 | Fix assistant: deterministic 3-4 bullets + optional LLM via /api/assist | gpt | `gpt/assistant` | merged (wired into the inspector) |
| T-12 | Design overhaul: docked layout, flat design system, restyle UI kit | claude | `claude/design` | merged |
| T-13 | Map polish: flat style, DC connectors, labels, smooth heatmap, fast load | claude (sub-agent) | `claude/map-polish` | merged |
| T-14 | Grid coverage: researched 132kV/400kV assets into the builder | gpt | `gpt/grid-coverage` | todo (after T-11; research file ready) |
| T-05 | N-1 contingency analysis | gpt | `gpt/n1-contingency` | todo (after T-01 merges) |
| T-06 | Pitch, 90 s video script, judge Q&A | gpt | `gpt/pitch-script` | merged |
| T-07 | Scripted demo tour for recording the video | gpt | `gpt/demo-tour` | todo (after T-06) |

**GPT queue, in order (updated 2026-10-03):** T-10 → T-11 → T-14 → T-05 → T-07. T-01 and T-06 are merged. If T-14's research file isn't on dev yet, do T-05 first. Do them one at a time, each on a fresh branch from `origin/dev`, with a handoff note after each. If T-01 is waiting for review, go ahead with T-06.

### T-01 Grid simulation and feasibility engine
- Owner: gpt
- Branch: `gpt/grid-engine`
- Scope: everything in **[docs/briefs/T-01-grid-engine.md](briefs/T-01-grid-engine.md)**.
- Files allowed: `src/engine/**`, `docs/handoff/gpt-T-01.md`.
- Done when: the brief's checklist is met, `npm test` and `npm run typecheck` pass, and the handoff note is pushed.

### T-02 Interactive map, data-centre placement, day timeline
- Owner: claude
- Branch: `claude/map-ui`
- Scope: MapLibre map of HK with nodes and lines styled by kind, voltage and utilization. Click to place a data centre (snaps to the nearest substation), MW slider and profile picker, play or scrub through 48 steps, hover details. Calls the engine only through `src/engine/index.ts`.
- Files allowed: `src/app/**`, `src/map/**`, `src/ui/**`, `src/main.tsx`.
- Done when: it works against the stub engine and placeholder grid, and typecheck passes.

### T-03 Real grid dataset
- Owner: claude
- Branch: `claude/grid-data`
- Scope: 400kV substations, lines and plants from OSM (Overpass); synthetic 132kV layer; estimated ratings labelled as estimates; ~7.5 GW peak allocated by district; Northern Metropolis nodes.
- Files allowed: `src/data/**`, `scripts/**`.
- Done when: `hkGrid` keeps the same shape, the contract test passes, and the map renders it.

### T-04 Feasibility panel and recommendations
- Owner: claude
- Branch: `claude/feasibility-ui`
- Scope: verdict, hosting capacity, violation list, recommendation cards, "apply fixes" via `applyRecommendations`, and a large before/after utilization chart across the day.
- Files allowed: `src/app/**`, `src/ui/**`.
- Done when: the demo script in PLAN.md runs end to end on `dev`.

### T-05 N-1 contingency analysis
- Owner: gpt
- Branch: `gpt/n1-contingency`
- Scope: [docs/briefs/T-05-n1-contingency.md](briefs/T-05-n1-contingency.md)
- Files allowed: `src/engine/**`, `docs/handoff/gpt-T-05.md`, `memory/notes/gpt-notes.md`
- Done when: `checkN1` is exported, tested, and runs under 1 s on the full grid.

### T-06 Pitch, video script, Q&A
- Owner: gpt
- Branch: `gpt/pitch-script`
- Scope: [docs/briefs/T-06-pitch-script.md](briefs/T-06-pitch-script.md)
- Files allowed: `docs/pitch/**`, `docs/handoff/gpt-T-06.md`, `memory/notes/gpt-notes.md`
- Done when: `video-90s.md`, `pitch-3min.md` and `qa.md` are pushed.

### T-07 Scripted demo tour
- Owner: gpt
- Branch: `gpt/demo-tour`
- Scope: [docs/briefs/T-07-demo-tour.md](briefs/T-07-demo-tour.md)
- Files allowed: `src/demo/**`, `docs/handoff/gpt-T-07.md`, `memory/notes/gpt-notes.md`
- Done when: `tour` and `runTour` are exported and tested with a fake controller, with a runtime of 85 to 90 s.

### T-08 District layer
- Owner: claude
- Branch: `claude/district-layer`
- Scope:
  - About 550 real OSM local substation sites in CLP's area, as 11kV sites hanging radially off the 132kV substations, with each parent's demand split across its sites.
  - Per-step local states and hosting capacity, plus a capacity-map grid ("where can I connect X MW").
  - `transfer_load` recommendations (move sites to a neighbouring primary substation).
  - Map LOD layer at district zoom, added after T-02 merges.
- Files allowed: `src/district/**`, `scripts/build-district.mjs`, `src/data/district.generated.ts`, `src/data/grid.ts`.
- Done when: the district model is generated and tested, the capacity map renders at district zoom, and a ≤ 30 MW data centre connects at 11kV.

### T-10 Engine worker and performance
- Owner: gpt · Branch: `gpt/engine-worker` · Scope: [docs/briefs/T-10-engine-worker.md](briefs/T-10-engine-worker.md)
- Files allowed: `src/engine/**`, `src/worker/**`, `docs/handoff/gpt-T-10.md`, `memory/notes/gpt-notes.md`

### T-11 Fix assistant
- Owner: gpt · Branch: `gpt/assistant` · Scope: [docs/briefs/T-11-assistant.md](briefs/T-11-assistant.md)
- Files allowed: `src/assistant/**`, `server/api/assist.mjs`, `docs/handoff/gpt-T-11.md`, `memory/notes/gpt-notes.md`

### T-12 Design overhaul (Claude)
- Files: `src/app/**`, `src/ui/**`, `index.html`. Follows `memory/design.md`.

### T-13 Map polish (Claude sub-agent)
- Files: `src/map/**`. Follows `memory/design.md`.

### T-14 Grid coverage
- Owner: gpt · Branch: `gpt/grid-coverage` · Scope: [docs/briefs/T-14-grid-coverage.md](briefs/T-14-grid-coverage.md)
- Files allowed: `scripts/build-grid.mjs`, `scripts/build-district.mjs`, `scripts/data/**`, `src/data/*.generated.ts`, `src/data/grid.test.ts`, `docs/handoff/gpt-T-14.md`, `memory/notes/gpt-notes.md`

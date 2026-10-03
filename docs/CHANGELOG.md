# Changelog

Orchestrator only. Newest first. One entry per merge into `dev` or `main`.

## Unreleased (dev)

- Deployment: `.gitlab-ci.yml` (test, build, deploy on `main`), `infra/` compose and nginx snippets, `docs/DEPLOY.md`. App supports `BASE_PATH`; assistant API URL follows it. Server strips `BASE_PATH` locally and trusts `X-Forwarded-For` only with `TRUST_PROXY=1` (orchestrator edit to `server/api/assist.mjs`).

- Merge T-11 (GPT): the deterministic assistant `advise()` replaces the interim bullets in the inspector. An optional `/api/assist` AI rewrite, server-side key only, validated so every number is kept, is applied when it validates and is labelled "rewritten by AI, numbers checked".
- Context grids: Shenzhen and HK Electric drawn in grey, not simulated. 400kV routes now reach their substation nodes.

- Merge T-10 (GPT): engine and district calculations run in a Web Worker with latest-wins scheduling and memoisation. The app now uses `createEngineClient().evaluate`, so the UI thread only renders. Engine timing test fails only at 2x budget.
- Grid coverage research complete (`memory/research/grid-coverage.md`): 37 substations and 23 links, sourced. Feeds T-14.

- Merge T-13 map polish: flat map, halo only on loaded elements, smooth district heatmaps, instant first paint with basemap crossfade, about 49 fps playback (from 19 to 31). Fix data-center connector drift (marker CSS overrode MapLibre positioning).
- Problems strip at the bottom, fixes and advice in the inspector, "Data center N" naming, UI colours aligned to the design palette.
- Assign T-14 grid coverage to GPT.

- Merge T-12: docked IDE-style layout (scene, viewport, inspector, bottom dock with Assistant / Day chart / Issues), flat design system (`memory/design.md`), interim rule-based assistant bullets (to be replaced by T-11).
- Merge T-01 engine (GPT) and T-06 pitch (GPT).

- Merge T-09: the real app. Map, feasibility panel, timeline, day chart, scenario controls, basemap toggle. District view from zoom 11.6 shows 11kV sites, feeders and a 3D capacity map. Small data centres (30 MW or less) connect at 11kV. Load transfers are offered before upgrades. `window.gridDemo` implements DemoController.

- Merge T-02 map layer (`src/map`): MapLibre grid map with Dark / Streets / Satellite basemaps, an offline HK outline and districts, utilization colours, pulsing overloads, draggable data centres, tooltips. Preview at `/preview/map.html`.

- Merge T-08 district model: 416 OSM local sites under the 132kV substations, capacity map, `transfer_load` recommendations (`src/district`).
- Merge T-04 UI components (`src/ui`): feasibility panel, before/after chart, timeline, legend, caption, element card, top bar. Preview at `/preview/ui.html`.

- Merge T-03: real HK grid (71 nodes, 113 lines). 400kV topology from OSM, synthetic 132kV, estimated ratings and demand. `scripts/build-grid.mjs` regenerates it.

- Assign GPT T-05 (N-1), T-06 (pitch and video script) and T-07 (demo tour). Add `ContingencyEngine` and `src/types/demo.ts` contracts.

- Add shared long-term memory folder `memory/` and wire it into INSTRUCTIONS.md section 0 and 5a.
- Lock the idea: grid feasibility map for the Urbanization (CLP) track. Add `docs/PLAN.md`.
- Scaffold Vite + React + TypeScript + MapLibre app, zero-dependency production server, vitest.
- Add the engine contract (`src/types/grid.ts`), contract test, stub engine and placeholder HK grid.
- Assign T-01 (GPT, engine, brief in `docs/briefs/`) and T-02 to T-04 (Claude).
- Set up multi-agent workflow (`INSTRUCTIONS.md`, `.gitignore`, `docs/`).

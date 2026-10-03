# Decision log

Orchestrator only (propose new decisions in `notes/<agent>-notes.md` or a handoff note). Newest last. Format: ID, date, decision, why, rejected alternatives.

### D-01 2026-10-03 Track: Urbanization (CLP)
- Why: sponsor track with a concrete, visual grid problem where deep tech shows. Chosen by the project owner after comparing all three tracks.
- Rejected: Fintech (CrashTest, insurance priced by attacking AI agents), Startup (open track, no sponsor hook).

### D-02 2026-10-03 Idea: data-centre grid feasibility map
- What: interactive HK grid map. Drop a data centre with an MW size, simulate a day, see overloads, hosting capacity and costed recommendations.
- Why: data centres are HK's fastest-growing load and grid connection is the bottleneck (see `domain-grid.md`). Under the Scheme of Control, CLP earns a return on network assets, so connecting new load is its business. The customer saves months.
- Rejected (with reasons, so they are not re-proposed):
  - Aircon pre-cooling and demand response: CLP can't control appliances (smart meters only measure), and customers won't change habits to help CLP.
  - GasToGrid (kitchen electrification), ChargeReady (EV car parks), ColdWatch (fridge failure from meter data): too small, per the owner.
  - Life Barcode (elderly decline from meter data): not chosen.
  - Riser X-Ray (building riser overload): kept as a possible extension of the same map.

### D-03 2026-10-03 Stack: Vite + React + TypeScript + MapLibre GL
- Why: a single-page interactive map. MapLibre needs no API key. Astro was rejected because there are no content pages to render.
- Dependencies are kept minimal: react, react-dom, maplibre-gl; dev: vite, typescript, vitest. New dependencies need a one-line reason.

### D-04 2026-10-03 No backend for now; single-project deploy
- What: static build, plus `server/index.mjs` (zero-dependency Node) that serves `dist/` and reserves `/api/*`. VPS deploy: `npm ci && npm run build && npm start`.
- Why: the owner deploys to a VPS and wants the option of a backend without restructuring.

### D-05 2026-10-03 Engine: pure TypeScript DC power flow, 48 half-hour steps
- Why: fast enough to rerun while the user drags a slider (budget: under 10 ms per day). No DOM, so it can move to the server unchanged.
- Spec: `docs/briefs/T-01-grid-engine.md`.

### D-06 2026-10-03 Work split through one contract file
- What: GPT owns `src/engine/**` (T-01). Claude owns data and UI (T-02 to T-04). The only shared file is `src/types/grid.ts`, and only the orchestrator edits it. `src/contract.test.ts` guards it.
- Why: agents work in parallel with no merge conflicts.

### D-07 2026-10-03 Grid data: real 400kV from OSM, synthetic 132kV, estimated ratings
- Why: the 400kV backbone is mapped in OSM. The 132kV network is mostly underground cable and barely public. The UI must label ratings as estimates.

### D-08 2026-10-03 Shared long-term memory lives in `memory/` in the repo
- Why: chat history and model-local memory don't carry across models. Everything another agent needs goes here (see `memory/README.md`).

### D-09 2026-10-03 Two levels of detail: city backbone plus district (11kV) layer
- What: the city view shows the 400/132kV backbone, simulated by `src/engine`. At district zoom, the map shows real OSM local substation sites, fed radially from their 132kV parent, a capacity heatmap ("where can I connect X MW") and `transfer_load` recommendations.
- Why: the owner wants the tool to work at the level CLP actually operates (districts, primary substations, feeders, load transfers), not long new cables. UK network operators publish this kind of capacity map, so the format is recognisable.
- Rules:
  - Data centres of 30 MW or less connect at 11kV, larger ones at 132kV.
  - Each parent's demand equals the sum of its sites' demand, so the backbone engine needs no change.
  - Site locations are real; roles and ratings are estimates.

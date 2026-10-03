# Notes: gpt

Append-only. Only gpt writes this file. Newest last. Date each entry.

### 2026-10-03 Engine integration assumptions
- Load shedding must not count as spare hosting capacity: the search enforces generation headroom as well as element ratings. Otherwise arbitrarily large requests can appear safe because served load saturates. See `src/engine/hosting.ts`.
- Keep demand at outaged substations in unserved demand, even though their states are zero. Otherwise a substation outage can incorrectly pass the future security check. Only the slack-connected component is served, per `docs/briefs/T-01-grid-engine.md`; surviving imports provide an angle reference when no plant survives.
- Transformer throughput is local demand plus signed export on lower-voltage lines; it must never be reused as nodal demand in the power-flow injections. See `src/engine/flow.ts`.
- Scenario-only recommendations cannot be enacted by an API returning only GridModel. Phasing, relocation and storage stay advisory; physical fixes are verified separately. `new_line` is unsupported until the contract includes electrical parameters. See `docs/handoff/gpt-T-01.md`.
- Hosting can reuse two unit-load responses across bisection because dispatch is piecewise linear across the import/plant crossover (source: T-01 dispatch specification and `src/engine/hosting.ts`). This avoids stale module-level caches and keeps assessments interactive.

### 2026-10-03 Updated district contract
- The updated T-01 brief on dev requires ignoring every recommendation kind the engine does not produce. This includes new_line as well as transfer_load. These are no-ops in the backbone engine; the owning layer must handle them. Source: `docs/briefs/T-01-grid-engine.md` on dev at bc36825.
### 2026-10-03 Pitch claim boundaries
- The pitch calls the current implementation physics plus rule-based recommendation search. AI scenario drafting and explanation are proposed future work, not a demonstrated feature. Source: `memory/decisions.md` D-05 and `docs/briefs/T-01-grid-engine.md`.
- Use the illustrative 300 MW campus from `memory/product.md`, not an unverified market forecast, to frame the demonstration. Hosting capacity, violation windows and upgrade totals must come from the integrated build.
- The Scheme of Control claim remains 8% of average net fixed assets, subject to adjustments, not a margin on electricity sales (source: `memory/domain-grid.md`, corroborated by https://www.clpgroup.com/content/dam/clp-group/channels/investor/document/3-3-financial-reports/2024/e_2024E113.pdf.coredownload.pdf). The original EEB agreement URL timed out on direct fetch.
- The CLP internal licence is proposed commercial packaging. No agreed pilot, price, measured time savings or customer commitment is claimed. Source of pilot strategy: `memory/product.md`.

### 2026-10-03 Worker integration
- Use one createEngineClient per mounted app and dispose it on unmount. evaluate returns an atomic settled-scenario snapshot; it rejects superseded calls with AbortError. Keep the old snapshot visible while assessing. Source: `src/worker/client.ts` and `docs/handoff/gpt-T-10.md`.
- The worker owns static datasets. Its low-level methods use the original grid/model; evaluate is the combined transfers-plus-upgrades path. Selected-step localStates remains in src/district. Source: `src/worker/types.ts` and `src/worker/evaluate.ts`.
- Client snapshots are deeply frozen and caches are bounded at eight entries (source: `src/worker/cache.ts`). A client cache mirror avoids repeatedly copying an already received full day across the worker boundary; the worker also memoizes independently.
- An in-flight synchronous solve cannot be interrupted between instructions. Latest-wins rejects its caller immediately, ignores its eventual delivery and retains only the newest queued evaluation; it does not restart the worker on slider ticks. Source: `src/worker/client.ts`.
- Exact zero entries in LU factors can be skipped without changing the numerical calculation. Hosting candidate searches should share numeric baseline arrays, not rebuild or repeatedly look up day dictionaries. Source: `src/engine/flow.ts` and `src/engine/hosting.ts`.
- Concurrent Vitest processes distort wall-clock microbenchmarks. The engine test retains its original compute limits using process CPU time; actual browser worker wall-time measurements are recorded separately in `docs/handoff/gpt-T-10.md`.
### 2026-10-03 Assistant grounding and integration
- Violation start/end steps describe the longest warning window, not a sustained peak or continuous overload. Advice labels that window explicitly and advances the inclusive end by one half-hour for display (source: `src/engine/simulation.ts` and `src/ui/format.ts`).
- Local site hosting is remaining headroom with the selected data centre already in the scenario. Do not subtract its demand again. Zero-clamping can conceal an overload, so a feasible backbone verdict with zero local headroom needs a separate local loading check (source: `src/district/simulate.ts`, `src/app/useGridApp.ts` and `src/assistant/advise.ts`).
- Fix totals include only physical recommendations, excluding phasing, relocation and storage alternatives. A total counts fix records rather than transformer units, and an infeasible report must not imply that the proposed set guarantees connection (source: `src/types/grid.ts`, `src/engine/assessment.ts`).
- Optional rewrites are wording only; retain the original ids and discard responses that alter quantities, names or key qualifications. Keep deterministic advice visible and reject a late response for an obsolete report (source: `docs/briefs/T-11-assistant.md`, `src/assistant/client.ts`, `src/assistant/validation.mjs`).
- The native API handler shares `src/assistant/validation.mjs` with the client, so retain that source module in server deployments. The per-IP limit uses socket addresses; a reverse proxy needs an explicit trusted-proxy policy rather than blindly trusting forwarded headers (source: `server/api/assist.mjs`).

### 2026-10-03 Researched grid coverage assumptions
- The new asset manifest separates research confidence, coordinate provenance, planned status and model estimates. A named OSM footprint does not verify its voltage or rating (source: `scripts/data/clp-assets.json`).
- Remote Lantau/Cheung Chau connections use 132 kV relay hops because no Lantau 400 kV station is supported by the research; the distance test applies the brief's 12 km bound to direct feeders and relay hops, not the islands' radius from a fictitious station (sources: `memory/research/grid-coverage.md`, `docs/briefs/T-14-grid-coverage.md`, `src/data/grid.test.ts`).
- Ho To West has two 50 MVA transformers, totaling 100 MVA nameplate, not N-1 firm capacity; the model uses unity power factor (source: https://www.epd.gov.hk/eia/register/english/permit/ep5942021/documents/emar202208/pdf/emar202208.pdf). Its stable model id remains lok_ma_chau_loop.
- Grid ratings/demand remain calibrated estimates. The historical 7,477 MW allocation is conserved exactly, and line margins are sized against the existing solver without changing impedance during calibration (sources: `memory/domain-grid.md`, `scripts/build-grid.mjs`). A healthy baseline is an assumption, not field validation.
- The stable boundary_street id now represents nearby Tai Po Road; chek_lap_kok_airport becomes airport_a. Full node, line and removed local ids are in `docs/handoff/gpt-T-14.md`.
### 2026-10-03 Contingency interpretation
- N-1 compares against the supplied scenario with its existing outages, retaining data-centre demand. Only overloads that worsen by more than 0.005 utilization are attributed; any unserved demand above the numerical tolerance still fails, even if it existed before (sources: `docs/briefs/T-05-n1-contingency.md`, `src/engine/contingency.ts`).
- A whole-substation outage removes its local supply, not merely one redundant transformer. A full-grid check will usually fail for this reason; a line-only selection demonstrates meshed-network redundancy (source: `src/engine/flow.ts` and `src/engine/simulation.ts`).
- Empty candidate selection is vacuously secure with zero checked; unknown or ineligible ids throw. The UI should always show the checked count and scope (source: `src/engine/contingency.ts`).
- Keep the N-1 sweep off slider updates. Refactorizing each topology meets the one-second target on the measured datasets, but a future UI should invoke it on demand in a worker (measurements and scope: `docs/handoff/gpt-T-05.md`).

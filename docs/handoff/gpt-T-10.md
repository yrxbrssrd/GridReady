# T-10 Engine worker and performance (gpt, branch gpt/engine-worker)

Status: done

## What changed
- Added `src/worker/engine.worker.ts` and a typed `createEngineClient()` in `src/worker/client.ts`, also exported by `src/worker/index.ts`. The worker owns the static grid/district imports and exposes async engine and district operations.
- Added `evaluate` for the full settled `useGridApp` calculation: backbone assessment, meaningful district transfers, remaining upgrades, before/after simulation, local hosting and capacity cells. Reuses the existing before simulation instead of computing it again for transfers and local hosting.
- Added bounded worker memoization and a bounded client snapshot mirror. The mirror avoids the cost of repeatedly structured-cloning a full day back to the UI. Both caches retain at most eight evaluations; cached client snapshots are recursively frozen.
- Latest-wins scheduling rejects obsolete promises, keeps only the newest queued evaluation, and never delivers a stale result. No new worker is created on each slider tick.
- Added a lazy, in-thread fallback for unavailable/blocked workers, disposal, response correlation and worker error handling.
- Optimized `src/engine/hosting.ts` by preparing numeric baseline/limit arrays once for all alternative sites. Preserves bisection and import/plant dispatch regimes. Updated `assessment.ts` to use it.
- Optimized `src/engine/flow.ts` by skipping exact zero elimination coefficients and traversing only nonzero triangular entries in each solve. No numerical threshold or approximation was added.
- Added parity, scheduling, RPC, memoization, error, disposal, timing and independent full-simulation hosting tests. No dependencies added. No app, district, data, shared contract or configuration files changed.

## How to run / test
From a clean checkout with Node >=20 and npm:

```sh
npm ci
npm test
npm run typecheck
npm run build
```

- Tests: 82 passing, across eight files. The parity oracle separately reproduces the settled app logic, including a case that actually generates transfers, a local-site connection, outages, missing selection, and fixes applied.
- Typecheck and production build pass. The existing large app-bundle warning remains; app bundle splitting is outside this task.
- Independent browser check: built a temporary Vite entry that imports the client, served the production output locally, and ran it in headless Chrome. Confirmed a real module worker loaded, no browser errors, parity with fallback, warm identity reuse and AbortError for superseded evaluations. Temporary browser/profile files are outside the branch; no new testing dependencies are required by the project.
- Worker entry is not yet imported by the main app, as instructed. The normal app build alone cannot prove worker bundling; the separate production-entry check verified it explicitly.

### Measured before and after

All timings below are local measurements on 2026-10-03, not cross-device guarantees. Campus size was 300 MW. The multi-campus case used Sandy Ridge, San Tin, Centenary and Tai Po, with the first campus selected. Grid: 71 nodes, 113 lines, 416 sites (source: current generated data). Measurement noise and JIT warmup affect cold runs.

| Computation (Node, loaded modules, cold result cache) | Original app calculation | New evaluate runtime |
|---|---:|---:|
| One campus, fixes off | 70.55 ms | 35.62 ms |
| One campus, fixes on | 94.23 ms | 27.14 ms |
| Four campuses, fixes off | 75.87 ms | 37.82 ms |
| Four campuses, fixes on | 66.24 ms | 31.21 ms |

- Initial component profile before changes: simulation 9.71 ms, assessment 66.79 ms, district hosting 9.20 ms, capacity cells 3.86 ms. Assessment was the main hot spot, so no district implementation was duplicated or changed.
- Memoized worker-runtime lookup: 0.02 to 0.03 ms. In-thread client, including result copy/freeze: cold 46.06 ms, warm 0.07 ms.
- Production Chrome, end-to-end: **one campus 101.2 ms including worker startup**, warm 0.1 ms, four campuses 58.0 ms with a cold result cache on the existing worker. All meet the brief's 150 / 5 / 400 ms targets. A separate run with worker startup measured separately gave startup 52.2 ms and one-campus evaluation 137.0 ms while another benchmark was running.
- The inherited strict wall-clock engine microbenchmark was sensitive to concurrent Vitest processes (and already failed on the starting dev). It now enforces the same 10 ms/day and 300 ms/assessment compute budgets using per-process CPU time. Browser wall time is measured separately above; the new client smoke test uses the brief's requested generous CI limits. This does not claim that every loaded machine meets the wall-time target.

## Interface

```ts
import { createEngineClient, type Evaluation } from '../worker';

const client = createEngineClient(); // once per mounted app; never inside a slider callback

// Inside a scenario/selection/fixes effect:
let current = true;
client.evaluate({ scenario, activeDcId, fixesApplied, requestMw })
  .then((result: Evaluation) => {
    if (current) setEvaluation(result); // one atomic snapshot, not separate stale fields
  })
  .catch((error: Error) => {
    if (current && error.name !== 'AbortError') setEngineError(error.message);
  });
// Effect cleanup: current = false;
// App/client lifecycle cleanup: client.dispose();
```

- `evaluate` returns `before`, nullable `after`, nullable `report`, `transfers`, `fixedGrid`, `fixedModel`, `hosting`, and `cells`. Types live in `src/worker/types.ts`.
- Superseded evaluations **reject with an Error whose name is `AbortError`**. At most one evaluate is in flight and one is queued. A synchronous calculation already running is allowed to finish; its promise has already rejected and its stale result is never delivered. Intermediate queued evaluations never run.
- Input is cloned at submission time. Result snapshots are recursively frozen; treat their nested objects as read-only. Repeating an input returns the same client snapshot, including after toggling fixes away and back while it remains in the bounded cache.
- Memo keys use canonical JSON with sorted object keys. They cover the entire scenario, active id, fixes flag and request MW. Array order is retained, preserving numerical summation/selection semantics. No object-identity cache is used.
- `requestMw` is the display threshold for the capacity overlay. It participates in the key; it does not change the existing capacityMap calculation.
- Additional methods: `simulateDay(scenario)`, `assessDataCenter(scenario, id)`, `hostingCapacity(scenario, nodeId, profile)`, `applyRecommendations(recs)`, `siteHostingCapacity(scenario, backboneHosting?)`, `capacityMap(scenario, cellKm?, reachKm?)`, `transferRecommendations(scenario, overloadedId)`, `applyTransfers(recs)`. All return Promises. These low-level methods use the original static grid/model; use evaluate for the combined before/after path.
- Worker requests contain only scenarios, ids, flags, or recommendations, never full static datasets or closures. Results use normal structured-cloneable objects; cached snapshots are not transferred/detached.
- If Worker is unavailable or its constructor throws, the same runtime is imported lazily and runs in-thread. A worker that fails after construction rejects pending calls; subsequent calls use fallback. Surface non-AbortError failures in the UI. The fallback cannot keep the UI responsive during a synchronous solve.
- `localStates` for the selected timeline step is unchanged and remains available from `src/district`. This brief's Evaluation shape contains day-level outputs; the orchestrator controls any further timeline/render wiring.

## Known issues / risks
- App integration is intentionally pending: Claude owns `src/app/**`. This branch supplies the worker/client; it does not yet make the running main app asynchronous.
- Parity is with the app's settled scenario, not intermediate React deferred states. Updating the UI from one Evaluation atomically avoids mixing an old report with a new day.
- Existing district/transfer/local-limit semantics are preserved exactly. The worker does not independently change their engineering assumptions or upgrade the local hosting adjustment into a new verdict rule.
- Caches are bounded but each snapshot includes the day and static data for existing UI compatibility. A future compact typed-array contract could reduce first-response copy cost further; no shared contract change was made here.

## Questions for orchestrator
- Please wire one client into useGridApp, handle AbortError quietly, dispose on unmount, and apply each evaluation atomically. Keep the old snapshot visible with an assessing indicator while a new one runs.
- No changes to shared interfaces are required. Please review the preserved local-site/transfer semantics separately if a different verdict policy is desired.

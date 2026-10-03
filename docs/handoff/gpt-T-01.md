# T-01 Grid simulation and feasibility engine (gpt, branch gpt/grid-engine)

Status: done

## What changed
- Replaced the stub entry point with the contracted pure TypeScript engine. No new dependencies.
- `src/engine/flow.ts`: connected-component detection, largest-plant slack selection, pivoted LU factorization reused across the day, signed branch flows and transformer throughput.
- `src/engine/simulation.ts`: seasonal demand, capped imports, proportional plant dispatch and load shedding, outage states, daily peaks and longest inclusive warning windows.
- `src/engine/hosting.ts`: 5 MW bisection tolerance with baseline overload allowances. Two unit-load flow responses per candidate exactly represent import/plant dispatch regimes, avoiding repeated day simulations. All reuse is local to the call.
- `src/engine/assessment.ts`, `recommendations.ts`, `costs.ts`: nearby alternatives, greedily applied and re-simulated fixes, indicative costs, load phasing and short-window storage suggestions, immutable grid updates.
- `src/engine/__tests__/engine.test.ts`: analytical flows, Kirchhoff balance, dispatch, seasons, outages, hosting, recommendation verification, immutability and performance.
- `memory/notes/gpt-notes.md`: integration assumptions and limitations. This is outside the brief's initial narrow file list, but explicitly required by its Done section and INSTRUCTIONS.md section 5a. No shared tracking files or contracts changed.

## How to run / test
From this branch in a clean checkout with Node >=20 and npm:

```sh
npm ci
npm test
npm run typecheck
npm run build
```

- Passed: 26 tests across 2 files, including all 6 unchanged orchestrator contract tests.
- Passed: TypeScript check and production build.
- Separate timing measurement, after 5 warmups and averaged over 20 simulations: placeholder grid 0.59 ms/day, assessment 6.06 ms; 120-node / 237-line synthetic mesh 6.47 ms/day, assessment 226.90 ms. Source: local benchmark run on 2026-10-03; timing instrumentation was removed after measurement. The committed performance test enforces <10 ms/day and <300 ms/assessment on a 120-node mesh with all substations inside the alternatives radius.
- This Mac has no npm on PATH. Validation used the bundled Node runtime and npm downloaded into the chat's temporary work folder; no package/configuration changes were needed in the repository.

## Interface
- The four GridEngine exports are unchanged; DAY_FACTOR and the indicative cost constants are also exported from `src/engine/index.ts`.
- States and peaks include every node and line, including zero states for outaged/disconnected elements.
- The island model follows the brief: only the slack-connected component is served. A surviving import provides the angle reference if no plant survives. Disconnected generation is not independently dispatched.
- Demand at an outaged substation remains requested but unserved, so taking a station offline cannot falsely improve security. The existing unservedMw comment mentions generation only; this implementation also reports topology-related loss of supply, as required by T-01 and the N-1 contract.
- Hosting rejects new unserved demand and returns zero when the baseline already sheds load; utilization alone must not claim that shed demand can be hosted.
- `phase_load`, `connect_elsewhere` and `onsite_storage` are advisory scenario changes. `applyRecommendations` applies only physical transformer/circuit upgrades; it does not change the Scenario. The ordered physical fix set is verified together, and also clears pre-existing overloads before reporting feasible_with_upgrades. Unchanged baseline overloads do not block the initial placement verdict, per the brief's baseline comparison.
- A 1e-9 numerical tolerance avoids classifying roundoff at exactly rated capacity as an overload; hosting uses the required 1e-6 tolerance.

## Known issues / risks
- Placeholder geography, ratings, profiles and costs remain estimates; this is a screening model, not an AC/protection/voltage or utility connection approval study.
- The fixed six-round upgrade budget can honestly return infeasible even where more extensive network redesign could work.
- Storage is an indicative alternative based on the union of actual overload steps, only when it is one contiguous window of at most four steps. Recharge, dispatch and network-flow relief are not verified by the current contract; storage is never used to justify a feasible verdict.
- The shared `new_line` recommendation does not carry reactance, voltage or length. The engine never emits it, and ignores it, consistent with the updated T-01 brief on dev (bc36825). Other unknown recommendation kinds, including transfer_load, are ignored as well.
- Repeated calls to applyRecommendations should start from the original grid. Duplicate recommendation ids within a single call are ignored; already-applied upgrades cannot be identified across separate calls by the current GridModel.

## Questions for orchestrator
- Please clarify the Recommendation contract wording: phase/relocation/storage are alternatives or scenario changes, while its current comment suggests every recommendation can be applied together as grid upgrades. UI should distinguish these and use the physical fix set for the before/after button.
- If new_line is needed later, please add voltageKv, reactancePu and lengthKm to the shared contract first.
- Please expand the unservedMw comment to include outages/islands. No type changes were made on this branch.

## Additional integration verification
- A clean archive of this branch passed npm ci, all tests and typecheck.
- Integration snapshot with the latest dev data/types/contract test at bc36825 passed all 33 tests and typecheck, including the new real-grid data tests. The feature branch was not merged with or rebased onto dev.

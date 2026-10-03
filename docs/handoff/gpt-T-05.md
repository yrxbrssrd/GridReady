# T-05 N-1 contingency analysis (GPT, branch gpt/n1-contingency)

Status: done

## What changed

Based on `origin/dev` at `b83df5e`. `src/engine/contingency.ts` checks each line or substation outage using the existing daily solver, compares it with the supplied scenario, and returns only failing contingencies, worst first. `src/engine/index.ts` exports `checkN1`. No dependencies, shared contracts, worker or UI files changed.

`src/engine/__tests__/n1.test.ts` covers a generous/tight three-bus ring, radial islanding, outaged-substation demand, data-centre demand, baseline overload attribution, existing outages, worsening tolerance, restricted/empty/duplicate/invalid selections, sorting, immutability, contract assignment and the HK-grid performance budget.

## How to run / test

```sh
npm ci
npm test
npm run typecheck
npm run build
# Focused coverage and the full-grid timing assertion:
npm test -- src/engine/__tests__/n1.test.ts
```

Clean archive validation at code commit `0c09179`: 14 test files / 169 tests pass, including the existing contract suite. Typecheck and production build pass. The existing production bundle size warning remains.

### Performance

Refactorization per contingency is sufficient; no rank-one update or module-level cache is needed. Each factorization serves all half-hour steps, reusing the T-10 sparse triangular solves. Only failure records and their sort keys survive each iteration; daily simulation results are released.

Standalone wall-clock measurements, Node 24.19.0 on this Mac, sequential calls with no concurrent tests; one first call followed by five warm calls per model:

| Model | Nodes / lines | Candidates | First call | Warm median | Warm maximum |
|---|---:|---:|---:|---:|---:|
| Current dev dataset | 71 / 113 | 180 | 302 ms | 274 ms | 284 ms |
| T-14 feature dataset | 90 / 151 | 236 | 571 ms | 584 ms | 602 ms |
| Synthetic size fixture | 120 / 150 | 269 | 593 ms | 605 ms | 619 ms |

The T-14 measurement combines that branch's generated nodes/lines with this branch's engine in memory; T-14 is **not** included in this branch. Timing excludes loading/bundling the module. The fixture has a plant feeding local loads plus cross-links. The test suite asserts the one-second **CPU** budget on `hkGrid` to avoid counting time scheduled to other parallel test processes. Wall time above was measured separately. These measurements are not a browser performance guarantee.

## Interface

```ts
checkN1(grid: GridModel, scenario: Scenario, elementIds?: string[]): N1Report
```

- Omitted `elementIds` checks every line and every substation, including planned elements present in the model. Plants and imports are excluded.
- An explicit list selects unique eligible ids. Unknown ids and plant/import ids throw a descriptive error, so a stale selection cannot silently produce a secure result. An empty list returns `checked: 0`, `secure: true`, and no failures; callers must display the count.
- The baseline is the **same supplied scenario**, retaining existing outages and all data-centre demand. Every candidate is added to those outages without mutating inputs. Already-outaged candidates are still counted once, following the brief's candidate rule.
- An overload is reported only when its peak is above 1.0 and exceeds its baseline peak by more than 0.005, with a 1e-9 numerical margin. Warning-only and unchanged pre-existing overloads are omitted. This follows the existing assessment engine's attribution convention.
- `unservedMw` is the maximum loss of supply over the day, **not** energy and **not** the increase over baseline. Any loss above 1e-6 MW fails the contingency; smaller floating-point residuals become zero. Existing unserved demand therefore remains a failure.
- Sort order: unserved MW descending, then maximum utilization across the complete post-outage scenario descending, then outage id for deterministic ties. `violations` includes only the attributed overloads, preserving the simulation's warning-window and peak-step fields.
- `FeasibilityReport` and all other existing interfaces are unchanged. `const engine: ContingencyEngine = { checkN1 }` is typechecked by the tests.

## Known issues / risks

- This checks loss of an entire modeled substation, not a single transformer within that station. Its local demand becomes unserved even if surrounding lines are redundant, as required by the existing engine. Full-grid security will normally be false for that reason; use a line-only selection when demonstrating line redundancy.
- It inherits the engine's slack-connected-component assumption: separated islands are unserved even if an island contains another generator. This is not AC voltage/stability analysis or a field-validated CLP security assessment.
- `checkN1` is synchronous. It is fast enough for the requested compute budget but should be invoked in a worker for interactive UI use. The current worker protocol has no N-1 endpoint and is outside this task's scope.
- A secure report means the selected contingencies caused no attributed overload or loss of supply. It does not certify an already overloaded baseline as healthy.

## Questions for orchestrator

For UI integration, expose an on-demand worker operation returning `N1Report` beside the existing feasibility snapshot; show `checked`, loss of supply and candidate scope. Keeping it separate from `FeasibilityReport` avoids running a full contingency sweep on every slider update. No contract change is needed for the engine delivered here.

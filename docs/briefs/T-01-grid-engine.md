# T-01 Grid engine: brief for GPT

You are building the **simulation and feasibility engine** for an interactive grid-planning map of Hong Kong. Read [INSTRUCTIONS.md](../../INSTRUCTIONS.md) section 0 (workflow, and the shared memory in `memory/`), [PLAN.md](../PLAN.md) (product) and **[src/types/grid.ts](../../src/types/grid.ts) (your contract, read every comment)** first.

## Setup

```bash
cd ~/Code/hackathon-hongkong
git fetch origin
git worktree add ../hh-gpt -b gpt/grid-engine origin/dev
cd ../hh-gpt
npm ci
npm test          # contract test must pass at all times
npm run typecheck
```

## Scope

- **You may edit:** `src/engine/**` (create any files you need inside it) and `docs/handoff/gpt-T-01.md`.
- **Read only:** `src/types/grid.ts`, `src/data/**`, `src/contract.test.ts`, `package.json`. Everything else belongs to other tasks.
- **No new dependencies.** It is plain TypeScript math. If you truly need one, ask in your handoff note.
- **No DOM, no React, no I/O.** Pure deterministic functions only, so the engine can also run on a server later.
- The current `src/engine/index.ts` is a stub. Replace it completely.

## Public API (must match `GridEngine` in src/types/grid.ts exactly)

`src/engine/index.ts` exports:

```ts
simulateDay(grid: GridModel, scenario: Scenario): SimulationResult
assessDataCenter(grid: GridModel, scenario: Scenario, dataCenterId: string): FeasibilityReport
hostingCapacity(grid: GridModel, scenario: Scenario, nodeId: string, profile: DataCenterProfileId): number
```

Also export `applyRecommendations(grid: GridModel, recs: Recommendation[]): GridModel`, which returns a new grid with the upgrades applied. The UI uses it for the "apply fixes" button. Never mutate inputs.

## Algorithm spec

### 1. Demand per step (48 half-hour steps)

For each in-service substation and each step `s`:

```
local = peakDemandMw * demandProfiles[demandProfile][s] * demandScale * DAY_FACTOR[dayType]
dc    = sum over data centres at this node of capacityMw * dataCenterProfiles[profile][s]
```

`DAY_FACTOR = { summer_peak: 1.0, typical: 0.85, winter: 0.65 }` (an engine constant, exported).

### 2. Dispatch

- Imports supply `min(importMw, capacityMw)` constantly. If total demand is below total imports, scale imports down.
- The remaining demand `R` is shared across in-service plants **pro rata to capacityMw**.
- If `R` exceeds total plant capacity, plants run at capacity and the excess goes to `unservedMw`. Shed it proportionally from all loads so the power flow balances.

### 3. DC power flow

- Buses: all in-service nodes (`scenario.outages` removes nodes and lines). Branches: in-service lines whose two ends are both in service.
- Slack bus: the in-service plant with the largest `capacityMw`.
- Net injection per bus in per unit (100 MVA base): `P_i = (generation_i - load_i) / 100`. Load here is local demand plus data centres, **not** transformer throughput.
- Build the reduced susceptance matrix `B'` (drop the slack), solve `B' θ = P`, then `flow_ij = 100 * (θ_i - θ_j) / x_ij` MW.
- **Factorise `B'` once per call and reuse it for all 48 steps**, because topology doesn't change within a day. Dense LU with partial pivoting is fine: the real grid will have about 60 to 120 nodes.
- **Islands:** if outages split the network, buses not connected to the slack can't be served. Count their demand as `unservedMw`, set their states to zero load, and don't crash.

### 4. Element states

- Line: `flowMw` (signed, positive means from → to) and `utilization = |flowMw| / capacityMw`.
- Substation `loadMw` = local demand + DC load + net power exported into lines of **lower voltage** connected to it (a 400kV node feeding 132kV lines). `utilization = loadMw / capacityMw`.
- Plant and import: `generationMw` = output. `utilization = generationMw / capacityMw`. `loadMw = 0`.

### 5. Violations

- For each element, find steps where `utilization >= WARNING_UTILIZATION` (0.8). Severity is `overload` if the element ever exceeds `OVERLOAD_UTILIZATION` (1.0), otherwise `warning`.
- Report one `Violation` per element: the **longest contiguous window** above 0.8 (`startStep`/`endStep` inclusive), plus `peakUtilization` and `peakStep` across the whole day.
- Sort by `peakUtilization`, descending. `peakUtilization` in the result holds every element's daily maximum (nodes and lines together, keyed by id. Ids are unique across both).

### 6. hostingCapacity(grid, scenario, nodeId, profile)

- Largest MW of a new data centre with `profile` at `nodeId` such that no element exceeds `max(1.0, baselinePeak[element]) + 1e-6`. Pre-existing overloads don't block, as long as they don't get worse.
- Bisection on `[0, 5000]` MW to 5 MW tolerance. Return 0 if even 0 MW fails or the node isn't a substation.

### 7. assessDataCenter(grid, scenario, dataCenterId)

1. `baseline` = simulate the scenario without this DC. `withDc` = simulate it as given.
2. `violations`: violations in `withDc` where the element's peak rose by more than 0.005 compared with `baseline`.
3. `hostingCapacityMw`: hostingCapacity at its `connectNodeId`, with the baseline scenario.
4. `alternatives`: in-service substations within 20 km of `dc.lngLat` (haversine) other than the connect node, ranked by hostingCapacity descending. Keep the top 3 with hosting above 0.
5. `recommendations`: build them **greedily**, then **verify** by re-simulating:
   - **connect_elsewhere:** if any alternative can host the full `capacityMw`, recommend the best one. Cost is a new 132kV cable from the DC to that node.
   - **Iterate up to 6 rounds:** simulate with the recommendations so far applied (`applyRecommendations`). For the worst remaining overload:
     - substation → `upgrade_substation`. Add transformer units of `TRANSFORMER_UNIT_MW` until utilization ≤ 0.9.
     - line → `reinforce_line`. Add a parallel circuit of the same rating, which doubles `capacityMw` and halves `reactancePu`.
   - **onsite_storage:** if the DC's overload window is 4 steps (2 h) or shorter, also offer a battery sized to the peak excess MW × window hours. It is an alternative, not part of the fix set.
   - **phase_load:** if `0 < hostingCapacityMw < capacityMw`, add "Energise {hosting} MW now, the rest after upgrades". Cost 0, lead time 0.
   - Order: phase_load first if present, then the fix set in the order applied, then connect_elsewhere and onsite_storage.
6. `verdict`:
   - `feasible` when there are no overload-severity violations.
   - `feasible_with_upgrades` when the fix set clears all of them.
   - `infeasible` when there is unserved demand or 6 rounds don't clear it.
7. Titles are short human sentences using node `name` (not id) and rounded numbers, e.g. "Add 2 × 240 MW transformers at Yuen Long 400kV".

### 8. Cost constants (indicative, put in `src/engine/costs.ts`, exported)

| Item | Value |
|---|---|
| `TRANSFORMER_UNIT_MW` | 240 (400kV substation), 60 (132kV substation) |
| Transformer unit cost | HK$ 180M (400kV unit), HK$ 45M (132kV unit), lead time 30 months |
| New or parallel cable, 132kV | HK$ 35M per km, lead time 24 months |
| New or parallel circuit, 400kV | HK$ 90M per km, lead time 42 months |
| Battery storage | HK$ 3M per MWh, lead time 12 months |

## Performance budget (the UI calls these while the user drags a slider)

- `simulateDay` < 10 ms for 120 nodes (the contract test enforces < 50 ms on the current grid).
- `assessDataCenter` < 300 ms, including alternatives and recommendations. Cache the factorisation where you can, but keep it pure: no module-level mutable caches keyed on object identity that would go stale.

## Tests (yours, in `src/engine/__tests__/*.test.ts`)

At minimum:
- **2-bus and 3-bus hand-checked power flows:** flows match manual calculation, and power balances at every bus.
- **Kirchhoff:** for every step, the sum of injections equals the sum of flows at each bus, within 1e-6.
- **Violation windows:** a crafted profile gives the expected start, end and peak steps.
- **hostingCapacity is monotone:** adding more demand never increases it.
- **assessDataCenter on `hkGrid`:**
  - 50 MW at a lightly loaded node is `feasible`.
  - 2000 MW at `san_tin` is not feasible, and applying its recommendations removes all overloads, or the verdict is `infeasible`.
- **Outage of a line splits load correctly, and an islanding outage reports unserved demand without throwing.**
- **Performance:** `simulateDay` under 10 ms averaged over 20 runs.

## Done when

- `npm test` and `npm run typecheck` pass from a clean checkout, including the contract test you did not write.
- Everything above is implemented, with no `TODO`s on the core path.
- `docs/handoff/gpt-T-01.md` is written using the template in INSTRUCTIONS.md section 6. Include measured timings and any contract change you want to propose. Do not edit the contract yourself.
- Anything another model should remember goes in `memory/notes/gpt-notes.md`.
- Commit with `T-01 ...` prefixes, push `gpt/grid-engine`, and stop.

## Notes

- `applyRecommendations` must **ignore kinds it doesn't produce** (e.g. `transfer_load`, which the district layer handles). Ignore `DataCenter.connectSiteId` too.

- The grid in `src/data/grid.ts` is a placeholder. Task T-03 will swap in a larger, researched dataset with the same shape, so don't hardcode node ids outside tests.
- Ids of nodes and lines are unique across both sets.
- If something in this brief conflicts with `src/types/grid.ts`, the types file wins. Note the conflict in your handoff.

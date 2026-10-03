# T-10 Engine in a Web Worker, plus performance: brief for GPT

Read INSTRUCTIONS.md section 0 first. The real engine (your T-01) is merged on `dev`.

## Why

The app runs `assessDataCenter`, `simulateDay`, and the district calculations on the main thread. If you drag the MW slider or place several data centres, the map and the timeline stutter. We want the UI thread to only render.

## Setup

```bash
git fetch origin && git worktree add ../hh-gpt -b gpt/engine-worker origin/dev   # or reuse ../hh-gpt
cd ../hh-gpt && npm ci
```

## Scope

**Files you may edit:**
- `src/engine/**`
- `src/worker/**` (new)
- `docs/handoff/gpt-T-10.md`
- `memory/notes/gpt-notes.md`

**Read only:** everything else. In particular, read:
- `src/app/useGridApp.ts`, to see how the app calls the engine today: `assess()` combines the engine with the district transfers.
- `src/district/**`

No new dependencies. Use Vite's native worker support (`new Worker(new URL('./x.ts', import.meta.url), { type: 'module' })`).

## Deliverables

### 1. `src/worker/engine.worker.ts`

A module worker that runs the existing pure functions:
- `simulateDay`
- `assessDataCenter`
- `hostingCapacity`
- `applyRecommendations`
- the district functions in `src/district` (`siteHostingCapacity`, `capacityMap`, `transferRecommendations`, `applyTransfers`)

### 2. `src/worker/client.ts`

Exports `createEngineClient()`, which returns an object with async methods.

The main one is a single high-level call the app needs:

```ts
evaluate(input: { scenario: Scenario; activeDcId: string | null; fixesApplied: boolean; requestMw: number }): Promise<Evaluation>
```

`Evaluation` contains everything the app derives today:
- `before`
- `after`
- `report`, combining the backbone report with transfers, exactly as `assess()` in `useGridApp.ts` does
- `transfers`
- `fixedGrid`
- `fixedModel`
- `hosting`
- `cells`

Define the `Evaluation` type in `src/worker/types.ts`. Grid and district data are static, so the worker imports them itself. Only the scenario crosses the boundary.

Requirements:
- **Latest wins.** When a new `evaluate` arrives while one is running or queued, drop the stale one. Resolve stale promises with a `{ stale: true }` marker or reject them with an `AbortError`, and document which.
- **Memoise inside the worker** by a stable key (a JSON string of the scenario plus flags). Re-evaluating the same scenario (e.g. toggling fixes back) should return instantly.
- Keep the result transferable or cheap to structured-clone. Don't send closures.
- **Fallback:** if `Worker` is unavailable (tests, SSR), run synchronously in-thread with the same API. Vitest tests use this path.

### 3. Performance budget, measured on `hkGrid` (71 nodes, 113 lines, 416 sites)

| Operation | Target |
|---|---|
| `evaluate` with one data centre, cold | under 150 ms |
| `evaluate` with one data centre, warm | under 5 ms |
| `evaluate` with 4 data centres, cold | under 400 ms |

Profile first. Likely wins:
- the district `siteHostingCapacity` loops (416 sites × 48 steps)
- repeated `simulateDay` calls inside `assessDataCenter` and its alternatives
- `capacityMap` cell generation

Add focused optimisations in `src/engine/**`. If a district hot spot needs a change in `src/district/**`, which you may not edit, write the faster version in `src/worker/` and note it in the handoff so Claude can adopt it.

### 4. Tests

`src/worker/client.test.ts`, using the synchronous fallback:
- `evaluate` matches the current in-thread results on a fixed scenario.
- Latest-wins drops the stale request.
- The memo cache returns identical results for the same key.

Include a timing test with generous thresholds.

### 5. Make timing tests robust

`src/engine/__tests__/engine.test.ts` failed once at 10.6 ms against a 10 ms budget while other agents loaded the machine. Change it to:
- the median of several runs, after warmup,
- with a budget that stays meaningful but doesn't flake (e.g. fail only above 2x the budget, and log when it's over 1x).

Do the same for any new timing tests.

## Not in scope

Changing `src/app/**`. Claude will switch the app to `createEngineClient()` after you hand off. Show the intended call site in your handoff note.

## Done when

- `npm test`, `npm run typecheck` and `npm run build` pass.
- The handoff note includes measured timings, before and after.
- The branch `gpt/engine-worker` is pushed.

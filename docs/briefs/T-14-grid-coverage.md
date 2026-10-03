# T-14 Fill the gaps in the grid model: brief for GPT

Read INSTRUCTIONS.md section 0 first, then `memory/domain-grid.md`, `docs/handoff/claude-T-03.md` and `scripts/build-grid.mjs`.

## Why

The owner sees "absences in the grid chain": missing links, and a 132kV layer that is mostly synthetic. Two research agents are collecting real CLP substations and interconnections with sources. Their compiled findings will be in **`memory/research/grid-coverage.md`**. If that file isn't on `origin/dev` yet when you reach this task, do T-05 first and come back.

## Setup

```bash
cd ../hh-gpt && git fetch origin && git switch -c gpt/grid-coverage origin/dev && npm ci
```

## Scope

- **Files you may edit:**
  - `scripts/build-grid.mjs`
  - `scripts/build-district.mjs`
  - `scripts/data/**` (new: hand-curated JSON of researched assets)
  - `src/data/hk-grid.generated.ts`, `src/data/district.generated.ts` (regenerated, never hand-edited)
  - `src/data/grid.test.ts`
  - `docs/handoff/gpt-T-14.md`
  - `memory/notes/gpt-notes.md`
- **Don't edit** `src/types/**`. If you need a field, propose it in your handoff.

## Deliverables

1. **`scripts/data/clp-assets.json`.** The researched substations and links, one entry per asset, each with its `source` URL and `confidence: 'verified' | 'approx' | 'inferred'`. Coordinates from the research. If only the district is known, use the district centroid and set `approx`.
2. **Build script changes:**
   - **Real substations replace synthetic ones.** Where a researched 132kV substation lies within about 600 m of a synthetic district site, replace the synthetic site's name, position and `source: 'manual'`. Add the ones that don't match.
   - **Missing 400kV nodes and links** from the research go in with `source: 'manual'` (or `'osm'` if found in OSM).
   - **Planned and under-construction assets** get `planned: true`.
   - **Rebalancing:**
     - **Demand:** keep the total peak at about 7,500 MW, redistributed so no substation's baseline peak exceeds 85% of its rating.
     - **Ratings:** keep the per-site sizing rule unless the research gives a real MVA.
     - **District layer:** rebuild it (`scripts/build-district.mjs`) so every 11kV site maps to its nearest real or kept 132kV parent.
   - **Stable demo ids:** keep `san_tin`, `sandy_ridge`, `castle_peak`, `daya_bay` and `lok_ma_chau_loop`. Other ids may change, but list every renamed or removed id in the handoff, because the UI fixtures and briefs reference some of them.
3. **Validation in `src/data/grid.test.ts`.** Everything already there still passes, plus:
   - every `manual` node within the CLP area polygon used by `build-district.mjs` (not HK Island, not Shenzhen);
   - no 132kV substation more than 12 km from its feeding 400kV node;
   - baseline peak (`simulateDay` with no data centres, summer peak) has **no overloads**, and at most 10 elements at or above 80%.
4. **Handoff:**
   - counts before and after: nodes, lines, sources by type;
   - a table of every added or replaced asset with its source;
   - an id change list;
   - screenshots are optional.

## Done when

`npm test`, `npm run typecheck` and `npm run build` pass. Handoff pushed on `gpt/grid-coverage`.

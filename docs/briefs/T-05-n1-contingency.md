# T-05 N-1 contingency analysis: brief for GPT

Start after T-01 is merged into `dev`. Read INSTRUCTIONS.md section 0 first.

## Why

Grid planners don't only ask "does it fit on a normal day?" They ask "does it still fit if any one line or substation trips?" (N-1). Showing that the tool answers this is a strong credibility signal for CLP judges.

## Setup

```bash
cd ../hh-gpt && git fetch origin && git switch -c gpt/n1-contingency origin/dev && npm ci
```

## Scope

- Files you may edit: `src/engine/**`, `docs/handoff/gpt-T-05.md`, `memory/notes/gpt-notes.md`.
- Implement `ContingencyEngine.checkN1` from `src/types/grid.ts`. Export `checkN1` from `src/engine/index.ts`.
- Build it on top of your T-01 engine, using `scenario.outages`. Reuse anything you can.

## Spec

1. Candidates: every line and every substation (not plants or imports), or `elementIds` if given.
2. For each candidate, simulate the day with `outages: [...scenario.outages, id]`.
3. A contingency **fails** if it causes an overload (> 1.0) that is new or worse than with no outage (+0.005), or any unserved demand.
4. `failures`: worst first. Order by unserved MW, then by the highest peak utilization.
5. `secure` = `failures.length === 0`. `checked` = number of candidates.
6. Don't change the `FeasibilityReport` shape. If you think it should carry N-1 results, propose that in your handoff.

## Performance

- Target: `checkN1` on the full grid (about 120 nodes, 150 lines) under 1 s.
- Topology changes per contingency, so the matrix can't be reused as is. Options: refactorise each time (fine for this size), or use rank-1 updates (Sherman-Morrison or line outage distribution factors). Choose, measure, and report timings in the handoff.

## Tests (`src/engine/__tests__/n1.test.ts`)

- A ring of 3 buses with a load: any single line outage is secure when ratings are generous, and fails when they are tight.
- A radial line outage islands its load, so `unservedMw > 0` and nothing throws.
- `elementIds` restricts the candidates.
- Timing on `hkGrid`.

## Done when

- `npm test` and `npm run typecheck` pass. The contract test stays green.
- Handoff note `docs/handoff/gpt-T-05.md` is pushed on `gpt/n1-contingency`.

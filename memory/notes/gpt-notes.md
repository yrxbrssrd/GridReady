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

# T-11 Fix assistant (gpt, branch gpt/assistant)

Status: done

## What changed

- `src/assistant/advise.ts` produces three or four ordered, deterministic bullets from the existing report, with highlight ids and compact display names. It prioritises transfers/phasing, totals physical fixes only, and offers alternatives that fit the entire requested load.
- `src/assistant/client.ts` exports the optional `polish` call with a seven-second deadline and unchanged rules on failure.
- `src/assistant/validation.mjs` is shared between the browser and Node. It checks count, kinds, quantities with units and multiplicity, capitalised names, Chinese names, and key qualifications. Rewrites cannot replace reference ids.
- `server/api/assist.mjs` implements the existing production route, with the server-only Anthropic key, a six-second provider deadline, JSON validation, a 16 KiB body cap including streamed bodies, and one request per second per socket IP. The rate map expires old entries and is bounded.
- Tests cover selection priorities, exact report-derived values, real-grid integration, browser fallbacks, provider validation, timeouts, request limits and rate limiting. No dependencies added; only assigned paths changed.
- `memory/notes/gpt-notes.md` records the warning-window and local-headroom semantics.

## How to run / test

From a clean checkout of this branch, using Node 24.19.0 (the tested runtime):

```sh
npm ci
npm test -- --maxWorkers=1
npm run typecheck
npm run build
npm start
```

Final validation at code commit `3e71d53`: all 135 tests across 11 files pass, including 66 assistant tests; typecheck and production build pass. This ran from an exported clean source tree with an independent `npm ci`, using the local offline package cache. The existing large-bundle warning remains; compilation succeeds. The test command above serialises test files because of the existing engine timing sensitivity described below; no thresholds were changed.

The production `server/index.mjs` route was exercised over real HTTP with the provider key disabled: valid request and recovery return 200 with unchanged rules, an immediate repeat returns 429, oversized streamed input returns 413, invalid JSON returns 400, and non-JSON input returns 415. Mock-provider tests cover successful rewrites and failure paths without contacting Anthropic.

Focused test command:

```sh
npm test -- src/assistant
```

For optional live rewriting, put `ANTHROPIC_API_KEY` in the server process environment, for example through a server-only systemd `EnvironmentFile` outside the checkout. An optional `ASSIST_MODEL` selects another model; the default is `claude-haiku-4-5`. Restart the service after configuring it. Never put either the key or a populated environment file in Git, and never use a `VITE_` variable for the key. The endpoint uses the [Anthropic Messages API](https://platform.claude.com/docs/en/api/messages/create).

## Interface

```ts
import { advise, polish } from '../assistant';
import type { Advice, AdviceInput, PolishContext, PolishResult } from '../assistant';

const bullets = advise({ grid, dataCenter, report, local });
// Render these immediately; optional enhancement only:
const result = await polish(bullets, {
  dcName: dataCenter.name,
  capacityMw: dataCenter.capacityMw,
  verdict: report.verdict,
});
```

- `AdviceInput` and `Advice` match the brief. `local` is the selected site's `siteHostingCapacity` entry for the same scenario, including the selected data centre. It is remaining headroom, so do not subtract the data centre again or pass pre-connection hosting as though it were remaining headroom.
- The orchestrator should replace `interimAdvice` in the Assistant tab with `advise`. This branch does not edit app-owned files. Only apply a `polish` result while its data centre and report are still current, and debounce optional network requests during slider movement. The rules need no network or backend.
- `POST /api/assist` takes `{ bullets, context }` and returns `{ bullets, source: 'llm' | 'rules' }`. Valid requests return unchanged rules for missing credentials, upstream errors, invalid rewrites or timeouts. Invalid/oversized/rate-limited requests receive the appropriate HTTP error; `polish` then returns the original bullets.
- Deploy the repository's `server/` and `src/assistant/validation.mjs` alongside `dist/`; the native Node handler imports this shared module. Static-only deployment remains usable because the client treats a missing endpoint as a rules fallback.
- Warning windows use the report's inclusive end step plus one half-hour for the displayed ending time. They are labelled as warning windows, not continuous overloads or peak durations.
- The cost total counts recommendation records in the physical fix set, not individual transformer units. It excludes relocation, phasing and storage alternatives. An infeasible verdict never gains a claim that the proposed fix set is sufficient.

### Real Sandy Ridge example

Source: `hkGrid` and `assessDataCenter` from base `dev` commit `5f6bfc0`, one 300 MW `ai_training` campus connected at `sandy_ridge`, `summer_peak`, demand scale 1, no outages or other data centres. The engine reports `feasible_with_upgrades` and hosting capacity 107.421875 MW. The physical recommendation adds 240 MW of transformers for an indicative HK$180M with a 30-month lead time.

The returned text is:

1. 300 MW does not fit at Sandy Ridge Data Park: 107 MW available.
2. Bottleneck: Sandy Ridge Data Park, peak 258%; warning 00:00 to 24:00.
3. Energise up to 107 MW now; phase the rest after the network fixes.
4. Full connection needs 1 network fix, about HK$180M and 30 months.

These are model outputs with estimated ratings and costs, not a CLP approval. The one fix contains several transformer units; it is not a claim that one transformer adds all the capacity.

## Known issues / risks

- The default parallel test run can fail the existing engine wall-clock benchmark under machine load: 14.02 ms was observed against its 10 ms day-simulation budget, while earlier parallel runs passed. The final serial run passes the unchanged benchmark along with every other test. The separate T-10 branch addresses timing-test robustness and engine performance; no engine files were changed here.
- A live Anthropic response was not tested. Tests use a mocked provider and exercise the actual production HTTP route without a key. The rewrite guard is intentionally conservative and may reject harmless wording changes. It is not a general proof of semantic equivalence; the deterministic report remains authoritative.
- `siteHostingCapacity` clamps negative headroom to zero. That cannot distinguish an exactly full local site from an overloaded one. When the backbone report is feasible but the local limit is zero, advice qualifies the verdict as backbone-only and asks for a local loading check. The current app clips hosting capacity but does not update the verdict from local overloads; resolving that requires app-owned state/contract work.
- The rate limiter uses `req.socket.remoteAddress`, ignoring spoofable forwarded headers. Clients behind a reverse proxy share its limit until the orchestrator configures a trusted-proxy policy. No deployment or proxy configuration was changed.
- Display names may be shortened with an ellipsis to keep a bullet within 110 characters; full reference ids remain available for highlighting.
- This branch starts directly from `dev`; it does not include the separate, already-pushed T-10 branch. Preserve both dated GPT note sections when merging them.

## Questions for orchestrator

- Wire the module into the existing Assistant tab and decide whether to expose optional rewrites in the deployed UI.
- Include local overloads in the app's verdict when the district layer reports zero-clamped remaining headroom.
- No blocker for reviewing and merging the assigned module and endpoint.

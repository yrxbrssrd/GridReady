# T-11 Fix assistant: 3–4 bullets on what to do (brief for GPT)

Read INSTRUCTIONS.md section 0 first, then `memory/design.md` (tone: compact, precise), `src/types/grid.ts` (`FeasibilityReport`, `Recommendation`, `Violation`) and `src/types/district.ts`.

## Why

Judges score "purposeful AI". The UI has a bottom-dock tab called **Assistant**. It shows 3 to 4 short bullets telling a CLP planner or a developer what to do about the selected data centre, written like a senior grid planner's notes.

Two layers:

1. **Deterministic advisor (required, the default).** Rule-based, instant, offline, and it never invents numbers. Every number comes from the report.
2. **Optional LLM rewrite (stretch).** A backend endpoint that rewrites the deterministic bullets more fluently with Claude. The API key lives only on the server (VPS environment variable). The browser never sees it. If the key is missing or the call fails or times out, the endpoint returns the deterministic bullets unchanged.

## Setup

```bash
cd ../hh-gpt && git fetch origin && git switch -c gpt/assistant origin/dev && npm ci
```

## Scope

**Files you may edit:**
- `src/assistant/**` (new)
- `server/api/assist.mjs` (new)
- `docs/handoff/gpt-T-11.md`
- `memory/notes/gpt-notes.md`

**The orchestrator owns `server/index.mjs`.** It already routes `/api/*` to `handleApi` and will add `POST /api/assist` → `server/api/assist.mjs`'s default export `(req, res) => Promise<void>`. Write that file to that signature. The orchestrator wires it.

No new npm dependencies. Use Node's built-in `fetch` for the LLM call.

## Deliverables

### 1. `src/assistant/advise.ts`

```ts
export interface AdviceInput {
  grid: GridModel;
  dataCenter: DataCenter;
  report: FeasibilityReport;
  /** Local site hosting when connected at 11kV (src/district siteHostingCapacity result for its site), if any. */
  local?: { availableMw: number; limitedBy: 'site' | 'feeder' | 'primary' | 'backbone' };
}
export interface Advice {
  kind: 'verdict' | 'constraint' | 'action' | 'alternative' | 'caveat';
  text: string;       // one sentence, max ~110 chars, no em-dashes, numbers rounded
  refIds?: string[];  // element ids the UI can highlight when hovering the bullet
}
export function advise(input: AdviceInput): Advice[]; // 3 or 4 items, ordered
```

Rules: pick the most useful 3 or 4.

- **Verdict + headline number.**
  - Example: "300 MW does not fit at Sandy Ridge today: 107 MW is available."
- **The binding constraint,** with its time window from the violation. Use node names via the grid, and format times as `HH:MM`.
  - Example: "Sandy Ridge Data Park transformer is the bottleneck, at 258% from 00:00 to 24:00."
- **The cheapest effective action,** taken from `recommendations` in the given order. Prefer `transfer_load` and `phase_load` when present, because they're fast and cheap.
  - Example: "Energise 105 MW now and phase the rest after the upgrades (about 30 months)."
- **The combined fix,** using the total cost and longest lead time across the physical fixes.
  - Example: "Full connection needs 5 upgrades, about HK$511M and 30 months."
- **An alternative site,** if one can host the full load. Give its name, hosting MW and km.
- **The local 11kV limit,** when `local` is given and it binds.
- **A caveat** only when there's room. Example: "Ratings are estimates from public data; confirm with a CLP connection study."

`feasible` case: 3 bullets.
- It fits.
- The headroom left after connecting.
- The element that becomes the next constraint, i.e. the highest `peakUtilization` among the violations. If there are none, use the warning-level ones.

Use `src/ui/format.ts` helpers, read-only, where they fit (`fmtMw`, `fmtHkdM`, `stepToTime`, `elementName`).

### 2. `src/assistant/advise.test.ts`

Table-driven tests covering:
- infeasible, feasible, and feasible-with-upgrades,
- with transfers, with an alternative, with local 11kV.

Also assert:
- 3 to 4 bullets,
- no `NaN` or `undefined`,
- no em-dash,
- every number in the text appears in the input. Spot-check it.

### 3. `server/api/assist.mjs` (stretch)

`POST` JSON body: `{ bullets: Advice[], context: { dcName, capacityMw, verdict } }`.

- If `process.env.ANTHROPIC_API_KEY` is set, call the Anthropic Messages API:
  - `POST https://api.anthropic.com/v1/messages`
  - headers `x-api-key`, `anthropic-version: 2023-06-01`, `content-type: application/json`
  - model from `process.env.ASSIST_MODEL`, default `claude-haiku-4-5`
  - `max_tokens` about 400
  - a 6 s timeout via `AbortController`
- **Prompt:** rewrite each bullet more clearly for a grid planner. Keep every number and name exactly. Don't add facts. Return the same count. Ask for JSON output, then parse and validate it:
  - same length,
  - same `kind`s,
  - every number in the original appears in the rewrite.

  If validation fails, return the originals.
- **Response:** `{ bullets: Advice[], source: 'llm' | 'rules' }`. On any error, `source: 'rules'` and the originals. Never echo the key, and never log it.
- **Safety:** cap the body at 16 KB, accept JSON only, and add a 1 req/s per-IP limit using a simple in-memory map.
- Add a short note on how to set the key on the VPS (an env var in the systemd unit or shell, never committed).

### 4. `src/assistant/client.ts`

`polish(bullets, context): Promise<{ bullets: Advice[]; source }>` calls `/api/assist`. It falls back to returning the input with `source: 'rules'` on a network error, a 404 (static hosting with no server), or after 7 s.

## Done when

- Tests, typecheck and build pass.
- Handoff note `docs/handoff/gpt-T-11.md` is written, with example outputs for the Sandy Ridge 300 MW scenario on the real `hkGrid` and engine.
- The branch `gpt/assistant` is pushed.

# Plan: Grid Feasibility (working name)

Orchestrator only. Track: **Urbanization (CLP)**. Decided 2026-10-03.

## Product in one line

An interactive map of the CLP grid (Kowloon and New Territories). Drop a data centre on the map, set its size in MW, and see which substations and lines overload over a simulated day, how much the site can actually host, and what to build (with rough cost and lead time) to make it work.

## Why (pitch logic)

- Hong Kong is adding data centres fast: Sandy Ridge broke ground in March 2026 (HK$23.8bn), and 400+ MW of new capacity was expected by end of 2026. Grid connection is the bottleneck.
- Customer (developer, operator) gets an answer in seconds instead of months: where to build and what it takes.
- CLP earns a permitted return on its network assets under the Scheme of Control, so connecting new load and building the upgrades it needs is the business. Faster, better-targeted connections grow it.

## The 90-second demo

1. Dark map of Hong Kong with the grid drawn: plants, 400kV and 132kV substations, lines coloured by load.
2. Press play: a summer day runs (00:00 to 24:00). Lines pulse from green to amber at the evening peak.
3. Drop a 300 MW AI campus at San Tin. Nearby lines and substations turn red during the peak.
4. The panel says: hosting capacity here is X MW, these N elements fail between 18:00 and 21:00, and shows ranked recommendations (upgrade, reinforce, connect elsewhere, phase the load) with HK$ and months.
5. Apply recommendations: the map turns green again. A big chart shows utilization before and after across the day.

## Architecture

- **Frontend:** Vite + React + TypeScript, MapLibre GL for the map (no API key needed). Static build in `dist/`.
- **Engine:** pure TypeScript in `src/engine/`, no DOM and no dependencies. DC power flow per half-hour step, violation detection, hosting capacity by bisection, greedy recommendations. It runs in the browser, and can also run on a server unchanged.
- **Server:** `server/index.mjs`, zero-dependency Node. Serves `dist/` and reserves `/api/*` for a backend if we ever need one. Deploy to a VPS as one project: `npm ci && npm run build && npm start`.
- **Data:** `src/data/`, the grid model (nodes, lines, ratings) and daily load profiles. The current grid is a placeholder until T-03 lands.

## Ownership (prevents merge conflicts)

| Path | Owner | Notes |
|---|---|---|
| `src/types/*.ts` | Orchestrator | The contract. Change only via a handoff-note proposal. |
| `src/contract.test.ts` | Orchestrator | Every engine must pass it. |
| `src/engine/**` | **GPT** (T-01, T-05) | The current file is a stub to be replaced entirely. |
| `src/demo/**` | **GPT** (T-07) | Scripted tour. Talks to the UI only through `src/types/demo.ts`. |
| `docs/pitch/**` | **GPT** (T-06) | Pitch, video script, Q&A. |
| `src/data/**` | Claude (T-03) | Grid dataset and profiles. |
| `src/app/**`, `src/map/**`, `src/ui/**`, `src/main.tsx` | Claude (T-02, T-04) | UI. |
| `server/**`, `package.json`, configs, `docs/*` (except handoffs) | Orchestrator | Ask in the handoff note for new dependencies. |

The UI only imports from `src/engine/index.ts` and `src/types/grid.ts`, so GPT's branch and Claude's branch never touch the same file.

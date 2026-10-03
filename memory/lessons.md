# Lessons

Orchestrator only. Format: date, what happened, fix or rule.

- 2026-10-03: `tsc -b` writes `tsconfig.tsbuildinfo`, which is now gitignored. Don't commit build caches.
- 2026-10-03: overpass-api.de returns 406 without a `User-Agent` header.
- 2026-10-03: CLP's open-data portal returned 403 to automated fetches, and a LegCo PDF failed on a certificate error. Read them in a browser if needed.
- 2026-10-03: macOS git ignores case, so `.gitignore` entries like `CLAUDE.md`/`GPT.md` also ignored `memory/notes/claude.md` and `gpt.md`. Per-agent notes are named `<agent>-notes.md`. Never name a shared file after a model-local config file.
- 2026-10-03: MapLibre 6 can't find its web worker under Vite. `src/map/maplibreWorker.ts` fixes it; import `src/map` before creating any map.
- 2026-10-03: The CARTO basemap style can take more than 4 s to load. The map shows the bundled offline outline first. Load the page once before recording.
- 2026-10-03: Parallel agents sharing the in-app browser pane navigate each other's tabs. Give each agent its own port and tab, or a headless browser.
- 2026-10-03: Several Claude sub-agents appending to `memory/notes/claude-notes.md` conflict at every merge. Resolve by keeping both sides.
- 2026-10-03: `npx vitest run | grep Tests` hides failures from `&&` chains. Gate merges on the vitest exit code. The engine's 10 ms perf test flakes when other agents load the machine (10.6 ms seen). T-10 should make timing tests robust (median of runs, relative budget).
- 2026-10-03: nginx resolves a plain `proxy_pass http://gridready:8080/` at load time and refuses to start if the container is down, which would take kuular.site offline. Use `resolver 127.0.0.11` with a variable upstream and a `rewrite` for the prefix (`infra/nginx.gridready.conf`).
- 2026-10-03: The kuular.site nginx gzips CSS but not `text/javascript` (not in its gzip_types), so the 1.66 MB bundle crossed the slow HK–Moscow route uncompressed (about 9 s). `server/index.mjs` now gzips text assets itself (to 434 KB) and caches fingerprinted assets for a year.
- 2026-10-03: `node --watch` (and `--watch-path`) restarts once when a watched file is replaced by rename (rsync's default), then stops watching for good, so later releases silently keep old server code. Tested in node:24-alpine. In-place writes restart every time, so CI uses `rsync --inplace`. A server already in that stuck state needs one `docker compose restart gridready`.

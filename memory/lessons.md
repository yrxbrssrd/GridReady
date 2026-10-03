# Lessons

Orchestrator only. Format: date, what happened, fix or rule.

- 2026-10-03: `tsc -b` writes `tsconfig.tsbuildinfo`, which is now gitignored. Don't commit build caches.
- 2026-10-03: overpass-api.de returns 406 without a `User-Agent` header.
- 2026-10-03: CLP's open-data portal returned 403 to automated fetches, and a LegCo PDF failed on a certificate error. Read them in a browser if needed.
- 2026-10-03: macOS git ignores case, so `.gitignore` entries like `CLAUDE.md`/`GPT.md` also ignored `memory/notes/claude.md` and `gpt.md`. Per-agent notes are named `<agent>-notes.md`. Never name a shared file after a model-local config file.

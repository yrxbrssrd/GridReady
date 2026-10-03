# Long-term memory (shared by all agents)

This folder is the project's memory. It holds what every agent (Claude, GPT, Kimi, GLM) must know and can't get from the code: decisions and their reasons, research facts with sources, domain knowledge, and lessons learned. Chat history and model-local memory are not shared between models; this folder is.

## Retrieval order (read at the start of every task)

1. `memory/README.md` (this file): what is where.
2. `memory/decisions.md`: what was decided, and why. Don't reopen a decision without a new reason.
3. The file for your area (table below).
4. `memory/notes/*.md`: recent unreviewed notes from other agents. Skim the newest entries.

## Index

| File | Contains | Read when |
|---|---|---|
| [decisions.md](decisions.md) | Numbered decision log (D-01...), newest last, with the reason and what was rejected | Always |
| [product.md](product.md) | Problem, users, pitch logic, demo script, judging criteria | Building anything user-facing, writing the pitch |
| [domain-grid.md](domain-grid.md) | HK grid facts, CLP business model, ratings, data sources (verified vs estimate) | Engine, data, recommendations, any number shown in the UI |
| [design.md](design.md) | UI design system: layout, tokens, map style. Mandatory for UI work | Any UI or map change |
| [research/grid-coverage.md](research/grid-coverage.md) | Sourced list of real CLP substations and links, plus CLP's own counts | Grid data work (T-14) |
| [glossary.md](glossary.md) | Terms and units (MW, hosting capacity, N-1, DC power flow...) | When a term is unclear |
| [lessons.md](lessons.md) | Things that went wrong or surprised us, and the fix | Before debugging, before repeating a setup step |
| `notes/<agent>-notes.md` | Each agent's own append-only notes | Writing: your own file only. Reading: all |

## Writing rules

- **Your own notes:** append to `memory/notes/<agent>-notes.md` on your feature branch. Date each entry. Only you write that file, so it never conflicts.
- **Canonical files** (everything else in `memory/`): orchestrator only. The orchestrator promotes useful notes into them when merging, and marks the note entry `[promoted]`.
- **What belongs here:** anything a different model would need next week. A decision and its reason, a fact with its source, a gotcha, an assumption the code depends on.
- **What does not belong:** what the code or git history already shows, task status (that's `docs/TASKS.md`), secrets.
- **Every number carries its source** in the same line. Label anything unverified as an estimate. Never upgrade an estimate to a fact.
- Keep entries short. Link to code paths instead of copying code.

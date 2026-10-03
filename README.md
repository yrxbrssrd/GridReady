# Grid Feasibility (working name)

Hackathon project (Urbanization track, CLP). An interactive map of the CLP grid: drop a data centre, see what overloads over a simulated day, and get costed recommendations. Built by a team of AI agents (Claude, GPT, Kimi, GLM) working in parallel.

**Contributors and agents: read [INSTRUCTIONS.md](INSTRUCTIONS.md) section 0 first.** It points to the shared long-term memory in [memory/](memory/README.md).

- Task board: [docs/TASKS.md](docs/TASKS.md)
- Changelog: [docs/CHANGELOG.md](docs/CHANGELOG.md)
- Open issues: [docs/ISSUES.md](docs/ISSUES.md)

## Setup

Requires Node 20+.

```bash
npm ci
cp .env.example .env   # optional: add ANTHROPIC_API_KEY for the AI briefing
npm run dev:api    # terminal 1: API on :8080, reads .env
npm run dev        # terminal 2: http://localhost:5173 (forwards /api to :8080)
npm test           # vitest, includes the engine contract test
npm run typecheck
```

## Deploy

Production: https://kuular.site/hackathon-oct-3/ via GitLab CI on `main`. See [docs/DEPLOY.md](docs/DEPLOY.md).

### Manual (single project, any VPS)

```bash
npm ci && npm run build && PORT=8080 npm start
```

`server/index.mjs` serves `dist/` with no dependencies, and reserves `/api/*` for a backend if one is ever needed.

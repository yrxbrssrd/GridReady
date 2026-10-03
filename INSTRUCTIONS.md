# Multi-agent workflow

**Read this file before you do anything else in this repo.** It is the single source of truth for how work is divided, branched, merged and reported. If anything you were told elsewhere conflicts with this file, this file wins. Only the orchestrator edits it.

## 0. Start here (every session, every agent)

You don't share chat history or memory with the other models. The repo is the only shared context. Read in this order before writing code:

1. **This file**: workflow and rules.
2. **[`memory/README.md`](memory/README.md)**: the shared long-term memory index. Then [`memory/decisions.md`](memory/decisions.md) (what is decided and why; don't reopen without a new reason), and the `memory/` file for your area.
3. **[`docs/TASKS.md`](docs/TASKS.md)**: your task, its allowed files and the interfaces.
4. **Your task brief**, if it has one (`docs/briefs/<task-id>-*.md`).
5. **[`src/types/grid.ts`](src/types/grid.ts)**: the engine and UI contract.
6. The newest entries in `memory/notes/*.md` from other agents.

**Before you stop**, record anything another model will need later (a decision you made inside your scope, a fact with its source, a gotcha) in `memory/notes/<agent>-notes.md`. Rules are in section 5a.

## 1. Roles

| Agent | Role | Works on |
|---|---|---|
| **Claude** | Orchestrator | Assigns tasks, merges branches, runs quality passes, owns `dev` and `main`, also implements features |
| **GPT** | Implementer | One feature branch at a time, `gpt/<feature>` |
| **Kimi** | Implementer | One feature branch at a time, `kimi/<feature>` |
| **GLM** | Implementer | One feature branch at a time, `glm/<feature>` |

The human (project owner) has final say over everything, including this file.

## 2. Branches

> **`dev` is the development branch and the priority.** All work starts from `dev` and lands in `dev`. `main` is a release branch: it only ever receives `dev`, and **only the orchestrator (Claude) can merge `dev` into `main`.** No other agent may merge, push or open a merge request into `main` under any circumstances.

```
main            release branch, always demoable. Receives only dev, merged by the orchestrator.
└── dev         development branch. All features merge here first. Orchestrator merges.
    ├── gpt/<feature>
    ├── kimi/<feature>
    ├── glm/<feature>
    └── claude/<feature>
```

- Feature branches are cut **from the current `dev`**, never from `main` or another agent's branch.
- Name: `<agent>/<short-kebab-feature>`, e.g. `kimi/signal-filter`.
- **Never commit, merge, rebase or push to `main` or `dev`** unless you are the orchestrator.
- Never touch another agent's branch.
- Push your own feature branch to `origin` often (it is the backup and lets the orchestrator see progress).

## 3. Working copy: one worktree per agent

All agents run at the same time on the same machine. **Do not share a single checkout**: switching branches under another agent destroys their work. Each agent works in its own git worktree:

```bash
cd ~/Code/hackathon-hongkong
git fetch origin
git worktree add ../hh-<agent> -b <agent>/<feature> origin/dev
cd ../hh-<agent>
```

For the next task, reuse the same worktree:

```bash
git fetch origin
git switch -c <agent>/<next-feature> origin/dev
```

The main checkout `~/Code/hackathon-hongkong` belongs to the orchestrator.

## 4. Task lifecycle

1. **Assign.** The orchestrator adds the task to `docs/TASKS.md` on `dev` with an ID (`T-01`), owner, scope, files the task may touch, and a definition of done.
2. **Start.** The implementer cuts the branch (section 3) and reads the task entry. Stay inside the listed scope and files. If you must touch something outside it, say so in your handoff note.
3. **Build.** Small commits, imperative subjects under 72 chars, prefixed with the task ID: `T-03 Add bandpass filter`.
4. **Hand off.** When done (or blocked), add anything worth remembering to `memory/notes/<agent>-notes.md`, write `docs/handoff/<agent>-<task-id>.md` (template in section 6), commit both, push the branch, and stop. Do not start new work until the orchestrator assigns it.
5. **Review and merge.** The orchestrator runs the quality pass (section 7), merges into `dev` with `--no-ff`, updates `docs/CHANGELOG.md`, `docs/TASKS.md` and `docs/ISSUES.md`, and deletes the branch.
6. **Release.** When `dev` is demoable and passes the quality bar, the orchestrator, and only the orchestrator, merges `dev` into `main` and pushes. Nothing reaches `main` any other way: no feature branch, hotfix or direct commit goes to `main`. A fix for `main` is made on a feature branch, merged into `dev`, then released.

## 5. Shared files and ownership

To avoid merge conflicts between parallel branches, shared tracking files have a single writer.

| File | Purpose | Who writes it |
|---|---|---|
| `INSTRUCTIONS.md` | This workflow | Orchestrator only |
| `docs/TASKS.md` | Task board: what is assigned to whom | Orchestrator only |
| `docs/CHANGELOG.md` | What landed on `dev` / `main` | Orchestrator only |
| `docs/ISSUES.md` | Open bugs, risks, questions | Orchestrator only |
| `docs/handoff/<agent>-<task-id>.md` | Your report for one task | The implementer who owns the task |
| `README.md` | Setup and run instructions | Orchestrator (implementers propose changes in handoff) |
| `memory/notes/<agent>-notes.md` | Your own long-term notes, append-only | That agent only |
| `memory/*.md` (all other files) | Canonical shared memory | Orchestrator only (promotes from notes) |

Implementers report bugs, risks and questions **in their handoff note**. The orchestrator copies them into `ISSUES.md`.

### 5a. Long-term memory (`memory/`)

`memory/` holds what any model must know that the code and git history don't show: decisions and their reasons, researched facts with sources, domain knowledge and lessons. See [`memory/README.md`](memory/README.md) for the index and the retrieval order.

- **Write** your notes to `memory/notes/<agent>-notes.md` on your feature branch. Append only, dated, short. You are its only writer, so it never conflicts.
- **Don't edit** the canonical files (`decisions.md`, `product.md`, `domain-*.md`, `glossary.md`, `lessons.md`). The orchestrator promotes notes into them at merge time.
- **Every number needs a source on the same line.** Mark anything unverified as an estimate.
- **Don't store** task status (use `docs/TASKS.md`), code that is already in the repo, or secrets.
- Model-local memory (Claude memory, Codex config and similar) is private to one model. Anything others need must also go here.

Interfaces between features (function signatures, file formats, ports, env vars) are defined in `docs/TASKS.md` before work starts. Do not change an agreed interface on your own. Propose the change in your handoff note.

## 6. Handoff note template

`docs/handoff/<agent>-<task-id>.md`:

```markdown
# <task-id> <title>  (<agent>, branch <agent>/<feature>)

Status: done | blocked | partial

## What changed
- files touched and why

## How to run / test
- exact commands

## Interface
- anything other code depends on (signatures, formats, ports)

## Known issues / risks
-

## Questions for orchestrator
-
```

## 7. Quality bar (checked before every merge)

The orchestrator rejects a branch, with the reason added to the task in `TASKS.md`, if any of these fail:

- It runs from a clean checkout using the commands in the handoff note.
- Existing tests and the demo path still work after merging into `dev`.
- It stays within the assigned scope. No drive-by refactors of other agents' code.
- No secrets, API keys, `.env` files, large binaries or model-local instruction files committed.
- No new dependency without a one-line reason in the handoff note.
- No dead code, debug prints or commented-out blocks left behind.

## 8. Model-local instruction files

Each tool may keep its own local config (`CLAUDE.md`, `OPENCODE.md`, `AGENTS.md`, `KIMI.md`, `GLM.md`, `.claude/`, `.opencode/` and similar). These are listed in `.gitignore` and **must never be committed**. Keep them short and point them here, for example:

```markdown
You are <agent> in a multi-agent team. Follow ./INSTRUCTIONS.md exactly (start with section 0).
Shared long-term memory is in ./memory/ (read memory/README.md). Write your notes to memory/notes/<agent>-notes.md.
Your branch prefix is <agent>/. Your current task is in docs/TASKS.md.
```

## 9. CI/CD (planned)

CI/CD may be added later. When it is:

- Pipelines run on feature branches and `dev`. A red pipeline blocks the merge into `dev`.
- Merges into `main` may trigger deployment. This is the main reason `main` only receives `dev`, and only from the orchestrator.
- Do not add or edit pipeline config (`.gitlab-ci.yml` and similar) unless a task assigns it to you.

## 10. Rules of thumb

- When in doubt, stop and ask in your handoff note rather than guess.
- Prefer finishing a narrow task over starting a broad one.
- Never force push. Never rewrite history on a pushed branch.
- Never delete files you did not create unless the task says so.
- Pull `origin/dev` into your branch only if the orchestrator asks you to; otherwise the orchestrator resolves conflicts at merge time.

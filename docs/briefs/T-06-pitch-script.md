# T-06 Pitch and video script: brief for GPT

Can start any time. It has no code dependencies. Read INSTRUCTIONS.md section 0, then **`memory/product.md`, `memory/domain-grid.md` and `memory/decisions.md`**. Every fact you use must come from `memory/` with its source.

## Setup

```bash
cd ../hh-gpt && git fetch origin && git switch -c gpt/pitch-script origin/dev
```

## Scope

- Files you may edit: `docs/pitch/**`, `docs/handoff/gpt-T-06.md`, `memory/notes/gpt-notes.md`.
- Writing only. No code.

## Deliverables

1. **`docs/pitch/video-90s.md`**: the 90-second demo video as a shot list table with columns: time range, what is on screen (refer to the demo steps in `memory/product.md`), narration (spoken), and burned-in caption (≤ 8 words).
   - About 150 spoken words in total.
   - **0 to 5 s is the hook:** one striking number or visual, no logo intro.
   - Structure: hook (0 to 5) → problem with one number (5 to 15) → product doing the core action live (15 to 70) → value for CLP and the tech line (70 to 90).
   - The judges may watch muted, so the captions must carry the story alone.
2. **`docs/pitch/pitch-3min.md`**: the 3-minute pitch battle, as a script with timings.
   - Cover the judging criteria explicitly: clear problem, purposeful AI, value proposition, pilot and route to scale, where to focus.
   - Include who pays and why CLP benefits under the Scheme of Control (new load and assets earn the permitted return). Don't say "saves CLP capex".
   - Slide-by-slide outline (max 6 slides), with one line per slide on the visual.
3. **`docs/pitch/qa.md`**: the 12 hardest judge questions with a short answer each. Include at least these:
   - "Isn't grid data confidential?"
   - "Your ratings are estimates, so why trust the numbers?"
   - "CLP engineers already do this."
   - "Where is the AI?"
   - "What does the pilot look like?"
   - "How does this make CLP a lifestyle partner for households?"

## Style

- Plain English. Short sentences. No em-dashes. No hype words ("revolutionary", "game-changing").
- Numbers must match `memory/domain-grid.md` exactly, with estimates labelled as estimates.

## Done when

The three files and the handoff note are pushed on `gpt/pitch-script`. Put any open questions for the team in the handoff.

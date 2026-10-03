# T-06 Pitch, video script and judge Q&A (gpt, branch gpt/pitch-script)

Status: done

## What changed
- `docs/pitch/video-90s.md`: timed shot-list table, exactly 150 spoken words, captions of at most 7 words, a visual hook, live walkthrough and closing pilot ask. Includes recording gates and estimate labels.
- `docs/pitch/pitch-3min.md`: 418 spoken words over 6 timed slides, covering the problem, purposeful AI, value proposition, proposed payer, Scheme of Control, pilot and scale, and focus.
- `docs/pitch/qa.md`: all 12 requested hard questions, including the required six, with short answers and source links.
- `memory/notes/gpt-notes.md`: records the distinction between current physics/rules and proposed AI, and the decision to avoid unverified market-size snippets.
- No code, shared tracking files or canonical memory files changed. No dependencies added.

## How to run / test
- Read the files in Markdown preview. Read only the video narration column and the pitch blockquotes aloud.
- Checked: video ranges are contiguous from 0 to 90 seconds; hook ends at 5 seconds, problem at 15, core action at 70. Narration is 150 whitespace-separated words; every caption is at most 8 words.
- Checked: pitch slide ranges cover 0:00 to 3:00, with 6 slides and 418 spoken words, approximately 139 words per minute.
- Checked: 12 Q&A headings, no em dashes, all local Markdown links resolve, and git diff --check passes.
- No code tests needed for these writing-only changes. A timed human rehearsal and the integrated UI recording remain production steps, not claimed as performed.

## Interface
- The video's beat boundaries and exact captions can be used by T-07. Its hook previews the campus overload, then the live segment resets and demonstrates the whole scenario.
- The illustrative campus is 300 MW at San Tin, from memory/product.md. Hosting capacity, failing windows and upgrade totals must come from the integrated build, not hardcoded script numbers.
- The current model is described as deterministic DC power flow with rule-based recommendations. The AI assistant is explicitly proposed future work, pending implementation and evaluation.
- Physical upgrades are the combined fix set. Relocation, phasing and storage are alternatives; coordinate the meaning of DemoController.applyFixes with the UI owner.

## Known issues / risks
- The purposeful-AI judging criterion remains a product risk: no trained model or implemented language assistant is established by the current project decisions. The pitch states that honestly rather than inventing a feature.
- The recording depends on the UI, verified fix set and chart being integrated. Never show a green-after result unless the model actually clears the overloads without unserved demand.
- Pilot sponsor, data access, licence model, procurement owner and willingness to pay are proposals to validate, not agreements.
- The economics statement was checked against CLP's official Scheme of Control statement; the original EEB agreement link in memory timed out on direct fetch. No changed or new numerical market claims were introduced.

## Questions for orchestrator
- Is an AI assistant planned for this submission? If so, assign its implementation/evaluation and replace future-tense claims only after it works.
- Please confirm the live integrated demo and applyFixes behaviour before T-07 recording. The current controller contract says all recommendations, while some are mutually exclusive or scenario-only alternatives.
- Please validate the proposed CLP internal licence as the commercial story with the owner; no price is invented.

---
id: SPB-154
title: "Session start names a skipped step by the suite's gate number, not the project's"
type: bug
status: in-review
priority: P3
epic: SPB-097
estimate: S
assignee: josh
labels: []
depends_on: []
requested_by: 
---

# SPB-154 — Session start names a skipped step by the suite's gate number, not the project's

## Context

Found by SPB-138's close-out review (2026-11-04). With `workflow.steps.plan: "Gate 1"` and `workflow.skip: ["plan"]` (WebCoQuote, Titan Time), `lib/settings.mjs`'s session note says "It leaves out the plan step (Gate 2): go straight on to the next step". In both projects Gate 2 is the mirror, so a session can read that as skipping the mirror. Name a skipped step by its key ("the plan step") or the project's own name, never the suite's default number.

## Acceptance criteria

- [x] A skipped step is named by its key, never by the suite's default gate number (e.g. "It leaves out the plan step")
- [x] The project's own name for a skipped step is added only when no running step shares it
- [x] The mirror engine's session notes say "the mirror step", not "(Gate 3)"

## Notes

Evidence 2026-11-05: merged 6e1d6e4 (aecb26a, a8a3883). settings.test.mjs 13/13 and mirror-engine.test.mjs 20/20 cover WQ/TT-style settings (skip plan; plan/mirror/build = Gate 1/2/3). Fresh-context review: met.

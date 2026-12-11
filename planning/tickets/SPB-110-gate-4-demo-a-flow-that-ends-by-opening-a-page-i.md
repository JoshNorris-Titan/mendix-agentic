---
id: SPB-110
title: Gate 4 demo — a flow that ends by opening a page is started from every screen that reaches it
type: story
status: done
priority: P2
epic: 
estimate: S
assignee: josh
labels: [gate-4, screen-demo]
depends_on: []
requested_by: WebCoQuote
---

# SPB-110 — Gate 4 demo — a flow that ends by opening a page is started from every screen that reaches it

## Context

The demo at Gate 4's close records one route through the change. In WebCoQuote (rfq-close-stay,
2026-12-03) the close rework was demoed only from the worklist; closing from a quote dropped the
person on the worklist, and nobody saw it until later. A flow that ends by opening a page (or
closing back to one) behaves differently depending on where it was started, so one route proves
little.

## Acceptance criteria

- [x] `gate-2-plan`'s **Demo** line, for a flow that opens or returns to a page at its end, lists every screen that can start it (found from the model: callers, buttons, menu items)
- [x] `screen-demo` records the flow once from each listed screen, and the captions name the start screen
- [x] The Gate 4 reviewer checks that the list of start screens is complete
- Moved to SPB-117: the rule comes out of WebCoQuote's `CLAUDE.md` (laptop)

## Notes

- Raised while bringing WebCoQuote in line with the suite, 2026-12-10.
- Evidence (criterion 1): plugins/mendix-agentic/skills/gate-2-plan/templates/plan.md:61 "for a flow that opens or returns to a page at its end, **start screens:**".
- Evidence (criterion 2): skills/screen-demo/SKILL.md:80-82 (record once from **each** listed screen; captions name the start screen) and :104 (the DEMO line carries the start screen).
- Evidence (criterion 3): agents/model-reviewer.md:191 (a screen missing from the list, or no list for such a flow, is flagged SHOULD FIX). Diff `planning/reviews/SPB-110-evidence/commit.diff`; `screen-demo-tests.txt` 1/1. Merged 8943a6e.
- Released: CHANGELOG 2.27.0 "Gates 4 and 5, every session". Shipped in mendix-agentic 2.27.0 (tag `mendix-agentic--v2.27.0` = 67face0 = `release`; `git ls-remote origin refs/heads/release` gives 67face0 on 2026-12-11). Full suite on main c203baf: 776 tests, 770 pass, 0 fail, 6 skipped (`planning/reviews/release-2.27.0/full-suite-main.txt`). Every diff was reviewed by fresh no-context reviewers and their findings fixed (`planning/reviews/orchestration-2026-12-10.md`).
- Split (2026-12-11): the WebCoQuote CLAUDE.md edit is laptop work: SPB-117.

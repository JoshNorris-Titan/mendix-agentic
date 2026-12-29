---
id: SPB-325
title: "The app stop reports success when only the debugger's error box is in the way"
type: bug
status: done
priority: P3
epic: 
estimate: 
assignee: josh
labels: []
depends_on: []
requested_by: 
---

# SPB-325 — The app stop reports success when only the debugger's error box is in the way

## Context

Seen once on 11.12.9 during SPB-307: a debugger error box made run-app's stop report a failure though the app had stopped, and `close-app.ps1` couldn't close Studio Pro until the box was gone. Seen again on 11.17.0 on 2026-12-28 (SPB-310's live run, "An error occurred while communicating with the debugger"): the app had already stopped, and the box blocked the close.

## Acceptance criteria

- [x] The box is recognised, named and closed, or named with what to press
- [x] The stop says whether the app really stopped

## Notes

**Closed 2026-12-28, evidence:**

- #1: recognised, named and closed by `run-app.ps1`, `close-app.ps1`, `commit.mjs` and `revive.mjs`; `--no-force` only names it. **Shown on stand-ins only:** in three live stops on 11.17.0 the box never came up. `planning/reviews/spb-325-evidence/live-11.17.0.txt`.
- #2: the stop says whether the app stopped, or that it isn't known; tests, and the live stops said so correctly.
- Two fresh reviews, fixed.
- Released in mendix-agentic 3.8.0 (commit 22d8f141, 2026-12-28), where every test passes: 2089 suite, 32 starter, 176 planning tools, none skipped.

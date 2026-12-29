---
id: SPB-333
title: "Setting Studio Pro's port or run configuration waits when its settings file is busy"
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

# SPB-333 — Setting Studio Pro's port or run configuration waits when its settings file is busy

## Context

Found 2026-12-28 on SPB-311. set-mcp-port.mjs and set-run-config.mjs (skills/autonomous/scripts) open Settings.sqlite with no busy timeout, so if a Studio Pro or the port guard is writing at that moment they stop with 'database is locked' and the launch fails with that line. Read from the code, not seen in a real launch. hold-mcp-port.mjs already waits 2 s. planning/tools/set-mcp-port.mjs has the same line.

## Acceptance criteria

- [x] All three scripts wait for a busy settings file instead of stopping at once; a test holds the file and shows it
- [x] When it stays busy, the message says what holds it up and that nothing was changed

## Notes

**Closed 2026-12-28, evidence:**

- #1: tests hold the file for each script; in the orchestrator's rerun 0 of 167 runs failed under other writers.
- #2: after 10 s it says what holds the file and that nothing was changed (tests).
- Two fresh reviews with SPB-324, fixed. Other programs' own saves are refused less often than with the old script (0.15 and 0.21 a run, against 0.27 and 0.42).
- Released in mendix-agentic 3.8.0 (commit 22d8f141, 2026-12-28), where every test passes: 2089 suite, 32 starter, 176 planning tools, none skipped.

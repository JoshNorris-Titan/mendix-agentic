---
id: SPB-323
title: The error check counts a write from when it was really sent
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

# SPB-323 — The error check counts a write from when it was really sent

## Context

Found by reading during SPB-309, not reproduced. `lastWrite` in `lib/error-check.mjs` uses the time from before the pre-write checks. A write held there for long looks older than it is when it is decided whether a clean error check counts. `.claude/state/sent.log` now has the right time.

## Acceptance criteria

- [x] A clean check made while a write was held doesn't clear that write; a test shows it
- [x] Writes that weren't held are judged as before

## Notes

**Closed 2026-12-28, evidence:**

- #1 and #2: `error-check.test.mjs` covers held, late, timed-out, refused and ordinary writes. The orchestrator reran the reviewers' probes: an ordinary write clears at the first check on 11.12.6, 11.15.0 and 11.17.0's forms; a timed-out one is held. `planning/reviews/spb-323-evidence/`. Never tried on a live Studio Pro.
- Two fresh reviews (0 high; 2 and 3 medium with SPB-329), fixed. The same kind of thing for saves: SPB-335.
- Released in mendix-agentic 3.8.0 (commit 22d8f141, 2026-12-28), where every test passes: 2089 suite, 32 starter, 176 planning tools, none skipped.

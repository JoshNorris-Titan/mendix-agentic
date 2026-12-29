---
id: SPB-324
title: Records of app starts and set-aside copies are cleaned up
type: chore
status: done
priority: P3
epic: 
estimate: 
assignee: josh
labels: []
depends_on: []
requested_by: 
---

# SPB-324 — Records of app starts and set-aside copies are cleaned up

## Context

Found by SPB-307. `.claude/state/autonomous/session-starts/` and `session-set-aside/` keep growing: nothing removes old records or copies.

## Acceptance criteria

- [x] Old records and copies are removed after a set time, never one that a ticket in progress still needs
- [x] How long they are kept is in the docs

## Notes

**Closed 2026-12-28, evidence:**

- #1: tests, and the orchestrator's rerun of the reviewers' probes: parked, stopped and resumed tickets keep their copies; 0 of 25 overlapping starts lost a record; a damaged file keeps everything and is named.
- #2: 90 days, in the docs and the changelog.
- Two fresh reviews with SPB-325, 332 and 333 (0 high; 2 and 2 medium), fixed.
- Released in mendix-agentic 3.8.0 (commit 22d8f141, 2026-12-28), where every test passes: 2089 suite, 32 starter, 176 planning tools, none skipped.

---
id: SPB-323
title: The error check counts a write from when it was really sent
type: bug
status: in-progress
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

- [ ] A clean check made while a write was held doesn't clear that write; a test shows it
- [ ] Writes that weren't held are judged as before

## Notes

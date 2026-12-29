---
id: SPB-335
title: A write held during a save can look saved
type: bug
status: backlog
priority: P2
epic: 
estimate: 
assignee: josh
labels: []
depends_on: []
requested_by: 
---

# SPB-335 — A write held during a save can look saved

## Context

Found by SPB-329's review (read, not reproduced). unsavedWrites in mx-check.mjs and summary in hooks/lib.mjs take the time from before the checks that run ahead of a write. When Studio Pro saves while a write is still held by those checks, the write can count as saved though it came after the save, so a check of the saved app could miss it. SPB-323 fixed the same kind of thing for the error check, using the time the write was really sent.

## Acceptance criteria

- [ ] A test shows a write held during a save, and that it isn't counted as saved
- [ ] Writes that weren't held are judged as before

## Notes

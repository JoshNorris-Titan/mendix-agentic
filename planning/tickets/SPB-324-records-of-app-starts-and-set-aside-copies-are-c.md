---
id: SPB-324
title: Records of app starts and set-aside copies are cleaned up
type: chore
status: in-progress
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

- [ ] Old records and copies are removed after a set time, never one that a ticket in progress still needs
- [ ] How long they are kept is in the docs

## Notes

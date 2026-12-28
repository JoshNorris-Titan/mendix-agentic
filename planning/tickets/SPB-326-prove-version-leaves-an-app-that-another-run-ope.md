---
id: SPB-326
title: prove-version leaves an app that another run opened alone
type: bug
status: cancelled
priority: P3
epic: 
estimate: 
assignee: josh
labels: []
depends_on: []
requested_by: 
---

# SPB-326 — prove-version leaves an app that another run opened alone

## Context

Found during SPB-300. `putBackLeft` in `planning/tools/prove-version` closes and puts back a test app that a different run left open, which can end that run.

## Acceptance criteria

- [ ] A run closes only what it opened, or what no living run holds
- [ ] A test covers an app another run has open

## Notes

**Cancelled 2026-12-28 by Josh.** It only affects our own test tool when two runs overlap. Don't run two `prove-version` runs at once. **Trigger to reopen:** we need to.

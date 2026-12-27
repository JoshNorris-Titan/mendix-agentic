---
id: SPB-311
title: Tests that take the screen or fail under load
type: chore
status: in-progress
priority: P3
epic: 
estimate: S
assignee: josh
labels: [versions]
depends_on: []
requested_by: 
---

# SPB-311 — Tests that take the screen or fail under load

## Context

convert-ui-search's tests bring windows to the front, so they need the screen to themselves; the dead-pid test in auto-push-release, screen-demo-live's timing and the starter's 60 s limit fail on a busy machine and pass alone. screen-demo's "OLD LIBRARY" note ignores version folders with a suffix.

## Acceptance criteria

- [ ] The whole suite passes three times in a row while another job runs
- [ ] The tests that need the screen are named in one place and skip with a reason when it is in use
- [ ] The note sees suffixed folders too

## Notes

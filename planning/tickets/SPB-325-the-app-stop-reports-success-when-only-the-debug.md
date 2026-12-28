---
id: SPB-325
title: "The app stop reports success when only the debugger's error box is in the way"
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

# SPB-325 — The app stop reports success when only the debugger's error box is in the way

## Context

Seen once on 11.12.9 during SPB-307: a debugger error box made run-app's stop report a failure though the app had stopped, and `close-app.ps1` couldn't close Studio Pro until the box was gone. Seen again on 11.17.0 on 2026-12-28 (SPB-310's live run, "An error occurred while communicating with the debugger"): the app had already stopped, and the box blocked the close.

## Acceptance criteria

- [ ] The box is recognised, named and closed, or named with what to press
- [ ] The stop says whether the app really stopped

## Notes

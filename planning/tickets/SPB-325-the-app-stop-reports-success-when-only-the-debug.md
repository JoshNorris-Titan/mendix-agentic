---
id: SPB-325
title: "The app stop reports success when only the debugger's error box is in the way"
type: bug
status: backlog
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

Seen once on 11.12.9 during SPB-307: a debugger error box made run-app's stop report a failure though the app had stopped, and `close-app.ps1` couldn't close Studio Pro until the box was gone.

## Acceptance criteria

- [ ] The box is recognised, named and closed, or named with what to press
- [ ] The stop says whether the app really stopped

## Notes

---
id: SPB-198
title: Timing tests fail under load in screen-demo-live and phase-exit
type: bug
status: in-progress
priority: P3
epic: 
estimate: S
assignee: josh
labels: []
depends_on: []
requested_by: 
---

# SPB-198 — Timing tests fail under load in screen-demo-live and phase-exit

## Context

From the 2026-12-17 autonomous session. With several agents running tests at once, screen-demo-live (the SPB-172 recorder lag, 'steps that run too long are stopped', the 240 s tutorial timeouts) and phase-exit's timing check fail, then pass when run alone. Every full run that day had one to six of these. It makes a full-suite result need a second, serial look every time.

## Acceptance criteria

- [ ] The listed tests pass in a full run while another full run is going, or they run serially with the reason written down
- [ ] A full run on a quiet machine still catches a real regression in each (shown by breaking one on purpose)
- [ ] 

## Notes

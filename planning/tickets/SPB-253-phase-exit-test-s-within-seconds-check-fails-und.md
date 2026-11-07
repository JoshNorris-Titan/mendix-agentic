---
id: SPB-253
title: "phase-exit test's within-seconds check fails under machine load"
type: bug
status: backlog
priority: P3
epic: SPB-097
estimate: S
assignee: josh
labels: [suite, tests]
depends_on: []
requested_by: 
---

# SPB-253 — phase-exit test's within-seconds check fails under machine load

## Context

Found in SPB-250 (2026-11-07). In one full plugin test run, phase-exit.test.mjs 'a phase whose session leaves a child holding its output moves on within seconds' failed with 'took 20177 ms', while WebCoQuote's Studio Pro, a reviewer agent and the whole suite were running at once. Alone, and in the next full run, it passed. A timing bound that fails under load makes a red run that isn't a real failure.

## Acceptance criteria

- [ ] The check's bound holds under load, or it measures something load doesn't stretch
- [ ] phase-exit.test.mjs passes in 3 full plugin runs in a row with Studio Pro open

## Notes

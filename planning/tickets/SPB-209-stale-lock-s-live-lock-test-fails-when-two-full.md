---
id: SPB-209
title: "stale-lock's live-lock test fails when two full runs share a machine"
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

# SPB-209 — stale-lock's live-lock test fails when two full runs share a machine

## Context

From SPB-198 (2026-12-18). stale-lock.test.mjs 'a live lock is refused and kept' failed in 3 of 6 concurrent full runs: a stand-in Studio Pro from the other run matches the same 'app 5\App.mpr' name. Each test run should use names no other run can share.

## Acceptance criteria

- [ ] The test's stand-in names are unique per run (e.g. include the run's pid or a random id)
- [ ] It passes in two concurrent full runs, twice
- [ ] 

## Notes
- 2026-12-18: SPB-198's pair 4 also failed stale-lock 'a lock naming a process that isn't running, or a running one that isn't Studio Pro, is stale: said and removed' in both concurrent runs; same cause likely (shared stand-in names).

---
id: SPB-113
title: "A MENDIX_MX override for gate-result's mx lookup, and a run.md note on the extra app start for unit tests"
type: task
status: in-progress
priority: P3
epic: 
estimate: 
assignee: josh
labels: [suite, autonomous]
depends_on: []
requested_by: 
---

# SPB-113 — A MENDIX_MX override for gate-result's mx lookup, and a run.md note on the extra app start for unit tests

## Context

Follow-ups from SPB-106 (agent B's report, planning/reviews/orchestration-2026-12-10.md): gate-result.mjs finds mx by itself and only reports when it is missing; a MENDIX_MX environment override would let a machine with a non-standard install point at it. Running the unit tests before a hands-off green also costs an extra app start, which run.md doesn't mention.

## Acceptance criteria

- [ ] gate-result.mjs uses `MENDIX_MX` when set (and says so when it points at nothing), with a test
- [ ] run.md says a logic change's Gate 5 starts the app for the unit-test run, and roughly what that costs

## Notes

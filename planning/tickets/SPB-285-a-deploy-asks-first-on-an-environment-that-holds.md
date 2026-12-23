---
id: SPB-285
title: "A deploy asks first on an environment that holds Production's data"
type: bug
status: backlog
priority: P2
epic: SPB-263
estimate: 
assignee: josh
labels: []
depends_on: []
requested_by: 
---

# SPB-285 — A deploy asks first on an environment that holds Production's data

## Context

Found while building SPB-268 (2026-12-23), not checked by the main session. cloud-deploy restarts the app and so can start scheduled jobs on real people's data, but doesn't ask for the typed yes when changes.jsonl says the environment was given Production's data. cloud-environment does ask for a start, restart, scaling and turning an event on.

## Acceptance criteria

- [ ] 

## Notes

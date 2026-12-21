---
id: SPB-075
title: "11.12.x whole-app sweeps outside Gate 5: use the local build where the app can run"
type: task
status: in-progress
priority: P3
epic: 
estimate: S
assignee: josh
labels: [error-check, 11.12]
depends_on: []
requested_by: 
---

# SPB-075 — 11.12.x whole-app sweeps outside Gate 5: use the local build where the app can run

## Context

Found closing SPB-073 (2026-12-09). Gate 5 no longer sweeps every document on 11.12.x, but the same slow, timeout-prone sweep (Titan Time 11.12.6: 7 batches of 20 timed out at the 30-second limit) is still asked for by the starter's Sitting B final pass and scaffold checks, by view-entities-oql.md after turning on OQL v2, and by the release runbook. Josh scoped these out of SPB-073. Ready when one of them is next hit on 11.12.x and the sweep times out; then decide per step whether a local build and start can stand in.

## Acceptance criteria

- [ ] 

## Notes

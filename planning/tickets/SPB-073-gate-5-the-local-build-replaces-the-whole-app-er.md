---
id: SPB-073
title: "Gate 5: the local build replaces the whole-app error sweep"
type: task
status: in-progress
priority: P1
epic: 
estimate: S
assignee: josh
labels: [gate-5, error-check]
depends_on: []
requested_by: 
---

# SPB-073 — Gate 5: the local build replaces the whole-app error sweep

## Context

Gate 5 step 1 asked for ped_check_errors over the whole app. On 11.12.x that means naming every document; in a Titan Time Gate 5 run on 11.12.6, 7 batches of 20 (140 documents) timed out at the connection's 30-second limit and were re-checked one at a time. Every written document is already checked at Gate 3, and Gate 5 builds and starts the app for the unit tests; a local build refuses on any error in the app, so a clean build and start is the whole-app check. Spec from Josh, 2026-12-09.

## Acceptance criteria

- [ ] 

## Notes

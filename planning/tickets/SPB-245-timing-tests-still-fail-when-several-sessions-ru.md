---
id: SPB-245
title: Timing tests still fail when several sessions run the suite at once
type: bug
status: cancelled
priority: P3
epic: 
estimate: 
assignee: josh
labels: [tests]
depends_on: []
requested_by: 
---

# SPB-245 — Timing tests still fail when several sessions run the suite at once

## Context

From the SPB-034/075/115/125/200 wave (2026-12-21), after SPB-198 and SPB-223. With several agents running the full plugin suite on one box, these failed and then passed alone: nested-sign-in.test.mjs:133 (Get-Dialogs 1115 ms a look), screen-demo-present.test.mjs nodeProcesses tick count, after-sign-in.test.mjs '(round 2) only older unpushed commits', side-by-side.test.mjs 'the port guard puts the port back, through a busy database'. screen-demo-live.test.mjs waited up to about an hour on mx-screen-demo-live.lock while other runs held it, so full runs had to skip it.

## Acceptance criteria

- [ ] 

## Notes

2026-12-22: cancelled. Josh asked to drop the three follow-ups filed from wave 7; not started.

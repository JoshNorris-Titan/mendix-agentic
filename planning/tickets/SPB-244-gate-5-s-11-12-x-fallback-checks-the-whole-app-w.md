---
id: SPB-244
title: "Gate 5's 11.12.x fallback checks the whole app with mx-check.mjs"
type: story
status: cancelled
priority: P3
epic: 
estimate: 
assignee: josh
labels: [error-check, 11.12]
depends_on: []
requested_by: 
---

# SPB-244 — Gate 5's 11.12.x fallback checks the whole app with mx-check.mjs

## Context

From SPB-075 (2026-12-21). In gate-5-prove step 1, where Claude can't run the app on 11.12.x, the fallback checks only the plan's documents and reports 'the whole app was not checked'. mx-check.mjs (2.41.0) checks the saved whole app in about 15 s and could stand in there. Left out of SPB-075 because Gate 5 was out of its scope and its wording is pinned by instruction-texts.test.mjs.

## Acceptance criteria

- [ ] 

## Notes

2026-12-22: cancelled. Josh asked to drop the three follow-ups filed from wave 7; not started.

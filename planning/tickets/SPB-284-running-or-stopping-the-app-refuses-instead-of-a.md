---
id: SPB-284
title: Running or stopping the app refuses instead of asking
type: task
status: in-progress
priority: P3
epic: 
estimate: 
assignee: josh
labels: []
depends_on: []
requested_by: 
---

# SPB-284 — Running or stopping the app refuses instead of asking

## Context

Found by SPB-280 (2026-12-23). guard-handlers.mjs asks through the permission box, which a stray key or click can answer. Refuse and point to allowRunApp instead. Disruptive only, no model change.

## Acceptance criteria

- [ ] 

## Notes

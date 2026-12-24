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

- [x] Running, stopping or restarting the app without allowRunApp true is refused and points to that setting

## Notes

- Evidence: 'handler guard' in `test/hooks.test.mjs`. Reviewed by fresh reviewers in three rounds (nothing high; everyday misses and false alarms fixed, rarer ones documented in the README).
- Released in 3.5.0 (starter 3.1.1).

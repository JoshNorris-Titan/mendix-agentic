---
id: SPB-120
title: app-run.mjs crashes with a stack trace on 11.12.x instead of pointing at run-app.ps1
type: bug
status: in-progress
priority: P3
epic: SPB-097
estimate: S
assignee: josh
labels: []
depends_on: []
requested_by: 
---

# SPB-120 — app-run.mjs crashes with a stack trace on 11.12.x instead of pointing at run-app.ps1

## Context

Found proving SPB-103 on SPB Starter (11.12.6, 2026-11-03): app-run.mjs calls execute_handler / query_handlers, which 11.12.6's connection doesn't have ('Tool execute_handler not found'), and dies with an uncaught stack trace. Gate 6 now says to use autonomous/scripts/run-app.ps1 on 11.12.x, but the script itself should say so in one line (exit 2) instead of crashing.

## Acceptance criteria

- [ ] 

## Notes

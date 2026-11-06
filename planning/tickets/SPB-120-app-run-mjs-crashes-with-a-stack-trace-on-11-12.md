---
id: SPB-120
title: app-run.mjs crashes with a stack trace on 11.12.x instead of pointing at run-app.ps1
type: bug
status: in-review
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

- [x] On a connection with no execute_handler, app-run.mjs prints one NO HANDLER line and exits 2, naming run-app.ps1 or Josh (F5) by the workspace's settings
- [x] Any other unexpected failure is one FAILED line and exit 2, never a stack trace
- [x] Live on 11.12.6

## Notes

Evidence 2026-11-05: merged (9456836, 64efe86, be00824, review fix 4cf6b82). test/app-run.test.mjs with a fake 11.12-style MCP server reproduced the old stack trace and asserts exactly one line now. Live on SPB Starter 11.12.6 (port 7797): --status, --restart and plain run each one line, exit 2 (planning/reviews/spb-120-evidence/live-11.12.6.txt).

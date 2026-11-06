---
id: SPB-181
title: "WebCoQuote: custom error handling on outside calls and Java actions (CONV013)"
type: task
status: in-progress
priority: P2
epic: SPB-097
estimate: M
assignee: josh
labels: [webcoquote]
depends_on: []
requested_by: 
---

# SPB-181 — WebCoQuote: custom error handling on outside calls and Java actions (CONV013)

## Context

Found by SPB-169 (2026-11-05): CONV013 flags 26 REST and Java action calls with default error handling (OutlookIntegration 15, SalesQuotation 11), so a failed outside call shows the user a generic crash. Josh chose to leave them unaccepted in docs/lint-register.md and fix them here, so WebCoQuote's lint stays at 26 open findings (exit 3) until this is done. List: planning/reviews/spb-169-evidence/wq-register.txt (FINDING CONV013 lines).

## Acceptance criteria

- [ ] Each of the 26 CONV013 calls (OutlookIntegration 15, SalesQuotation 11) has custom error handling that shows the user a clear message and logs the cause, or a register row saying why the default is right for that call
- [ ] The changes go through WebCoQuote's gated workflow, never committed by the agent (WebCoQuote tooling rule)
- [ ] A full-mode lint run with `lint-register.mjs --output` exits 0 for WebCoQuote

## Notes

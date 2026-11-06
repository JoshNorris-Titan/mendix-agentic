---
id: SPB-181
title: "WebCoQuote: custom error handling on outside calls and Java actions (CONV013)"
type: task
status: backlog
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

- [ ] 

## Notes

---
id: SPB-180
title: "WebCoQuote security review: open tables, PII, demo users, guest access, strict mode"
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

# SPB-180 — WebCoQuote security review: open tables, PII, demo users, guest access, strict mode

## Context

Found by SPB-169 (2026-11-05): the first lint run with WebCoQuote's own rules flagged CONV007 (125 roles with unconstrained read/write), SEC001 (5 persistent entities with no access rules, incl. OutlookIntegration.AuthRequest / MicrosoftConnection / DownloadedFile), SEC008 (ContactMaster and VendorMaster emails readable by every role with no XPath), SEC003 (demo users on at Production security), SEC004 (guest access on) and SEC005 (strict mode off). They are accepted in docs/lint-register.md pointing here, so lint stays usable; this ticket decides which are real and fixes those. Evidence: planning/reviews/spb-169-evidence/wq-lint.txt.

## Acceptance criteria

- [ ] 

## Notes

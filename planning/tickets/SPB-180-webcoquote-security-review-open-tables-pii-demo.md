---
id: SPB-180
title: "WebCoQuote security review: open tables, PII, demo users, guest access, strict mode"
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

# SPB-180 — WebCoQuote security review: open tables, PII, demo users, guest access, strict mode

## Context

Found by SPB-169 (2026-11-05): the first lint run with WebCoQuote's own rules flagged CONV007 (125 roles with unconstrained read/write), SEC001 (5 persistent entities with no access rules, incl. OutlookIntegration.AuthRequest / MicrosoftConnection / DownloadedFile), SEC008 (ContactMaster and VendorMaster emails readable by every role with no XPath), SEC003 (demo users on at Production security), SEC004 (guest access on) and SEC005 (strict mode off). They are accepted in docs/lint-register.md pointing here, so lint stays usable; this ticket decides which are real and fixes those. Evidence: planning/reviews/spb-169-evidence/wq-lint.txt.

## Acceptance criteria

- [ ] Each of the 21 register rows pointing at SPB-180 (CONV007 x15, SEC001 x5, SEC003, SEC004, SEC005, SEC008 x2) has a decision recorded in this ticket: right as it is (with why), or a change to the app
- [ ] Every row decided 'right as it is' has its reason in `docs/lint-register.md` rewritten to say why, with no 'accepted for now' wording left
- [ ] Every finding decided as a change has a ticket (or is fixed here through the normal gated workflow), and its register row is removed once fixed
- [ ] A full-mode lint run after the changes shows no finding whose register reason points at SPB-180

## Notes

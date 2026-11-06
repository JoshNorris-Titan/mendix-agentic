---
id: SPB-180
title: "WebCoQuote security review: open tables, PII, demo users, guest access, strict mode"
type: task
status: done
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

- [x] Each of the 21 register rows pointing at SPB-180 (CONV007 x15, SEC001 x5, SEC003, SEC004, SEC005, SEC008 x2) has a decision recorded in this ticket: right as it is (with why), or a change to the app
- [x] Every row decided 'right as it is' has its reason in `docs/lint-register.md` rewritten to say why, with no 'accepted for now' wording left
- [x] Every finding decided as a change has a ticket (or is fixed here through the normal gated workflow), and its register row is removed once fixed
- [x] A full-mode lint run after the changes shows no finding whose register reason points at SPB-180

## Notes

Closed 2026-11-05: 29 register rows decided (planning/reviews/spb-180-evidence/decisions.txt; lint-register.before/after.md): SEC001 x5, CONV007 x17 and SEC008 right as they are, reasons rewritten (no 'accepted for now'); SEC003/004/005 are client decisions -> SPB-225; the Anonymous role holding Administration.Administrator is a real hole -> SPB-220 (P0, Josh in Studio Pro). Full-mode lint 254 findings, 254 accepted, exit 0. Two fresh-context reviews confirmed the 'right as it is' judgements. No model change for SPB-180.

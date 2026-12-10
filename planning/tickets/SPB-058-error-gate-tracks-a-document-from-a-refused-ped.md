---
id: SPB-058
title: Error gate tracks a document from a refused ped_create_document
type: bug
status: in-progress
priority: P2
epic: 
estimate: S
assignee: josh
labels: [suite, hooks]
depends_on: []
requested_by: 
---

# SPB-058 — Error gate tracks a document from a refused ped_create_document

## Context

Reported from WebCoQuote on 2026-11-19 (suite 2.20.0, Studio Pro 11.12.2). A `ped_create_document` for `SalesQuotation.TaskQueue_SendEmails` was answered `ERROR: 'SalesQuotation.TaskQueue_SendEmails': Document type 'Queues$Queue' cannot be created.` No document was made, but the PostToolUse hook still recorded it as "Unchecked … Not yet saved (live in Studio Pro, not on disk): 1 document(s)" and told the session to run `save-app.ps1`. The Stop hook (`error-gate.mjs`) then blocked the turn until `ped_check_errors` ran, which answered `Could not find 'SalesQuotation.TaskQueue_SendEmails'`, and the hook doesn't count that as a pass. The only way out was `park.mjs`, for a document that never existed.

If not fixed: any refused create traps the session behind the error gate and a pointless save note.

## Acceptance criteria

- [ ] A `ped_create_document` (and any other write) whose result is an `ERROR:` saying nothing was made is not recorded as written, and gets no save note
- [ ] A create that succeeds is still tracked exactly as before
- [ ] Test covers the refused-create case with the exact error text above
- [ ] Shipped in a plugin release with a CHANGELOG line; plugin tests pass
- [ ] Diff reviewed by a fresh no-context subagent

## Notes

Split from the SPB-057 report.

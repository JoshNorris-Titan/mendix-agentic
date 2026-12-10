---
id: SPB-058
title: Error gate tracks a document from a refused ped_create_document
type: bug
status: done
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

- [x] A `ped_create_document` whose reply names a document as not made (an `ERROR: '<name>'` line under Studio Pro's "Creating documents failed/partially succeeded (n of m)" header, the name asked for once in the call) is not recorded as written, and gets no save note
- [x] A create that succeeds is still tracked exactly as before
- [x] Test covers the refused-create case with the exact error text above
- [x] Shipped in a plugin release with a CHANGELOG line; plugin tests pass
- [x] Diff reviewed by a fresh no-context subagent

## Notes

Split from the SPB-057 report.

2026-12-10 (autonomous session wave 1): criterion 1 narrowed to creates on review: a refused update can still have applied a remove (Studio Pro: "remove, overwrite, or rename operations can have persisted side effects"), so refused updates, page patches, module creates and bare `ERROR:` replies stay tracked. Decided over three no-context review rounds.
- Code: 9d4ab9e, 692c681, 2718f73 (hooks/after-tool.mjs, test/hooks.test.mjs, tested-limits.md).
- Evidence: planning/reviews/spb-058-evidence/full-plugin-tests-review2.txt (653 tests, 647 pass, 0 fail), spb-058-tests-review2.txt (7 SPB-058 tests pass, including the exact `Creating documents failed (1 of 1): ERROR: …` text). The orchestrator re-ran the reviewer's probe058.mjs (25+ PreToolUse→PostToolUse→error-gate sequences): every case safe; a successful create stays tracked with its save note.
- Reviews: three no-context rounds (HIGH refused-update clearing; then duplicate-name and bare-ERROR clearing); all fixed.
- Released in mendix-agentic 2.25.0 / mendix-starter 2.2.0 (commit 3f71bef; main, `release` and both tags at 3f71bef, checked with git ls-remote). Main after all merges: suite 680/686 pass, 0 fail, 6 skipped; starter 12/12.
- Limit: no live 11.12 refused-create reply captured (follow-up ticket); on 11.15 a refused create may arrive as a tool failure and stays tracked.
- Follow-up: SPB-089.

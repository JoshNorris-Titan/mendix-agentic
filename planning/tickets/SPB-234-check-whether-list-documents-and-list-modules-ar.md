---
id: SPB-234
title: Check whether list-documents and list-modules are reads in 11.17 lisp scripts
type: spike
status: in-progress
priority: P3
epic: 
estimate: S
assignee: josh
labels: []
depends_on: []
requested_by: 
---

# SPB-234 — Check whether list-documents and list-modules are reads in 11.17 lisp scripts

## Context

From SPB-218's review probe (2026-12-18). lib/lisp.mjs readScript treats (list-documents) and (list-modules) as writes, so guard-reviewers refuses a review agent's script using them on 11.17. If they are read-only commands, a reviewer can't list documents. Check against the 11.17 MCP lisp tool's own description, then fix readScript with a test or note why they count as writes.

## Acceptance criteria

- [x] Checked against Studio Pro 11.17.0's own vocabulary: it has no (list-documents) or (list-modules), and Studio Pro answers "unknown form" to both, so they stay counted as writes.
- [x] lib/lisp.mjs says why in a comment and names unknown commands (unknownCommands, writeReason).
- [x] The reviewer guard's refusal names the command that is not a read, and for list-documents or list-modules says what lists instead (find-document or list-folder, and the list_modules tool).
- [x] The refusal's reason names only what is in the script: a comment gets the comment reason first, a command written as a string says so, a known write gets the plain refusal; a comment with reads only is let through.
- [x] Tests pin each case, and the plugin's tests pass.

## Notes

**Close-out (2026-12-18)**

- Criterion 1: `planning/reviews/SPB-234-evidence/tool-description-1117.txt` (11.17.0 tools/list and system prompt, read on ameristar-1117 port 7800: "occurrences of list-documents or list-modules: 0") and `probe-1117.txt` (lisp_run_script of each answers "error: unknown form"). No model change; Studio Pro closed after.
- Criterion 2: `plugins/mendix-agentic/lib/lisp.mjs:13` (the comment), `:39` (unknownCommands), `:64` (the listing advice).
- Criterion 3: `guard-after-round2.txt`: "(list-documents)" and "(list-modules)" are denied with "is not a read command on Studio Pro 11.17 ... List documents with (find-document Type Module) or (list-folder Module \"Folder\"), and modules with the list_modules tool"; find-document plus list-folder is allowed.
- Criterion 4: `guard-after-round3.txt`: a write only inside a comment gets the comment reason; "; Josh's note\n(read (A B))" is allowed; ("frob") gets the string reason; (create-module Z) gets the plain refusal.
- Criterion 5: `full-suite-round2.txt`: 1031 pass, 0 fail, 6 skipped at 03fa169, with "writeReason: a known write, a comment, a headless form, unknown commands; listing advice only for list-documents/list-modules" passing. `touched-tests-round3.txt`: 114/114 at 684d94a.
- Commits: c30a1d98, 03fa1693 (review round 1), 684d94a6 (review round 2, shared with SPB-229). Merged to main as 051779dc (with SPB-229).
- Review: 3 rounds in all. Round 1 found misleading guard hints (the reason quoted things not in the script, advice given for any unknown command); fixed with writeReason. Round 2 asked for the comment reason first and string-written commands; fixed.
- Known limits: a comment that stops the parse is judged by its words and, with read commands only, is let through (stated in lisp.mjs above hasComment). Opening the proof copy let Studio Pro stage vendorlib jar updates there (no model change).

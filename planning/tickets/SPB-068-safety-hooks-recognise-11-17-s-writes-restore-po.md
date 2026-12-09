---
id: SPB-068
title: "Safety hooks recognise 11.17's writes — restore point, error gate, approval gate, no save note"
type: story
status: in-review
priority: P1
epic: SPB-066
estimate: M
assignee: josh
labels: []
depends_on: [SPB-067]
requested_by: 
---

# SPB-068 — Safety hooks recognise 11.17's writes — restore point, error gate, approval gate, no save note

## Context

The hooks key on ped_create_document, ped_update_document and pg_patch_page. On 11.17 a write is a lisp_run_script call whose script has create, update, delete-document or create-module. Writes save themselves on 11.17 (create and update proven 2026-12-09), so no save note.

## Acceptance criteria

- [x] A writing script gets a restore point and ledger entries; a read-only one doesn't (hook tests)
- [x] A clean `check-errors` clears exactly what it covered (document, type or whole app); the stop gate names the 11.17 call
- [x] Builder scope, preflight and the approval gate treat script writes as writes and read-only scripts as reads
- [x] A `delete-document` is treated like the suite's other deletes
- [x] On `throwaway-1117` in a real Claude session: write, gate blocks, check clears, no save note (transcript in Notes)

## Notes

Evidence (2026-12-09):

- Hook tests (`hooks.test.mjs`, 6 new 11.17 cases): writing vs read-only scripts, prefix/case/type/whole-app clearing,
  a check before a write in one script, a binding-named create renamed from `Created`, a skipped create dropped, a
  delete owing a whole-app check, no save note, builder scope. `six-gates.test.mjs`: a read-only script passes the
  hands-off approval gate, a writing one is held.
- A delete is recorded as owing a whole-app check (only `(check-errors)` clears it). The suite has no separate
  delete prompt for connection writes; Studio Pro's own instructions say to delete only when asked.
- Live session (`claude -p` with `--plugin-dir` this checkout, workspace on throwaway-1117): `describe` passed as a
  read; `(create Constants$Constant MyFirstModule "ZZ_1117" (Constant 'ZZ_Live1' 'String' 'live'))` took restore point
  `7b29b5da9a…` and answered "Unchecked until check-errors runs clean on them: MyFirstModule.ZZ_Live1."; Stop was
  blocked ("On this project's Studio Pro (11.17.x) the check is a script command: lisp_run_script with (check-errors
  :type Constants$Constant :document MyFirstModule.ZZ_Live1)"); the session ran it, the ledger emptied, Stop passed.
  No save note.

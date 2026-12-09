---
id: SPB-068
title: "Safety hooks recognise 11.17's writes — restore point, error gate, approval gate, no save note"
type: story
status: backlog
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

- [ ] A writing script gets a restore point and ledger entries; a read-only one doesn't (hook tests)
- [ ] A clean `check-errors` clears exactly what it covered (document, type or whole app); the stop gate names the 11.17 call
- [ ] Builder scope, preflight and the approval gate treat script writes as writes and read-only scripts as reads
- [ ] A `delete-document` is treated like the suite's other deletes
- [ ] On `throwaway-1117` in a real Claude session: write, gate blocks, check clears, no save note (transcript in Notes)

## Notes

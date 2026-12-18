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

- [ ] 

## Notes

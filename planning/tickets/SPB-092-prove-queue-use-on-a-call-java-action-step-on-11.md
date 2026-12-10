---
id: SPB-092
title: Prove queue-use on a Call Java Action step on 11.15.0
type: task
status: in-progress
priority: P3
epic: 
estimate: S
assignee: josh
labels: [11.15]
depends_on: []
requested_by: 
---

# SPB-092 — Prove queue-use on a Call Java Action step on 11.15.0

## Context

Split from SPB-053 (2026-12-10), which proved it on 11.12.6. Run planning/tools/prove-queue-commands.mjs on ameristar-proof (11.15.0) with a Nothing-returning Java action (probe-queue-return-types.mjs makes one; pass --java-action): queue-use with retry, queue-off, delete queue, mx check 0 errors after each.

## Acceptance criteria

- [ ] 

## Notes

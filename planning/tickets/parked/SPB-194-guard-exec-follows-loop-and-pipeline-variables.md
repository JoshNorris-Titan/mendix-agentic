---
id: SPB-194
title: guard-exec follows loop and pipeline variables
type: bug
status: backlog
priority: P3
epic: SPB-097
estimate: S
assignee: josh
labels: []
depends_on: []
requested_by: 
---

# SPB-194 — guard-exec follows loop and pipeline variables

## Context

From SPB-131 (2026-11-05), known gap: for f in main/*.java; do sed -i ... "$f"; and ForEach-Object { ... | Set-Content $_ } are judged only when the command names the checkout. Follow loop/pipeline variables to their values.

## Acceptance criteria

- [ ] 

## Notes

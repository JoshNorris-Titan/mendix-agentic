---
id: SPB-200
title: Builder and Gate 4 texts name events and editability among page-check findings
type: chore
status: done
priority: P3
epic: SPB-097
estimate: S
assignee: josh
labels: []
depends_on: []
requested_by: 
---

# SPB-200 — Builder and Gate 4 texts name events and editability among page-check findings

## Context

From SPB-130 (2026-11-05): the screen check now reports ACTION (events), EDITABLE and BINDING/CAPTION for {1}; model-builder and gate-4-build still list 'widgets, captions, bindings, actions, order, styling'. Update the wording.

## Acceptance criteria

- [x] model-builder and gate-4-build name ACTION (button actions and field events), EDITABLE and BINDING/CAPTION including a text's {1}
- [x] Every finding tag they name exists in pages.md's table (test)

## Notes

Merged e075ad8 (899551b) 2026-11-05. Fresh-context review: met.

Shipped in 1.19.0 (2026-11-06).
